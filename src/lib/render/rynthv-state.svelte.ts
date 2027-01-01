import type { RynthvLanguage } from './rynthv-phonemes';

export interface RynthvParameters {
	language: RynthvLanguage;
	loudness: number;
	tension: number;
	breathiness: number;
	gender: number;
	tone_shift: number;
	consonant_strength: number;
	consonant_duration: number;
	unison_count: number;
	unison_spacing: number;
	vocalModes: Record<string, number>;
}

export interface RynthvTimings {
	total_ms?: number;
	timbre_ms?: number;
	pitch_ms?: number;
	vocoder_ms?: number;
	[key: string]: unknown;
}

export interface RynthvRuntimeInfo {
	loaded: boolean;
	variant: 'threads' | 'simd' | null;
	simd128: boolean;
	threads: number;
	voiceFamily: string;
	isStandard: boolean;
	defaultLanguage: string;
	supportedLanguages: string[];
	availableVocalModes: string[];
	flatModelFiles: number;
	dictionaryFiles: number;
	lastRenderMs: number | null;
	lastTimings: RynthvTimings | null;
}

const DEFAULT_PARAMS: Omit<RynthvParameters, 'vocalModes'> = {
	language: 'mandarin',
	loudness: 0,
	tension: 0,
	breathiness: 0,
	gender: 0,
	tone_shift: 0,
	consonant_strength: 0,
	consonant_duration: 0,
	unison_count: 1,
	unison_spacing: 0.35
};

class RynthvState {
	params = $state<RynthvParameters>({ ...DEFAULT_PARAMS, vocalModes: {} });
	/** Bumped whenever any synthesis parameter changes so playback invalidates cached audio. */
	revision = $state(0);
	runtime = $state<RynthvRuntimeInfo>({
		loaded: false,
		variant: null,
		simd128: false,
		threads: 1,
		voiceFamily: '',
		isStandard: false,
		defaultLanguage: 'mandarin',
		supportedLanguages: [],
		availableVocalModes: [],
		flatModelFiles: 0,
		dictionaryFiles: 0,
		lastRenderMs: null,
		lastTimings: null
	});

	set<K extends Exclude<keyof RynthvParameters, 'vocalModes'>>(key: K, value: RynthvParameters[K]) {
		if (this.params[key] === value) return;
		this.params[key] = value;
		this.revision++;
	}

	setVocalMode(mode: string, value: number) {
		const clamped = Math.max(0, Math.min(1.5, value));
		if (this.params.vocalModes[mode] === clamped) return;
		this.params.vocalModes = { ...this.params.vocalModes, [mode]: clamped };
		this.revision++;
	}

	resetParameters() {
		const resetModes: Record<string, number> = {};
		for (const m of this.runtime.availableVocalModes) resetModes[m] = 0;
		this.params = {
			...DEFAULT_PARAMS,
			language: this.params.language,
			vocalModes: resetModes
		};
		this.revision++;
	}

	applyVoiceMetadata(meta: {
		voiceFamily: string;
		isStandard: boolean;
		defaultLanguage: string;
		supportedLanguages: string[];
		vocalModes: string[];
	}) {
		this.runtime.voiceFamily = meta.voiceFamily;
		this.runtime.isStandard = meta.isStandard;
		this.runtime.defaultLanguage = meta.defaultLanguage;
		this.runtime.supportedLanguages = meta.supportedLanguages;
		this.runtime.availableVocalModes = meta.vocalModes;

		const nextModes: Record<string, number> = {};
		for (const m of meta.vocalModes) nextModes[m] = 0;
		this.params.vocalModes = nextModes;

		const normalized = meta.defaultLanguage.toLowerCase();
		if (
			normalized === 'mandarin' ||
			normalized === 'japanese' ||
			normalized === 'english' ||
			normalized === 'cantonese' ||
			normalized === 'spanish'
		) {
			if (this.params.language !== normalized) {
				this.params.language = normalized;
				this.revision++;
			}
		}
	}

	toOptionsJson(): string {
		return JSON.stringify({
			loudness: this.params.loudness,
			tension: this.params.tension,
			breathiness: this.params.breathiness,
			gender: this.params.gender,
			tone_shift: this.params.tone_shift,
			consonant_strength: this.params.consonant_strength,
			consonant_duration: this.params.consonant_duration,
			unison_count: this.params.unison_count,
			unison_spacing: this.params.unison_spacing
		});
	}
}

export const rynthvState = new RynthvState();
