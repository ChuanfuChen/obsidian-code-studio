/**
 * Entry used only by `livepreview.mjs`. Re-exports the extension together with the
 * `editorLivePreviewField` it reads, so the test can put both into the same
 * EditorState — in Obsidian that field is already there, in a bare test state it is not.
 */
export { archiveEmbedExtension, attachEmbeds } from "../src/embed-cm";
export { editorLivePreviewField } from "obsidian";
