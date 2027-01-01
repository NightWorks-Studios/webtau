import { loadFromEntry, loadFromFileList } from '#lib/voicebank/loader';
import { AliasIndex } from '#lib/voicebank/alias-index';
import type { Voicebank } from '#lib/voicebank/types';
import type { AnalysisStats } from '#lib/engine/analysis';
import { getEngine, onEngineStats } from './engine';
import { renderers } from './renderers';
import { project } from './project.svelte';
import { settings } from './settings.svelte';
import { ui } from './ui.svelte';

const EMPTY_STATS: AnalysisStats = { total: 0, ready: 0, fromCache: 0, failed: 0, running: 0 };

class VoicebankState {
	current = $state.raw<Voicebank | null>(null);
	loading = $state(false);
	stats = $state<AnalysisStats>(EMPTY_STATS);
	/** Changes whenever a different voicebank is loaded: invalidates rendered audio. */
	revision = $state(0);
	warmingUp = $state(false);
	/** Called after a voicebank was loaded (other modules react without this one knowing them). */
	readonly loadedListeners: (() => void)[] = [];

	constructor() {
		onEngineStats((s) => (this.stats = s));
	}

	aliases = $derived(this.current?.aliases ?? []);
	/** What the loaded voicebank can sing, for matching lyrics (null while none is loaded). */
	index = $derived.by(() => {
		const vb = this.current;
		if (!vb || !vb.aliases.length) return null;
		return new AliasIndex(vb.aliases, vb.prefixMap ? new TextDecoder().decode(vb.prefixMap) : null);
	});

	async load(source: File[] | FileSystemEntry) {
		if (this.loading) return;
		this.loading = true;
		try {
			const status = (m: string) => ui.setStatus(m);
			const vb = Array.isArray(source)
				? await loadFromFileList(source, status)
				: await loadFromEntry(source, status);

			status(vb.kind === 'rynthv' ? '正在加载 RynthV 神经网络引擎…' : '正在解析声库…');
			if (this.current?.image) URL.revokeObjectURL(this.current.image);
			const usable = renderers.all().filter((r) => r.supports(vb));
			if (!usable.length) throw new Error('没有支持该类型声库的合成引擎。');
			for (const renderer of usable) await renderer.load(vb);

			// Automatically switch tracks whose current renderer cannot sing this voicebank.
			const preferredId = usable[0].id;
			const needsSwitch = project.tracks.some((t) => !renderers.forTrack(t).supports(vb));
			if (needsSwitch) {
				project.tracks = project.tracks.map((t) =>
					renderers.forTrack(t).supports(vb) ? t : { ...t, renderer: preferredId }
				);
				project.revision++;
			}

			this.current = vb;
			this.revision++;
			project.voicebankName = vb.name;

			if (vb.kind === 'rynthv') {
				const family = vb.rynthv?.voiceFamily ?? 'Neural';
				const lang = vb.rynthv?.defaultLanguage ?? 'mandarin';
				ui.toast(`已加载 RynthV 声库“${vb.name}”（${family} · ${lang}）`, 'success');
			} else {
				ui.toast(
					`已加载声库“${vb.name}”：共 ${vb.aliases.length} 条音素别名` +
						(vb.generatedOto ? '（已自动生成 oto.ini）' : ''),
					'success'
				);
			}
			for (const listener of this.loadedListeners) listener();

			if (vb.kind === 'utau' && settings.data.backgroundAnalysis) {
				this.warmingUp = true;
				(await getEngine()).warmUp(() => {
					this.warmingUp = false;
					ui.setStatus(`声库“${vb.name}”的全部采样已分析完成。`);
				});
			}
		} catch (error) {
			ui.error(error instanceof Error ? error.message : '加载声库失败。');
		} finally {
			this.loading = false;
		}
	}

	async analyzeAll() {
		if (this.current?.kind !== 'utau') return;
		const engine = await getEngine();
		this.warmingUp = true;
		engine.warmUp(() => (this.warmingUp = false));
	}

	async stopAnalysis() {
		(await getEngine()).stopWarmUp();
		this.warmingUp = false;
	}
}

export const voicebank = new VoicebankState();
