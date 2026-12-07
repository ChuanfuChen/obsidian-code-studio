import type { Extension } from "@codemirror/state";
import { StreamLanguage } from "@codemirror/language";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { rust } from "@codemirror/lang-rust";
import { php } from "@codemirror/lang-php";
import { sql } from "@codemirror/lang-sql";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";

import { shell } from "@codemirror/legacy-modes/mode/shell";
import { go } from "@codemirror/legacy-modes/mode/go";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { csharp, kotlin, scala, dart, objectiveC } from "@codemirror/legacy-modes/mode/clike";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { sass } from "@codemirror/legacy-modes/mode/sass";
import { r } from "@codemirror/legacy-modes/mode/r";
import { julia } from "@codemirror/legacy-modes/mode/julia";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { haskell } from "@codemirror/legacy-modes/mode/haskell";
import { oCaml } from "@codemirror/legacy-modes/mode/mllike";
import { clojure } from "@codemirror/legacy-modes/mode/clojure";
import { octave } from "@codemirror/legacy-modes/mode/octave";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { nginx } from "@codemirror/legacy-modes/mode/nginx";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { cmake } from "@codemirror/legacy-modes/mode/cmake";
import { vb } from "@codemirror/legacy-modes/mode/vb";
import { verilog } from "@codemirror/legacy-modes/mode/verilog";
import { fortran } from "@codemirror/legacy-modes/mode/fortran";

export interface LanguageEntry {
	/** Human readable name shown in the toolbar. */
	label: string;
	make: () => Extension;
}

const stream = (parser: Parameters<typeof StreamLanguage.define>[0]): Extension =>
	StreamLanguage.define(parser);

const LANGUAGES: Record<string, LanguageEntry> = {
	python: { label: "Python", make: () => python() },
	javascript: { label: "JavaScript", make: () => javascript() },
	jsx: { label: "JavaScript (JSX)", make: () => javascript({ jsx: true }) },
	typescript: { label: "TypeScript", make: () => javascript({ typescript: true }) },
	tsx: { label: "TypeScript (TSX)", make: () => javascript({ typescript: true, jsx: true }) },
	json: { label: "JSON", make: () => json() },
	html: { label: "HTML", make: () => html() },
	css: { label: "CSS", make: () => css() },
	scss: { label: "Sass / SCSS", make: () => stream(sass) },
	c: { label: "C / C++", make: () => cpp() },
	csharp: { label: "C#", make: () => stream(csharp) },
	java: { label: "Java", make: () => java() },
	kotlin: { label: "Kotlin", make: () => stream(kotlin) },
	scala: { label: "Scala", make: () => stream(scala) },
	dart: { label: "Dart", make: () => stream(dart) },
	objectivec: { label: "Objective-C", make: () => stream(objectiveC) },
	go: { label: "Go", make: () => stream(go) },
	rust: { label: "Rust", make: () => rust() },
	php: { label: "PHP", make: () => php() },
	sql: { label: "SQL", make: () => sql() },
	yaml: { label: "YAML", make: () => yaml() },
	toml: { label: "TOML", make: () => stream(toml) },
	ini: { label: "INI / .env", make: () => stream(properties) },
	xml: { label: "XML", make: () => xml() },
	shell: { label: "Shell", make: () => stream(shell) },
	powershell: { label: "PowerShell", make: () => stream(powerShell) },
	ruby: { label: "Ruby", make: () => stream(ruby) },
	lua: { label: "Lua", make: () => stream(lua) },
	perl: { label: "Perl", make: () => stream(perl) },
	r: { label: "R", make: () => stream(r) },
	julia: { label: "Julia", make: () => stream(julia) },
	matlab: { label: "MATLAB / Octave", make: () => stream(octave) },
	haskell: { label: "Haskell", make: () => stream(haskell) },
	ocaml: { label: "OCaml", make: () => stream(oCaml) },
	clojure: { label: "Clojure", make: () => stream(clojure) },
	swift: { label: "Swift", make: () => stream(swift) },
	tex: { label: "LaTeX", make: () => stream(stex) },
	dockerfile: { label: "Dockerfile", make: () => stream(dockerFile) },
	nginx: { label: "Nginx", make: () => stream(nginx) },
	diff: { label: "Diff", make: () => stream(diff) },
	cmake: { label: "CMake", make: () => stream(cmake) },
	vb: { label: "Visual Basic", make: () => stream(vb) },
	verilog: { label: "Verilog", make: () => stream(verilog) },
	fortran: { label: "Fortran", make: () => stream(fortran) },
};

const BY_EXTENSION: Record<string, string> = {
	py: "python",
	pyw: "python",
	pyi: "python",
	js: "javascript",
	mjs: "javascript",
	cjs: "javascript",
	jsx: "jsx",
	ts: "typescript",
	mts: "typescript",
	cts: "typescript",
	tsx: "tsx",
	json: "json",
	jsonc: "json",
	webmanifest: "json",
	html: "html",
	htm: "html",
	xhtml: "html",
	css: "css",
	scss: "scss",
	sass: "scss",
	c: "c",
	h: "c",
	cpp: "c",
	cc: "c",
	cxx: "c",
	hpp: "c",
	hh: "c",
	hxx: "c",
	ino: "c",
	cs: "csharp",
	java: "java",
	kt: "kotlin",
	kts: "kotlin",
	scala: "scala",
	dart: "dart",
	mm: "objectivec",
	go: "go",
	rs: "rust",
	php: "php",
	sql: "sql",
	yaml: "yaml",
	yml: "yaml",
	toml: "toml",
	ini: "ini",
	cfg: "ini",
	conf: "ini",
	properties: "ini",
	env: "ini",
	xml: "xml",
	xsd: "xml",
	xsl: "xml",
	svg: "xml",
	plist: "xml",
	sh: "shell",
	bash: "shell",
	zsh: "shell",
	ksh: "shell",
	fish: "shell",
	ps1: "powershell",
	psm1: "powershell",
	rb: "ruby",
	gemspec: "ruby",
	lua: "lua",
	pl: "perl",
	pm: "perl",
	r: "r",
	jl: "julia",
	m: "matlab",
	hs: "haskell",
	ml: "ocaml",
	mli: "ocaml",
	clj: "clojure",
	cljs: "clojure",
	edn: "clojure",
	swift: "swift",
	tex: "tex",
	sty: "tex",
	diff: "diff",
	patch: "diff",
	cmake: "cmake",
	vb: "vb",
	v: "verilog",
	sv: "verilog",
	vhd: "verilog",
	f: "fortran",
	f90: "fortran",
	pas: "fortran",
};

const BY_FILENAME: Record<string, string> = {
	dockerfile: "dockerfile",
	"docker-compose.yml": "yaml",
	makefile: "cmake",
	"cmakelists.txt": "cmake",
	".gitignore": "ini",
	".dockerignore": "ini",
	".env": "ini",
	gemfile: "ruby",
	rakefile: "ruby",
	nginx: "nginx",
	"nginx.conf": "nginx",
};

export interface ResolvedLanguage {
	label: string;
	/** `null` means plain text — the editor still works, just without highlighting. */
	extension: Extension | null;
}

export function languageFor(extension: string, filename?: string): ResolvedLanguage {
	const ext = extension.toLowerCase();
	const name = filename ? filename.toLowerCase() : "";
	const byName = name ? BY_FILENAME[name] : undefined;
	const key = byName ?? BY_EXTENSION[ext];
	const entry = key ? LANGUAGES[key] : undefined;
	if (!entry) {
		return { label: ext ? ext.toUpperCase() : "Plain text", extension: null };
	}
	return { label: entry.label, extension: entry.make() };
}

/** Every language name this build can highlight — used by the settings tab. */
export function supportedLanguageLabels(): string[] {
	return Object.values(LANGUAGES)
		.map((entry) => entry.label)
		.sort((a, b) => a.localeCompare(b));
}