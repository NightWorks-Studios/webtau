import type { Entry, StatusFn } from './loader';
import { hashString } from './loader';
import type { RynthvVoiceData, Voicebank } from './types';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
	if (typeof DecompressionStream === 'undefined') {
		throw new Error('This browser does not support DecompressionStream to unpack .svpk files.');
	}
	const ds = new DecompressionStream('deflate-raw');
	const writer = ds.writable.getWriter();
	const copy = new Uint8Array(compressed.byteLength);
	copy.set(compressed);
	void writer.write(copy);
	void writer.close();
	const reader = ds.readable.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		total += value.byteLength;
	}
	const out = new Uint8Array(new ArrayBuffer(total));
	let pos = 0;
	for (const c of chunks) {
		out.set(c, pos);
		pos += c.byteLength;
	}
	return out;
}

/**
 * Extracts entries from a Synthesizer V `.svpk` archive (which prepends a 264-byte header
 * before the standard ZIP payload) or a regular ZIP buffer.
 */
export async function extractSvpkEntries(
	input: ArrayBuffer | Uint8Array
): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

	const minOff = Math.max(0, bytes.byteLength - 65557);
	let eocdOff = -1;
	for (let i = bytes.byteLength - 22; i >= minOff; i--) {
		if (view.getUint32(i, true) === EOCD_SIG) {
			eocdOff = i;
			break;
		}
	}
	if (eocdOff < 0) {
		throw new Error('Invalid .svpk archive (ZIP End of Central Directory not found).');
	}

	const totalEntries = view.getUint16(eocdOff + 10, true);
	const cdSize = view.getUint32(eocdOff + 12, true);
	const cdOffset = view.getUint32(eocdOff + 16, true);
	const zipBase = Math.max(0, eocdOff - cdSize - cdOffset);
	const decoder = new TextDecoder('utf-8');
	const files = new Map<string, Uint8Array<ArrayBuffer>>();

	let ptr = zipBase + cdOffset;
	for (let idx = 0; idx < totalEntries; idx++) {
		if (ptr + 46 > bytes.byteLength || view.getUint32(ptr, true) !== CD_SIG) break;
		const method = view.getUint16(ptr + 10, true);
		const compSize = view.getUint32(ptr + 20, true);
		const nameLen = view.getUint16(ptr + 28, true);
		const extraLen = view.getUint16(ptr + 30, true);
		const commentLen = view.getUint16(ptr + 32, true);
		const localHeaderOff = zipBase + view.getUint32(ptr + 42, true);

		const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
		ptr += 46 + nameLen + extraLen + commentLen;
		if (name.endsWith('/')) continue;

		if (
			localHeaderOff + 30 > bytes.byteLength ||
			view.getUint32(localHeaderOff, true) !== LFH_SIG
		) {
			continue;
		}
		const lfNameLen = view.getUint16(localHeaderOff + 26, true);
		const lfExtraLen = view.getUint16(localHeaderOff + 28, true);
		const dataStart = localHeaderOff + 30 + lfNameLen + lfExtraLen;
		const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

		if (method === 0) {
			const buf = new Uint8Array(new ArrayBuffer(rawSlice.byteLength));
			buf.set(rawSlice);
			files.set(name, buf);
		} else if (method === 8) {
			files.set(name, await inflateRaw(rawSlice));
		}
	}
	return files;
}

export async function entriesFromSvpk(file: File, status: StatusFn): Promise<Entry[]> {
	status(`Unpacking ${file.name}…`);
	const extracted = await extractSvpkEntries(await file.arrayBuffer());
	const entries: Entry[] = [];
	for (const [path, data] of extracted.entries()) {
		entries.push({
			path,
			size: data.byteLength,
			read: async () => data,
			blob: async () => new Blob([data])
		});
	}
	return entries;
}

export function isRynthvPaths(paths: string[]): boolean {
	return paths.some((p) => {
		const lower = p.toLowerCase();
		return lower.endsWith('.nofs') || lower.endsWith('.dnni');
	});
}

export async function buildRynthvVoicebank(
	entries: Entry[],
	fallbackName: string,
	fingerprintSeed: string,
	status: StatusFn
): Promise<Voicebank> {
	status('Reading RynthV neural voicebank…');

	let nofsEntry: Entry | null = null;
	const dnniEntries: Entry[] = [];
	let profileEntry: Entry | null = null;
	let configEntry: Entry | null = null;

	for (const entry of entries) {
		const lower = entry.path.toLowerCase();
		if (lower.endsWith('.nofs') && !nofsEntry) nofsEntry = entry;
		else if (lower.endsWith('.dnni')) dnniEntries.push(entry);
		else if (lower.endsWith('profile.png') || lower.endsWith('avatar.png')) profileEntry = entry;
		else if (lower.endsWith('package-config') || lower.endsWith('package-config.json')) {
			configEntry = entry;
		}
	}

	if (!nofsEntry && !dnniEntries.length) {
		throw new Error('No .nofs or .dnni neural voicebank files were found.');
	}

	let packageConfig: Record<string, unknown> | null = null;
	if (configEntry) {
		try {
			packageConfig = JSON.parse(new TextDecoder('utf-8').decode(await configEntry.read()));
		} catch {
			packageConfig = null;
		}
	}

	let image: string | null = null;
	if (profileEntry && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
		image = URL.createObjectURL(await profileEntry.blob());
	}

	const productName =
		typeof packageConfig?.productName === 'string' && packageConfig.productName.trim()
			? packageConfig.productName.trim()
			: fallbackName.replace(/\.(svpk|nofs|zip)$/i, '');

	const character = new Map<string, string>();
	character.set('name', productName);
	if (typeof packageConfig?.vendor === 'string') character.set('author', packageConfig.vendor);
	if (typeof packageConfig?.version === 'string') character.set('version', packageConfig.version);

	let rynthv: RynthvVoiceData;
	let hashParts: string[];

	if (nofsEntry) {
		const nofsBytes = await nofsEntry.read();
		rynthv = {
			format: 'nofs',
			nofsName: nofsEntry.path,
			nofsBytes,
			packageConfig
		};
		hashParts = [`${nofsEntry.path}:${nofsBytes.byteLength}`];
	} else {
		const dnniFiles = await Promise.all(
			dnniEntries.map(async (e) => ({
				name: e.path.replace(/\\/g, '/').split('/').pop() ?? e.path,
				data: await e.read()
			}))
		);
		rynthv = {
			format: 'dnni',
			dnniFiles,
			packageConfig
		};
		hashParts = dnniFiles.map((f) => `${f.name}:${f.data.byteLength}`).sort();
	}

	const id = hashString(`rynthv|${fingerprintSeed}|${hashParts.join(',')}`);

	return {
		kind: 'rynthv',
		id,
		name: productName,
		image,
		character,
		oto: new Uint8Array(new ArrayBuffer(0)),
		generatedOto: false,
		prefixMap: null,
		samples: new Map(),
		aliases: [],
		aliasFile: new Map(),
		rynthv
	};
}
