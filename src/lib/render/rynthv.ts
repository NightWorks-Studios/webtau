import { stripCommonRoot } from '#lib/voicebank/svpk';
import type { Voicebank } from '#lib/voicebank/types';
import { buildExplicitScoreFromRenderNotes, buildSvpJsonFromRenderNotes } from './rynthv-phonemes';
import { rynthvState } from './rynthv-state.svelte';
import type { RendererBackend, RenderHooks, RenderJob, RenderNote, RenderOutcome } from './types';

interface WorkerResponse {
	id: number;
	ok: boolean;
	error?: string;
	infoJson?: string;
	variant?: 'threads' | 'simd';
	simd128?: boolean;
	threads?: number;
	mountedCount?: number;
	pcm?: Float32Array;
	timingsJson?: string;
	elapsedMs?: number;
}

class RynthvWorkerClient {
	private worker: Worker | null = null;
	private nextId = 1;
	private pending = new Map<
		number,
		{ resolve: (res: WorkerResponse) => void; reject: (err: Error) => void }
	>();

	private ensureWorker(): Worker {
		if (!this.worker) {
			this.worker = new Worker(new URL('./rynthv.worker.ts', import.meta.url), { type: 'module' });
			this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
				const res = event.data;
				const slot = this.pending.get(res.id);
				if (!slot) return;
				this.pending.delete(res.id);
				if (res.ok) slot.resolve(res);
				else slot.reject(new Error(res.error || 'RynthV synthesis error.'));
			};
			this.worker.onerror = (err) => {
				const error = new Error(err.message || 'RynthV worker crashed.');
				for (const slot of this.pending.values()) slot.reject(error);
				this.pending.clear();
				this.worker?.terminate();
				this.worker = null;
			};
		}
		return this.worker;
	}

	call(payload: Record<string, unknown>): Promise<WorkerResponse> {
		const id = this.nextId++;
		const worker = this.ensureWorker();
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			worker.postMessage({ ...payload, id });
		});
	}

	dispose() {
		this.worker?.terminate();
		this.worker = null;
		this.pending.clear();
	}
}

function resolveAppBaseUrl(): string {
	const baseHref =
		typeof document !== 'undefined' && document.baseURI
			? document.baseURI
			: typeof location !== 'undefined'
				? location.href
				: 'http://localhost/';
	return new URL('./', baseHref).href.replace(/\/+$/, '');
}

const sharedClient = new RynthvWorkerClient();

/**
 * Mounts shared SV Flat model files or Synthesizer V pronunciation dictionaries into the WASM VFS.
 */
export async function mountRynthvSharedResources(
	kind: 'flat-models' | 'dictionaries',
	files: File[]
): Promise<number> {
	const rawPaths = files.map((f) => f.webkitRelativePath || f.name);
	const stripped = stripCommonRoot(rawPaths);
	const payload = await Promise.all(
		files.map(async (f, i) => ({
			path: stripped[i] || f.name,
			data: new Uint8Array(await f.arrayBuffer())
		}))
	);
	const res = await sharedClient.call({
		type: 'mountSharedResources',
		baseUrl: resolveAppBaseUrl(),
		kind,
		files: payload
	});
	const count = res.mountedCount ?? payload.length;
	if (kind === 'flat-models') rynthvState.runtime.flatModelFiles = count;
	else rynthvState.runtime.dictionaryFiles = count;
	return count;
}

export function createRynthvRenderer(): RendererBackend {
	let activeRenderSeq = 0;

	return {
		id: 'rynthv',
		name: 'RynthV (WASM)',
		description:
			'Synthesizer V synthesis (SV1 AI, SV2 AI/AI2, R1/R2 STD, SV Flat) powered by RynthV WASM.',

		supports: (vb: Voicebank) => vb.kind === 'rynthv' && Boolean(vb.rynthv),

		async load(vb: Voicebank) {
			if (!vb.rynthv) throw new Error('Missing RynthV voicebank payload.');
			const res = await sharedClient.call({
				type: 'loadVoice',
				baseUrl: resolveAppBaseUrl(),
				format: vb.rynthv.format,
				name: vb.rynthv.nofsName || vb.name,
				nofsBytes: vb.rynthv.nofsBytes,
				dnniFiles: vb.rynthv.dnniFiles,
				vfsFiles: vb.rynthv.vfsFiles
			});

			let family = 'Neural';
			let isStandard = false;
			let defaultLang = 'mandarin';
			let supportedLanguages: string[] = [];
			let vocalModes: string[] = [];
			if (res.infoJson) {
				try {
					const parsed = JSON.parse(res.infoJson) as {
						family?: string;
						is_standard?: boolean;
						default_language?: string;
						supported_languages?: string[];
						vocal_modes?: string[];
					};
					if (parsed.family) family = parsed.family;
					isStandard = Boolean(parsed.is_standard);
					if (parsed.default_language) defaultLang = parsed.default_language;
					if (Array.isArray(parsed.supported_languages)) {
						supportedLanguages = parsed.supported_languages;
					}
					if (Array.isArray(parsed.vocal_modes)) vocalModes = parsed.vocal_modes;
				} catch {
					/* ignore malformed metadata */
				}
			}

			vb.rynthv.voiceFamily = isStandard ? `${family || 'STD'} (Standard)` : family;
			vb.rynthv.isStandard = isStandard;
			vb.rynthv.defaultLanguage = defaultLang;
			vb.rynthv.supportedLanguages = supportedLanguages;
			vb.rynthv.vocalModes = vocalModes;

			rynthvState.runtime.loaded = true;
			rynthvState.runtime.variant = res.variant ?? 'simd';
			rynthvState.runtime.simd128 = Boolean(res.simd128);
			rynthvState.runtime.threads = res.threads ?? 1;
			rynthvState.applyVoiceMetadata({
				voiceFamily: vb.rynthv.voiceFamily,
				isStandard,
				defaultLanguage: defaultLang,
				supportedLanguages,
				vocalModes
			});
		},

		render(notes: RenderNote[], tempo: number, hooks?: RenderHooks): RenderJob {
			const seq = ++activeRenderSeq;
			let cancelled = false;

			const promise = (async (): Promise<RenderOutcome | null> => {
				if (!notes.length) {
					return {
						pcm: new Float32Array(0),
						report: {
							total: notes.length,
							rendered: 0,
							cached: 0,
							skipped_rests: notes.length,
							missing_alias: [],
							missing_features: [],
							errors: [],
							spans: []
						}
					};
				}

				hooks?.onSynthesize?.(0, notes.length);

				let res: WorkerResponse;
				if (rynthvState.runtime.isStandard) {
					const svpJson = buildSvpJsonFromRenderNotes(notes, tempo, rynthvState.params.language);
					res = await sharedClient.call({ type: 'render', svpJson });
				} else {
					const score = buildExplicitScoreFromRenderNotes(
						notes,
						rynthvState.params.language,
						rynthvState.params.vocalModes
					);
					if (!score.notes.length) {
						return {
							pcm: new Float32Array(0),
							report: {
								total: notes.length,
								rendered: 0,
								cached: 0,
								skipped_rests: notes.length,
								missing_alias: [],
								missing_features: [],
								errors: [],
								spans: []
							}
						};
					}
					res = await sharedClient.call({
						type: 'render',
						scoreJson: JSON.stringify(score),
						optionsJson: rynthvState.toOptionsJson()
					});
				}

				if (cancelled || seq !== activeRenderSeq) return null;

				hooks?.onSynthesize?.(notes.length, notes.length);
				rynthvState.runtime.lastRenderMs = res.elapsedMs ?? null;
				if (res.timingsJson) {
					try {
						rynthvState.runtime.lastTimings = JSON.parse(res.timingsJson);
					} catch {
						rynthvState.runtime.lastTimings = null;
					}
				}

				return {
					pcm: res.pcm ?? new Float32Array(0),
					report: {
						total: notes.length,
						rendered: notes.length,
						cached: 0,
						skipped_rests: 0,
						missing_alias: [],
						missing_features: [],
						errors: [],
						spans: notes.map((n, index) => ({
							index,
							start: n.start_time,
							end: n.start_time + n.duration,
							fade_in: 0,
							fade_out: 0
						}))
					}
				};
			})();

			return {
				promise,
				cancel() {
					cancelled = true;
				}
			};
		},

		dispose() {
			sharedClient.dispose();
		}
	};
}
