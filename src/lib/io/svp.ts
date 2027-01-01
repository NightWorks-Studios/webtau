import { createNote } from '#lib/core/music';
import { PPQ, type Note, type TempoChange, type TimeSignature } from '#lib/core/types';

/** Synthesizer V stores musical time in "blicks" (705,600,000 blicks per quarter note). */
export const BLICKS_PER_BEAT = 705_600_000;

function blicksToTick(blicks: number): number {
	return Math.max(0, Math.round((blicks / BLICKS_PER_BEAT) * PPQ));
}

export interface SvpTrack {
	name: string;
	notes: Note[];
}

export interface SvpImport {
	tracks: SvpTrack[];
	tempos: TempoChange[];
	timeSignature: TimeSignature;
}

interface RawSvpNote {
	onset?: number;
	duration?: number;
	pitch?: number;
	lyrics?: string;
	phonemes?: string;
}

interface RawSvpGroup {
	notes?: RawSvpNote[];
}

interface RawSvpTrack {
	name?: string;
	mainGroup?: RawSvpGroup;
	mainRef?: { blickOffset?: number; pitchOffset?: number };
}

interface RawSvp {
	version?: number;
	time?: {
		meter?: { index?: number; numerator?: number; denominator?: number }[];
		tempo?: { position?: number; bpm?: number }[];
	};
	tracks?: RawSvpTrack[];
}

/** Parses a Synthesizer V `.svp` JSON project file into WebTAU tracks, notes, and tempos. */
export function parseSvp(text: string): SvpImport {
	let raw: RawSvp;
	try {
		raw = JSON.parse(text) as RawSvp;
	} catch {
		throw new Error('This is not a valid Synthesizer V (.svp) JSON file.');
	}

	if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks)) {
		throw new Error('The .svp file is missing a tracks array.');
	}

	const tempos: TempoChange[] = (raw.time?.tempo ?? [])
		.filter((t) => typeof t?.bpm === 'number' && t.bpm > 0)
		.map((t) => ({
			tick: blicksToTick(typeof t.position === 'number' ? t.position : 0),
			bpm: t.bpm as number
		}))
		.sort((a, b) => a.tick - b.tick);

	if (!tempos.length) tempos.push({ tick: 0, bpm: 120 });

	const firstMeter = raw.time?.meter?.[0];
	const timeSignature: TimeSignature = {
		numerator:
			typeof firstMeter?.numerator === 'number' && firstMeter.numerator > 0
				? firstMeter.numerator
				: 4,
		denominator:
			typeof firstMeter?.denominator === 'number' && firstMeter.denominator > 0
				? firstMeter.denominator
				: 4
	};

	const tracks: SvpTrack[] = [];
	for (let i = 0; i < raw.tracks.length; i++) {
		const t = raw.tracks[i];
		const blickOffset = typeof t.mainRef?.blickOffset === 'number' ? t.mainRef.blickOffset : 0;
		const pitchOffset = typeof t.mainRef?.pitchOffset === 'number' ? t.mainRef.pitchOffset : 0;
		const rawNotes = t.mainGroup?.notes ?? [];
		const notes: Note[] = [];
		for (const rn of rawNotes) {
			if (typeof rn?.onset !== 'number' || typeof rn?.duration !== 'number') continue;
			const tick = blicksToTick(rn.onset + blickOffset);
			const endTick = blicksToTick(rn.onset + blickOffset + rn.duration);
			const length = Math.max(1, endTick - tick);
			const pitch = Math.round((typeof rn.pitch === 'number' ? rn.pitch : 60) + pitchOffset);
			const phonemes = typeof rn.phonemes === 'string' ? rn.phonemes.trim() : '';
			const lyricText = typeof rn.lyrics === 'string' ? rn.lyrics.trim() : '';
			// Preserve explicit SV phonemes if provided via `/phones` override syntax, else keep lyric.
			const lyric = phonemes ? `/${phonemes}` : lyricText || 'la';
			notes.push(createNote({ tick, length, pitch, lyric }));
		}
		if (notes.length) {
			tracks.push({ name: t.name?.trim() || `SV Track ${i + 1}`, notes });
		}
	}

	return { tracks, tempos, timeSignature };
}
