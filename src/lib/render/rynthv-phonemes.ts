import { BLICKS_PER_BEAT } from '#lib/io/svp';
import type { RenderNote } from './types';

export type RynthvLanguage = 'mandarin' | 'japanese' | 'english' | 'cantonese' | 'spanish';

const MANDARIN_CHAR_TO_PHONES: Record<string, string[]> = {
	你: ['n', 'i'],
	好: ['x', 'AU'],
	洛: ['l', 'uo'],
	天: ['th', 'j', 'a', 'n'],
	依: ['i'],
	一: ['i'],
	闪: ['s`', 'a', 'n'],
	亮: ['l', 'j', 'A', 'N'],
	晶: ['ts\\', 'i', 'N'],
	满: ['m', 'a', 'n'],
	都: ['t', 'oU'],
	是: ['s`', 'i`'],
	小: ['s\\', 'j', 'AU'],
	星: ['s\\', 'i', 'N'],
	我: ['w', 'o'],
	爱: ['aI'],
	唱: ['ts`h', 'A', 'N'],
	歌: ['k', '7'],
	风: ['f', '@', 'N'],
	花: ['x', 'w', 'a'],
	雪: ['s\\', 'y', 'e'],
	月: ['y', 'e'],
	心: ['s\\', 'i', 'n'],
	梦: ['m', '@', 'N'],
	光: ['k', 'w', 'A', 'N'],
	海: ['x', 'aI'],
	蓝: ['l', 'a', 'n'],
	白: ['p', 'aI'],
	云: ['y', 'n'],
	啦: ['l', 'a'],
	啊: ['a'],
	哦: ['o'],
	唔: ['u'],
	呢: ['n', '7'],
	吗: ['m', 'a'],
	的: ['t', '7'],
	了: ['l', '7'],
	在: ['ts', 'aI'],
	来: ['l', 'aI'],
	去: ['ts\\h', 'y'],
	看: ['kh', 'a', 'n'],
	听: ['th', 'i', 'N'],
	说: ['s`', 'uo'],
	想: ['s\\', 'j', 'A', 'N'],
	要: ['j', 'AU'],
	到: ['t', 'AU'],
	远: ['y', 'a', 'n'],
	方: ['f', 'A', 'N'],
	世: ['s`', 'i`'],
	界: ['ts\\', 'j', 'e'],
	声: ['s`', '@', 'N'],
	音: ['i', 'n']
};

const PINYIN_TO_PHONES: Record<string, string[]> = {
	a: ['a'],
	o: ['o'],
	e: ['7'],
	i: ['i'],
	u: ['u'],
	v: ['y'],
	ai: ['aI'],
	ei: ['eI'],
	ao: ['AU'],
	ou: ['oU'],
	an: ['a', 'n'],
	en: ['@', 'n'],
	ang: ['A', 'N'],
	eng: ['@', 'N'],
	la: ['l', 'a'],
	le: ['l', '7'],
	li: ['l', 'i'],
	lu: ['l', 'u'],
	luo: ['l', 'uo'],
	lai: ['l', 'aI'],
	lan: ['l', 'a', 'n'],
	liang: ['l', 'j', 'A', 'N'],
	ma: ['m', 'a'],
	me: ['m', '7'],
	mi: ['m', 'i'],
	mu: ['m', 'u'],
	man: ['m', 'a', 'n'],
	meng: ['m', '@', 'N'],
	na: ['n', 'a'],
	ne: ['n', '7'],
	ni: ['n', 'i'],
	nu: ['n', 'u'],
	nan: ['n', 'a', 'n'],
	ba: ['p', 'a'],
	bi: ['p', 'i'],
	bu: ['p', 'u'],
	bai: ['p', 'aI'],
	pa: ['ph', 'a'],
	pi: ['ph', 'i'],
	pu: ['ph', 'u'],
	da: ['t', 'a'],
	de: ['t', '7'],
	di: ['t', 'i'],
	du: ['t', 'u'],
	dao: ['t', 'AU'],
	dou: ['t', 'oU'],
	ta: ['th', 'a'],
	ti: ['th', 'i'],
	tu: ['th', 'u'],
	tian: ['th', 'j', 'a', 'n'],
	ting: ['th', 'i', 'N'],
	ga: ['k', 'a'],
	ge: ['k', '7'],
	gu: ['k', 'u'],
	guang: ['k', 'w', 'A', 'N'],
	ka: ['kh', 'a'],
	ke: ['kh', '7'],
	ku: ['kh', 'u'],
	kan: ['kh', 'a', 'n'],
	ha: ['x', 'a'],
	he: ['x', '7'],
	hu: ['x', 'u'],
	hao: ['x', 'AU'],
	hai: ['x', 'aI'],
	hua: ['x', 'w', 'a'],
	fa: ['f', 'a'],
	fu: ['f', 'u'],
	fang: ['f', 'A', 'N'],
	feng: ['f', '@', 'N'],
	wo: ['w', 'o'],
	wa: ['w', 'a'],
	wei: ['w', 'eI'],
	wan: ['w', 'a', 'n'],
	ya: ['j', 'a'],
	ye: ['j', 'e'],
	yi: ['i'],
	yao: ['j', 'AU'],
	you: ['j', 'oU'],
	yin: ['i', 'n'],
	yue: ['y', 'e'],
	yun: ['y', 'n'],
	yuan: ['y', 'a', 'n'],
	xi: ['s\\', 'i'],
	xiao: ['s\\', 'j', 'AU'],
	xin: ['s\\', 'i', 'n'],
	xing: ['s\\', 'i', 'N'],
	xue: ['s\\', 'y', 'e'],
	xiang: ['s\\', 'j', 'A', 'N'],
	ji: ['ts\\', 'i'],
	jing: ['ts\\', 'i', 'N'],
	jie: ['ts\\', 'j', 'e'],
	qi: ['ts\\h', 'i'],
	qu: ['ts\\h', 'y'],
	sa: ['s', 'a'],
	si: ['s', 'i\\'],
	su: ['s', 'u'],
	sha: ['s`', 'a'],
	shan: ['s`', 'a', 'n'],
	shi: ['s`', 'i`'],
	shuo: ['s`', 'uo'],
	sheng: ['s`', '@', 'N'],
	za: ['ts', 'a'],
	zai: ['ts', 'aI'],
	cha: ['ts`h', 'a'],
	chang: ['ts`h', 'A', 'N']
};

const JAPANESE_TO_PHONES: Record<string, string[]> = {
	a: ['a'],
	i: ['i'],
	u: ['M'],
	e: ['e'],
	o: ['o'],
	ka: ['k', 'a'],
	ki: ['k', 'i'],
	ku: ['k', 'M'],
	ke: ['k', 'e'],
	ko: ['k', 'o'],
	sa: ['s', 'a'],
	shi: ['sh', 'i'],
	su: ['s', 'M'],
	se: ['s', 'e'],
	so: ['s', 'o'],
	ta: ['t', 'a'],
	chi: ['ch', 'i'],
	tsu: ['ts', 'M'],
	te: ['t', 'e'],
	to: ['t', 'o'],
	na: ['n', 'a'],
	ni: ['n', 'i'],
	nu: ['n', 'M'],
	ne: ['n', 'e'],
	no: ['n', 'o'],
	ha: ['h', 'a'],
	hi: ['h', 'i'],
	fu: ['f', 'M'],
	he: ['h', 'e'],
	ho: ['h', 'o'],
	ma: ['m', 'a'],
	mi: ['m', 'i'],
	mu: ['m', 'M'],
	me: ['m', 'e'],
	mo: ['m', 'o'],
	ya: ['y', 'a'],
	yu: ['y', 'M'],
	yo: ['y', 'o'],
	ra: ['r', 'a'],
	ri: ['r', 'i'],
	ru: ['r', 'M'],
	re: ['r', 'e'],
	ro: ['r', 'o'],
	la: ['r', 'a'],
	wa: ['w', 'a'],
	n: ['N'],
	あ: ['a'],
	い: ['i'],
	う: ['M'],
	え: ['e'],
	お: ['o'],
	か: ['k', 'a'],
	き: ['k', 'i'],
	く: ['k', 'M'],
	け: ['k', 'e'],
	こ: ['k', 'o'],
	さ: ['s', 'a'],
	し: ['sh', 'i'],
	す: ['s', 'M'],
	せ: ['s', 'e'],
	そ: ['s', 'o'],
	た: ['t', 'a'],
	ち: ['ch', 'i'],
	つ: ['ts', 'M'],
	て: ['t', 'e'],
	と: ['t', 'o'],
	な: ['n', 'a'],
	に: ['n', 'i'],
	ぬ: ['n', 'M'],
	ね: ['n', 'e'],
	の: ['n', 'o'],
	は: ['h', 'a'],
	ひ: ['h', 'i'],
	ふ: ['f', 'M'],
	へ: ['h', 'e'],
	ほ: ['h', 'o'],
	ま: ['m', 'a'],
	み: ['m', 'i'],
	む: ['m', 'M'],
	め: ['m', 'e'],
	も: ['m', 'o'],
	や: ['y', 'a'],
	ゆ: ['y', 'M'],
	よ: ['y', 'o'],
	ら: ['r', 'a'],
	り: ['r', 'i'],
	る: ['r', 'M'],
	れ: ['r', 'e'],
	ろ: ['r', 'o'],
	わ: ['w', 'a'],
	を: ['o'],
	ん: ['N']
};

export interface ResolvedPhones {
	tokens: string[];
	xsampa: boolean;
}

/**
 * Resolves a note lyric into RynthV phone tokens.
 * Prefixing with `/` or `.` passes explicit space-separated phones directly (e.g. `/n i` or `.s` a n`).
 */
export function resolvePhonesForLyric(
	lyric: string,
	language: RynthvLanguage = 'mandarin'
): ResolvedPhones {
	const trimmed = (lyric || '').trim();
	if (!trimmed) return { tokens: language === 'japanese' ? ['r', 'a'] : ['l', 'a'], xsampa: false };

	if (trimmed.startsWith('/') || trimmed.startsWith('.')) {
		const raw = trimmed.slice(1).trim().split(/\s+/).filter(Boolean);
		if (raw.length) return { tokens: raw, xsampa: trimmed.startsWith('.') };
	}

	if (language === 'mandarin') {
		if (MANDARIN_CHAR_TO_PHONES[trimmed]) {
			return { tokens: [...MANDARIN_CHAR_TO_PHONES[trimmed]], xsampa: false };
		}
		const lower = trimmed.toLowerCase();
		if (PINYIN_TO_PHONES[lower]) {
			return { tokens: [...PINYIN_TO_PHONES[lower]], xsampa: false };
		}
		return { tokens: ['l', 'a'], xsampa: false };
	}

	if (language === 'japanese') {
		if (JAPANESE_TO_PHONES[trimmed]) {
			return { tokens: [...JAPANESE_TO_PHONES[trimmed]], xsampa: false };
		}
		const lower = trimmed.toLowerCase();
		if (JAPANESE_TO_PHONES[lower]) {
			return { tokens: [...JAPANESE_TO_PHONES[lower]], xsampa: false };
		}
		return { tokens: ['r', 'a'], xsampa: false };
	}

	return { tokens: ['a'], xsampa: false };
}

export interface ExplicitScoreNote {
	leading_gap_seconds: number;
	source_note_id?: number;
	duration_seconds: number;
	pitch: number;
	phones: { language: string; token: string; xsampa: boolean; separator: boolean }[];
	kind?: number;
}

export interface ExplicitScore {
	start_seconds: number;
	visible_begin_seconds: number;
	notes: ExplicitScoreNote[];
	vocal_modes?: Record<string, number>;
}

/**
 * Converts WebTAU `RenderNote[]` (times in milliseconds) into RynthV `ExplicitScore` JSON.
 */
export function buildExplicitScoreFromRenderNotes(
	notes: readonly RenderNote[],
	language: RynthvLanguage = 'mandarin',
	vocalModes?: Record<string, number>
): ExplicitScore {
	const sorted = notes
		.map((n, index) => ({ n, index }))
		.filter(({ n }) => {
			const l = n.alias.trim().toLowerCase();
			return l !== 'r' && l !== 'br' && l !== '-';
		})
		.sort((a, b) => a.n.start_time - b.n.start_time || a.n.pitch - b.n.pitch);

	if (!sorted.length) {
		return { start_seconds: 0, visible_begin_seconds: 0, notes: [] };
	}

	const startSec = Math.max(0, sorted[0].n.start_time / 1000);
	const scoreNotes: ExplicitScoreNote[] = [];
	let cursorSec = startSec;

	for (const { n, index } of sorted) {
		const noteStart = Math.max(cursorSec, n.start_time / 1000);
		const gap = noteStart - cursorSec;
		if (gap > 0.04) {
			scoreNotes.push({
				leading_gap_seconds: 0,
				duration_seconds: gap,
				pitch: n.pitch,
				phones: [{ language, token: 'sil', separator: true, xsampa: false }],
				kind: 2
			});
			cursorSec += gap;
		}

		const { tokens, xsampa } = resolvePhonesForLyric(n.alias, language);
		const durSec = Math.max(0.06, n.duration / 1000);
		scoreNotes.push({
			leading_gap_seconds: 0,
			source_note_id: index + 1,
			duration_seconds: durSec,
			pitch: n.pitch,
			phones: tokens.map((token) => ({
				language,
				token,
				xsampa,
				separator: false
			}))
		});
		cursorSec += durSec;
	}

	const score: ExplicitScore = {
		start_seconds: startSec,
		visible_begin_seconds: startSec,
		notes: scoreNotes
	};

	if (vocalModes) {
		const active: Record<string, number> = {};
		for (const [k, v] of Object.entries(vocalModes)) {
			if (Number.isFinite(v) && Math.abs(v) > 1e-4) active[k] = v;
		}
		if (Object.keys(active).length > 0) score.vocal_modes = active;
	}

	return score;
}

/**
 * Converts WebTAU `RenderNote[]` into a Synthesizer V `.svp` JSON project string
 * for R1 STD / R2 STD rendering via `engine.synthesize_std_svp(svpJson, 0)`.
 */
export function buildSvpJsonFromRenderNotes(
	notes: readonly RenderNote[],
	tempo = 120,
	language: RynthvLanguage = 'mandarin'
): string {
	const bpm = Math.max(20, Number.isFinite(tempo) ? tempo : 120);
	const msToBlicks = (ms: number) =>
		Math.max(0, Math.round((ms / 1000) * (bpm / 60) * BLICKS_PER_BEAT));

	const svpNotes = notes
		.filter((n) => {
			const l = n.alias.trim().toLowerCase();
			return l !== 'r' && l !== 'br' && l !== '-';
		})
		.sort((a, b) => a.start_time - b.start_time || a.pitch - b.pitch)
		.map((n) => {
			const { tokens } = resolvePhonesForLyric(n.alias, language);
			const rawLyric = n.alias.trim();
			const lyrics =
				rawLyric.startsWith('/') || rawLyric.startsWith('.') ? tokens.join('') : rawLyric || 'la';
			return {
				onset: msToBlicks(n.start_time),
				duration: Math.max(msToBlicks(60), msToBlicks(n.duration)),
				pitch: Math.round(n.pitch),
				lyrics,
				phonemes: tokens.join(' '),
				attributes: {
					languageOverride: language
				}
			};
		});

	return JSON.stringify({
		version: 117,
		time: {
			meter: [{ index: 0, numerator: 4, denominator: 4 }],
			tempo: [{ position: 0, bpm }]
		},
		library: [],
		tracks: [
			{
				name: 'Track 1',
				dispColor: 'ff7db235',
				dispOrder: 0,
				renderEnabled: true,
				mixer: { gainDecibel: 0, pan: 0, mute: false, solo: false, display: true },
				mainGroup: {
					name: 'main',
					uuid: '00000000-0000-0000-0000-000000000001',
					parameters: {
						pitchDelta: { mode: 'cubic', points: [] },
						vibratoEnv: { mode: 'cubic', points: [] },
						loudness: { mode: 'cubic', points: [] },
						tension: { mode: 'cubic', points: [] },
						breathiness: { mode: 'cubic', points: [] },
						voicing: { mode: 'cubic', points: [] },
						gender: { mode: 'cubic', points: [] }
					},
					notes: svpNotes
				},
				mainRef: {
					groupID: '00000000-0000-0000-0000-000000000001',
					blickOffset: 0,
					pitchOffset: 0,
					isInstrumental: false,
					database: { name: '', language, phoneset: '' },
					dictionary: '',
					voice: {}
				},
				groups: []
			}
		]
	});
}

export const WEBTAU_SAMPLE_RATE = 44100;

/**
 * Resamples RynthV mono PCM (typically 48 kHz) to WebTAU's 44.1 kHz contract and
 * aligns `startSeconds` onto a `t = 0`-based buffer.
 */
export function resampleAndAlignTo44100(
	samples: Float32Array,
	sourceRate: number,
	startSeconds: number
): Float32Array<ArrayBuffer> {
	if (!samples.length || sourceRate <= 0) return new Float32Array(new ArrayBuffer(0));
	const targetRate = WEBTAU_SAMPLE_RATE;
	const offsetSamples = Math.max(0, Math.round(startSeconds * targetRate));
	const resampledLen =
		sourceRate === targetRate
			? samples.length
			: Math.max(1, Math.round((samples.length * targetRate) / sourceRate));
	const out = new Float32Array(new ArrayBuffer((offsetSamples + resampledLen) * 4));

	if (sourceRate === targetRate) {
		out.set(samples, offsetSamples);
		return out;
	}

	const ratio = sourceRate / targetRate;
	const lastIdx = samples.length - 1;
	for (let i = 0; i < resampledLen; i++) {
		const srcPos = i * ratio;
		const idx = Math.floor(srcPos);
		const frac = srcPos - idx;
		const s0 = samples[idx < lastIdx ? idx : lastIdx];
		const s1 = samples[idx + 1 <= lastIdx ? idx + 1 : lastIdx];
		out[offsetSamples + i] = s0 + (s1 - s0) * frac;
	}
	return out;
}
