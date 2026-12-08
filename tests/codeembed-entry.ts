/**
 * Entry used only by `codeembed.mjs`. Re-exports `TFile` from the stub so the test
 * constructs files with the very class the plugin checks `instanceof` against.
 */
export {
	CODE_EMBED_MARK,
	CodeEmbedChild,
	codeEmbedCreator,
	handleCodeEmbed,
	parseLineRange,
	paintCode,
	renderCodeEmbed,
	tokenizeCode,
} from "../src/code-embed";
export { languageFor } from "../src/languages";
export { TFile } from "obsidian";