/* tslint:disable */
/* eslint-disable */

export class WasmRenderOutput {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    samples(): Float32Array;
    readonly channels: number;
    readonly duration_seconds: number;
    readonly frames: number;
    readonly sample_rate: number;
    readonly start_seconds: number;
    readonly timings_json: string;
    readonly visuals_json: string;
}

export class WasmSynthEngine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Begin staging a multi-file SV2 (.dnni) voicebank directly from memory.
     */
    begin_dnni_voice(database_id: string): void;
    finish_dnni_voice(): string;
    /**
     * Load pronunciation dictionaries from a VFS directory for the active voicebank.
     */
    load_dictionaries_from_vfs(dict_dir: string): void;
    /**
     * Direct shortcut to load an SV1 AI (.nofs) voicebank from browser Uint8Array without mounting to VFS.
     */
    load_nofs_voice(name: string, bytes: Uint8Array): string;
    /**
     * Universal voice loader from VFS: automatically supports R1 STD, R2 STD, SV1 AI, SV Flat, Materialized Flat, and SV2 AI/AI2.
     */
    load_voice_from_vfs(path: string): string;
    constructor();
    push_dnni_file(name: string, bytes: Uint8Array): void;
    /**
     * Convert a lyric string to phonemes using the loaded pronunciation dictionaries.
     */
    resolve_lyric(language_id: string, lyric: string): string;
    /**
     * Synthesize a neural phrase (SV1 AI / SV Flat / SV2 AI & AI2) from ExplicitScore JSON
     * with optional VoiceParameters & Unison JSON overrides.
     */
    synthesize_explicit_score(score_json: string, duration_identity?: bigint | null, options_json?: string | null): WasmRenderOutput;
    /**
     * Synthesize an R1 STD or R2 STD track from a Synthesizer V Project JSON (`.svp`) and track index.
     */
    synthesize_std_svp(svp_json: string, track_index: number): WasmRenderOutput;
    unload_voice(): void;
    voice_info_json(): string;
}

/**
 * Configure virtual paths for shared resources (dictionaries, Flat models/databases, std-resources).
 * Accepts partial JSON matching `SynthesisSettings`.
 */
export function configure_paths(settings_json: string): void;

/**
 * Encode f32 PCM samples into a 16-bit PCM WAV byte buffer for direct browser download/playback.
 */
export function encode_wav_i16(samples: Float32Array, sample_rate: number, channels: number): Uint8Array;

export function initThreadPool(num_threads: number): Promise<any>;

/**
 * Render an Instrument X preview from an Entry JSON + array of note JSON objects.
 */
export function preview_instrument(entry_json: string, notes_json: string, accept_any_v4_signature: boolean): WasmRenderOutput;

/**
 * Smoke-test that the statically linked R1 LLSM2 C engine is callable in WASM.
 */
export function r1_llsm2_ready(): boolean;

export function rynthv_wasm_version(): string;

/**
 * Scan a VFS directory for Instrument X (.dnni v4) entries and return Catalog JSON.
 */
export function scan_instruments_from_vfs(root: string, accept_any_v4_signature: boolean): string;

export function vfs_clear(): void;

export function vfs_list(prefix: string): string;

/**
 * Mount a file into the in-memory Virtual File System (used by R1 STD, R2 STD, SV Flat, SV1, SV2, Instrument X, and dictionaries).
 */
export function vfs_mount_file(path: string, bytes: Uint8Array): void;

export function vfs_total_bytes(): number;

export function vfs_unmount_file(path: string): boolean;

export function wasm_simd128_enabled(): boolean;

export function wasm_threads_enabled(): boolean;

export class wbg_rayon_PoolBuilder {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    build(): void;
    numThreads(): number;
    receiver(): number;
}

export function wbg_rayon_start_worker(receiver: number): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly expf: (a: number) => number;
    readonly logf: (a: number) => number;
    readonly cosf: (a: number) => number;
    readonly sinf: (a: number) => number;
    readonly log2f: (a: number) => number;
    readonly log10f: (a: number) => number;
    readonly log: (a: number) => number;
    readonly sin: (a: number) => number;
    readonly cos: (a: number) => number;
    readonly exp2f: (a: number) => number;
    readonly fmaxf: (a: number, b: number) => number;
    readonly exp2: (a: number) => number;
    readonly round: (a: number) => number;
    readonly powf: (a: number, b: number) => number;
    readonly exp: (a: number) => number;
    readonly log2: (a: number) => number;
    readonly pow: (a: number, b: number) => number;
    readonly log10: (a: number) => number;
    readonly roundf: (a: number) => number;
    readonly fmod: (a: number, b: number) => number;
    readonly __wbg_wasmrenderoutput_free: (a: number, b: number) => void;
    readonly __wbg_wasmsynthengine_free: (a: number, b: number) => void;
    readonly acos: (a: number) => number;
    readonly acosf: (a: number) => number;
    readonly asin: (a: number) => number;
    readonly asinf: (a: number) => number;
    readonly asinh: (a: number) => number;
    readonly asinhf: (a: number) => number;
    readonly atan: (a: number) => number;
    readonly atan2: (a: number, b: number) => number;
    readonly atan2f: (a: number, b: number) => number;
    readonly atanf: (a: number) => number;
    readonly calloc: (a: number, b: number) => number;
    readonly __wbg_wbg_rayon_poolbuilder_free: (a: number, b: number) => void;
    readonly cosh: (a: number) => number;
    readonly coshf: (a: number) => number;
    readonly configure_paths: (a: number, b: number) => [number, number];
    readonly fminf: (a: number, b: number) => number;
    readonly fmodf: (a: number, b: number) => number;
    readonly fprintf: (a: number, b: number, c: number) => number;
    readonly free: (a: number) => void;
    readonly malloc: (a: number) => number;
    readonly encode_wav_i16: (a: number, b: number, c: number, d: number) => any;
    readonly qsort: (a: number, b: number, c: number, d: number) => void;
    readonly initThreadPool: (a: number) => any;
    readonly rand: () => number;
    readonly realloc: (a: number, b: number) => number;
    readonly preview_instrument: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly r1_llsm2_ready: () => number;
    readonly sinh: (a: number) => number;
    readonly sinhf: (a: number) => number;
    readonly sqrt: (a: number) => number;
    readonly sqrtf: (a: number) => number;
    readonly srand: (a: number) => void;
    readonly strcmp: (a: number, b: number) => number;
    readonly tan: (a: number) => number;
    readonly tanf: (a: number) => number;
    readonly tanh: (a: number) => number;
    readonly tanhf: (a: number) => number;
    readonly rynthv_wasm_version: () => [number, number];
    readonly scan_instruments_from_vfs: (a: number, b: number, c: number) => [number, number, number, number];
    readonly vfs_clear: () => void;
    readonly vfs_list: (a: number, b: number) => [number, number];
    readonly vfs_mount_file: (a: number, b: number, c: number, d: number) => void;
    readonly vfs_total_bytes: () => number;
    readonly vfs_unmount_file: (a: number, b: number) => number;
    readonly wasm_simd128_enabled: () => number;
    readonly wasm_threads_enabled: () => number;
    readonly wasmrenderoutput_channels: (a: number) => number;
    readonly wasmrenderoutput_duration_seconds: (a: number) => number;
    readonly wasmrenderoutput_frames: (a: number) => number;
    readonly wasmrenderoutput_sample_rate: (a: number) => number;
    readonly wasmrenderoutput_samples: (a: number) => any;
    readonly wasmrenderoutput_start_seconds: (a: number) => number;
    readonly wasmrenderoutput_timings_json: (a: number) => [number, number];
    readonly wasmrenderoutput_visuals_json: (a: number) => [number, number];
    readonly wasmsynthengine_begin_dnni_voice: (a: number, b: number, c: number) => void;
    readonly wasmsynthengine_finish_dnni_voice: (a: number) => [number, number, number, number];
    readonly wasmsynthengine_load_dictionaries_from_vfs: (a: number, b: number, c: number) => [number, number];
    readonly wasmsynthengine_load_nofs_voice: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly wasmsynthengine_load_voice_from_vfs: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmsynthengine_new: () => number;
    readonly wasmsynthengine_push_dnni_file: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmsynthengine_resolve_lyric: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly wasmsynthengine_synthesize_explicit_score: (a: number, b: number, c: number, d: number, e: bigint, f: number, g: number) => [number, number, number];
    readonly wasmsynthengine_synthesize_std_svp: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly wasmsynthengine_unload_voice: (a: number) => void;
    readonly wasmsynthengine_voice_info_json: (a: number) => [number, number, number, number];
    readonly wbg_rayon_poolbuilder_build: (a: number) => void;
    readonly wbg_rayon_poolbuilder_numThreads: (a: number) => number;
    readonly wbg_rayon_poolbuilder_receiver: (a: number) => number;
    readonly wbg_rayon_start_worker: (a: number) => void;
    readonly memory: WebAssembly.Memory;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_thread_destroy: (a?: number, b?: number, c?: number) => void;
    readonly __wbindgen_start: (a: number) => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput, memory?: WebAssembly.Memory, thread_stack_size?: number }} module - Passing `SyncInitInput` directly is deprecated.
 * @param {WebAssembly.Memory} memory - Deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput, memory?: WebAssembly.Memory, thread_stack_size?: number } | SyncInitInput, memory?: WebAssembly.Memory): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput>, memory?: WebAssembly.Memory, thread_stack_size?: number }} module_or_path - Passing `InitInput` directly is deprecated.
 * @param {WebAssembly.Memory} memory - Deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput>, memory?: WebAssembly.Memory, thread_stack_size?: number } | InitInput | Promise<InitInput>, memory?: WebAssembly.Memory): Promise<InitOutput>;
