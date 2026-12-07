/**
 * Best-effort symbol extraction. Every language has its own conventions, and a
 * real parser per language would mean a dozen extra megabytes, so this uses a
 * small set of regexes that cover the common declaration forms.
 */
export interface CodeSymbol {
	name: string;
	kind: string;
	line: number;
}

const MAX_SYMBOLS = 500;

const PYTHON: Array<[RegExp, string]> = [
	[/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, "def"],
	[/^\s*class\s+([A-Za-z_]\w*)/, "class"],
];

const JS: Array<[RegExp, string]> = [
	[/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/, "function"],
	[/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, "class"],
	[/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/, "arrow"],
	[/^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/, "interface"],
	[/^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*=/, "type"],
	[/^\s*(?:export\s+)?enum\s+([A-Za-z_$][\w$]*)/, "enum"],
	[/^\s+(?:public\s+|private\s+|protected\s+|static\s+|async\s+)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/, "method"],
];

const RUST: Array<[RegExp, string]> = [
	[/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, "fn"],
	[/^\s*(?:pub(?:\([^)]*\))?\s+)?struct\s+([A-Za-z_]\w*)/, "struct"],
	[/^\s*(?:pub(?:\([^)]*\))?\s+)?enum\s+([A-Za-z_]\w*)/, "enum"],
	[/^\s*(?:pub(?:\([^)]*\))?\s+)?trait\s+([A-Za-z_]\w*)/, "trait"],
	[/^\s*impl(?:<[^>]*>)?\s+(?:[\w:<>]+\s+for\s+)?([A-Za-z_]\w*)/, "impl"],
	[/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+([A-Za-z_]\w*)/, "mod"],
];

const GO: Array<[RegExp, string]> = [
	[/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, "func"],
	[/^\s*type\s+([A-Za-z_]\w*)\s+(?:struct|interface)/, "type"],
];

const JVM: Array<[RegExp, string]> = [
	[/^\s*(?:public\s+|private\s+|protected\s+|internal\s+|open\s+|abstract\s+|final\s+|static\s+|data\s+|sealed\s+)*class\s+([A-Za-z_]\w*)/, "class"],
	[/^\s*(?:public\s+|private\s+|protected\s+|internal\s+)?interface\s+([A-Za-z_]\w*)/, "interface"],
	[/^\s*(?:public\s+|private\s+|protected\s+|static\s+|final\s+|override\s+|suspend\s+|async\s+)*fun\s+([A-Za-z_]\w*)/, "fun"],
	[/^\s*(?:public\s+|private\s+|protected\s+|static\s+|final\s+|abstract\s+|synchronized\s+|override\s+)+[\w<>\[\],\s.]+\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:throws[^{]*)?\{/, "method"],
];

const C_LIKE: Array<[RegExp, string]> = [
	[/^\s*(?:typedef\s+)?(?:struct|union|enum)\s+([A-Za-z_]\w*)/, "struct"],
	[/^\s*(?:class|namespace)\s+([A-Za-z_]\w*)/, "class"],
	[/^[A-Za-z_][\w:<>\*&\s]*\s+\**([A-Za-z_]\w*)\s*\([^;]*\)\s*\{?\s*$/, "function"],
];

const GENERIC: Array<[RegExp, string]> = [
	[/^\s*(?:export\s+)?(?:async\s+)?(?:def|fn|func|function|sub|procedure)\s+([A-Za-z_]\w*)/, "function"],
	[/^\s*(?:class|struct|interface|trait|module|object)\s+([A-Za-z_]\w*)/, "class"],
];

function patternsFor(extension: string): Array<[RegExp, string]> {
	switch (extension.toLowerCase()) {
		case "py":
		case "pyw":
		case "pyi":
			return PYTHON;
		case "js":
		case "mjs":
		case "cjs":
		case "jsx":
		case "ts":
		case "mts":
		case "cts":
		case "tsx":
			return JS;
		case "rs":
			return RUST;
		case "go":
			return GO;
		case "java":
		case "kt":
		case "kts":
		case "scala":
		case "cs":
			return JVM;
		case "c":
		case "h":
		case "cpp":
		case "cc":
		case "cxx":
		case "hpp":
		case "hxx":
		case "php":
			return C_LIKE;
		default:
			return GENERIC;
	}
}

export function extractSymbols(extension: string, text: string): CodeSymbol[] {
	const patterns = patternsFor(extension);
	const symbols: CodeSymbol[] = [];
	const lines = text.split("\n");
	for (let i = 0; i < lines.length && symbols.length < MAX_SYMBOLS; i++) {
		const line = lines[i];
		if (line.length > 400) continue;
		for (const [re, kind] of patterns) {
			const match = re.exec(line);
			if (match && match[1]) {
				symbols.push({ name: match[1], kind, line: i + 1 });
				break;
			}
		}
	}
	return symbols;
}