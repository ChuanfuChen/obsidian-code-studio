/**
 * Turns an archived page into one self-contained HTML document.
 *
 * Both `.webarchive` and `.mhtml` hand us "some HTML plus a pile of resources".
 * Rather than inventing a resource protocol, every reference is rewritten to a
 * `data:` URL, scripts are stripped by a Content-Security-Policy, and the result
 * is rendered in a sandboxed iframe. Nothing is fetched from the network.
 *
 * Stylesheets get special care: a `data:` stylesheet resolves its own `url(...)`
 * against the *document*, which breaks every relative font and icon path in the
 * file. So stylesheets are inlined as `<style>` text, and their references are
 * resolved against the stylesheet's own URL, `@import` included.
 */

import type { WebResource } from "./webarchive";
import { decodeText } from "./webarchive";

export interface ArchiveDocument {
	doc: string;
	title: string;
	/** References rewritten to stored bytes. */
	inlined: number;
	/** Resources stored in the file. */
	total: number;
	/** References left pointing at the network because the file never stored them. */
	missing: number;
}

export interface BuildOptions {
	/** Extra stylesheet appended to the document. */
	extraCss?: string;
}

const CSP =
	"default-src 'none'; img-src data: blob:; style-src 'unsafe-inline' data:; " +
	"font-src data:; media-src data:; frame-src 'none'; script-src 'none'; object-src 'none'";

/** Attributes that carry a URL we should try to satisfy from the archive. */
const URL_ATTRIBUTES = new Set(["src", "poster", "background", "data-src", "data-original", "xlink:href"]);

const DROP_LINK_RELS = new Set([
	"preload",
	"prefetch",
	"preconnect",
	"dns-prefetch",
	"prerender",
	"manifest",
	"modulepreload",
]);

class ResourceIndex {
	private readonly byKey = new Map<string, number>();
	private readonly byPath = new Map<string, number[]>();

	constructor(resources: WebResource[]) {
		resources.forEach((resource, position) => {
			for (const key of keyVariants(resource.url, resource.url)) {
				if (!this.byKey.has(key)) this.byKey.set(key, position);
			}
			const path = pathKey(resource.url);
			if (path) {
				const list = this.byPath.get(path) ?? [];
				list.push(position);
				this.byPath.set(path, list);
			}
		});
	}

	/** Position of the resource a reference points at, or -1. */
	find(reference: string, baseUrl: string): number {
		for (const key of keyVariants(reference, baseUrl)) {
			const hit = this.byKey.get(key);
			if (hit !== undefined) return hit;
		}

		// Last resort: same path, different query string. CDNs add cache-busting
		// parameters, and pages often request both forms of the same asset.
		const path = pathKey(absoluteUrl(reference, baseUrl));
		if (path) {
			const candidates = this.byPath.get(path);
			if (candidates && candidates.length === 1) return candidates[0];
		}

		return -1;
	}
}

export function buildArchiveDocument(
	html: string,
	baseUrl: string,
	resources: WebResource[],
	options: BuildOptions = {},
): ArchiveDocument {
	const index = new ResourceIndex(resources);
	const dataUrls: Array<string | null> = new Array(resources.length).fill(null);
	const stats = { inlined: 0, missing: 0 };

	/** Materialise a `data:` URL only for resources the page actually references. */
	const dataUrlAt = (position: number): string => {
		const cached = dataUrls[position];
		if (cached) return cached;
		const resource = resources[position];
		const made = toDataUrl(resource.mime, resource.data);
		dataUrls[position] = made;
		return made;
	};

	const lookup = (reference: string, baseUrlForRef: string): string | null => {
		const trimmed = reference.trim();
		if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("#")) return null;
		const position = index.find(trimmed, baseUrlForRef);
		if (position < 0) {
			stats.missing++;
			return null;
		}
		stats.inlined++;
		return dataUrlAt(position);
	};

	const cssTextAt = (position: number): string => decodeText(resources[position].data, charsetOf(resources[position].mime));
	const cssUrlAt = (position: number): string => absoluteUrl(resources[position].url, baseUrl);

	const doc = new DOMParser().parseFromString(html, "text/html");
	if (!doc.documentElement) throw new Error("archive body is not HTML");

	// 1. Stylesheets first: everything else is laid out according to them, and
	//    they are the only part that needs a base URL of their own.
	const pendingStyles: string[] = [];
	for (const link of Array.from(doc.querySelectorAll("link"))) {
		const rel = (link.getAttribute("rel") ?? "").toLowerCase().trim();
		const href = link.getAttribute("href") ?? "";
		if (DROP_LINK_RELS.has(rel)) {
			link.remove();
			continue;
		}
		if (!rel.includes("stylesheet") || !href) continue;

		const position = index.find(href, baseUrl);
		if (position < 0 || !isCss(resources[position])) {
			// Nothing stored under that name: leaving it would only flash an empty frame.
			stats.missing++;
			link.remove();
			continue;
		}
		pendingStyles.push(inlineCss(cssTextAt(position), cssUrlAt(position), lookup, 0));
		stats.inlined++;
		link.remove();
	}

	// 2. Inline <style> blocks resolve against the document itself.
	for (const style of Array.from(doc.querySelectorAll("style"))) {
		const css = inlineCss(style.textContent ?? "", baseUrl, lookup, 0);
		if (style.textContent !== css) style.textContent = css;
	}

	for (const css of pendingStyles) {
		const style = doc.createElement("style");
		style.textContent = css;
		doc.head?.appendChild(style);
	}

	// 3. Attributes, in one pass over the whole tree.
	for (const element of Array.from(doc.querySelectorAll("*"))) {
		const tag = element.tagName;

		if (tag === "BASE" || tag === "SCRIPT") {
			element.remove();
			continue;
		}

		if (tag === "META" && (element.getAttribute("http-equiv") ?? "").toLowerCase() === "refresh") {
			element.remove();
			continue;
		}

		for (const attribute of Array.from(element.attributes)) {
			const name = attribute.name.toLowerCase();

			if (name.startsWith("on") || name === "integrity" || name === "crossorigin" || name === "nonce") {
				element.removeAttribute(attribute.name);
				continue;
			}

			if (name === "srcset") {
				element.setAttribute(attribute.name, rewriteSrcset(attribute.value, lookup, baseUrl));
				continue;
			}

			if (name === "style") {
				element.setAttribute(attribute.name, inlineCss(attribute.value, baseUrl, lookup, 0));
				continue;
			}

			// Anchors are navigation, not resources: rewriting them to data: URLs
			// would turn every link into a download of the page it pointed at.
			if (name === "href" && tag === "A") continue;

			if (!URL_ATTRIBUTES.has(name)) continue;
			const hit = lookup(attribute.value, baseUrl);
			if (hit) element.setAttribute(attribute.name, hit);
		}
	}

	const head = doc.head ?? doc.createElement("head");
	if (!doc.head) doc.documentElement.insertBefore(head, doc.documentElement.firstChild);

	for (const existing of Array.from(head.querySelectorAll('meta[http-equiv="Content-Security-Policy"]'))) {
		existing.remove();
	}
	const csp = doc.createElement("meta");
	csp.setAttribute("http-equiv", "Content-Security-Policy");
	csp.setAttribute("content", CSP);
	head.insertBefore(csp, head.firstChild);

	if (!head.querySelector("meta[charset]")) {
		const charset = doc.createElement("meta");
		charset.setAttribute("charset", "utf-8");
		head.insertBefore(charset, head.firstChild);
	}

	if (options.extraCss) {
		const style = doc.createElement("style");
		style.textContent = options.extraCss;
		head.appendChild(style);
	}

	const title = (doc.title || "").trim();
	const serialized = `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
	return { doc: serialized, title, inlined: stats.inlined, total: resources.length, missing: stats.missing };
}

/** Rewrite `url(...)` and `@import` inside a stylesheet, recursively but bounded. */
function inlineCss(
	css: string,
	cssUrl: string,
	lookup: (reference: string, baseUrl: string) => string | null,
	depth: number,
): string {
	let out = css.replace(
		/@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi,
		(match, _q1: string, url1: string, _q2: string, url2: string, media: string) => {
			if (depth > 6) return "";
			const reference = (url1 ?? url2 ?? "").trim();
			if (!reference || reference.startsWith("data:")) return match;
			const hit = lookup(reference, cssUrl);
			if (!hit) return match;
			const text = cssFromDataUrl(hit);
			if (text === null) return match;
			const inlined = inlineCss(text, absoluteUrl(reference, cssUrl), lookup, depth + 1);
			const condition = (media ?? "").trim();
			if (!condition || condition.toLowerCase() === "all") return inlined;
			return `@media ${condition}{${inlined}}`;
		},
	);

	out = out.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, _quote: string, value: string) => {
		const trimmed = value.trim();
		if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("#")) return match;
		const hit = lookup(trimmed, cssUrl);
		return hit ? `url("${hit}")` : match;
	});

	return out;
}

function rewriteSrcset(
	value: string,
	lookup: (reference: string, baseUrl: string) => string | null,
	baseUrl: string,
): string {
	return value
		.split(",")
		.map((candidate) => {
			const parts = candidate.trim().split(/\s+/);
			if (!parts[0]) return candidate.trim();
			const hit = lookup(parts[0], baseUrl);
			if (!hit) return candidate.trim();
			return [hit, ...parts.slice(1)].join(" ");
		})
		.join(", ");
}

function cssFromDataUrl(dataUrl: string): string | null {
	const comma = dataUrl.indexOf(",");
	if (comma < 0) return null;
	const meta = dataUrl.slice(5, comma);
	if (!/;\s*base64/i.test(meta)) {
		try {
			return decodeURIComponent(dataUrl.slice(comma + 1));
		} catch {
			return null;
		}
	}
	try {
		return atob(dataUrl.slice(comma + 1));
	} catch {
		return null;
	}
}

function isCss(resource: WebResource): boolean {
	const mime = resource.mime.toLowerCase();
	if (mime.includes("css")) return true;
	if (mime.startsWith("text/") || mime === "application/octet-stream") {
		return /\.css(?:[?#].*)?$/i.test(resource.url);
	}
	return false;
}

function charsetOf(mime: string): string {
	const match = /charset\s*=\s*"?([^";]+)"?/i.exec(mime);
	return match ? match[1].trim() : "utf-8";
}

function absoluteUrl(reference: string, baseUrl: string): string {
	if (!baseUrl) return reference;
	try {
		return new URL(reference, baseUrl).href;
	} catch {
		return reference;
	}
}

function pathKey(value: string): string {
	try {
		return new URL(value, "https://placeholder.invalid/").pathname;
	} catch {
		return "";
	}
}

export function keyVariants(value: string, baseUrl: string): string[] {
	const keys = new Set<string>();
	const trimmed = value.trim();
	if (!trimmed) return [];
	keys.add(trimmed);
	keys.add(trimmed.replace(/#.*$/, ""));
	if (trimmed.startsWith("//")) keys.add(`https:${trimmed}`);
	const absolute = absoluteUrl(trimmed, baseUrl);
	if (absolute && absolute !== trimmed) {
		keys.add(absolute);
		keys.add(absolute.replace(/#.*$/, ""));
	}
	for (const key of Array.from(keys)) {
		try {
			keys.add(decodeURI(key));
		} catch {
			/* malformed escape: ignore */
		}
	}
	return Array.from(keys);
}

export function toDataUrl(mime: string, data: Uint8Array): string {
	return `data:${mime || "application/octet-stream"};base64,${toBase64(data)}`;
}

export function toBase64(data: Uint8Array): string {
	let binary = "";
	const chunk = 0x8000;
	for (let i = 0; i < data.length; i += chunk) {
		binary += String.fromCharCode(...data.subarray(i, i + chunk));
	}
	return btoa(binary);
}