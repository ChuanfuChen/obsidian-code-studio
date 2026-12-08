/**
 * Tests for the saved-page readers: binary plist decoding, `.webarchive`,
 * `.mhtml` and `.enex`. Fixtures are generated here, so no binary blobs are
 * checked in and the encoder doubles as a cross-check for the decoder.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.invalid/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.DOMParser = dom.window.DOMParser;
globalThis.XMLSerializer = dom.window.XMLSerializer;
globalThis.Node = dom.window.Node;

// jsdom does not implement object URLs; the view only needs a stable handle.
let lastBlob = null;
URL.createObjectURL = (blob) => {
	lastBlob = blob;
	return `blob:${dom.window.location.origin}/${Math.random().toString(16).slice(2)}`;
};
URL.revokeObjectURL = () => {};

// Obsidian's DOM helpers, as used by the archive view.
globalThis.activeDocument = dom.window.document;
globalThis.activeWindow = dom.window;

const proto = dom.window.HTMLElement.prototype;
proto.createEl = function (tag, options = {}) {
	const el = dom.window.document.createElement(tag);
	if (options.cls) el.className = Array.isArray(options.cls) ? options.cls.join(" ") : options.cls;
	if (options.text !== undefined) el.textContent = options.text;
	this.appendChild(el);
	return el;
};
proto.createDiv = function (options = {}) {
	return this.createEl("div", options);
};
proto.createSpan = function (options = {}) {
	return this.createEl("span", options);
};
proto.setAttr = function (name, value) {
	this.setAttribute(name, value);
};
proto.empty = function () {
	while (this.firstChild) this.removeChild(this.firstChild);
};
proto.setText = function (text) {
	this.textContent = text;
};
proto.removeClass = function (...classes) {
	this.classList.remove(...classes);
};
proto.setCssProps = function (props) {
	for (const [name, value] of Object.entries(props ?? {})) {
		if (value === null || value === undefined || value === "") this.style.removeProperty(name);
		else this.style.setProperty(name, String(value));
	}
};
proto.setCssStyles = function (styles) {
	for (const [name, value] of Object.entries(styles ?? {})) {
		if (value === null || value === undefined || value === "") this.style.removeProperty(name);
		else this.style.setProperty(name, String(value));
	}
};
proto.addClass = function (...classes) {
	this.classList.add(...classes);
};
proto.toggleClass = function (cls, value) {
	for (const one of Array.isArray(cls) ? cls : [cls]) this.classList.toggle(one, value);
};
proto.hasClass = function (cls) {
	return this.classList.contains(cls);
};

const stub = {
	name: "obsidian-stub",
	setup(buildApi) {
		buildApi.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(here, "obsidian-stub.mjs") }));
	},
};

const modules = {
	bplist: "src/bplist.ts",
	webarchive: "src/webarchive.ts",
	mhtml: "src/mhtml.ts",
	"html-doc": "src/html-doc.ts",
	enex: "src/enex.ts",
	md5: "src/md5.ts",
	"archive-view": "src/archive-view.ts",
	"archive-render": "src/archive-render.ts",
	embed: "src/embed.ts",
};

for (const [name, entry] of Object.entries(modules)) {
	await build({
		entryPoints: [path.join(root, entry)],
		bundle: true,
		platform: "node",
		format: "cjs",
		target: "node18",
		outfile: path.join(root, "tests", ".build", `${name}.cjs`),
		logLevel: "silent",
		plugins: [stub],
	});
}

const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
const bplist = require(path.join(root, "tests", ".build", "bplist.cjs"));
const webarchive = require(path.join(root, "tests", ".build", "webarchive.cjs"));
const mhtml = require(path.join(root, "tests", ".build", "mhtml.cjs"));
const htmlDoc = require(path.join(root, "tests", ".build", "html-doc.cjs"));
const enex = require(path.join(root, "tests", ".build", "enex.cjs"));
const md5 = require(path.join(root, "tests", ".build", "md5.cjs"));
const archiveView = require(path.join(root, "tests", ".build", "archive-view.cjs"));
const archiveRender = require(path.join(root, "tests", ".build", "archive-render.cjs"));
const embed = require(path.join(root, "tests", ".build", "embed.cjs"));

let failures = 0;
function test(name, fn) {
	try {
		fn();
		console.log(`  ok   ${name}`);
	} catch (error) {
		failures++;
		console.log(`  FAIL ${name}\n       ${error.stack ?? error.message}`);
	}
}

/* --------------------------------------------------------------- encoder */

function encodeBinaryPlist(value) {
	const indexOf = new Map();
	const objects = [];
	const strings = new Map();

	const stringNode = (text) => {
		let node = strings.get(text);
		if (!node) {
			node = { kind: "string", value: text };
			strings.set(text, node);
		}
		return node;
	};

	const toNode = (input) => {
		if (typeof input === "string") return stringNode(input);
		if (input instanceof Uint8Array) return { kind: "data", value: input };
		if (typeof input === "number") return { kind: "int", value: input };
		if (Array.isArray(input)) return { kind: "array", items: input.map(toNode) };
		return { kind: "dict", entries: Object.entries(input).map(([key, val]) => [stringNode(key), toNode(val)]) };
	};

	const rootNode = toNode(value);

	const collect = (node) => {
		if (indexOf.has(node)) return;
		indexOf.set(node, objects.length);
		objects.push(node);
		if (node.kind === "dict") for (const [key, child] of node.entries) {
			collect(key);
			collect(child);
		}
		if (node.kind === "array") for (const child of node.items) collect(child);
	};
	collect(rootNode);

	const chunks = [];
	const offsets = [];
	let cursor = 8;
	const push = (bytes) => {
		chunks.push(bytes);
		cursor += bytes.length;
	};

	for (const node of objects) {
		offsets.push(cursor);
		if (node.kind === "string") {
			const bytes = Uint8Array.from(node.value, (char) => char.charCodeAt(0));
			if (bytes.length < 15) {
				push(Uint8Array.of(0x50 | bytes.length));
			} else {
				push(Uint8Array.of(0x5f, 0x10, bytes.length & 0xff));
			}
			push(bytes);
		} else if (node.kind === "data") {
			if (node.value.length < 15) {
				push(Uint8Array.of(0x40 | node.value.length));
			} else {
				push(Uint8Array.of(0x4f, 0x10, node.value.length & 0xff));
			}
			push(node.value);
		} else if (node.kind === "int") {
			push(Uint8Array.of(0x10, node.value & 0xff));
		} else if (node.kind === "array") {
			assert.ok(node.items.length < 15);
			push(Uint8Array.of(0xa0 | node.items.length));
			push(Uint8Array.from(node.items.map((item) => indexOf.get(item))));
		} else {
			assert.ok(node.entries.length < 15);
			push(Uint8Array.of(0xd0 | node.entries.length));
			push(Uint8Array.from(node.entries.map(([key]) => indexOf.get(key))));
			push(Uint8Array.from(node.entries.map(([, child]) => indexOf.get(child))));
		}
	}

	const offsetTableOffset = cursor;
	const out = new Uint8Array(offsetTableOffset + objects.length * 2 + 32);
	out.set(new TextEncoder().encode("bplist00"), 0);
	let write = 8;
	for (const chunk of chunks) {
		out.set(chunk, write);
		write += chunk.length;
	}
	for (const item of offsets) {
		out[write++] = (item >> 8) & 0xff;
		out[write++] = item & 0xff;
	}

	const trailer = new DataView(out.buffer, write, 32);
	trailer.setUint8(6, 2);
	trailer.setUint8(7, 1);
	trailer.setUint32(8, 0);
	trailer.setUint32(12, objects.length);
	trailer.setUint32(16, 0);
	trailer.setUint32(20, indexOf.get(rootNode));
	trailer.setUint32(24, 0);
	trailer.setUint32(28, offsetTableOffset);
	return out;
}

/* ------------------------------------------------------------------ tests */

test("binary plist round-trips nested objects", () => {
	const bytes = encodeBinaryPlist({
		name: "Safari",
		version: 7,
		flags: [1, 2],
		payload: Uint8Array.of(0xde, 0xad),
	});
	const decoded = bplist.decodePlist(bytes);
	assert.equal(decoded.name, "Safari");
	assert.equal(decoded.version, 7);
	assert.deepEqual(decoded.flags, [1, 2]);
	assert.deepEqual(Array.from(decoded.payload), [0xde, 0xad]);
});

test("md5 matches the published vectors", () => {
	assert.equal(md5.md5Hex(new TextEncoder().encode("")), "d41d8cd98f00b204e9800998ecf8427e");
	assert.equal(md5.md5Hex(new TextEncoder().encode("abc")), "900150983cd24fb0d6963f7d28e17f72");
	assert.equal(
		md5.md5Hex(new TextEncoder().encode("The quick brown fox jumps over the lazy dog")),
		"9e107d9d372bb6826bd81d3542a419d6",
	);
});

const archiveHtml =
	"<html><head><title>GPS notes</title><link rel=stylesheet href='https://example.com/a.css'></head>" +
	"<body><h1>Ranging</h1><img src='https://example.com/p.png'><script>alert(1)</script></body></html>";

test("webarchive inlines its subresources and keeps scripts out", () => {
	const plist = {
		WebMainResource: {
			WebResourceData: Uint8Array.from(archiveHtml, (char) => char.charCodeAt(0)),
			WebResourceMIMEType: "text/html",
			WebResourceTextEncodingName: "UTF-8",
			WebResourceURL: "https://example.com/page.html",
		},
		WebSubresources: [
			{
				WebResourceData: Uint8Array.of(1, 2, 3),
				WebResourceMIMEType: "image/png",
				WebResourceURL: "https://example.com/p.png",
			},
			{
				WebResourceData: Uint8Array.from("h1{color:red}", (char) => char.charCodeAt(0)),
				WebResourceMIMEType: "text/css",
				WebResourceURL: "https://example.com/a.css",
			},
		],
	};

	const page = webarchive.parseWebArchive(encodeBinaryPlist(plist));
	assert.equal(page.url, "https://example.com/page.html");
	assert.equal(page.resources.length, 2);

	const built = htmlDoc.buildArchiveDocument(page.html, page.url, page.resources);
	assert.equal(built.title, "GPS notes");
	assert.match(built.doc, /data:image\/png;base64,AQID/);
	assert.match(built.doc, /Content-Security-Policy/);
	assert.equal(built.inlined, 2);
});

test("mhtml picks the html part and rewrites cid references", () => {
	const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
	const body = [
		"From: <Saved by WebKit>",
		'Content-Type: multipart/related; type="text/html"; boundary="BOUND"',
		"",
		"--BOUND",
		"Content-Type: text/html; charset=utf-8",
		"Content-Location: https://example.com/mail.html",
		"",
		'<html><head><title>Mail</title></head><body><img src="cid:logo@x"></body></html>',
		"",
		"--BOUND",
		"Content-Type: image/png",
		"Content-Transfer-Encoding: base64",
		"Content-ID: <logo@x>",
		"",
		png,
		"",
		"--BOUND--",
		"",
	].join("\r\n");

	const page = mhtml.parseMhtml(new TextEncoder().encode(body));
	assert.equal(page.url, "https://example.com/mail.html");
	const built = htmlDoc.buildArchiveDocument(page.html, page.url, page.resources);
	assert.match(built.doc, /data:image\/png;base64,/);
	assert.equal(built.inlined, 1);
});

test("enex renders a note and swaps en-media for the stored image", () => {
	const imageBytes = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d);
	const hash = md5.md5Hex(imageBytes);
	const note = `<?xml version="1.0" encoding="UTF-8"?>
<en-export>
  <note>
    <title>Field notes</title>
    <content><![CDATA[<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">
<en-note><div>Hello</div><en-media type="image/png" hash="${hash}"/></en-note>]]></content>
    <created>20240102T030405Z</created>
    <tag>gps</tag>
    <resource>
      <data encoding="base64">${Buffer.from(imageBytes).toString("base64")}</data>
      <mime>image/png</mime>
      <resource-attributes><file-name>shot.png</file-name></resource-attributes>
    </resource>
  </note>
</en-export>`;

	const notes = enex.parseEnex(note);
	assert.equal(notes.length, 1);
	assert.equal(notes[0].title, "Field notes");
	assert.deepEqual(notes[0].tags, ["gps"]);
	assert.match(notes[0].html, /data:image\/png;base64,/);
	assert.match(notes[0].html, /Hello/);
});

test("archive view renders a webarchive into a sandboxed iframe", () => {
	const plist = {
		WebMainResource: {
			WebResourceData: Uint8Array.from(archiveHtml, (char) => char.charCodeAt(0)),
			WebResourceMIMEType: "text/html",
			WebResourceURL: "https://example.com/page.html",
		},
		WebSubresources: [
			{
				WebResourceData: Uint8Array.of(1, 2, 3),
				WebResourceMIMEType: "image/png",
				WebResourceURL: "https://example.com/p.png",
			},
		],
	};
	const bytes = encodeBinaryPlist(plist);
	const leaf = { view: null };
	const view = new archiveView.ArchiveView(leaf);
	const file = { basename: "page", extension: "webarchive" };
	view.renderPage(file, archiveRender.renderArchive("webarchive", bytes));

	const frame = view.contentEl.querySelector("iframe");
	assert.ok(frame, "iframe missing");
	// `allow-same-origin` is what lets the reader drop a captured modal overlay.
	assert.equal(frame.getAttribute("sandbox"), "allow-same-origin");
	assert.match(frame.getAttribute("src"), /^blob:/);
	assert.equal(lastBlob.type, "text/html");
	assert.ok(lastBlob.size > 100, "document was not handed to the frame");
	assert.match(view.contentEl.querySelector(".cs-archive-title").textContent, /GPS notes/);
});

test("linked stylesheets are inlined with their own base, fonts and all", () => {
	const css = "@font-face{font-family:x;src:url(../fonts/x.woff2) format('woff2')} .a{background:url('/img/bg.png')}";
	const html = `<!doctype html><html><head><title>Styled</title>
		<link rel="stylesheet" href="https://cdn.test/css/site.css">
		<link rel="preload" href="https://cdn.test/app.js" as="script">
		</head><body><p>Hi</p></body></html>`;
	const built = htmlDoc.buildArchiveDocument(html, "https://site.test/a/page.html", [
		{ url: "https://cdn.test/css/site.css", mime: "text/css", data: Uint8Array.from(css, (c) => c.charCodeAt(0)) },
		{ url: "https://cdn.test/fonts/x.woff2", mime: "font/woff2", data: Uint8Array.of(9, 9, 9) },
		{ url: "https://cdn.test/img/bg.png", mime: "image/png", data: Uint8Array.of(7, 7, 7) },
	]);

	assert.equal(built.missing, 0, "every reference should resolve");
	assert.doesNotMatch(built.doc, /<link[^>]+stylesheet/i, "stylesheet link should be replaced by a style block");
	assert.doesNotMatch(built.doc, /rel="preload"/i, "preload hints are dropped");
	// Relative font path resolved against the stylesheet URL, not the document.
	assert.match(built.doc, /url\("data:font\/woff2;base64,/);
	assert.match(built.doc, /url\("data:image\/png;base64,/);
});

test("reader tidy releases the scroll lock a captured modal left behind", () => {
	const local = new JSDOM("<!doctype html><html><body><div>article text</div></body></html>");
	const doc = local.window.document;
	doc.body.style.overflow = "hidden";
	archiveRender.tidyArchivedDocument(doc);

	// The lock is released through an injected stylesheet; the archived page keeps
	// whatever inline styles it shipped with.
	const rules = doc.querySelector("style[data-code-studio-tidy]")?.textContent ?? "";
	assert.match(rules, /html\{overflow-y:auto!important/);
	assert.match(rules, /body\{overflow:auto!important/);
	assert.equal(doc.body.style.overflow, "hidden", "inline style of the saved page is untouched");
});

test("an embed renders a header and a frame with the configured height", async () => {
	const html = "<!doctype html><html><head><title>Embedded</title></head><body><p>hi</p></body></html>";
	const bytes = encodeBinaryPlist({
		WebMainResource: {
			WebResourceData: Uint8Array.from(html, (char) => char.charCodeAt(0)),
			WebResourceMIMEType: "text/html",
			WebResourceURL: "https://example.com/embed.html",
		},
		WebSubresources: [],
	});
	const app = {
		vault: { readBinary: async () => bytes.buffer },
		workspace: { getLeaf: () => ({ openFile: async () => undefined }) },
	};
	const file = { path: "notes/page.webarchive", basename: "page", extension: "webarchive", stat: { mtime: 1, size: 2 } };
	const host = dom.window.document.createElement("div");
	const dispose = embed.renderArchiveEmbed(host, app, { settings: { embedHeight: 520 } }, file);

	assert.ok(host.querySelector(".cs-embed-bar"), "header missing");
	assert.equal(host.querySelector(".cs-embed-name").textContent, "page");
	await new Promise((resolve) => setTimeout(resolve, 50));
	const frame = host.querySelector("iframe");
	assert.ok(frame, "frame missing");
	assert.equal(frame.style.height, "520px");
	dispose();
	assert.equal(host.querySelector("iframe"), null, "dispose should remove the frame");
});

if (failures > 0) {
	console.log(`\n${failures} archive test(s) failed`);
	process.exit(1);
}
console.log("\narchive tests passed");