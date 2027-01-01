import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
	buildExplicitScoreFromRenderNotes,
	buildSvpJsonFromRenderNotes,
	resampleAndAlignTo44100,
	resolvePhonesForLyric,
	WEBTAU_SAMPLE_RATE
} from './rynthv-phonemes';
import {
	buildRynthvVoicebank,
	extractSvpkEntries,
	isRynthvPaths,
	stripCommonRoot
} from '#lib/voicebank/svpk';
import { BLICKS_PER_BEAT, parseSvp } from '#lib/io/svp';
import type { RenderNote } from './types';

function makeRenderNote(overrides: Partial<RenderNote> = {}): RenderNote {
	return {
		alias: '你',
		pitch: 72,
		start_time: 500,
		duration: 500,
		pitchbend: [],
		flags: '',
		velocity: 100,
		volume: 100,
		modulation: 0,
		...overrides
	};
}

describe('RynthV phonemes & ExplicitScore', () => {
	it('resolves Mandarin Hanzi, Pinyin, Japanese, and explicit /phone overrides', () => {
		expect(resolvePhonesForLyric('洛', 'mandarin')).toEqual({
			tokens: ['l', 'uo'],
			xsampa: false
		});
		expect(resolvePhonesForLyric('tian', 'mandarin')).toEqual({
			tokens: ['th', 'j', 'a', 'n'],
			xsampa: false
		});
		expect(resolvePhonesForLyric('ら', 'japanese')).toEqual({
			tokens: ['r', 'a'],
			xsampa: false
		});
		expect(resolvePhonesForLyric('/s` a n', 'mandarin')).toEqual({
			tokens: ['s`', 'a', 'n'],
			xsampa: false
		});
		expect(resolvePhonesForLyric('.s` a n', 'mandarin')).toEqual({
			tokens: ['s`', 'a', 'n'],
			xsampa: true
		});
	});

	it('builds ExplicitScore with silence separators, skips rests, and attaches non-zero vocal_modes', () => {
		const score = buildExplicitScoreFromRenderNotes(
			[
				makeRenderNote({ alias: '你', start_time: 500, duration: 500, pitch: 72 }),
				makeRenderNote({ alias: 'R', start_time: 1000, duration: 200, pitch: 72 }),
				makeRenderNote({ alias: '好', start_time: 1200, duration: 600, pitch: 74 })
			],
			'mandarin',
			{ Soft: 0.75, Power: 0 }
		);

		expect(score.start_seconds).toBeCloseTo(0.5, 5);
		expect(score.notes).toHaveLength(3);
		expect(score.notes[0].phones.map((p) => p.token)).toEqual(['n', 'i']);
		expect(score.notes[1].kind).toBe(2);
		expect(score.notes[1].phones[0].token).toBe('sil');
		expect(score.notes[1].duration_seconds).toBeCloseTo(0.2, 5);
		expect(score.notes[2].phones.map((p) => p.token)).toEqual(['x', 'AU']);
		expect(score.vocal_modes).toEqual({ Soft: 0.75 });
	});

	it('builds valid SVP JSON for R1/R2 STD synthesis', () => {
		const svpJson = buildSvpJsonFromRenderNotes(
			[
				makeRenderNote({ alias: '你', start_time: 500, duration: 500, pitch: 72 }),
				makeRenderNote({ alias: '/x AU', start_time: 1000, duration: 500, pitch: 74 })
			],
			120,
			'mandarin'
		);
		const parsed = parseSvp(svpJson);
		expect(parsed.tempos).toEqual([{ tick: 0, bpm: 120 }]);
		expect(parsed.tracks).toHaveLength(1);
		expect(parsed.tracks[0].notes).toHaveLength(2);
		expect(parsed.tracks[0].notes[0]).toMatchObject({ tick: 480, length: 480, pitch: 72 });
		expect(parsed.tracks[0].notes[1]).toMatchObject({
			tick: 960,
			length: 480,
			pitch: 74,
			lyric: '/x AU'
		});
	});
});

describe('resampleAndAlignTo44100', () => {
	it('resamples 48kHz audio to 44.1kHz and pads startSeconds to t=0', () => {
		const src = new Float32Array(48000);
		for (let i = 0; i < src.length; i++) src[i] = Math.sin((2 * Math.PI * 440 * i) / 48000);

		const out = resampleAndAlignTo44100(src, 48000, 0.5);
		const expectedOffset = Math.round(0.5 * WEBTAU_SAMPLE_RATE);
		expect(out.length).toBe(expectedOffset + WEBTAU_SAMPLE_RATE);
		expect(out[0]).toBe(0);
		expect(out[expectedOffset - 1]).toBe(0);
		expect(Math.abs(out[expectedOffset + 100])).toBeGreaterThan(0);
	});

	it('passes through 44.1kHz audio without distortion', () => {
		const src = new Float32Array([0.25, -0.5, 0.75]);
		const out = resampleAndAlignTo44100(src, 44100, 0);
		expect(Array.from(out)).toEqual([0.25, -0.5, 0.75]);
	});
});

describe('SVPK extractor & RynthV voicebank loader', () => {
	it('detects SV1, SV2, R1/R2 STD, and SV Flat voicebanks while skipping UTAU WAV folders', () => {
		expect(isRynthvPaths(['voice.nofs'])).toBe(true);
		expect(isRynthvPaths(['model.dnni'])).toBe(true);
		expect(isRynthvPaths(['Eleanor/db-config', 'Eleanor/voice.dvqm'])).toBe(true);
		expect(isRynthvPaths(['FlatVoice/manifest.json', 'FlatVoice/tensors.dds'])).toBe(true);
		expect(isRynthvPaths(['UtauBank/oto.ini', 'UtauBank/a.wav', 'UtauBank/manifest.json'])).toBe(
			false
		);
		expect(stripCommonRoot(['Root/a.bin', 'Root/sub/b.bin'])).toEqual(['a.bin', 'sub/b.bin']);
	});

	it('extracts ZIP entries behind a 264-byte SVPK header prefix', async () => {
		const zip = new JSZip();
		zip.file('voice.nofs', new Uint8Array([1, 2, 3, 4]));
		zip.file('package-config', JSON.stringify({ productName: 'Test Singer AI', vendor: 'Test' }));
		const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });

		const svpk = new Uint8Array(264 + zipBytes.byteLength);
		svpk.fill(0x5a, 0, 264);
		svpk.set(zipBytes, 264);

		const entriesMap = await extractSvpkEntries(svpk);
		expect(entriesMap.has('voice.nofs')).toBe(true);
		expect(Array.from(entriesMap.get('voice.nofs')!)).toEqual([1, 2, 3, 4]);
		expect(isRynthvPaths([...entriesMap.keys()])).toBe(true);

		const entries = [...entriesMap.entries()].map(([path, data]) => ({
			path,
			size: data.byteLength,
			read: async () => data,
			blob: async () => new Blob([data])
		}));
		const vb = await buildRynthvVoicebank(entries, 'fallback.svpk', 'seed', () => {});
		expect(vb.kind).toBe('rynthv');
		expect(vb.name).toBe('Test Singer AI');
		expect(vb.rynthv?.format).toBe('nofs');
		expect(vb.rynthv?.nofsBytes?.byteLength).toBe(4);
	});

	it('packages R1/R2 STD and SV Flat folders into VFS voicebank format', async () => {
		const entries = [
			{
				path: 'MyStd/db-config',
				size: 2,
				read: async () => new Uint8Array([0x7b, 0x7d]),
				blob: async () => new Blob([new Uint8Array([0x7b, 0x7d])])
			},
			{
				path: 'MyStd/voice.dvqm',
				size: 3,
				read: async () => new Uint8Array([9, 8, 7]),
				blob: async () => new Blob([new Uint8Array([9, 8, 7])])
			}
		];
		const vb = await buildRynthvVoicebank(entries, 'MyStd', 'seed-std', () => {});
		expect(vb.kind).toBe('rynthv');
		expect(vb.rynthv?.format).toBe('vfs');
		expect(vb.rynthv?.vfsFiles?.map((f) => f.path)).toEqual(['db-config', 'voice.dvqm']);
	});
});

describe('SVP project importer', () => {
	it('parses Synthesizer V .svp JSON into WebTAU tracks, notes, and tempos', () => {
		const svpJson = JSON.stringify({
			version: 117,
			time: {
				meter: [{ index: 0, numerator: 3, denominator: 4 }],
				tempo: [{ position: 0, bpm: 128 }]
			},
			tracks: [
				{
					name: 'Lead Vocal',
					mainGroup: {
						notes: [
							{ onset: 0, duration: BLICKS_PER_BEAT, pitch: 72, lyrics: '你', phonemes: 'n i' },
							{ onset: BLICKS_PER_BEAT, duration: BLICKS_PER_BEAT / 2, pitch: 74, lyrics: '好' }
						]
					}
				}
			]
		});

		const parsed = parseSvp(svpJson);
		expect(parsed.tempos).toEqual([{ tick: 0, bpm: 128 }]);
		expect(parsed.timeSignature).toEqual({ numerator: 3, denominator: 4 });
		expect(parsed.tracks).toHaveLength(1);
		expect(parsed.tracks[0].name).toBe('Lead Vocal');
		expect(parsed.tracks[0].notes).toHaveLength(2);
		expect(parsed.tracks[0].notes[0]).toMatchObject({
			tick: 0,
			length: 480,
			pitch: 72,
			lyric: '/n i'
		});
		expect(parsed.tracks[0].notes[1]).toMatchObject({
			tick: 480,
			length: 240,
			pitch: 74,
			lyric: '好'
		});
	});
});
