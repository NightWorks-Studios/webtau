<script lang="ts">
	import Dialog from './Dialog.svelte';
	import LyricDoctor from './LyricDoctor.svelte';
	import { plugins } from '#lib/state/plugins.svelte';
	import { playback } from '#lib/state/playback.svelte';
	import { splitLyrics } from '#lib/core/lyrics';
	import { edit, file } from '#lib/state/commands';
	import { getEngine } from '#lib/state/engine';
	import { project } from '#lib/state/project.svelte';
	import { settings } from '#lib/state/settings.svelte';
	import { ui } from '#lib/state/ui.svelte';
	import { voicebank } from '#lib/state/voicebank.svelte';
	import type { MidiFile } from '#lib/io/midi';
	import { asset } from '$app/paths';

	// ---- settings ------------------------------------------------------------------------
	let cacheInfo = $state('');
	async function refreshCache() {
		try {
			const usage = await (await getEngine()).cache?.usage();
			cacheInfo = usage
				? `${(usage.bytes / 1048576).toFixed(1)} MB（${usage.banks} 个声库）`
				: '当前浏览器不支持缓存';
		} catch {
			cacheInfo = '缓存不可用';
		}
	}
	$effect(() => {
		if (ui.dialog === 'settings') void refreshCache();
	});
	async function clearCache() {
		await (await getEngine()).cache?.clear();
		await refreshCache();
		ui.toast('已清空分析缓存。');
	}

	// ---- lyrics --------------------------------------------------------------------------------
	let lyricsText = $state('');
	let splitRomaji = $state(false);
	const syllables = $derived(splitLyrics(lyricsText, { romaji: splitRomaji }));
	const lyricTargets = $derived(project.selection.size || project.notes.length);

	// ---- tempo ---------------------------------------------------------------------------------
	const tempoTick = $derived((ui.dialogData as { tick?: number } | null)?.tick ?? 0);
	let bpmInput = $state(120);
	let numerator = $state(4);
	let denominator = $state(4);
	$effect(() => {
		if (ui.dialog === 'tempo') {
			bpmInput = Math.round(project.tempoMap.bpmAt(tempoTick) * 100) / 100;
			numerator = project.timeSignature.numerator;
			denominator = project.timeSignature.denominator;
		}
	});
	const hasTempoHere = $derived(tempoTick > 0 && project.tempos.some((t) => t.tick === tempoTick));
	function applyTempo() {
		if (Number.isFinite(bpmInput) && bpmInput > 0) project.setTempo(bpmInput, tempoTick);
		if (
			tempoTick === 0 &&
			(numerator !== project.timeSignature.numerator ||
				denominator !== project.timeSignature.denominator)
		) {
			project.setTimeSignature(numerator, denominator);
		}
		ui.closeDialog();
	}

	// ---- midi ------------------------------------------------------------------------------------
	const midiData = $derived(ui.dialogData as { midi: MidiFile; fileName: string } | null);

	const SHORTCUTS: [string, string][] = [
		['Space', '播放 / 暂停'],
		['Home', '停止并回到开头'],
		['V / B / P / E', '选择 / 绘制 / 音高 / 橡皮擦工具'],
		['Ctrl+Z / Ctrl+Shift+Z', '撤销 / 重做'],
		['Ctrl+C / X / V', '复制 / 剪切 / 粘贴'],
		['Ctrl+D', '复制音符'],
		['Ctrl+A', '全选'],
		['Delete / Backspace', '删除选中音符'],
		['Enter / F2', '编辑选中音符歌词'],
		['← →', '按网格步进移动音符'],
		['↑ ↓（按住 Shift 移八度）', '移调'],
		['Alt+← →', '缩短 / 拉长音符'],
		['Ctrl+L', '批量填入歌词'],
		['Ctrl+S / Ctrl+O', '保存 / 打开工程'],
		['Ctrl+E', '导出 WAV'],
		['Ctrl+滚轮', '横向缩放时间轴'],
		['Alt+滚轮', '纵向缩放琴键'],
		['拖动时按住 Shift', '临时关闭吸附'],
		['Alt+拖动', '拖动时复制音符'],
		['右键 / 长按', '打开右键菜单'],
		['双击 / 双点', '编辑歌词或新建音符'],
		['双指手势', '滚动与双指缩放（触屏）']
	];
</script>

{#if ui.dialog === 'settings'}
	<Dialog title="设置" onclose={ui.closeDialog}>
		<h3>编辑器</h3>
		<div class="field">
			<label for="s-lyric">新建音符默认歌词</label>
			<input
				id="s-lyric"
				type="text"
				bind:value={settings.data.defaultLyric}
				autocapitalize="off"
			/>
		</div>
		<div class="field">
			<label for="s-play">播放起始位置</label>
			<select id="s-play" bind:value={settings.data.playbackStart}>
				<option value="cursor">从当前播放指针开始</option>
				<option value="start">从歌曲开头开始</option>
			</select>
		</div>
		<label class="check"
			><input type="checkbox" bind:checked={settings.data.followPlayhead} /> 播放时自动跟随播放指针</label
		>
		<label class="check"
			><input
				type="checkbox"
				bind:checked={settings.data.backgroundRender}
				onchange={() => playback.settingsChanged()}
			/> 暂停时继续后台渲染（关闭后暂停即停止渲染，下次从缓存继续）</label
		>
		<label class="check"
			><input type="checkbox" bind:checked={settings.data.showNoteNames} /> 在长音符上显示音名</label
		>

		<h3>音高编辑</h3>
		<div class="field">
			<label for="s-pitch">音高编辑模式</label>
			<select id="s-pitch" bind:value={settings.data.pitchMode}>
				<option value="track">整轨模式 — 跨音符的连续音高曲线（默认）</option>
				<option value="note">单音符模式 — 音高曲线保存在单个音符上</option>
			</select>
		</div>
		<div class="field">
			<label for="s-pstyle">绘制方式</label>
			<select id="s-pstyle" bind:value={settings.data.pitchStyle}>
				<option value="freehand">自由绘制 — 鼠标或手指拖动绘制（默认）</option>
				<option value="points">控制点 — 点击添加、拖动调整、双击删除</option>
			</select>
			<span class="hint"
				>两种方式可混合使用：随时可以拖动已有控制点，自由绘制会覆盖所经区域的曲线。每条音轨保留各自颜色的音高曲线，橡皮擦可分段擦除。</span
			>
		</div>

		<div class="field">
			<label for="s-eraser">橡皮擦模式</label>
			<select id="s-eraser" bind:value={settings.data.eraserMode}>
				<option value="all">同时擦除音符和音高（默认）</option>
				<option value="notes">仅擦除音符</option>
				<option value="pitch">仅擦除音高曲线</option>
			</select>
			<span class="hint">长按（桌面端右键点击）音高或橡皮擦按钮可快速切换模式。</span>
		</div>

		<h3>歌词与插件</h3>
		<label class="check">
			<input type="checkbox" bind:checked={settings.data.lyricDoctor} />
			导入工程后自动检查并提示修复声库缺失的歌词
		</label>
		<div class="plugins" role="group" aria-label="插件">
			{#each plugins.list as p (p.id)}
				<label class="plugin">
					<input
						type="checkbox"
						checked={plugins.isEnabled(p.id)}
						onchange={(e) => plugins.setEnabled(p.id, e.currentTarget.checked)}
					/>
					<span><b>{p.name}</b><small>{p.description}</small></span>
				</label>
			{/each}
		</div>

		<h3>外观</h3>
		<div class="field">
			<label for="s-theme">主题</label>
			<select id="s-theme" bind:value={settings.data.theme}>
				<option value="auto">跟随系统</option>
				<option value="dark">深色</option>
				<option value="light">浅色</option>
			</select>
		</div>
		<div class="field">
			<label for="s-touch">触控优化控件</label>
			<select id="s-touch" bind:value={settings.data.touchMode}>
				<option value="auto">自动检测</option>
				<option value="on">始终启用（更大的按钮与手柄）</option>
				<option value="off">始终关闭</option>
			</select>
		</div>

		<h3>UTAU 采样分析</h3>
		<div class="field">
			<label for="s-quality">分析质量</label>
			<select id="s-quality" bind:value={settings.data.analysisQuality}>
				<option value="accurate">高精度 (Harvest) — 音高追踪最准，较慢</option>
				<option value="fast">快速 (DIO) — 速度约快 2 倍（默认）</option>
			</select>
			<span class="hint">更改此项后，下次渲染时将重新分析对应采样。</span>
		</div>
		<div class="field">
			<label for="s-workers">并行线程数（0 = 自动：{settings.workerCount}）</label>
			<input
				id="s-workers"
				type="number"
				min="0"
				max="16"
				bind:value={settings.data.analysisWorkers}
			/>
		</div>
		<label class="check">
			<input type="checkbox" bind:checked={settings.data.backgroundAnalysis} />
			加载 UTAU 声库后在后台自动分析全部采样（关闭后按需分析）
		</label>
		<div class="field">
			<span class="label">分析缓存：{cacheInfo}</span>
			<div class="row"><button class="btn danger" onclick={clearCache}>清空缓存</button></div>
		</div>

		{#snippet footer()}
			<button class="btn" onclick={() => settings.reset()}>恢复默认</button>
			<button class="btn primary" onclick={ui.closeDialog}>完成</button>
		{/snippet}
	</Dialog>
{:else if ui.dialog === 'lyrics'}
	<Dialog title="批量填入歌词" onclose={ui.closeDialog}>
		<div class="field">
			<label for="l-text">歌词</label>
			<textarea
				id="l-text"
				rows="6"
				bind:value={lyricsText}
				placeholder="例如：ni hao shi jie — 或中文/假名：你好世界 / さくらさく"
				autocapitalize="off"></textarea>
			<span class="hint">
				使用空格分隔音节；中文汉字与日语假名会自动拆分。共 {syllables.length} 个音节 → 填入 {lyricTargets}
				个{project.selection.size ? '选中' : ''}音符（按时间顺序）。
			</span>
		</div>
		<label class="check">
			<input type="checkbox" bind:checked={splitRomaji} />
			将连写的罗马音自动拆分为音节（如 sakura → sa ku ra）
		</label>
		{#snippet footer()}
			<button class="btn" onclick={ui.closeDialog}>取消</button>
			<button
				class="btn primary"
				disabled={!syllables.length}
				onclick={() => {
					edit.applyLyrics(lyricsText, { romaji: splitRomaji });
					ui.closeDialog();
				}}>应用</button
			>
		{/snippet}
	</Dialog>
{:else if ui.dialog === 'lyric-doctor'}
	<LyricDoctor />
{:else if ui.dialog === 'tempo'}
	<Dialog title={tempoTick > 0 ? '变速点' : '曲速与拍号'} onclose={ui.closeDialog} width={380}>
		<div class="field">
			<label for="t-bpm">曲速 (BPM){tempoTick > 0 ? `（起始于 tick ${tempoTick}）` : ''}</label>
			<input id="t-bpm" type="number" min="20" max="400" step="0.1" bind:value={bpmInput} />
		</div>
		{#if tempoTick === 0}
			<div class="field">
				<span class="label">拍号</span>
				<div class="row">
					<input type="number" min="1" max="32" bind:value={numerator} aria-label="每小节拍数" />
					<span>/</span>
					<select bind:value={denominator} aria-label="拍号分母">
						{#each [2, 4, 8, 16] as d (d)}<option value={d}>{d}</option>{/each}
					</select>
				</div>
			</div>
		{/if}
		{#snippet footer()}
			{#if hasTempoHere}
				<button
					class="btn danger"
					onclick={() => {
						project.removeTempo(tempoTick);
						ui.closeDialog();
					}}>删除</button
				>
			{/if}
			<button class="btn" onclick={ui.closeDialog}>取消</button>
			<button class="btn primary" onclick={applyTempo}>应用</button>
		{/snippet}
	</Dialog>
{:else if ui.dialog === 'midi' && midiData}
	<Dialog title="导入 MIDI — 选择音轨" onclose={ui.closeDialog} width={440}>
		<div class="tracks">
			<button
				class="btn primary track"
				onclick={() => {
					ui.closeDialog();
					file.applyMidiAll(midiData.midi, midiData.fileName);
				}}
			>
				<strong>全部音轨</strong>
				<span class="hint">拆分为独立音轨导入</span>
			</button>
			{#each midiData.midi.tracks.filter((t) => t.noteCount > 0) as t (t.index)}
				<button
					class="btn track"
					onclick={() => {
						ui.closeDialog();
						file.applyMidi(midiData.midi, t.index, midiData.fileName);
					}}
				>
					<strong>{t.name}</strong>
					<span class="hint">{t.noteCount} 个音符</span>
				</button>
			{/each}
		</div>
	</Dialog>
{:else if ui.dialog === 'shortcuts'}
	<Dialog title="快捷键与手势" onclose={ui.closeDialog} width={560}>
		<table>
			<tbody>
				{#each SHORTCUTS as [keys, what] (keys)}
					<tr><th><kbd>{keys}</kbd></th><td>{what}</td></tr>
				{/each}
			</tbody>
		</table>
	</Dialog>
{:else if ui.dialog === 'about'}
	<Dialog title="关于 WebTAU" onclose={ui.closeDialog} width={460}>
		<div class="about">
			<img src={asset('favicon.png')} alt="" width="64" height="64" />
			<p>
				<strong>WebTAU + RynthV</strong> 是一款纯浏览器端运行的歌声合成工作站，支持 Synthesizer V（SV1
				/ SV2 / R1 / R2）与 UTAU 声库。全部推理与合成均在本地浏览器内完成，无需上传任何文件。
			</p>
			<p class="hint">
				引擎基于 RynthV WASM（SIMD128 / 多线程）、<a
					href="https://github.com/UtaUtaUtau/straycat-rs"
					target="_blank"
					rel="noreferrer">straycat-rs</a
				>、
				<a href="https://github.com/BiggieBoo18/Rust-WORLD" target="_blank" rel="noreferrer"
					>Rust-WORLD</a
				>
				与
				<a href="https://github.com/mmorise/World" target="_blank" rel="noreferrer">WORLD</a> 声码器。
			</p>
			<p>
				<a href="https://github.com/NightWorks-Studios/webtau" target="_blank" rel="noreferrer"
					>github.com/NightWorks-Studios/webtau</a
				>
				{#if voicebank.current}· 当前声库：{voicebank.current.name}{/if}
			</p>
		</div>
	</Dialog>
{/if}

<style>
	h3 {
		margin: 14px 0 8px;
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
	h3:first-child {
		margin-top: 4px;
	}
	.plugins {
		display: grid;
		gap: 4px;
		margin: 6px 0 12px;
	}
	.plugin {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 6px 4px;
		border-radius: 8px;
	}
	.plugin span {
		display: grid;
		gap: 2px;
	}
	.plugin small {
		color: var(--muted);
		font-size: 12px;
		line-height: 1.35;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
	}
	textarea {
		resize: vertical;
		font-size: 15px;
	}
	.tracks {
		display: grid;
		gap: 8px;
		padding-top: 6px;
	}
	.track {
		justify-content: space-between;
		min-height: 48px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th {
		text-align: left;
		padding: 5px 12px 5px 0;
		white-space: nowrap;
		font-weight: 400;
	}
	td {
		padding: 5px 0;
		color: var(--muted);
	}
	tr + tr {
		border-top: 1px solid var(--border);
	}
	kbd {
		font-family: inherit;
		font-size: 12px;
		background: var(--panel-3);
		border: 1px solid var(--border);
		border-radius: 6px;
		padding: 2px 7px;
	}
	.about {
		display: grid;
		gap: 6px;
		justify-items: center;
		text-align: center;
	}
	.about img {
		border-radius: 14px;
	}
	.about a {
		color: var(--accent);
	}
	.about p {
		margin: 4px 0;
	}
</style>
