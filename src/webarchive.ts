/**
 * Safari `.webarchive` reader.
 *
 * The file is a property list holding one main resource plus every subresource
 * Safari managed to capture: images, stylesheets, fonts, frames. We pull the main
 * resource out as text and hand the subresources to the document builder, which
 * rewrites references to inlined `data:` URLs so the page renders offline.
 */

import { decodePlist, looksLikePlist } from "./bplist";

export interface WebResource {
	url: string;
	mime: string;
	data: Uint8Array;
}

export interface WebArchivePage {
	url: string;
	mime: string;
	encoding: string;
	html: string;
	resources: WebResource[];
	subframeCount: number;
	savedAt?: Date;
}

export function isWebArchiveBytes(bytes: Uint8Array): boolean {
	return looksLikePlist(bytes);
}

export function parseWebArchive(bytes: Uint8Array): WebArchivePage {
	const root = decodePlist(bytes);
	if (!isRecord(root)) throw new Error("not a web archive");

	const main = isRecord(root.WebMainResource) ? root.WebMainResource : null;
	if (!main) throw new Error("web archive has no main resource");

	const data = toBytes(main.WebResourceData);
	if (!data) throw new Error("web archive main resource is empty");

	const encoding = typeof main.WebResourceTextEncodingName === "string" ? main.WebResourceTextEncodingName : "utf-8";
	const mime = typeof main.WebResourceMIMEType === "string" ? main.WebResourceMIMEType : "text/html";
	const url = typeof main.WebResourceURL === "string" ? main.WebResourceURL : "";

	const resources: WebResource[] = [];
	for (const item of asArray(root.WebSubresources)) {
		const resource = toResource(item);
		if (resource) resources.push(resource);
	}

	let subframeCount = 0;
	for (const frame of asArray(root.WebSubframeArchives)) {
		if (!isRecord(frame)) continue;
		subframeCount++;
		const nested = frame.WebSubresources;
		for (const item of asArray(nested)) {
			const resource = toResource(item);
			if (resource) resources.push(resource);
		}
	}

	return {
		url,
		mime,
		encoding,
		html: decodeText(data, encoding),
		resources,
		subframeCount,
		savedAt: pickDate(root),
	};
}

function toResource(value: unknown): WebResource | null {
	if (!isRecord(value)) return null;
	const data = toBytes(value.WebResourceData);
	const url = typeof value.WebResourceURL === "string" ? value.WebResourceURL : "";
	if (!data || !url) return null;
	return {
		url,
		mime: typeof value.WebResourceMIMEType === "string" ? value.WebResourceMIMEType : "application/octet-stream",
		data,
	};
}

function pickDate(root: Record<string, unknown>): Date | undefined {
	const candidate = root.WebArchiveSavedDate ?? root.WebArchiveDate;
	return candidate instanceof Date ? candidate : undefined;
}

export function decodeText(data: Uint8Array, encoding: string): string {
	const label = normaliseEncoding(encoding);
	try {
		return new TextDecoder(label, { fatal: false }).decode(data);
	} catch {
		return new TextDecoder("utf-8", { fatal: false }).decode(data);
	}
}

function normaliseEncoding(encoding: string): string {
	const value = encoding.trim().toLowerCase().replace(/[_\s]/g, "-");
	if (!value) return "utf-8";
	if (value === "gb2312" || value === "gb-2312") return "gbk";
	return value;
}

export function toBytes(value: unknown): Uint8Array | null {
	if (value instanceof Uint8Array) return value;
	if (value instanceof ArrayBuffer) return new Uint8Array(value);
	return null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array);
}

export function asArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}