import type { Voicebank } from '#lib/voicebank/types';
import { buildExplicitScoreFromRenderNotes } from './rynthv-phonemes';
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

export function createRynthvRenderer(): RendererBackend {
	const client = new RynthvWorkerClient();
	let activeRenderSeq = 0;

	return {
		id: 'rynthv',
		name: 'RynthV Neural (WASM)',
		description: 'Synthesizer V neural synthesis (.svpk / .nofs / .dnni) powered by RynthV WASM.',

		supports: (vb: Voicebank) => vb.kind === 'rynthv' && Boolean(vb.rynthv),

		async load(vb: Voicebank) {
			if (!vb.rynthv) throw new Error('Missing RynthV voicebank payload.');
			const baseHref =
				typeof document !== 'undefined' && document.baseURI
					? document.baseURI
					: typeof location !== 'undefined'
						? location.href
						: 'http://localhost/';
			const baseUrl = new URL('./', baseHref).href.replace(/\/+$/, '');
			const res = await client.call({
				type: 'loadVoice',
				baseUrl,
				format: vb.rynthv.format,
				name: vb.rynthv.nofsName || vb.name,
				nofsBytes: vb.rynthv.nofsBytes,
				dnniFiles: vb.rynthv.dnniFiles
			});

			let family = 'Neural';
			let defaultLang = 'mandarin';
			if (res.infoJson) {
				try {
					const parsed = JSON.parse(res.infoJson) as {
						family?: string;
						default_language?: string;
					};
					if (parsed.family) family = parsed.family;
					if (parsed.default_language) defaultLang = parsed.default_language;
				} catch {
					/* ignore malformed metadata */
				}
			}
			vb.rynthv.voiceFamily = family;
			vb.rynthv.defaultLanguage = defaultLang;

			rynthvState.runtime.loaded = true;
			rynthvState.runtime.variant = res.variant ?? 'simd';
			rynthvState.runtime.simd128 = Boolean(res.simd128);
			rynthvState.runtime.threads = res.threads ?? 1;
			rynthvState.applyVoiceDefaults(family, defaultLang);
		},

		render(notes: RenderNote[], _tempo: number, hooks?: RenderHooks): RenderJob {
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
				const score = buildExplicitScoreFromRenderNotes(notes, rynthvState.params.language);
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

				const res = await client.call({
					type: 'render',
					scoreJson: JSON.stringify(score),
					optionsJson: rynthvState.toOptionsJson()
				});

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
			client.dispose();
		}
	};
}
