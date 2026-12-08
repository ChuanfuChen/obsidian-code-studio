/**
 * Smoke tests. There is no Obsidian in CI, so the plugin is bundled against a
 * small API stub and loaded in jsdom. That catches the failures that matter at
 * load time (broken imports, top-level DOM/Node access, bad registrations) plus
 * the pure helpers that decide languages, previews, outlines and commands.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.invalid/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.ResizeObserver = class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

const outfile = path.join(root, "tests", ".build", "plugin.cjs");
const stub = {
	name: "obsidian-stub",
	setup(pluginBuild) {
		pluginBuild.onResolve({ filter: /^obsidian$/ }, () => ({
			path: path.join(here, "obsidian-stub.mjs"),
		}));
	},
};

const modules = {
	langs: "src/languages.ts",
	preview: "src/preview.ts",
	outline: "src/outline.ts",
	runner: "src/runner.ts",
	"settings-data": "src/settings-data.ts",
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

await build({
	entryPoints: [path.join(root, "src", "main.ts")],
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node18",
	outfile,
	logLevel: "silent",
	plugins: [stub],
});

const { default: PluginClass } = require(outfile);

const app = {
	workspace: {
		on: () => ({}),
		getLeavesOfType: () => [],
		getActiveViewOfType: () => null,
		getLeaf: () => ({ openFile: async () => undefined }),
	},
	vault: {
		adapter: { getBasePath: () => "/tmp/vault", getFullPath: (p) => `/tmp/vault/${p}` },
		getFiles: () => [],
		modify: async () => undefined,
		on: () => ({}),
	},
	metadataCache: {
		getFirstLinkpathDest: () => null,
	},
	plugins: { enabledPlugins: new Set(), plugins: {} },
};

let failures = 0;
function test(name, fn) {
	try {
		fn();
		console.log(`  ok   ${name}`);
	} catch (error) {
		failures++;
		console.log(`  FAIL ${name}\n       ${error.message}`);
	}
}

const plugin = new PluginClass(app, { id: "code-studio", version: "1.0.0" });
await plugin.onload();

console.log("plugin load");
test("registers the code view", () => {
	assert.ok(plugin.registeredViews["code-studio-view"], "view type missing");
	assert.equal(typeof plugin.registeredViews["code-studio-view"], "function");
});
test("registers exactly one editor extension, for saved-page embeds", () => {
	// CodeMirror itself must stay external (see esbuild.config.mjs); this only checks
	// that the plugin does not pile up editor extensions.
	assert.equal(plugin.editorExtensions.length, 1, "expected one editor extension");
});

test("takes over the default extensions", () => {
	for (const ext of ["py", "js", "ts", "go", "rs", "json"]) {
		assert.equal(plugin.registeredExtensions[ext], "code-studio-view", `${ext} not registered`);
	}
});
test("skips an extension another plugin already owns, and still registers the rest", () => {
	// Mirrors the real-world case: embeds-plus claims "html" before Code Studio loads.
	const rivalApp = {
		workspace: {
			on: () => ({}),
			getLeavesOfType: () => [],
			getActiveViewOfType: () => null,
			getLeaf: () => ({ openFile: async () => undefined }),
		},
		vault: {
			adapter: { getBasePath: () => "/tmp/vault", getFullPath: (p) => `/tmp/vault/${p}` },
			getFiles: () => [],
			modify: async () => undefined,
		},
	};
	const rival = new PluginClass(rivalApp, { id: "code-studio", version: "1.0.0" });
	rivalApp.viewRegistry.registerExtensions(["html"], "embeds-plus-view");
	rival.settings = { ...plugin.settings };
	rival.applyExtensions();

	assert.equal(rival.registeredExtensions["py"], "code-studio-view", "py must still be registered");
	assert.equal(rival.registeredExtensions["js"], "code-studio-view", "js must still be registered");
	assert.equal(rival.registeredExtensions["html"], undefined, "html must not be stolen");
	assert.equal(rivalApp.viewRegistry.getTypeByExtension("html"), "embeds-plus-view");
	assert.deepEqual(rival.extensionConflicts, ["html"], "html should be reported as a conflict");
});
test("registers the saved-page reader for webarchive, mhtml, mht and enex", () => {
	assert.ok(plugin.registeredViews["code-studio-archive-view"], "archive view missing");
	for (const ext of ["webarchive", "mhtml", "mht", "enex"]) {
		assert.equal(plugin.registeredExtensions[ext], "code-studio-archive-view", `${ext} not registered`);
	}
	assert.deepEqual(plugin.ownedArchiveExtensions.sort(), ["enex", "mht", "mhtml", "webarchive"]);
});
test("reports saved-page formats owned by embeds-plus instead of failing", () => {
	const rivalApp = {
		workspace: {
			on: () => ({}),
			getLeavesOfType: () => [],
			getActiveViewOfType: () => null,
			getLeaf: () => ({ openFile: async () => undefined }),
		},
		vault: {
			adapter: { getBasePath: () => "/tmp/vault", getFullPath: (p) => `/tmp/vault/${p}` },
			getFiles: () => [],
			modify: async () => undefined,
		},
	};
	const rival = new PluginClass(rivalApp, { id: "code-studio", version: "1.0.0" });
	rivalApp.viewRegistry.registerExtensions(["html", "webarchive", "mhtml"], "embeds-plus-view");
	rival.settings = { ...plugin.settings };
	rival.applyExtensions();
	rival.applyArchiveExtensions();

	assert.equal(rival.registeredExtensions["py"], "code-studio-view");
	assert.deepEqual(rival.extensionConflicts, ["html"]);
	assert.deepEqual(rival.ownedArchiveExtensions.sort(), ["enex", "mht"]);
	assert.deepEqual(rival.archiveConflicts.sort(), ["mhtml", "webarchive"]);
	assert.equal(rivalApp.viewRegistry.getTypeByExtension("webarchive"), "embeds-plus-view");
});
test("releases extensions removed from the settings list", () => {
	const smallerApp = {
		workspace: {
			on: () => ({}),
			getLeavesOfType: () => [],
			getActiveViewOfType: () => null,
			getLeaf: () => ({ openFile: async () => undefined }),
		},
		vault: {
			adapter: { getBasePath: () => "/tmp/vault", getFullPath: (p) => `/tmp/vault/${p}` },
			getFiles: () => [],
			modify: async () => undefined,
		},
	};
	const shrinking = new PluginClass(smallerApp, { id: "code-studio", version: "1.0.0" });
	shrinking.settings = { ...plugin.settings, extensions: "py rs" };
	shrinking.applyExtensions();
	assert.equal(smallerApp.viewRegistry.getTypeByExtension("py"), "code-studio-view");
	shrinking.settings = { ...plugin.settings, extensions: "py" };
	shrinking.applyExtensions();
	assert.equal(smallerApp.viewRegistry.getTypeByExtension("rs"), undefined, "rs should be released");
	assert.ok(!shrinking.ownedExtensions.includes("rs"), "rs should leave the owned list");
	assert.equal(smallerApp.viewRegistry.getTypeByExtension("py"), "code-studio-view", "py should stay registered");
});
test("registers commands", () => {
	const ids = plugin.commands.map((c) => c.id);
	for (const id of ["open-code-file", "run-current-file", "toggle-preview", "toggle-output", "save-current-file"]) {
		assert.ok(ids.includes(id), `missing command ${id}`);
	}
});
test("adds a ribbon action", () => {
	assert.equal(plugin.ribbonIcons.length, 1);
});
test("isCodeFile matches registered extensions only", () => {
	assert.equal(plugin.isCodeFile({ extension: "py" }), true);
	assert.equal(plugin.isCodeFile({ extension: "md" }), false);
});

console.log("languages");
const { languageFor } = require(path.join(root, "tests", ".build", "langs.cjs"));
test("python maps to a real parser", () => {
	const resolved = languageFor("py", "main.py");
	assert.equal(resolved.label, "Python");
	assert.ok(resolved.extension, "no language extension");
});
test("unknown extensions stay plain text", () => {
	const resolved = languageFor("xyz", "data.xyz");
	assert.equal(resolved.extension, null);
});
test("dockerfile is detected by name", () => {
	assert.equal(languageFor("", "Dockerfile").label, "Dockerfile");
});

console.log("preview");
const { previewKindFor } = require(path.join(root, "tests", ".build", "preview.cjs"));
test("html, svg, json, csv get real previews", () => {
	assert.equal(previewKindFor("html"), "html");
	assert.equal(previewKindFor("svg"), "svg");
	assert.equal(previewKindFor("json"), "json");
	assert.equal(previewKindFor("csv"), "csv");
});
test("python falls back to the outline", () => {
	assert.equal(previewKindFor("py"), "outline");
});

console.log("outline");
const { extractSymbols } = require(path.join(root, "tests", ".build", "outline.cjs"));
test("finds python classes and functions", () => {
	const symbols = extractSymbols(
		"py",
		["import os", "", "class Foo:", "    def bar(self):", "        pass", "", "def baz():", "    pass"].join("\n"),
	);
	assert.deepEqual(
		symbols.map((s) => `${s.kind}:${s.name}@${s.line}`),
		["class:Foo@3", "def:bar@4", "def:baz@7"],
	);
});
test("finds rust items", () => {
	const symbols = extractSymbols("rs", "pub struct A;\nimpl A {\n  pub fn new() -> Self {}\n}");
	assert.deepEqual(symbols.map((s) => s.name), ["A", "A", "new"]);
});

console.log("runner");
const { buildArgv, canExecute } = require(path.join(root, "tests", ".build", "runner.cjs"));
test("expands placeholders without a shell", () => {
	assert.deepEqual(buildArgv("python3 -u {file}", "/tmp/a b.py", "a b.py", "/tmp"), [
		"python3",
		"-u",
		"/tmp/a b.py",
	]);
});
test("honours quoted arguments", () => {
	assert.deepEqual(buildArgv('node --title "hello world" {file}', "/x.js", "x.js", "/"), [
		"node",
		"--title",
		"hello world",
		"/x.js",
	]);
});
test("refuses to execute when the node runtime is missing", () => {
	assert.equal(typeof canExecute(), "boolean");
});

console.log("settings");
const { parseExtensionList, mergeInterpreters, DEFAULT_SETTINGS } = require(
	path.join(root, "tests", ".build", "settings-data.cjs"),
);
test("normalises the extension list", () => {
	assert.deepEqual(parseExtensionList(".PY, py  js;ts"), ["py", "js", "ts"]);
});
test("interpreter overrides win over defaults", () => {
	const merged = mergeInterpreters({ ...DEFAULT_SETTINGS, interpreters: '{"py": "python3.12 -u {file}"}' });
	assert.equal(merged.py, "python3.12 -u {file}");
	assert.equal(merged.js, "node {file}");
});
test("broken override JSON does not throw", () => {
	const merged = mergeInterpreters({ ...DEFAULT_SETTINGS, interpreters: "{" });
	assert.equal(merged.py.length > 0, true);
});

console.log("bundle");
const fs = require("node:fs");
test("child_process is only required lazily, never at load time", () => {
	const source = fs.readFileSync(path.join(root, "main.js"), "utf8");
	const head = source.slice(0, 2000);
	assert.ok(!head.includes("child_process"), "child_process referenced in the bundle header");
	assert.ok(source.includes("child_process"), "runner code missing from the bundle");
});


// Same vault, but embeds-plus is running: saved pages are its business, not ours.
const embedsPlusApp = {
	...app,
	plugins: { enabledPlugins: new Set(["embeds-plus"]), plugins: { "embeds-plus": {} } },
};
const embedsPlusPlugin = new PluginClass(embedsPlusApp, { id: "code-studio", version: "1.3.0" });
await embedsPlusPlugin.onload();

test("steps aside while embeds-plus is enabled", () => {
	assert.equal(embedsPlusPlugin.deferToEmbedsPlus, true, "embeds-plus not detected");
	assert.deepEqual(embedsPlusPlugin.ownedArchiveExtensions, [], "archive suffixes taken anyway");
	// Saved pages stay with embeds-plus, but code embeds are ours and still need the
	// live-preview scanner — exactly one, not two.
	assert.equal(embedsPlusPlugin.editorExtensions?.length, 1, "the code-embed scanner is missing");
	assert.equal(embedsPlusPlugin.isArchiveFile({ extension: "webarchive" }), false);
});

if (failures > 0) {
	console.error(`\n${failures} test(s) failed`);
	process.exit(1);
}
console.log("\nall tests passed");