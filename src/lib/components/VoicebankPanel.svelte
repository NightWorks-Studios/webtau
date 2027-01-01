<script lang="ts">
	import Icon from './Icon.svelte';
	import { voicebank } from '#lib/state/voicebank.svelte';
	import { project } from '#lib/state/project.svelte';
	import { settings } from '#lib/state/settings.svelte';
	import { ui } from '#lib/state/ui.svelte';
	import { edit } from '#lib/state/commands';
	import { mountRynthvSharedResources } from '#lib/render/rynthv';
	import { rynthvState } from '#lib/render/rynthv-state.svelte';
	import type { RynthvLanguage } from '#lib/render/rynthv-phonemes';

	let archiveInput = $state<HTMLInputElement>();
	let folderInput = $state<HTMLInputElement>();
	let flatModelsInput = $state<HTMLInputElement>();
	let dictsInput = $state<HTMLInputElement>();
	let mountingShared = $state(false);
	let query = $state('');

	const vb = $derived(voicebank.current);
	const stats = $derived(voicebank.stats);
	const percent = $derived(stats.total ? Math.round((stats.ready / stats.total) * 100) : 0);
	const rParams = $derived(rynthvState.params);
	const rRuntime = $derived(rynthvState.runtime);

	const found = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const all = vb?.aliases ?? [];
		return (q ? all.filter((a) => a.toLowerCase().includes(q)) : all).slice(0, 150);
	});

	function chosen(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		if (files.length) void voicebank.load(files);
	}

	async function chosenShared(kind: 'flat-models' | 'dictionaries', e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		if (!files.length || mountingShared) return;
		mountingShared = true;
		try {
			const count = await mountRynthvSharedResources(kind, files);
			ui.toast(
				kind === 'flat-models'
					? `Mounted ${count} SV Flat model file(s) to VFS.`
					: `Mounted ${count} dictionary file(s) to VFS.`,
				'success'
			);
		} catch (err) {
			ui.error(err instanceof Error ? err.message : 'Failed to mount shared resources.');
		} finally {
			mountingShared = false;
		}
	}

	function useAlias(alias: string) {
		if (project.selection.size) project.updateSelected({ lyric: alias });
		else {
			settings.data.defaultLyric = alias;
			ui.toast(`New notes will use “${alias}”.`);
		}
	}

	function setNum(
		key:
			| 'loudness'
			| 'tension'
			| 'breathiness'
			| 'gender'
			| 'tone_shift'
			| 'consonant_strength'
			| 'consonant_duration'
			| 'unison_count'
			| 'unison_spacing',
		e: Event
	) {
		const v = Number((e.currentTarget as HTMLInputElement).value);
		if (Number.isFinite(v)) rynthvState.set(key, v);
	}

	function setVocalMode(mode: string, e: Event) {
		const v = Number((e.currentTarget as HTMLInputElement).value);
		if (Number.isFinite(v)) rynthvState.setVocalMode(mode, v);
	}

	function setLang(e: Event) {
		const v = (e.currentTarget as HTMLSelectElement).value as RynthvLanguage;
		rynthvState.set('language', v);
	}
</script>

<div class="panel">
	<div class="actions">
		<button class="btn primary" disabled={voicebank.loading} onclick={() => archiveInput?.click()}>
			<Icon name="upload" size={18} /> Open VB
		</button>
		<button class="btn" disabled={voicebank.loading} onclick={() => folderInput?.click()}>
			<Icon name="folder" size={18} /> Folder
		</button>
		<input
			bind:this={archiveInput}
			type="file"
			accept=".svpk,.nofs,.zip,application/zip"
			hidden
			onchange={chosen}
		/>
		<input bind:this={folderInput} type="file" webkitdirectory hidden onchange={chosen} />
		<input
			bind:this={flatModelsInput}
			type="file"
			webkitdirectory
			hidden
			onchange={(e) => chosenShared('flat-models', e)}
		/>
		<input
			bind:this={dictsInput}
			type="file"
			webkitdirectory
			hidden
			onchange={(e) => chosenShared('dictionaries', e)}
		/>
	</div>
	<p class="hint">…or drop a voicebank (.svpk, .nofs, .zip, or folder) anywhere on the window.</p>

	{#if voicebank.loading}
		<div class="loading"><span class="spinner"></span> {ui.status}</div>
	{/if}

	{#if vb}
		<div class="card">
			{#if vb.image}<img src={vb.image} alt="" class="portrait" />{/if}
			<div class="meta">
				<strong>{vb.name}</strong>
				{#if vb.character.get('author')}<span class="muted">by {vb.character.get('author')}</span
					>{/if}
				{#if vb.kind === 'rynthv'}
					<span class="muted">
						RynthV {rRuntime.voiceFamily || 'Neural'} ·
						{rRuntime.simd128 ? 'SIMD128' : 'Scalar'} ·
						{rRuntime.threads}T
					</span>
					{#if rRuntime.lastRenderMs !== null}
						<span class="muted">Last synth: {Math.round(rRuntime.lastRenderMs)} ms</span>
					{/if}
				{:else}
					<span class="muted">{vb.aliases.length} aliases · {vb.samples.size} samples</span>
					{#if vb.generatedOto}
						<span class="warn"
							><Icon name="alert" size={14} /> oto.ini generated from file names</span
						>
					{/if}
				{/if}
			</div>
		</div>

		{#if vb.kind === 'rynthv'}
			<section class="rynthv-section">
				<div class="sec-head">
					<h3>Language</h3>
				</div>
				<select
					class="select"
					value={rParams.language}
					onchange={setLang}
					aria-label="Voice language"
				>
					<option value="mandarin">Mandarin (普通话)</option>
					<option value="japanese">Japanese (日本語)</option>
					<option value="english">English</option>
					<option value="cantonese">Cantonese (粤语)</option>
					<option value="spanish">Spanish</option>
				</select>
				<p class="hint">
					Type Hanzi/Pinyin/Hiragana directly, or prefix with <code>/</code> for explicit phones
					(e.g. <code>/n i</code>).
				</p>
			</section>

			{#if !rRuntime.isStandard}
				{#if rRuntime.availableVocalModes.length}
					<section class="rynthv-section">
						<div class="sec-head">
							<h3>Vocal Modes</h3>
						</div>
						{#each rRuntime.availableVocalModes as mode (mode)}
							<label class="param">
								<span>{mode}</span>
								<span class="val">{Math.round((rParams.vocalModes[mode] ?? 0) * 100)}%</span>
								<input
									type="range"
									min="0"
									max="1.5"
									step="0.05"
									value={rParams.vocalModes[mode] ?? 0}
									oninput={(e) => setVocalMode(mode, e)}
								/>
							</label>
						{/each}
					</section>
				{/if}

				<section class="rynthv-section">
					<div class="sec-head">
						<h3>Voice Parameters</h3>
						<button class="reset-btn" onclick={() => rynthvState.resetParameters()}>Reset</button>
					</div>

					<label class="param">
						<span>Loudness</span>
						<span class="val">{rParams.loudness.toFixed(1)} dB</span>
						<input
							type="range"
							min="-12"
							max="12"
							step="0.5"
							value={rParams.loudness}
							oninput={(e) => setNum('loudness', e)}
						/>
					</label>

					<label class="param">
						<span>Tension</span>
						<span class="val">{rParams.tension.toFixed(2)}</span>
						<input
							type="range"
							min="-1"
							max="1"
							step="0.05"
							value={rParams.tension}
							oninput={(e) => setNum('tension', e)}
						/>
					</label>

					<label class="param">
						<span>Breathiness</span>
						<span class="val">{rParams.breathiness.toFixed(2)}</span>
						<input
							type="range"
							min="-1"
							max="1"
							step="0.05"
							value={rParams.breathiness}
							oninput={(e) => setNum('breathiness', e)}
						/>
					</label>

					<label class="param">
						<span>Gender</span>
						<span class="val">{rParams.gender.toFixed(2)}</span>
						<input
							type="range"
							min="-1"
							max="1"
							step="0.05"
							value={rParams.gender}
							oninput={(e) => setNum('gender', e)}
						/>
					</label>

					<label class="param">
						<span>Tone Shift</span>
						<span class="val">{Math.round(rParams.tone_shift)} ct</span>
						<input
							type="range"
							min="-400"
							max="400"
							step="10"
							value={rParams.tone_shift}
							oninput={(e) => setNum('tone_shift', e)}
						/>
					</label>

					<label class="param">
						<span>Consonant Strength</span>
						<span class="val">{rParams.consonant_strength.toFixed(2)}</span>
						<input
							type="range"
							min="-0.5"
							max="0.5"
							step="0.05"
							value={rParams.consonant_strength}
							oninput={(e) => setNum('consonant_strength', e)}
						/>
					</label>

					<label class="param">
						<span>Consonant Duration</span>
						<span class="val">{rParams.consonant_duration.toFixed(2)}</span>
						<input
							type="range"
							min="-0.9"
							max="0.9"
							step="0.05"
							value={rParams.consonant_duration}
							oninput={(e) => setNum('consonant_duration', e)}
						/>
					</label>
				</section>

				<section class="rynthv-section">
					<div class="sec-head">
						<h3>Unison</h3>
					</div>

					<label class="param">
						<span>Voices</span>
						<span class="val">{rParams.unison_count}</span>
						<input
							type="range"
							min="1"
							max="5"
							step="1"
							value={rParams.unison_count}
							oninput={(e) => setNum('unison_count', e)}
						/>
					</label>

					<label class="param">
						<span>Spacing</span>
						<span class="val">{rParams.unison_spacing.toFixed(2)}</span>
						<input
							type="range"
							min="0"
							max="1"
							step="0.05"
							value={rParams.unison_spacing}
							oninput={(e) => setNum('unison_spacing', e)}
						/>
					</label>
				</section>
			{/if}
		{:else}
			<section>
				<h3>Sample analysis</h3>
				<div
					class="meter"
					role="progressbar"
					aria-valuenow={percent}
					aria-valuemin="0"
					aria-valuemax="100"
				>
					<div class="fill" style:width="{percent}%"></div>
				</div>
				<div class="meter-text">
					<span>{stats.ready} / {stats.total} analyzed</span>
					{#if stats.fromCache}<span class="muted">· {stats.fromCache} from cache</span>{/if}
					{#if stats.failed}<span class="warn">· {stats.failed} failed</span>{/if}
				</div>
				<p class="hint">
					Samples are analyzed on demand when you press Play, and cached in your browser for next
					time.
				</p>
				{#if voicebank.warmingUp}
					<button class="btn" onclick={() => voicebank.stopAnalysis()}
						>Pause background analysis</button
					>
				{:else if stats.ready < stats.total}
					<button class="btn" onclick={() => voicebank.analyzeAll()}>Analyze everything now</button>
				{/if}
			</section>

			<section>
				<h3>Aliases</h3>
				<input
					type="text"
					placeholder="Search aliases…"
					bind:value={query}
					aria-label="Search aliases"
				/>
				<div class="chips">
					{#each found as alias (alias)}
						<button class="chip" onclick={() => useAlias(alias)} ondblclick={edit.appendNote}
							>{alias}</button
						>
					{/each}
				</div>
				<p class="hint">
					{project.selection.size
						? 'Click an alias to apply it to the selected notes.'
						: 'Click an alias to use it for new notes.'}
				</p>
			</section>
		{/if}
	{:else if !voicebank.loading}
		<div class="empty">
			<Icon name="mic" size={30} />
			<p>No voicebank loaded</p>
			<span class="hint"
				>Supports Synthesizer V (SV1 AI, SV2 AI/AI2, R1/R2 STD, SV Flat) via RynthV WASM and UTAU
				(.zip / folder).</span
			>
		</div>
	{/if}

	<details class="shared-box">
		<summary>SV Flat Models & Dictionaries</summary>
		<div class="shared-body">
			<p class="hint">
				For SV Flat voicebanks, mount the shared Flat models folder first before opening the voice.
			</p>
			<div class="shared-actions">
				<button class="btn" disabled={mountingShared} onclick={() => flatModelsInput?.click()}>
					Flat Models{rRuntime.flatModelFiles ? ` (${rRuntime.flatModelFiles})` : ''}
				</button>
				<button class="btn" disabled={mountingShared} onclick={() => dictsInput?.click()}>
					Dictionaries{rRuntime.dictionaryFiles ? ` (${rRuntime.dictionaryFiles})` : ''}
				</button>
			</div>
		</div>
	</details>
</div>

<style>
	.panel {
		padding: 14px;
		display: grid;
		gap: 12px;
		align-content: start;
	}
	.actions {
		display: flex;
		gap: 8px;
	}
	.actions .btn {
		flex: 1;
	}
	.card {
		position: relative;
		display: flex;
		gap: 14px;
		padding: 14px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background:
			radial-gradient(220px circle at 0% 0%, rgba(255, 61, 143, 0.12), transparent 70%),
			var(--surface);
		box-shadow:
			var(--inset),
			0 8px 24px rgba(0, 0, 0, 0.35);
	}
	.portrait {
		width: 68px;
		height: 68px;
		border-radius: 14px;
		object-fit: cover;
		flex: none;
		box-shadow:
			0 0 0 1px rgba(255, 255, 255, 0.12),
			0 8px 22px rgba(0, 0, 0, 0.5),
			0 0 26px rgba(255, 61, 143, 0.22);
	}
	.meta {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.meta strong {
		font-size: 16px;
		font-weight: 700;
		overflow-wrap: anywhere;
		background: linear-gradient(135deg, #fff 0%, #ffc2da 100%);
		-webkit-background-clip: text;
		background-clip: text;
		-webkit-text-fill-color: transparent;
	}
	.muted {
		color: var(--muted);
		font-size: 12px;
	}
	.warn {
		color: var(--warn);
		font-size: 12px;
		display: inline-flex;
		gap: 4px;
		align-items: center;
	}
	h3 {
		margin: 0 0 8px;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: var(--accent-2);
	}
	.sec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 6px;
	}
	.sec-head h3 {
		margin: 0;
	}
	.reset-btn {
		padding: 2px 8px;
		border-radius: 6px;
		font-size: 11px;
		color: var(--muted);
		background: var(--surface-hi);
		border: 1px solid var(--border);
	}
	.reset-btn:hover {
		color: var(--text);
		border-color: var(--border-strong);
	}
	.rynthv-section {
		display: grid;
		gap: 8px;
	}
	.select {
		width: 100%;
		padding: 6px 10px;
		border-radius: 8px;
		background: var(--surface-hi);
		border: 1px solid var(--border);
		color: var(--text);
		font-size: 13px;
	}
	.param {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 4px 8px;
		font-size: 12px;
		align-items: center;
	}
	.param .val {
		font-variant-numeric: tabular-nums;
		color: var(--muted);
		font-size: 11px;
	}
	.param input[type='range'] {
		grid-column: 1 / -1;
		width: 100%;
		accent-color: var(--accent);
	}
	.shared-box {
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 8px 10px;
		background: var(--surface);
		font-size: 12px;
	}
	.shared-box summary {
		cursor: pointer;
		color: var(--muted);
		font-weight: 600;
		user-select: none;
	}
	.shared-body {
		display: grid;
		gap: 8px;
		margin-top: 8px;
	}
	.shared-actions {
		display: flex;
		gap: 6px;
	}
	.shared-actions .btn {
		flex: 1;
		font-size: 12px;
		padding: 6px 8px;
	}
	.meter {
		height: 8px;
		border-radius: 4px;
		background: var(--panel-2);
		border: 1px solid var(--border);
		box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.5);
		overflow: hidden;
	}
	.fill {
		height: 100%;
		background: var(--accent-grad);
		box-shadow: 0 0 12px rgba(255, 61, 143, 0.6);
		transition: width 0.2s;
	}
	.meter-text {
		display: flex;
		gap: 6px;
		margin: 6px 0;
		font-size: 12px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-top: 8px;
		max-height: 260px;
		overflow-y: auto;
	}
	.chip {
		padding: 3px 11px;
		border-radius: 999px;
		background: var(--surface-hi);
		border: 1px solid var(--border);
		font-size: 12px;
		min-height: 28px;
		transition:
			background 0.15s,
			border-color 0.15s,
			box-shadow 0.15s;
	}
	.chip:hover {
		background: var(--accent-grad);
		border-color: transparent;
		color: var(--accent-contrast);
		box-shadow: var(--glow);
	}
	.empty {
		display: grid;
		justify-items: center;
		gap: 4px;
		padding: 32px 14px;
		text-align: center;
		color: var(--muted);
		border: 1px dashed var(--border-strong);
		border-radius: 14px;
		background: radial-gradient(240px circle at 50% 0%, rgba(255, 61, 143, 0.08), transparent 70%);
	}
	.empty p {
		margin: 4px 0 0;
		color: var(--text);
		font-weight: 600;
	}
	.loading {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 13px;
	}
	.spinner {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		border: 2px solid var(--panel-3);
		border-top-color: var(--accent);
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.hint {
		margin: 0;
	}
	.hint code {
		font-size: 11px;
		padding: 1px 4px;
		border-radius: 4px;
		background: var(--surface-hi);
	}
</style>
