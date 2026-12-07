/**
 * Evernote `.enex` reader.
 *
 * An export is XML: a list of notes, each with an ENML body (HTML with a few
 * Evernote-only tags) and optional base64 attachments. `en-media` refers to an
 * attachment by the MD5 of its bytes, so we hash the resources once and swap the
 * placeholders for real `data:` images.
 */

import { base64ToBytes } from "./bplist";
import { toBase64 } from "./html-doc";
import { md5Hex } from "./md5";

export interface EnexResource {
	mime: string;
	fileName: string;
	data: Uint8Array;
}

export interface EnexNote {
	title: string;
	created?: Date;
	updated?: Date;
	tags: string[];
	html: string;
	resources: EnexResource[];
}

export function parseEnex(text: string): EnexNote[] {
	const doc = new DOMParser().parseFromString(text, "application/xml");
	if (doc.querySelector("parsererror")) throw new Error("malformed ENEX file");

	const notes: EnexNote[] = [];
	for (const node of Array.from(doc.querySelectorAll("note"))) {
		const resources: EnexResource[] = [];
		for (const resource of Array.from(node.querySelectorAll(":scope > resource"))) {
			const data = resource.querySelector("data");
			if (!data) continue;
			const raw = (data.textContent ?? "").replace(/\s+/g, "");
			if (!raw) continue;
			resources.push({
				mime: resource.querySelector("mime")?.textContent?.trim() || "application/octet-stream",
				fileName: resource.querySelector("file-name")?.textContent?.trim() || "attachment",
				data: base64ToBytes(raw),
			});
		}

		const content = node.querySelector("content")?.textContent ?? "";
		notes.push({
			title: node.querySelector("title")?.textContent?.trim() || "",
			created: parseDate(node.querySelector("created")?.textContent),
			updated: parseDate(node.querySelector("updated")?.textContent),
			tags: Array.from(node.querySelectorAll("tag")).map((tag) => tag.textContent?.trim() ?? ""),
			html: renderEnml(content, resources),
			resources,
		});
	}

	return notes;
}

function parseDate(value: string | undefined | null): Date | undefined {
	if (!value) return undefined;
	// Evernote writes 20140315T143000Z
	const compact = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value.trim());
	if (compact) {
		const [, y, m, d, hh, mm, ss] = compact;
		return new Date(Date.UTC(+y, +m - 1, +d, +hh, +mm, +ss));
	}
	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? undefined : new Date(parsed);
}

function renderEnml(enml: string, resources: EnexResource[]): string {
	const cleaned = enml
		.replace(/<\?xml[^>]*\?>/gi, "")
		.replace(/<!DOCTYPE[^>]*>/gi, "")
		.replace(/&nbsp;/g, "&#160;");

	const byHash = new Map<string, EnexResource>();
	for (const resource of resources) byHash.set(md5Hex(resource.data), resource);

	let doc: Document;
	try {
		doc = new DOMParser().parseFromString(`<div id="cs-enex-root">${cleaned}</div>`, "application/xml");
		if (doc.querySelector("parsererror")) throw new Error("bad ENML");
	} catch {
		const escaped = cleaned.replace(/[<>&]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[char] ?? char);
		return `<pre class="cs-enex-plain">${escaped}</pre>`;
	}

	for (const media of Array.from(doc.querySelectorAll("en-media"))) {
		const resource = byHash.get((media.getAttribute("hash") ?? "").toLowerCase());
		if (!resource) {
			media.replaceWith(doc.createTextNode("[attachment]"));
			continue;
		}
		const img = doc.createElementNS("http://www.w3.org/1999/xhtml", "img");
		img.setAttribute("src", `data:${resource.mime};base64,${toBase64(resource.data)}`);
		img.setAttribute("alt", resource.fileName);
		media.replaceWith(img);
	}

	for (const crypt of Array.from(doc.querySelectorAll("en-crypt"))) {
		crypt.replaceWith(doc.createTextNode("[encrypted]"));
	}

	for (const todo of Array.from(doc.querySelectorAll("en-todo"))) {
		todo.replaceWith(doc.createTextNode(todo.getAttribute("checked") === "true" ? "☑ " : "☐ "));
	}

	const root = doc.querySelector("#cs-enex-root");
	return root ? new XMLSerializer().serializeToString(root) : "";
}