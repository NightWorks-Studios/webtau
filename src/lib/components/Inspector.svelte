<script lang="ts">
	import Icon from './Icon.svelte';
	import Stepper from './Stepper.svelte';
	import { DEFAULT_VIBRATO, gridTicks, noteEnd, noteName } from '#lib/core/music';
	import { getFlag, setFlag } from '#lib/core/flags';
	import { PPQ, type Note } from '#lib/core/types';
	import { pitch } from '#lib/state/commands';
	import { lyrics } from '#lib/state/lyrics.svelte';
	import { project } from '#lib/state/project.svelte';
	import { settings } from '#lib/state/settings.svelte';
	import { ui } from '#lib/state/ui.svelte';
	import { voicebank } from '#lib/state/voicebank.svelte';

	const sel = $derived(project.selectedNotes);
	const count = $derived(sel.length);
	const step = $derived(gridTicks(settings.data.gridDivision));

	/** Value shared by all selected notes, or undefined when they differ. */
	function common<K extends keyof Note>(key: K): Note[K] | undefined {
		if (!sel.length) return undefined;
		const first = sel[0][key];
		return sel.every((n) => n[key] === first) ? first : undefined;
	}

	const apply = (patch: Partial<Note>, key?: string) =>
		project.updateSelected(patch, key ?? Object.keys(patch)[0]);

	const lyric = $derived(common('lyric'));
	let lyricQuery = $state('');
	const lyricOptions = $derived(sel[0] ? lyrics.suggestFor(lyricQuery, sel[0].pitch, 80) : []);
	/** How the lyric of a single selected note resolves (nothing is shown for mixed selections). */
	const lyricStatus = $derived(sel.length === 1 ? lyrics.resolutionOf(sel[0].id) : undefined);
	const midi = $derived(common('pitch'));
	const length = $derived(common('length'));
	const tick = $derived(common('tick'));
	const velocity = $derived(common('velocity'));
	const volume = $derived(common('volume'));
	const modulation = $derived(common('modulation'));
	const flags = $derived(common('flags'));

	const breath = $derived(flags === undefined ? undefined : getFlag(flags, 'B'));
	const pitchOffset = $derived(flags === undefined ? undefined : getFlag(flags, 't'));

	const FLAG_SLIDERS = [
		{ flag: 'g', label: '性别 (g)：− 低沉，+ 明亮', min: -100, max: 100, step: 1 },
		{ flag: 'A', label: '音量随音高变化 (A)', min: -100, max: 100, step: 1 },
		{ flag: 'fe', label: '尾音气泡音时长 (fe, ms)', min: 0, max: 800, step: 10 }
	];

	const vib = $derived(sel.length && sel.every((n) => n.vibrato) ? sel[0].vibrato : null);
	const anyVib = $derived(sel.some((n) => n.vibrato));

	const measureTicks = $derived(project.ticksPerMeasure());
	const startLabel = $derived.by(() => {
		if (tick === undefined) return '混合';
		const bar = Math.floor(tick / measureTicks) + 1;
		const beatTicks = measureTicks / project.timeSignature.numerator;
		const beat = Math.floor((tick % measureTicks) / beatTicks) + 1;
		const rest = Math.round(tick % beatTicks);
		return `第 ${bar} 小节 · 第 ${beat} 拍${rest ? ` + ${rest}` : ''}`;
	});

	const durationMs = $derived.by(() => {
		if (length === undefined || tick === undefined) return undefined;
		const map = project.tempoMap;
		return Math.round(map.tickToMs(tick + length) - map.tickToMs(tick));
	});

	const totalMs = $derived(project.tempoMap.tickToMs(project.songEnd));

	function patchFlag(name: string, value: number | undefined) {
		project.edit(
			(notes) =>
				notes.map((n) =>
					project.selection.has(n.id) ? { ...n, flags: setFlag(n.flags, name, value) } : n
				),
			{ coalesce: `flag-${name}` }
		);
	}

	function setVibrato(patch: Partial<NonNullable<Note['vibrato']>>) {
		project.edit(
			(notes) =>
				notes.map((n) =>
					project.selection.has(n.id)
						? { ...n, vibrato: { ...(n.vibrato ?? DEFAULT_VIBRATO), ...patch } }
						: n
				),
			{ coalesce: 'vibrato' }
		);
	}

	const fmtTime = (ms: number) =>
		`${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
</script>

<div class="inspector">
	{#if count === 0}
		<h2>工程</h2>
		<div class="field">
			<label for="proj-name">名称</label>
			<input
				id="proj-name"
				type="text"
				bind:value={project.name}
				onchange={() => (project.dirty = true)}
			/>
		</div>
		<div class="field">
			<span class="label">曲速</span>
			<Stepper
				label="曲速"
				value={project.primaryTempo}
				min={20}
				max={400}
				step={1}
				suffix="BPM"
				onchange={(v) => project.setTempo(v, 0)}
			/>
			{#if project.tempos.length > 1}
				<span class="hint">时间标尺上还有 {project.tempos.length - 1} 处变速。</span>
			{/if}
		</div>
		<h3>音轨</h3>
		<div class="tracks">
			{#each project.tracks as t (t.id)}
				<div class="track" class:active={t.id === project.activeTrack}>
					<button
						class="swatch"
						title="设为当前音轨"
						aria-label="将 {t.name} 设为当前音轨"
						onclick={() => (project.activeTrack = t.id)}
					>
						<span class="dot" style:background={t.color}></span>
					</button>
					<input
						type="text"
						value={t.name}
						aria-label="音轨名称"
						onchange={(e) =>
							e.currentTarget.value.trim() &&
							project.updateTrack(t.id, { name: e.currentTarget.value.trim() })}
					/>
					<button
						class="icon-btn small"
						class:active={t.mute}
						title="静音"
						aria-label="静音 {t.name}"
						aria-pressed={t.mute}
						onclick={() => project.updateTrack(t.id, { mute: !t.mute })}>M</button
					>
					<button
						class="icon-btn small"
						class:active={t.solo}
						title="独奏"
						aria-label="独奏 {t.name}"
						aria-pressed={t.solo}
						onclick={() => project.updateTrack(t.id, { solo: !t.solo })}>S</button
					>
					<button
						class="icon-btn small"
						title="删除音轨"
						aria-label="删除 {t.name}"
						disabled={project.tracks.length < 2}
						onclick={() =>
							confirm(`确定删除音轨“${t.name}”及其所有音符吗？`) && project.removeTrack(t.id)}
					>
						<Icon name="trash" size={15} />
					</button>
					<input
						class="vol"
						type="range"
						min="0"
						max="150"
						value={t.volume}
						aria-label="{t.name} 音量"
						oninput={(e) =>
							project.updateTrack(t.id, { volume: Number(e.currentTarget.value) }, `vol-${t.id}`)}
					/>
				</div>
			{/each}
			<button class="btn" onclick={() => project.addTrack()}
				><Icon name="plus" size={16} /> 添加音轨</button
			>
		</div>
		<div class="field">
			<span class="label">概览</span>
			<span class="hint">
				{project.notes.length} 个音符 · {fmtTime(totalMs)} · {project.timeSignature
					.numerator}/{project.timeSignature.denominator}
			</span>
			{#if project.voicebankName}
				<span class="hint"
					>声库：{voicebank.current?.name ?? `${project.voicebankName}（未加载）`}</span
				>
			{/if}
		</div>
		<p class="hint">
			选中音符以编辑歌词、时值、表现力与音高。使用画笔工具拖动绘制音符；触屏设备上可双指滚动与缩放。
		</p>
	{:else}
		<h2>{count === 1 ? '音符' : `${count} 个音符`}</h2>

		<div class="field">
			<label for="lyric">歌词</label>
			<input
				id="lyric"
				type="text"
				list="alias-list"
				autocomplete="off"
				autocapitalize="off"
				value={lyric ?? ''}
				placeholder={lyric === undefined ? '混合' : ''}
				oninput={(e) => (lyricQuery = e.currentTarget.value)}
				onchange={(e) =>
					e.currentTarget.value.trim() && apply({ lyric: e.currentTarget.value.trim() })}
			/>
			<datalist id="alias-list">
				{#each lyricOptions as s (s.alias)}
					<option value={s.alias} label={s.hint ? `${s.alias} · ${s.hint}` : s.alias}></option>
				{/each}
			</datalist>
			{#if lyricStatus}
				{#if lyricStatus.status === 'missing'}
					<span class="warn"
						>当前声库中未找到该歌词。
						{#if lyricStatus.suggestions.length}
							试试
							<button
								class="link"
								onclick={() => apply({ lyric: lyricStatus.suggestions[0].alias })}
								>{lyricStatus.suggestions[0].alias}</button
							>
							或
						{/if}
						<button class="link" onclick={() => ui.openDialog('lyric-doctor')}>批量修复…</button>
					</span>
				{:else if lyricStatus.status === 'mapped'}
					<span class="hint">实际演唱为“{lyricStatus.alias}”。</span>
				{/if}
			{/if}
		</div>

		{#if project.tracks.length > 1}
			<div class="field">
				<label for="note-track">所属音轨</label>
				<select
					id="note-track"
					value={common('track') ?? ''}
					onchange={(e) => project.moveSelectionToTrack(e.currentTarget.value)}
				>
					{#if common('track') === undefined}<option value="" disabled>混合</option>{/if}
					{#each project.tracks as t (t.id)}
						<option value={t.id}>{t.name}</option>
					{/each}
				</select>
			</div>
		{/if}

		<div class="grid2">
			<div class="field">
				<span class="label">音高 {midi !== undefined ? `· ${noteName(midi)}` : ''}</span>
				<Stepper
					label="音高"
					value={midi}
					mixed={midi === undefined}
					min={12}
					max={119}
					onchange={(v) => apply({ pitch: Math.round(v) })}
				/>
			</div>
			<div class="field">
				<span class="label">时值 {durationMs !== undefined ? `· ${durationMs} ms` : ''}</span>
				<Stepper
					label="时值"
					value={length}
					mixed={length === undefined}
					min={15}
					{step}
					suffix="t"
					onchange={(v) => apply({ length: Math.round(v) })}
				/>
			</div>
		</div>

		<div class="field">
			<span class="label">起始位置 · {startLabel}</span>
			<Stepper
				label="起始位置"
				value={tick}
				mixed={tick === undefined}
				min={0}
				{step}
				suffix="t"
				onchange={(v) => apply({ tick: Math.round(v) })}
			/>
			<span class="hint"
				>每四分音符 {PPQ} ticks。最后一个音符结束于 {sel.length ? Math.max(...sel.map(noteEnd)) : 0} t。</span
			>
		</div>

		<h3>表现力</h3>
		{#each [{ key: 'velocity', label: '辅音速度 (Velocity)', value: velocity }, { key: 'volume', label: '音量 (Volume)', value: volume }, { key: 'modulation', label: '调制 (Modulation)', value: modulation }] as p (p.key)}
			<div class="field">
				<span class="label">{p.label} · {p.value ?? '混合'}</span>
				<input
					type="range"
					min="0"
					max="200"
					step="1"
					value={p.value ?? 100}
					aria-label={p.label}
					oninput={(e) => apply({ [p.key]: Number(e.currentTarget.value) } as Partial<Note>, p.key)}
				/>
			</div>
		{/each}

		<h3>UTAU 参数标记</h3>
		<div class="field">
			<span class="label">气声 (B) · {breath ?? '默认'}</span>
			<input
				type="range"
				min="0"
				max="100"
				value={breath ?? 50}
				aria-label="气声"
				oninput={(e) => patchFlag('B', Number(e.currentTarget.value))}
			/>
		</div>
		<div class="field">
			<span class="label">音高偏移 (t, 音分) · {pitchOffset ?? 0}</span>
			<input
				type="range"
				min="-600"
				max="600"
				step="5"
				value={pitchOffset ?? 0}
				aria-label="音高偏移"
				oninput={(e) => patchFlag('t', Number(e.currentTarget.value) || undefined)}
			/>
		</div>
		{#each FLAG_SLIDERS as f (f.flag)}
			{@const value = flags === undefined ? undefined : getFlag(flags, f.flag)}
			<div class="field">
				<span class="label">{f.label} · {value ?? '关闭'}</span>
				<input
					type="range"
					min={f.min}
					max={f.max}
					step={f.step}
					value={value ?? 0}
					aria-label={f.label}
					oninput={(e) => patchFlag(f.flag, Number(e.currentTarget.value) || undefined)}
				/>
			</div>
		{/each}
		<div class="field">
			<label for="flags">原始标记 (Flags)</label>
			<input
				id="flags"
				type="text"
				autocapitalize="off"
				spellcheck="false"
				value={flags ?? ''}
				placeholder={flags === undefined ? '混合' : '例如 B30t50'}
				onchange={(e) => apply({ flags: e.currentTarget.value.trim() })}
			/>
		</div>

		<h3>音高</h3>
		<div class="row wrap">
			<button class="btn" onclick={() => pitch.portamento()}>自动滑音</button>
			<button class="btn" onclick={() => pitch.clear()}>清除曲线</button>
			<button class="btn" onclick={() => ui.setStatus('请选择音高工具以编辑曲线')} disabled>
				{sel.some((n) => n.pitchPoints.length)
					? `${sel.reduce((n, s) => n + s.pitchPoints.length, 0)} 个控制点`
					: '无曲线'}
			</button>
		</div>
		<label class="check">
			<input
				type="checkbox"
				checked={anyVib}
				onchange={(e) => pitch.vibrato(e.currentTarget.checked)}
			/>
			颤音
		</label>
		{#if vib}
			{#each [{ k: 'length', label: '长度', min: 0, max: 100, unit: '%' }, { k: 'period', label: '周期', min: 60, max: 500, unit: 'ms' }, { k: 'depth', label: '深度', min: 0, max: 200, unit: 'c' }, { k: 'fadeIn', label: '淡入', min: 0, max: 100, unit: '%' }, { k: 'fadeOut', label: '淡出', min: 0, max: 100, unit: '%' }, { k: 'phase', label: '相位', min: 0, max: 100, unit: '%' }] as v (v.k)}
				<div class="field">
					<span class="label">{v.label} · {vib[v.k as keyof typeof vib]}{v.unit}</span>
					<input
						type="range"
						min={v.min}
						max={v.max}
						value={vib[v.k as keyof typeof vib]}
						aria-label={v.label}
						oninput={(e) => setVibrato({ [v.k]: Number(e.currentTarget.value) })}
					/>
				</div>
			{/each}
		{/if}
	{/if}
</div>

<style>
	.inspector {
		padding: 14px;
	}
	h2 {
		margin: 0 0 16px;
		padding-bottom: 12px;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.16em;
		color: var(--muted);
		border-bottom: 1px solid var(--border);
	}
	h3 {
		margin: 22px 0 10px;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: var(--accent-2);
	}
	.tracks {
		display: grid;
		gap: 10px;
		margin-bottom: 14px;
	}
	.track {
		display: grid;
		grid-template-columns: var(--hit) 1fr auto auto auto;
		align-items: center;
		gap: 4px 6px;
		align-items: center;
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--panel-2);
	}
	.track.active {
		border-color: var(--accent);
		box-shadow: var(--glow);
	}
	.track .vol {
		grid-column: 2 / -1;
	}
	.swatch {
		width: var(--hit);
		height: var(--hit);
		display: grid;
		place-items: center;
	}
	.swatch .dot {
		width: 22px;
		height: 22px;
		border-radius: 50%;
		box-shadow:
			0 0 0 2px var(--panel),
			0 0 10px currentColor;
	}
	.icon-btn.small {
		width: max(30px, calc(var(--hit) - 6px));
		height: max(30px, calc(var(--hit) - 6px));
		font-size: 12px;
		font-weight: 700;
	}
	.grid2 {
		display: grid;
		grid-template-columns: 1fr;
	}
	.warn {
		color: var(--warn);
		font-size: 12px;
	}
	.link {
		color: inherit;
		text-decoration: underline;
		padding: 0;
		font: inherit;
	}
	.wrap {
		flex-wrap: wrap;
		margin-bottom: 8px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 8px 0;
		min-height: var(--hit);
	}
	.label {
		font-size: 12px;
		color: var(--muted);
		font-weight: 600;
	}
</style>
