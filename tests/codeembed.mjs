/**
 * `![[script.py]]` inside a note.
 *
 * The body is static highlighted HTML, so these tests can check the whole thing in
 * jsdom: the line split, the token classes, the truncation counter, the `#L12-L30`
 * range, and that a second render path cannot take over an element that is already
 * painted.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
	url: "https://example.invalid/",
	pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", {
	value: dom.window.navigator,
	configurable: true,
});
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.DOMRect = dom.window.DOMRect;
globalThis.Window = dom.window.Window;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.ClipboardEvent = dom.window.ClipboardEvent;
globalThis.activeDocument = dom.window.document;
globalThis.activeWindow = dom.window;

const proto = dom.window.HTMLElement.prototype;
proto.empty = function () {
	while (this.firstChild) this.removeChild(this.firstChild);
};
proto.addClass = function (...names) {
	for (const name of names) this.classList.add(name);
};
proto.removeClass = function (...names) {
	for (const name of names) this.classList.remove(name);
};
proto.setText = function (text) {
	this.textContent = text;
};
proto.setCssProps = function (props) {
	for (const [name, value] of Object.entries(props ?? {})) {
		if (value === null || value === undefined || value === "") this.style.removeProperty(name);
		else this.style.setProperty(name, String(value));
	}
};
proto.setCssStyles = proto.setCssProps;
proto.createEl = function (tag, options = {}) {
	const el = document.createElement(tag);
	if (options.cls) el.className = options.cls;
	if (options.text !== undefined) el.textContent = options.text;
	for (const [key, value] of Object.entries(options.attr ?? {})) {
		el.setAttribute(key, String(value));
	}
	this.appendChild(el);
	return el;
};
proto.createDiv = function (options) {
	return this.createEl("div", options);
};
proto.createSpan = function (options) {
	return this.createEl("span", options);
};

const outfile = path.join(root, "tests", ".build", "codeembed.cjs");
await build({
	entryPoints: [path.join(here, "codeembed-entry.ts")],
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node18",
	outfile,
	logLevel: "silent",
	plugins: [
		{
			name: "obsidian-stub",
			setup(pluginBuild) {
				pluginBuild.onResolve({ filter: /^obsidian$/ }, () => ({
					path: path.join(here, "obsidian-stub.mjs"),
				}));
			},
		},
	],
});

const {
	CODE_EMBED_MARK,
	CodeEmbedChild,
	codeEmbedCreator,
	handleCodeEmbed,
	parseLineRange,
	renderCodeEmbed,
	tokenizeCode,
	TFile,
	languageFor,
} = require(outfile);


let failures = 0;
async function test(name, fn) {
	try {
		await fn();
		console.log(`  ok   ${name}`);
	} catch (error) {
		failures++;
		console.log(`  FAIL ${name}\n       ${error.message}`);
	}
}

const PYTHON = [
	"def greet(name):",
	'    # say hello',
	'    message = f"hello {name}"',
	"    return message",
	"",
	"print(greet('world'))",
	"",
].join("\n");

const file = new TFile("code/experiment.py");

const app = {
	metadataCache: { getFirstLinkpathDest: (link) => (link.endsWith(".py") ? file : null) },
	workspace: { getLeaf: () => ({ openFile: async () => undefined }) },
	vault: { read: async () => PYTHON },
};
const plugin = {
	settings: { embedCode: true, codeEmbedHeight: 420, codeEmbedMaxLines: 400 },
	currentSourcePath: () => "notes/note.md",
	isCodeFile: (candidate) => candidate.extension === "py",
	isArchiveFile: () => false,
};

const host = () => {
	const el = document.createElement("div");
	document.body.appendChild(el);
	return el;
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

console.log("code embeds");

await test("a line range is parsed only when it looks like one", () => {
	assert.deepEqual(parseLineRange("#L12"), { start: 12, end: null });
	assert.deepEqual(parseLineRange("#L12-L30"), { start: 12, end: 30 });
	assert.deepEqual(parseLineRange("#L12-30"), { start: 12, end: 30 });
	assert.equal(parseLineRange("#heading"), null);
	assert.equal(parseLineRange(""), null);
	assert.equal(parseLineRange("#L0"), null);
	assert.equal(parseLineRange("#L30-L12"), null);
});

await test("the tokenizer keeps one entry per line and marks tokens", () => {
	const lines = tokenizeCode(PYTHON, languageFor("py").extension);
	assert.equal(lines.length, 6, "the trailing newline added a phantom line");
	let classes = 0;
	for (const line of lines) for (const token of line) if (token.cls) classes++;
	assert.ok(classes > 0, "no token got a class");
	assert.equal(
		lines.map((line) => line.map((token) => token.text).join("")).join("\n"),
		PYTHON.trimEnd(),
		"the text was altered while tokenizing",
	);
});

await test("the render paints a bar, numbered lines and a badge", async () => {
	const el = host();
	const dispose = renderCodeEmbed(el, app, plugin, file);
	await tick();

	assert.ok(el.classList.contains("cs-code-embed"));
	assert.equal(el.getAttribute(CODE_EMBED_MARK), "code");
	assert.equal(el.querySelector(".cs-embed-bar")?.textContent?.includes("experiment.py"), true);
	assert.equal(el.querySelector(".cs-embed-badge")?.textContent, "Python");
	const rows = el.querySelectorAll(".cs-code-line");
	assert.equal(rows.length, 6);
	assert.equal(rows[0].querySelector(".cs-code-ln")?.textContent, "1");
	assert.match(rows[0].textContent ?? "", /def greet/);
	assert.ok(el.querySelector(".cs-code-text .tok-keyword"), "keywords were not highlighted");
	assert.equal(el.querySelectorAll(".cs-embed-button").length, 2, "copy and open buttons");
	assert.ok(el.querySelector(".cs-embed-foot")?.classList.contains("cs-is-hidden"));
	dispose();
	assert.equal(el.getAttribute(CODE_EMBED_MARK), null, "the marker outlived the embed");
	el.remove();
});

await test("a long file is cut off and counted", async () => {
	const el = host();
	const long = Array.from({ length: 100 }, (_, index) => `line ${index + 1}`).join("\n");
	const many = { ...app, vault: { read: async () => long } };
	const dispose = renderCodeEmbed(el, many, { ...plugin, settings: { ...plugin.settings, codeEmbedMaxLines: 20 } }, file);
	await tick();

	assert.equal(el.querySelectorAll(".cs-code-line").length, 20);
	const foot = el.querySelector(".cs-embed-foot");
	assert.equal(foot?.classList.contains("cs-is-hidden"), false);
	assert.match(foot?.textContent ?? "", /20 of 100/);
	dispose();
	el.remove();
});

await test("a #L3-L5 range shows exactly those lines", async () => {
	const el = host();
	const dispose = renderCodeEmbed(el, app, plugin, file, "#L3-L5");
	await tick();

	const rows = el.querySelectorAll(".cs-code-line");
	assert.equal(rows.length, 3);
	assert.equal(rows[0].querySelector(".cs-code-ln")?.textContent, "3");
	assert.equal(rows[2].querySelector(".cs-code-ln")?.textContent, "5");
	assert.match(el.querySelector(".cs-embed-foot")?.textContent ?? "", /3–5/);
	dispose();
	el.remove();
});

await test("a broken read shows the error instead of an empty box", async () => {
	const el = host();
	const broken = {
		...app,
		vault: {
			read: async () => {
				throw new Error("nope");
			},
		},
	};
	const capture = console.error;
	console.error = () => undefined;
	try {
		const dispose = renderCodeEmbed(el, broken, plugin, file);
		await tick();
		assert.match(el.textContent ?? "", /nope/);
		dispose();
	} finally {
		console.error = capture;
	}
	el.remove();
});

await test("the embed registry contract is honoured: the child renders on loadFile", async () => {
	// Obsidian calls `addChild(child)` and then `child.loadFile()` without any guard, so a
	// child that only renders in `onload` throws inside the editor widget and takes the
	// whole note down with it. This is that exact call path.
	const el = host();
	const creator = codeEmbedCreator(app, plugin);
	const child = creator({ containerEl: el }, file, "");
	assert.ok(child instanceof CodeEmbedChild);
	assert.equal(typeof child.loadFile, "function", "loadFile is missing, Obsidian will throw");

	child.loadFile();
	await tick();
	assert.ok(el.querySelector(".cs-embed-bar"), "loadFile alone did not paint the embed");
	assert.equal(el.querySelectorAll(".cs-embed-bar").length, 1);

	// Both entry points ran: still a single embed, not two stacked ones.
	child.onload();
	await tick();
	assert.equal(el.querySelectorAll(".cs-embed-bar").length, 1, "onload painted a second copy");
	child.onunload();
	el.remove();
});

await test("the post-processor claims a code embed and leaves the rest alone", async () => {
	const note = host();
	const code = document.createElement("div");
	code.className = "internal-embed";
	code.setAttribute("src", "experiment.py");
	note.appendChild(code);

	const image = document.createElement("div");
	image.className = "internal-embed";
	image.setAttribute("src", "diagram.png");
	note.appendChild(image);

	const registry = {
		data: [],
		registerExtensions(exts, creator) {
			this.data.push({ exts, creator });
		},
		unregisterExtensions(exts) {
			this.data = this.data.filter((entry) => !exts.includes(entry.exts[0]));
		},
	};

	const children = [];
	handleCodeEmbed(note, { sourcePath: "notes/note.md", addChild: (child) => children.push(child) }, app, plugin);
	assert.equal(children.length, 1, "the wrong number of embeds was claimed");
	assert.ok(children[0] instanceof CodeEmbedChild);

	children[0].onload();
	await tick();
	assert.ok(code.querySelector(".cs-embed-bar"), "the embed was not painted");
	assert.equal(image.querySelector(".cs-embed-bar"), null, "an image was taken over");
	children[0].onunload();
	assert.equal(code.getAttribute(CODE_EMBED_MARK), null);

	// A second pass must not stack a second bar on the same element.
	const children2 = [];
	code.empty();
	code.removeAttribute(CODE_EMBED_MARK);
	handleCodeEmbed(note, { sourcePath: "notes/note.md", addChild: (child) => children2.push(child) }, app, plugin);
	children2[0].onload();
	await tick();
	assert.equal(code.querySelectorAll(".cs-embed-bar").length, 1);
	children2[0].onunload();
	note.remove();
});

await test("an already painted embed is skipped", async () => {
	const note = host();
	const code = document.createElement("div");
	code.className = "internal-embed";
	code.setAttribute("src", "experiment.py");
	code.createDiv({ cls: "cs-embed-bar" });
	note.appendChild(code);

	const children = [];
	handleCodeEmbed(note, { sourcePath: "notes/note.md", addChild: (child) => children.push(child) }, app, plugin);
	assert.equal(children.length, 0);
	note.remove();
});

if (failures > 0) {
	console.log(`\ncode embed tests failed: ${failures}`);
	process.exit(1);
}
console.log("code embed tests passed");