import { bakeCurve } from '#lib/core/pitch-curve';
import { DEFAULT_VIBRATO, createPitchPoint, gridTicks, noteEnd } from '#lib/core/music';
import {
	applyPortamento,
	duplicateNotes,
	joinNotes,
	legato,
	mapSelected,
	moveNotes,
	quantizeNotes,
	scaleLengths,
	splitNote,
	transposeNotes,
	trimOverlaps
} from '#lib/core/ops';
import { applyLyrics } from '#lib/core/lyrics';
import { createNote } from '#lib/core/music';
import { downloadBlob, safeFilename } from '#lib/io/download';
import { parseMidi, serializeMidi, type MidiFile } from '#lib/io/midi';
import { parseProject, serializeProject } from '#lib/io/project-file';
import { parseUst, serializeUst } from '#lib/io/ust';
import { parseUstx, serializeUstx } from '#lib/io/ustx';
import { parseVsqx } from '#lib/io/vsqx';
import { parseSvp } from '#lib/io/svp';
import { createTrack } from '#lib/core/music';
import { decodeText } from '#lib/io/text';
import { MIN_NOTE_TICKS, type Note } from '#lib/core/types';
import { formats } from '#lib/io/format-registry';
import { lyrics } from './lyrics.svelte';
import { playback } from './playback.svelte';
import { project } from './project.svelte';
import { voicebank } from './voicebank.svelte';
import { settings } from './settings.svelte';
import { ui } from './ui.svelte';

// ---- helpers ----------------------------------------------------------------

/** Opens the native file picker. Resolves with an empty list when cancelled. */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = accept;
		input.multiple = multiple;
		input.style.display = 'none';
		input.onchange = () => {
			resolve([...(input.files ?? [])]);
			input.remove();
		};
		input.oncancel = () => {
			resolve([]);
			input.remove();
		};
		document.body.appendChild(input);
		input.click();
	});
}

const readBytes = async (file: File) => new Uint8Array(await file.arrayBuffer());

/** Replaces the project with imported content and points out lyrics the voicebank cannot sing. */
function loadImported(data: Parameters<typeof project.load>[0]) {
	project.load(data);
	lyrics.offerFix();
}

function confirmDiscard(): boolean {
	return !project.dirty || project.notes.length === 0 || confirm('确定放弃未保存的更改吗？');
}

/** The selection, or every note if nothing is selected. */
function targetIds(): ReadonlySet<string> {
	return project.selection.size ? project.selection : new Set(project.notes.map((n) => n.id));
}

function guard<A extends unknown[]>(fn: (...args: A) => void | Promise<void>) {
	return async (...args: A) => {
		try {
			await fn(...args);
		} catch (error) {
			ui.error(error instanceof Error ? error.message : String(error));
		}
	};
}

// ---- file commands --------------------------------------------------------------

export const file = {
	new: () => {
		if (!confirmDiscard()) return;
		playback.stop();
		project.reset();
	},

	save: guard(() => {
		downloadBlob(
			serializeProject(project.toData()),
			`${safeFilename(project.name)}.webtau.json`,
			'application/json'
		);
		project.dirty = false;
		ui.toast('工程已保存。', 'success');
	}),

	open: guard(async () => {
		const [f] = await pickFiles('.json,.webtau,application/json');
		if (f) await file.openProject(f);
	}),

	openProject: async (f: File) => {
		if (!confirmDiscard()) return;
		playback.stop();
		project.load(parseProject(decodeText(await readBytes(f))));
		ui.toast(`已打开工程“${project.name}”。`, 'success');
	},

	importUst: guard(async () => {
		const [f] = await pickFiles('.ust');
		if (f) await file.openUst(f);
	}),

	openUst: async (f: File) => {
		const ust = parseUst(await readBytes(f));
		if (!ust.notes.length) throw new Error('该 UST 文件中不包含音符。');
		if (!confirmDiscard()) return;
		playback.stop();
		loadImported({
			name: ust.name || f.name.replace(/\.ust$/i, ''),
			notes: ust.notes,
			tempos: ust.tempos,
			voicebank: ust.voicebank
		});
		ui.toast(
			`已从 UST 导入 ${ust.notes.length} 个音符` +
				(ust.voicebank ? `（声库：${ust.voicebank}）` : ''),
			'success'
		);
		ust.warnings.forEach((w) => ui.toast(w));
	},

	importUstx: guard(async () => {
		const [f] = await pickFiles('.ustx');
		if (f) await file.openUstx(f);
	}),

	openUstx: async (f: File) => {
		if (!confirmDiscard()) return;
		file.applyUstx(await readBytes(f), f.name);
	},

	applyUstx: (bytes: Uint8Array, fileName: string) => {
		const ustx = parseUstx(bytes);
		if (!ustx.notes.length) throw new Error('该 USTX 文件中不包含音符。');
		playback.stop();
		loadImported({
			name: ustx.name || fileName.replace(/\.ustx$/i, ''),
			notes: ustx.notes,
			tracks: ustx.tracks,
			tempos: ustx.tempos,
			timeSignature: ustx.timeSignature,
			voicebank: ustx.voicebank
		});
		ui.toast(
			`已从 USTX 导入 ${ustx.notes.length} 个音符（${ustx.tracks.length} 条音轨）。`,
			'success'
		);
		ustx.warnings.forEach((w) => ui.toast(w));
	},

	exportUstx: guard(() => {
		if (!project.notes.length) throw new Error('没有可导出的内容：请先添加音符。');
		const { text, warnings } = serializeUstx({
			name: project.name,
			voicebank: project.voicebankName,
			notes: project.notes,
			tracks: project.tracks,
			tempos: project.tempos,
			timeSignature: project.timeSignature
		});
		downloadBlob(text, `${safeFilename(project.name)}.ustx`, 'text/yaml;charset=utf-8');
		ui.toast('已导出 OpenUtau USTX 工程（全部音轨）。', 'success');
		warnings.forEach((w) => ui.toast(w));
	}),

	exportUst: guard(() => {
		if (!project.notes.length) throw new Error('没有可导出的内容：请先添加音符。');
		const track = project.tracks.find((t) => t.id === project.activeTrack) ?? project.tracks[0];
		const own = project.notes.filter((n) => n.track === track.id);
		if (!own.length) throw new Error(`音轨“${track.name}”中没有可导出的音符。`);
		const notes = bakeCurve(own, track, project.tempoMap);
		const { text, warnings } = serializeUst(notes, project.tempos, {
			name: project.name,
			voicebank: project.voicebankName
		});
		downloadBlob(text, `${safeFilename(project.name)}.ust`, 'text/plain;charset=utf-8');
		ui.toast(
			project.tracks.length > 1
				? `已导出 UST (UTF-8)：仅包含当前音轨“${track.name}”（UST 仅支持单轨）。`
				: '已导出 UST (UTF-8)。',
			'success'
		);
		warnings.forEach((w) => ui.toast(w));
	}),

	importMidi: guard(async () => {
		const [f] = await pickFiles('.mid,.midi,audio/midi');
		if (f) await file.openMidi(f);
	}),

	openMidi: async (f: File) => {
		const midi = parseMidi(await readBytes(f));
		const withNotes = midi.tracks.filter((t) => t.noteCount > 0);
		if (!withNotes.length) throw new Error('该 MIDI 文件中不包含音符。');
		if (withNotes.length === 1) file.applyMidi(midi, withNotes[0].index, f.name);
		else ui.openDialog('midi', { midi, fileName: f.name });
	},

	applyMidi: (midi: MidiFile, trackIndex: number, fileName: string) => {
		if (!confirmDiscard()) return;
		const track = midi.tracks.find((t) => t.index === trackIndex);
		if (!track) return;
		const lyric = settings.data.defaultLyric || 'a';
		const notes = track.notes.map((n) => (n.lyric === 'a' ? { ...n, lyric } : n));
		playback.stop();
		loadImported({ name: fileName.replace(/\.midi?$/i, ''), notes, tempos: midi.tempos });
		ui.toast(`已从“${track.name}”导入 ${notes.length} 个音符。`, 'success');
	},

	/** Imports every track of a MIDI file as its own project track. */
	applyMidiAll: (midi: MidiFile, fileName: string) => {
		if (!confirmDiscard()) return;
		const lyric = settings.data.defaultLyric || 'a';
		const withNotes = midi.tracks.filter((t) => t.noteCount > 0);
		const tracks = withNotes.map((t, i) => createTrack(i, { name: t.name }));
		const notes = withNotes.flatMap((t, i) =>
			t.notes.map((n) => ({ ...n, track: tracks[i].id, lyric: n.lyric === 'a' ? lyric : n.lyric }))
		);
		playback.stop();
		loadImported({ name: fileName.replace(/\.midi?$/i, ''), notes, tracks, tempos: midi.tempos });
		ui.toast(`已导入 ${withNotes.length} 条音轨，共 ${notes.length} 个音符。`, 'success');
	},

	importVsqx: guard(async () => {
		const [f] = await pickFiles('.vsqx');
		if (f) await file.openVsqx(f);
	}),

	openVsqx: async (f: File) => {
		if (!confirmDiscard()) return;
		await file.applyVsqx(await f.text(), f.name);
	},

	applyVsqx: async (xml: string, fileName: string) => {
		const v = parseVsqx(xml);
		if (!v.tracks.length) throw new Error('该 VSQX 文件中不包含音符。');
		const tracks = v.tracks.map((t, i) => createTrack(i, { name: t.name }));
		const notes = v.tracks.flatMap((t, i) => t.notes.map((n) => ({ ...n, track: tracks[i].id })));
		playback.stop();
		loadImported({
			name: fileName.replace(/\.vsqx$/i, ''),
			notes,
			tracks,
			tempos: v.tempos,
			timeSignature: v.timeSignature
		});
		ui.toast(`已从 VSQX 导入 ${notes.length} 个音符（${tracks.length} 条音轨）。`, 'success');
	},

	importSvp: guard(async () => {
		const [f] = await pickFiles('.svp');
		if (f) await file.openSvp(f);
	}),

	openSvp: async (f: File) => {
		if (!confirmDiscard()) return;
		await file.applySvp(await f.text(), f.name);
	},

	applySvp: async (text: string, fileName: string) => {
		const svp = parseSvp(text);
		if (!svp.tracks.length) throw new Error('该 SVP 文件中不包含音符。');
		const preferredRenderer = voicebank.current?.kind === 'rynthv' ? 'rynthv' : 'world';
		const tracks = svp.tracks.map((t, i) =>
			createTrack(i, { name: t.name, renderer: preferredRenderer })
		);
		const notes = svp.tracks.flatMap((t, i) => t.notes.map((n) => ({ ...n, track: tracks[i].id })));
		playback.stop();
		loadImported({
			name: fileName.replace(/\.svp$/i, ''),
			notes,
			tracks,
			tempos: svp.tempos,
			timeSignature: svp.timeSignature
		});
		ui.toast(`已从 SVP 导入 ${notes.length} 个音符（${tracks.length} 条音轨）。`, 'success');
	},

	exportMidi: guard(() => {
		if (!project.notes.length) throw new Error('没有可导出的内容：请先添加音符。');
		downloadBlob(
			serializeMidi(
				project.tracks.map((t) => ({
					name: t.name,
					notes: project.notes.filter((n) => n.track === t.id)
				})),
				project.tempos,
				project.name
			),
			`${safeFilename(project.name)}.mid`,
			'audio/midi'
		);
		ui.toast('MIDI 已导出。', 'success');
	}),

	exportWav: guard(() => playback.exportWav()),

	/** Opens a file that was dropped onto the window, by whichever format claims its extension. */
	openDropped: guard(async (f: File) => {
		await formats.forFile(f.name)?.openFile?.(f);
	})
};

// ---- formats ---------------------------------------------------------------------------
// One registration per format: the File menu and drag and drop are built from this list.

formats
	.register({
		id: 'wav',
		extensions: [],
		export: { label: '导出 WAV', hint: 'Ctrl+E', action: file.exportWav }
	})
	.register({
		id: 'ust',
		extensions: ['.ust'],
		import: { label: '导入 UST…', action: file.importUst },
		export: { label: '导出 UST', action: file.exportUst },
		openFile: file.openUst
	})
	.register({
		id: 'ustx',
		extensions: ['.ustx'],
		import: { label: '导入 USTX (OpenUtau)…', action: file.importUstx },
		export: { label: '导出 USTX (OpenUtau)', action: file.exportUstx },
		openFile: file.openUstx
	})
	.register({
		id: 'midi',
		extensions: ['.mid', '.midi'],
		import: { label: '导入 MIDI…', action: file.importMidi },
		export: { label: '导出 MIDI', action: file.exportMidi },
		openFile: file.openMidi
	})
	.register({
		id: 'vsqx',
		extensions: ['.vsqx'],
		import: { label: '导入 VSQX (VOCALOID)…', action: file.importVsqx },
		openFile: file.openVsqx
	})
	.register({
		id: 'svp',
		extensions: ['.svp'],
		import: { label: '导入 SVP (Synthesizer V)…', action: file.importSvp },
		openFile: file.openSvp
	})
	.register({
		id: 'project',
		extensions: ['.json', '.webtau'],
		openFile: file.openProject
	});

// ---- edit commands ----------------------------------------------------------------

export const edit = {
	undo: () => project.undo(),
	redo: () => project.redo(),

	selectAll: () => project.selectAll(),

	delete: () => project.deleteNotes(),

	copy: () => {
		const n = project.copy();
		if (n) ui.toast(`已复制 ${n} 个音符。`);
	},

	cut: () => {
		const n = project.cut();
		if (n) ui.toast(`已剪切 ${n} 个音符。`);
	},

	paste: () => {
		const at =
			playback.playing || playback.positionMs > 0 ? playback.positionTick : lastSelectedEnd();
		if (!project.paste(Math.round(at))) ui.toast('剪贴板为空。');
	},

	duplicate: () => {
		const ids = project.selection;
		if (!ids.size) return;
		const { notes, added } = duplicateNotes(project.notes, ids);
		project.edit(() => notes);
		project.select(added.map((n) => n.id));
	},

	transpose: (semitones: number) => {
		project.edit((notes) => transposeNotes(notes, targetIds(), semitones), {
			coalesce: 'transpose'
		});
	},

	nudge: (ticks: number) => {
		project.edit((notes) => moveNotes(notes, targetIds(), ticks, 0), { coalesce: 'nudge' });
	},

	quantize: () => {
		project.edit((notes) =>
			quantizeNotes(notes, targetIds(), gridTicks(settings.data.gridDivision))
		);
	},

	legato: () => project.edit((notes) => legato(notes, targetIds())),

	trimOverlaps: () => project.edit((notes) => trimOverlaps(notes)),

	/** Lengthens (+1) or shortens (-1) the selected notes by one grid step. */
	adjustLength: (direction: 1 | -1) => {
		const step = gridTicks(settings.data.gridDivision);
		project.edit(
			(notes) =>
				mapSelected(notes, project.selection, (n) => ({
					...n,
					length: Math.max(MIN_NOTE_TICKS, n.length + direction * step)
				})),
			{ coalesce: 'length' }
		);
	},

	scale: (factor: number) =>
		project.edit((notes) => scaleLengths(notes, targetIds(), factor), { coalesce: 'scale' }),

	split: (id?: string, at?: number) => {
		const note = id
			? project.notes.find((n) => n.id === id)
			: project.selectedNotes.length === 1
				? project.selectedNotes[0]
				: undefined;
		if (!note) return;
		const cut = at ?? Math.round((note.tick + noteEnd(note)) / 2 / 15) * 15;
		project.edit((notes) => splitNote(notes, note.id, cut));
	},

	join: () => project.edit((notes) => joinNotes(notes, project.selection)),

	setLyric: (id: string, lyric: string) => project.updateNote(id, { lyric }, `lyric:${id}`),

	applyLyrics: (text: string, options: { romaji?: boolean } = {}) => {
		const ids = project.selection.size
			? project.selection
			: new Set(project.notes.map((n) => n.id));
		project.edit((notes) => applyLyrics(notes, ids, text, options));
	},

	/** Adds a note at the end of the song, or after the selection. */
	appendNote: () => {
		const last = project.selectedNotes.at(-1) ?? project.notes.at(-1);
		const tick = last ? noteEnd(last) : 0;
		project.addNote({
			tick,
			pitch: last?.pitch ?? 60,
			length: last?.length ?? 240,
			lyric: settings.data.defaultLyric || 'a'
		});
	},

	addRestAfter: () => {
		const last = project.selectedNotes.at(-1);
		if (last)
			project.addNote({ tick: noteEnd(last), pitch: last.pitch, length: last.length, lyric: 'R' });
	}
};

function lastSelectedEnd(): number {
	const sel = project.selectedNotes;
	return sel.length ? Math.max(...sel.map(noteEnd)) : 0;
}

// ---- pitch commands -------------------------------------------------------------------

export const pitch = {
	clear: () =>
		project.edit((notes) =>
			mapSelected(notes, targetIds(), (n) => ({ ...n, pitchPoints: [], vibrato: null }))
		),

	portamento: (slideMs = 60) =>
		project.edit((notes) =>
			applyPortamento(notes, targetIds(), slideMs, (x, y, shape) => createPitchPoint(x, y, shape))
		),

	vibrato: (on: boolean) =>
		project.edit((notes) =>
			mapSelected(notes, targetIds(), (n) => ({
				...n,
				vibrato: on ? { ...DEFAULT_VIBRATO } : null
			}))
		),

	setVibrato: (patch: Partial<NonNullable<Note['vibrato']>>) =>
		project.edit(
			(notes) =>
				mapSelected(notes, project.selection, (n) =>
					n.vibrato ? { ...n, vibrato: { ...n.vibrato, ...patch } } : n
				),
			{ coalesce: 'vibrato' }
		)
};

export function newNoteAt(tick: number, pitchValue: number, length: number): Note {
	return createNote({
		track: project.activeTrack,
		tick,
		pitch: pitchValue,
		length,
		lyric: settings.data.defaultLyric || 'a'
	});
}
