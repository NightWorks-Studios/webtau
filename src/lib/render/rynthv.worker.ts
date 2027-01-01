import { resampleAndAlignTo44100 } from './rynthv-phonemes';

interface WasmRenderOutput {
	samples(): Float32Array;
	readonly sample_rate: number;
	readonly start_seconds: number;
	readonly duration_seconds: number;
	readonly timings_json: string;
	free(): void;
}

interface WasmSynthEngine {
	load_nofs_voice(name: string, bytes: Uint8Array): string;
	load_voice_from_vfs(path: string): string;
	begin_dnni_voice(database_id: string): void;
	push_dnni_file(name: string, bytes: Uint8Array): void;
	finish_dnni_voice(): string;
	load_dictionaries_from_vfs(dict_dir: string): void;
	synthesize_explicit_score(
		score_json: string,
		duration_identity?: bigint | null,
		options_json?: string | null
	): WasmRenderOutput;
	synthesize_std_svp(svp_json: string, track_index: number): WasmRenderOutput;
	free(): void;
}

interface RynthvWasmModule {
	default(module_or_path?: string | URL): Promise<unknown>;
	WasmSynthEngine: new () => WasmSynthEngine;
	wasm_simd128_enabled(): boolean;
	wasm_threads_enabled(): boolean;
	vfs_mount_file(path: string, bytes: Uint8Array): void;
	vfs_unmount_file(path: string): boolean;
	vfs_list(prefix: string): string;
	configure_paths(settings_json: string): void;
	initThreadPool?: (num_threads: number) => Promise<unknown>;
}

type WorkerRequest =
	| {
			id: number;
			type: 'mountSharedResources';
			baseUrl: string;
			kind: 'flat-models' | 'dictionaries';
			files: { path: string; data: Uint8Array }[];
	  }
	| {
			id: number;
			type: 'loadVoice';
			baseUrl: string;
			format: 'nofs' | 'dnni' | 'vfs';
			name: string;
			nofsBytes?: Uint8Array;
			dnniFiles?: { name: string; data: Uint8Array }[];
			vfsFiles?: { path: string; data: Uint8Array }[];
	  }
	| {
			id: number;
			type: 'render';
			scoreJson?: string;
			optionsJson?: string;
			svpJson?: string;
	  };

const VFS_VOICE_ROOT = '/vfs/voice';
const VFS_FLAT_MODELS_ROOT = '/vfs/flat-models';
const VFS_DICTS_ROOT = '/vfs/dicts';

let wasmMod: RynthvWasmModule | null = null;
let engine: WasmSynthEngine | null = null;
let activeVariant: 'threads' | 'simd' = 'simd';
let activeThreads = 1;
let simd128Enabled = false;
let isStandardVoice = false;
let flatModelsMounted = false;
let dictsMounted = false;

function unmountPrefix(mod: RynthvWasmModule, prefix: string) {
	try {
		const listed = JSON.parse(mod.vfs_list(prefix)) as string[];
		for (const p of listed) mod.vfs_unmount_file(p);
	} catch {
		/* ignore if prefix empty */
	}
}

function applyConfiguredPaths(mod: RynthvWasmModule) {
	mod.configure_paths(
		JSON.stringify({
			databases: null,
			sv1_databases: null,
			selected_voice: null,
			r2_ai_flat_databases: VFS_VOICE_ROOT,
			r2_ai_flat_models: flatModelsMounted ? VFS_FLAT_MODELS_ROOT : null
		})
	);
}

async function ensureWasm(baseUrl: string) {
	if (wasmMod && engine) return;

	const cleanBase = baseUrl.replace(/\/+$/, '');
	const canUseThreads =
		typeof self !== 'undefined' &&
		Boolean((self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated) &&
		typeof SharedArrayBuffer !== 'undefined';

	const tryLoad = async (variant: 'threads' | 'simd') => {
		const jsUrl = `${cleanBase}/rynthv/${variant}/rynthv.js`;
		const wasmUrl = `${cleanBase}/rynthv/${variant}/rynthv_bg.wasm`;
		const mod = (await import(/* @vite-ignore */ jsUrl)) as RynthvWasmModule;
		await mod.default(wasmUrl);
		let threads = 1;
		if (variant === 'threads' && typeof mod.initThreadPool === 'function') {
			const cores = Math.min(Math.max(2, navigator.hardwareConcurrency || 2), 8);
			await mod.initThreadPool(cores);
			threads = cores;
		}
		wasmMod = mod;
		engine = new mod.WasmSynthEngine();
		activeVariant = variant;
		activeThreads = threads;
		simd128Enabled = Boolean(mod.wasm_simd128_enabled?.());
	};

	if (canUseThreads) {
		try {
			await tryLoad('threads');
			return;
		} catch (err) {
			console.warn('[rynthv-worker] Multi-threaded WASM failed, falling back to SIMD:', err);
		}
	}
	await tryLoad('simd');
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
	const msg = event.data;
	try {
		if (msg.type === 'mountSharedResources') {
			await ensureWasm(msg.baseUrl);
			if (!wasmMod || !engine) throw new Error('RynthV WASM engine failed to initialize.');

			const root = msg.kind === 'flat-models' ? VFS_FLAT_MODELS_ROOT : VFS_DICTS_ROOT;
			unmountPrefix(wasmMod, root);
			for (const f of msg.files) {
				const rel = f.path.replace(/\\/g, '/').replace(/^\/+/, '');
				wasmMod.vfs_mount_file(`${root}/${rel}`, f.data);
			}

			if (msg.kind === 'flat-models') {
				flatModelsMounted = msg.files.length > 0;
				applyConfiguredPaths(wasmMod);
			} else {
				dictsMounted = msg.files.length > 0;
				if (dictsMounted) {
					try {
						engine.load_dictionaries_from_vfs(VFS_DICTS_ROOT);
					} catch {
						/* voice may not be loaded yet; will retry on loadVoice */
					}
				}
			}

			self.postMessage({
				id: msg.id,
				ok: true,
				mountedCount: msg.files.length
			});
			return;
		}

		if (msg.type === 'loadVoice') {
			await ensureWasm(msg.baseUrl);
			if (!wasmMod || !engine) throw new Error('RynthV WASM engine failed to initialize.');

			let infoJson = '{}';
			if (msg.format === 'nofs' && msg.nofsBytes) {
				infoJson = engine.load_nofs_voice(msg.name, msg.nofsBytes);
			} else if (msg.format === 'dnni' && msg.dnniFiles?.length) {
				engine.begin_dnni_voice(msg.name);
				for (const f of msg.dnniFiles) {
					engine.push_dnni_file(f.name, f.data);
				}
				infoJson = engine.finish_dnni_voice();
			} else if (msg.format === 'vfs' && msg.vfsFiles?.length) {
				unmountPrefix(wasmMod, VFS_VOICE_ROOT);
				for (const f of msg.vfsFiles) {
					const rel = f.path.replace(/\\/g, '/').replace(/^\/+/, '');
					wasmMod.vfs_mount_file(`${VFS_VOICE_ROOT}/${rel}`, f.data);
				}
				applyConfiguredPaths(wasmMod);
				infoJson = engine.load_voice_from_vfs(VFS_VOICE_ROOT);
			} else {
				throw new Error('Unsupported RynthV voicebank payload.');
			}

			try {
				const parsed = JSON.parse(infoJson) as { is_standard?: boolean };
				isStandardVoice = Boolean(parsed.is_standard);
			} catch {
				isStandardVoice = false;
			}

			if (dictsMounted && !isStandardVoice) {
				try {
					engine.load_dictionaries_from_vfs(VFS_DICTS_ROOT);
				} catch (err) {
					console.warn('[rynthv-worker] Dictionary mount skipped:', err);
				}
			}

			self.postMessage({
				id: msg.id,
				ok: true,
				infoJson,
				variant: activeVariant,
				simd128: simd128Enabled,
				threads: activeThreads
			});
			return;
		}

		if (msg.type === 'render') {
			if (!engine) throw new Error('No RynthV voicebank is loaded.');
			const t0 = performance.now();
			const out = isStandardVoice
				? engine.synthesize_std_svp(msg.svpJson || '{}', 0)
				: engine.synthesize_explicit_score(msg.scoreJson || '{}', 0n, msg.optionsJson || '{}');
			try {
				const rawSamples = out.samples();
				const pcm = resampleAndAlignTo44100(rawSamples, out.sample_rate, out.start_seconds);
				const timingsJson = out.timings_json;
				const elapsedMs = performance.now() - t0;
				self.postMessage(
					{
						id: msg.id,
						ok: true,
						pcm,
						timingsJson,
						elapsedMs
					},
					[pcm.buffer] as unknown as WindowPostMessageOptions
				);
			} finally {
				out.free();
			}
		}
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		self.postMessage({ id: msg.id, ok: false, error: message });
	}
};
