import { gridTicks, noteName } from '#lib/core/music';
import type { MenuItem } from './ui.svelte';
import { ui } from './ui.svelte';
import { edit, file, newNoteAt, pitch } from './commands';
import { playback } from './playback.svelte';
import { project } from './project.svelte';
import { settings } from './settings.svelte';
import { view } from './view.svelte';
import { voicebank } from './voicebank.svelte';
import { formats } from '#lib/io/format-registry';
import { getEngine } from './engine';
import { pluginMenuItems } from './plugin-host';
import { TRACK_COLORS } from '#lib/core/music';

const sep: MenuItem = { separator: true };

export function fileMenu(): MenuItem[] {
	return [
		{ label: '新建工程', icon: 'file', action: file.new },
		{ label: '打开工程…', icon: 'folder', hint: 'Ctrl+O', action: file.open },
		{ label: '保存工程', icon: 'save', hint: 'Ctrl+S', action: file.save },
		sep,
		...formats.imports().map((f): MenuItem => ({
			label: f.label,
			icon: 'upload',
			hint: f.hint,
			action: () => void f.action()
		})),
		sep,
		...formats.exports().map((f): MenuItem => ({
			label: f.label,
			icon: 'download',
			hint: f.hint,
			action: () => void f.action()
		}))
	];
}

export function editMenu(): MenuItem[] {
	const has = project.selection.size > 0;
	return [
		{ label: '撤销', icon: 'undo', hint: 'Ctrl+Z', disabled: !project.canUndo, action: edit.undo },
		{
			label: '重做',
			icon: 'redo',
			hint: 'Ctrl+Shift+Z',
			disabled: !project.canRedo,
			action: edit.redo
		},
		sep,
		{ label: '剪切', icon: 'scissors', hint: 'Ctrl+X', disabled: !has, action: edit.cut },
		{ label: '复制', icon: 'copy', hint: 'Ctrl+C', disabled: !has, action: edit.copy },
		{
			label: '粘贴',
			icon: 'paste',
			hint: 'Ctrl+V',
			disabled: !project.clipboard.length,
			action: edit.paste
		},
		{
			label: '复制一份',
			icon: 'duplicate',
			hint: 'Ctrl+D',
			disabled: !has,
			action: edit.duplicate
		},
		{
			label: '删除',
			icon: 'trash',
			hint: 'Del',
			danger: true,
			disabled: !has,
			action: edit.delete
		},
		sep,
		{ label: '全选', hint: 'Ctrl+A', action: edit.selectAll },
		{ label: '批量填词…', icon: 'text', hint: 'Ctrl+L', action: () => ui.openDialog('lyrics') },
		{ label: '歌词工具', icon: 'wand', children: pluginMenuItems() },
		toolsSubmenu()
	];
}

function toolsSubmenu(): MenuItem {
	const grid = `1/${settings.data.gridDivision}`;
	return {
		label: '音符处理',
		icon: 'music',
		children: [
			{ label: `量化到 ${grid}`, action: edit.quantize },
			{ label: '连音（填补间隙）', action: edit.legato },
			{ label: '消除重叠', action: edit.trimOverlaps },
			sep,
			{ label: '移调 +1 半音', hint: '↑', action: () => edit.transpose(1) },
			{ label: '移调 −1 半音', hint: '↓', action: () => edit.transpose(-1) },
			{ label: '移调 +1 八度', hint: 'Shift+↑', action: () => edit.transpose(12) },
			{ label: '移调 −1 八度', hint: 'Shift+↓', action: () => edit.transpose(-12) },
			sep,
			{ label: '时值加倍', action: () => edit.scale(2) },
			{ label: '时值减半', action: () => edit.scale(0.5) },
			sep,
			{ label: '合并选中音符', disabled: project.selection.size < 2, action: edit.join },
			{ label: '音高：自动滑音', action: () => pitch.portamento() },
			{ label: '音高：清除曲线', action: pitch.clear }
		]
	};
}

/** Right-click / long-press menu of a note (the selection is already set). */
export function noteMenu(id: string): MenuItem[] {
	const many = project.selection.size > 1;
	const note = project.notes.find((n) => n.id === id);
	const remove: MenuItem = {
		label: '删除',
		icon: 'trash',
		hint: 'Del',
		danger: true,
		action: edit.delete
	};
	const items: MenuItem[] = [
		{
			label: many
				? `已选中 ${project.selection.size} 个音符`
				: `${note?.lyric ?? ''} · ${note ? noteName(note.pitch) : ''}`,
			disabled: true
		},
		{
			label: '编辑歌词',
			icon: 'text',
			hint: 'Enter / 双击',
			action: () => (ui.requestLyricEdit = id)
		},
		// On phones the sheet is tall: keep the most used actions within thumb reach.
		...(ui.compact ? [remove] : []),
		{ label: '复制一份', icon: 'duplicate', hint: 'Ctrl+D', action: edit.duplicate },
		{ label: '属性…', icon: 'sliders', action: () => (ui.panel = 'inspector') },
		sep,
		{ label: '复制', icon: 'copy', action: edit.copy },
		{ label: '剪切', icon: 'scissors', action: edit.cut },
		sep,
		{ label: '从中间切分', icon: 'split', disabled: many, action: () => edit.split(id) },
		{ label: '合并选中音符', icon: 'join', disabled: !many, action: edit.join },
		{
			label: '时值',
			icon: 'stretch',
			children: [
				{ label: '加倍', action: () => edit.scale(2) },
				{ label: '减半', action: () => edit.scale(0.5) },
				{ label: '连音（填补间隙）', action: edit.legato },
				{ label: '量化对齐', action: edit.quantize }
			]
		},
		{
			label: '音高',
			icon: 'curve',
			children: [
				{ label: '编辑音高曲线', action: () => view.setTool('pitch') },
				{ label: '添加颤音', action: () => pitch.vibrato(true) },
				{ label: '移除颤音', action: () => pitch.vibrato(false) },
				{ label: '自动滑音', action: () => pitch.portamento() },
				{ label: '清除音高曲线', danger: true, action: pitch.clear }
			]
		},
		{
			label: '移调',
			icon: 'arrowUp',
			children: [
				{ label: '+1 半音', action: () => edit.transpose(1) },
				{ label: '−1 半音', action: () => edit.transpose(-1) },
				{ label: '+1 八度', action: () => edit.transpose(12) },
				{ label: '−1 八度', action: () => edit.transpose(-12) }
			]
		},
		...(ui.compact ? [] : [sep, remove])
	];
	return items;
}

export function emptyMenu(tick: number, pitchValue: number): MenuItem[] {
	return [
		{
			label: '在此处添加音符',
			icon: 'plus',
			action: () => {
				const note = newNoteAt(tick, pitchValue, gridTicks(settings.data.gridDivision));
				project.edit((notes) => [...notes, note]);
				project.select([note.id]);
			}
		},
		{
			label: '在此处粘贴',
			icon: 'paste',
			disabled: !project.clipboard.length,
			action: () => project.paste(tick)
		},
		{ label: '全选', action: edit.selectAll },
		sep,
		{ label: '移动播放头至此', icon: 'play', action: () => playback.seekTick(tick) },
		{ label: '在此设置曲速…', icon: 'music', action: () => ui.openDialog('tempo', { tick }) }
	];
}

export function rulerMenu(tick: number): MenuItem[] {
	const hasTempo = project.tempos.some((t) => t.tick > 0 && Math.abs(t.tick - tick) < 120);
	return [
		{ label: '在此设置曲速…', icon: 'music', action: () => ui.openDialog('tempo', { tick }) },
		{
			label: '删除附近变速点',
			disabled: !hasTempo,
			action: () => {
				const near = project.tempos.find((t) => t.tick > 0 && Math.abs(t.tick - tick) < 120);
				if (near) project.removeTempo(near.tick);
			}
		},
		{ label: '移动播放头至此', icon: 'play', action: () => playback.seekTick(tick) }
	];
}

export function mainMenu(): MenuItem[] {
	return [
		{ label: '文件', children: fileMenu() },
		{ label: '编辑', children: editMenu() },
		{ label: '音轨', icon: 'music', children: trackMenu() },
		{
			label: '声库',
			children: [
				{ label: '打开声库面板', icon: 'mic', action: () => (ui.panel = 'voicebank') },
				{
					label: '立即分析全部采样',
					disabled: !voicebank.current || voicebank.current.kind !== 'utau' || voicebank.warmingUp,
					action: () => void voicebank.analyzeAll()
				},
				{
					label: '清除采样分析缓存',
					danger: true,
					action: async () => {
						await (await getEngine()).cache?.clear();
						ui.toast('采样分析缓存已清除。');
					}
				}
			]
		},
		sep,
		{ label: '设置', icon: 'settings', action: () => ui.openDialog('settings') },
		{ label: '快捷键与手势', icon: 'keyboard', action: () => ui.openDialog('shortcuts') },
		{ label: '关于 WebTAU', icon: 'info', action: () => ui.openDialog('about') }
	];
}

/** Menu to switch, add and configure tracks. */
export function trackMenu(): MenuItem[] {
	const active = project.tracks.find((t) => t.id === project.activeTrack) ?? project.tracks[0];
	return [
		...project.tracks.map((t): MenuItem => ({
			label: `${t.name}${t.mute ? '（静音）' : ''}${t.solo ? '（独奏）' : ''}`,
			checked: t.id === active.id,
			action: () => (project.activeTrack = t.id)
		})),
		sep,
		{ label: '添加音轨', icon: 'plus', action: () => project.addTrack() },
		{
			label: active.mute ? '取消当前音轨静音' : '静音当前音轨',
			action: () => project.updateTrack(active.id, { mute: !active.mute })
		},
		{
			label: active.solo ? '取消当前音轨独奏' : '独奏当前音轨',
			action: () => project.updateTrack(active.id, { solo: !active.solo })
		},
		{
			label: '清除当前音轨音高曲线',
			disabled: !active.pitchCurve.length,
			danger: true,
			action: () => project.clearPitchCurve(active.id)
		},
		{
			label: '重命名当前音轨…',
			action: () => {
				const name = prompt('音轨名称', active.name)?.trim();
				if (name) project.updateTrack(active.id, { name });
			}
		},
		{
			label: '音轨颜色',
			children: TRACK_COLORS.map((color, i): MenuItem => ({
				label: `颜色 ${i + 1}${color === active.color ? ' ✓' : ''}`,
				action: () => project.updateTrack(active.id, { color })
			}))
		},
		{
			label: '删除当前音轨',
			icon: 'trash',
			danger: true,
			disabled: project.tracks.length < 2,
			action: () => {
				if (confirm(`确定删除音轨“${active.name}”及其所有音符吗？`)) project.removeTrack(active.id);
			}
		}
	];
}
