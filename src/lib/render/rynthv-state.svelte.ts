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
	defaultLanguage: string;
	lastRenderMs: number | null;
	lastTimings: RynthvTimings | null;
}

const DEFAULT_PARAMS: RynthvParameters = {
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
	params = $state<RynthvParameters>({ ...DEFAULT_PARAMS });
	/** Bumped whenever any synthesis parameter changes so playback invalidates cached audio. */
	revision = $state(0);
	runtime = $state<RynthvRuntimeInfo>({
		loaded: false,
		variant: null,
		simd128: false,
		threads: 1,
		voiceFamily: '',
		defaultLanguage: 'mandarin',
		lastRenderMs: null,
		lastTimings: null
	});

	set<K extends keyof RynthvParameters>(key: K, value: RynthvParameters[K]) {
		if (this.params[key] === value) return;
		this.params[key] = value;
		this.revision++;
	}

	resetParameters() {
		this.params = {
			...DEFAULT_PARAMS,
			language: this.params.language
		};
		this.revision++;
	}

	applyVoiceDefaults(voiceFamily: string, defaultLanguage: string) {
		this.runtime.voiceFamily = voiceFamily;
		this.runtime.defaultLanguage = defaultLanguage;
		const normalized = defaultLanguage.toLowerCase();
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
