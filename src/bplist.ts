/**
 * Minimal reader for Apple property lists, binary (`bplist00`) and XML.
 *
 * Safari's `.webarchive` files are property lists, and Safari writes the binary
 * flavour in practice. There is no DOM-free parser in the browser and a Node
 * dependency would break the mobile build, so the binary format is decoded here:
 * a header, a table of objects, and a 32-byte trailer that says where everything is.
 */

const HEADER = "bplist00";
const EPOCH_2001 = Date.UTC(2001, 0, 1);
const MAX_DEPTH = 64;

export function decodePlist(bytes: Uint8Array): unknown {
	const head = new TextDecoder("latin1").decode(bytes.subarray(0, 8));
	if (head === HEADER) return decodeBinaryPlist(bytes);
	return decodeXmlPlist(new TextDecoder("utf-8").decode(bytes));
}

export function looksLikePlist(bytes: Uint8Array): boolean {
	if (bytes.length < 8) return false;
	const head = new TextDecoder("latin1").decode(bytes.subarray(0, 8));
	if (head === HEADER) return true;
	return new TextDecoder("utf-8").decode(bytes.subarray(0, 64)).includes("<?xml");
}

/* ------------------------------------------------------------------ binary */

function decodeBinaryPlist(bytes: Uint8Array): unknown {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const trailer = bytes.length - 32;
	if (trailer < 8) throw new Error("truncated plist trailer");

	const offsetSize = view.getUint8(trailer + 6);
	const refSize = view.getUint8(trailer + 7);
	const numObjects = readUInt(view, trailer + 8, 8);
	const topObject = readUInt(view, trailer + 16, 8);
	const offsetTableOffset = readUInt(view, trailer + 24, 8);

	if (offsetSize < 1 || offsetSize > 8 || refSize < 1 || refSize > 8) {
		throw new Error("unsupported plist integer width");
	}
	if (offsetTableOffset + numObjects * offsetSize > bytes.length) {
		throw new Error("plist offset table out of range");
	}

	const offsets: number[] = [];
	for (let i = 0; i < numObjects; i++) {
		offsets.push(readUInt(view, offsetTableOffset + i * offsetSize, offsetSize));
	}

	const cache = new Map<number, unknown>();

	const readRef = (index: number, depth: number): unknown => {
		if (depth > MAX_DEPTH) throw new Error("plist nesting is too deep");
		if (cache.has(index)) return cache.get(index);
		if (index < 0 || index >= offsets.length) throw new Error("plist reference out of range");
		const value = readObject(view, offsets[index], refSize, readRef, depth);
		cache.set(index, value);
		return value;
	};

	return readRef(topObject, 0);
}

function readUInt(view: DataView, offset: number, size: number): number {
	let value = 0;
	for (let i = 0; i < size; i++) value = value * 256 + view.getUint8(offset + i);
	return value;
}

function readObject(
	view: DataView,
	offset: number,
	refSize: number,
	readRef: (index: number, depth: number) => unknown,
	depth: number,
): unknown {
	const marker = view.getUint8(offset);
	const type = marker >> 4;
	const info = marker & 0x0f;
	let position = offset + 1;

	const readLength = (): number => {
		if (info !== 0x0f) return info;
		const lengthMarker = view.getUint8(position);
		if (lengthMarker >> 4 !== 0x1) throw new Error("malformed plist length");
		const size = 1 << (lengthMarker & 0x0f);
		const length = readUInt(view, position + 1, size);
		position += 1 + size;
		return length;
	};

	switch (type) {
		case 0x0:
			if (info === 0x08) return false;
			if (info === 0x09) return true;
			return null;
		case 0x1: {
			const size = 1 << info;
			let value = 0;
			for (let i = 0; i < size; i++) value = value * 256 + view.getUint8(position + i);
			return value;
		}
		case 0x2: {
			const size = 1 << info;
			if (size === 4) return view.getFloat32(position);
			if (size === 8) return view.getFloat64(position);
			return 0;
		}
		case 0x3:
			return new Date(EPOCH_2001 + view.getFloat64(position) * 1000);
		case 0x4: {
			const length = readLength();
			return new Uint8Array(view.buffer, view.byteOffset + position, length).slice();
		}
		case 0x5: {
			const length = readLength();
			const slice = new Uint8Array(view.buffer, view.byteOffset + position, length);
			let text = "";
			for (let i = 0; i < length; i++) text += String.fromCharCode(slice[i]);
			return text;
		}
		case 0x6: {
			const length = readLength();
			const slice = new Uint8Array(view.buffer, view.byteOffset + position, length * 2);
			return new TextDecoder("utf-16be").decode(slice);
		}
		case 0x8:
			return readUInt(view, position, info + 1);
		case 0xa:
		case 0xb:
		case 0xc: {
			const count = readLength();
			const items: unknown[] = [];
			for (let i = 0; i < count; i++) {
				const ref = readUInt(view, position + i * refSize, refSize);
				items.push(readRef(ref, depth + 1));
			}
			return items;
		}
		case 0xd: {
			const count = readLength();
			const result: Record<string, unknown> = {};
			for (let i = 0; i < count; i++) {
				const keyRef = readUInt(view, position + i * refSize, refSize);
				const valueRef = readUInt(view, position + count * refSize + i * refSize, refSize);
				const key = readRef(keyRef, depth + 1);
				if (typeof key === "string") result[key] = readRef(valueRef, depth + 1);
			}
			return result;
		}
		default:
			throw new Error(`unsupported plist object type 0x${type.toString(16)}`);
	}
}

/* --------------------------------------------------------------------- xml */

function decodeXmlPlist(text: string): unknown {
	const doc = new DOMParser().parseFromString(text, "application/xml");
	if (doc.querySelector("parsererror")) throw new Error("malformed XML plist");
	const plist = doc.querySelector("plist");
	const root = plist?.firstElementChild ?? doc.documentElement;
	if (!root) throw new Error("empty plist");
	return readXmlNode(root);
}

function readXmlNode(el: Element): unknown {
	switch (el.tagName) {
		case "dict": {
			const result: Record<string, unknown> = {};
			for (const child of Array.from(el.children)) {
				if (child.tagName !== "key") continue;
				const value = child.nextElementSibling;
				if (value) result[child.textContent ?? ""] = readXmlNode(value);
			}
			return result;
		}
		case "array":
			return Array.from(el.children).map((child) => readXmlNode(child));
		case "data":
			return base64ToBytes((el.textContent ?? "").replace(/\s+/g, ""));
		case "date": {
			const parsed = Date.parse(el.textContent ?? "");
			return Number.isNaN(parsed) ? new Date(0) : new Date(parsed);
		}
		case "integer":
		case "real": {
			const value = Number((el.textContent ?? "").trim());
			return Number.isFinite(value) ? value : 0;
		}
		case "true":
			return true;
		case "false":
			return false;
		default:
			return el.textContent ?? "";
	}
}

export function base64ToBytes(input: string): Uint8Array {
	const binary = atob(input);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}