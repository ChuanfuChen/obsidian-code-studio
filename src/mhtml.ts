/**
 * MHTML / MHT reader.
 *
 * A single file that wraps a page and its resources as a `multipart/related` MIME
 * message. We split it into parts, pick the HTML body, and hand the rest to the
 * document builder so `cid:` and absolute references resolve to `data:` URLs.
 */

import type { WebResource } from "./webarchive";

export interface MhtmlPage {
	url: string;
	mime: string;
	encoding: string;
	html: string;
	resources: WebResource[];
}

export function isMhtmlText(text: string): boolean {
	return /^content-type:\s*multipart\/related/im.test(text.slice(0, 2048));
}

export function parseMhtml(bytes: Uint8Array): MhtmlPage {
	// latin1 keeps one character per byte, so positions and binary payloads survive
	// the round trip when we convert a part back into bytes.
	const raw = latin1(bytes);
	const { headers, body } = splitHeaders(raw);
	const contentType = headers["content-type"] ?? "";
	const boundary = matchParam(contentType, "boundary");
	if (!boundary) throw new Error("MHTML file has no MIME boundary");
	const declaredCharset = matchParam(contentType, "charset") ?? "";

	const parts = splitParts(body, boundary);
	if (parts.length === 0) throw new Error("MHTML file has no parts");

	const decoded = parts.map(decodePart);
	const htmlPart =
		decoded.find((part) => /^text\/html/i.test(part.type)) ??
		decoded.find((part) => /^text\//i.test(part.type) && part.location.includes(".htm"));
	if (!htmlPart) throw new Error("MHTML file has no HTML part");

	const resources: WebResource[] = [];
	for (const part of decoded) {
		if (part === htmlPart) continue;
		const url = part.location || part.contentId;
		if (!url || part.bytes.length === 0) continue;
		resources.push({ url, mime: part.type || "application/octet-stream", data: part.bytes });
	}

	const charset = htmlPart.charset || declaredCharset || "utf-8";
	return {
		url: htmlPart.location,
		mime: htmlPart.type,
		encoding: charset,
		html: decodeCharset(htmlPart.bytes, charset),
		resources,
	};
}

interface MimePart {
	type: string;
	charset: string;
	location: string;
	contentId: string;
	bytes: Uint8Array;
}

function decodePart(chunk: string): MimePart {
	const { headers, body } = splitHeaders(chunk.replace(/^\r?\n/, ""));
	const contentType = headers["content-type"] ?? "application/octet-stream";
	const type = contentType.split(";")[0].trim().toLowerCase();
	const charset = matchParam(contentType, "charset") ?? "";
	const location = headers["content-location"] ?? "";
	const rawId = headers["content-id"] ?? "";
	const contentId = rawId ? `cid:${rawId.replace(/^<|>$/g, "").trim()}` : "";
	const transfer = (headers["content-transfer-encoding"] ?? "").toLowerCase().trim();

	let bytes: Uint8Array;
	if (transfer === "base64") {
		bytes = bytesFromLatin1(atobSafe(body.replace(/[^A-Za-z0-9+/=]/g, "")));
	} else if (transfer === "quoted-printable") {
		bytes = bytesFromLatin1(decodeQuotedPrintable(body));
	} else {
		bytes = trimTrailingNewline(bytesFromLatin1(body));
	}

	return { type, charset, location, contentId, bytes };
}

function splitHeaders(chunk: string): { headers: Record<string, string>; body: string } {
	const normalised = chunk.replace(/\r\n/g, "\n");
	const split = normalised.indexOf("\n\n");
	if (split === -1) return { headers: {}, body: normalised };
	const head = normalised.slice(0, split);
	const body = normalised.slice(split + 2);
	const headers: Record<string, string> = {};
	let current = "";
	for (const line of head.split("\n")) {
		if (/^[ \t]/.test(line) && current) {
			headers[current] += " " + line.trim();
			continue;
		}
		const colon = line.indexOf(":");
		if (colon === -1) continue;
		current = line.slice(0, colon).trim().toLowerCase();
		headers[current] = line.slice(colon + 1).trim();
	}
	return { headers, body };
}

function splitParts(body: string, boundary: string): string[] {
	const marker = `--${boundary}`;
	const chunks = body.split(marker);
	const parts: string[] = [];
	for (const chunk of chunks.slice(1)) {
		if (chunk.startsWith("--")) break;
		parts.push(chunk);
	}
	return parts;
}

function matchParam(header: string, name: string): string {
	const match = new RegExp(`${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, "i").exec(header);
	if (!match) return "";
	return (match[2] ?? match[1] ?? "").trim();
}

function decodeQuotedPrintable(input: string): string {
	return input
		.replace(/=\n/g, "")
		.replace(/=([0-9A-Fa-f]{2})/g, (_match, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function atobSafe(input: string): string {
	try {
		return atob(input);
	} catch {
		return "";
	}
}

function latin1(bytes: Uint8Array): string {
	let out = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		out += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return out;
}

function bytesFromLatin1(text: string): Uint8Array {
	const bytes = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
	return bytes;
}

function trimTrailingNewline(bytes: Uint8Array): Uint8Array {
	let end = bytes.length;
	if (end > 0 && bytes[end - 1] === 0x0a) end--;
	if (end > 0 && bytes[end - 1] === 0x0d) end--;
	return bytes.subarray(0, end);
}

export function decodeCharset(bytes: Uint8Array, charset: string): string {
	const label = (charset || "utf-8").trim().toLowerCase().replace(/[_\s]/g, "-");
	try {
		return new TextDecoder(label === "gb2312" ? "gbk" : label, { fatal: false }).decode(bytes);
	} catch {
		return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
	}
}