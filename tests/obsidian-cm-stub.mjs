/**
 * Obsidian API shim for the live-preview test. `editorLivePreviewField` has to be a
 * real StateField, and it has to come from the same copy of `@codemirror/state` the
 * extension under test resolves, or the test would reproduce the 1.2.0 bug instead
 * of catching it. The test build marks CodeMirror external for exactly that reason.
 */

import { StateField } from "@codemirror/state";

export const editorLivePreviewField = StateField.define({
	create: () => true,
	update: (value) => value,
});

export class TFile {
	constructor(path) {
		this.path = path;
		this.basename = path.split("/").pop().replace(/\.[^.]+$/, "");
		this.extension = path.split(".").pop().toLowerCase();
		this.stat = { mtime: 0, ctime: 0, size: 0 };
	}
}

export class Component {}
export class MarkdownRenderChild extends Component {}
export const setIcon = () => undefined;
export const Notice = class {};
