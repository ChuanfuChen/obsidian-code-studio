import { HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

/**
 * Colours come from Obsidian's own `--code-*` variables, so the editor follows
 * whichever theme the user has installed instead of hard-coding a palette.
 */
export const codeHighlightStyle = HighlightStyle.define([
	{ tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword], color: "var(--code-keyword)" },
	{ tag: [t.name, t.deleted, t.character, t.macroName], color: "var(--code-normal)" },
	{ tag: [t.propertyName], color: "var(--code-property)" },
	{ tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: "var(--code-function)" },
	{ tag: [t.color, t.constant(t.name), t.standard(t.name)], color: "var(--code-value)" },
	{ tag: [t.definition(t.name), t.separator], color: "var(--code-normal)" },
	{
		tag: [t.typeName, t.className, t.number, t.changed, t.annotation, t.modifier, t.self, t.namespace],
		color: "var(--code-tag)",
	},
	{ tag: [t.operator, t.special(t.variableName)], color: "var(--code-operator)" },
	{ tag: [t.url, t.escape, t.regexp, t.link], color: "var(--code-string)" },
	{ tag: [t.meta, t.comment], color: "var(--code-comment)", fontStyle: "italic" },
	{ tag: t.strong, fontWeight: "bold" },
	{ tag: t.emphasis, fontStyle: "italic" },
	{ tag: t.strikethrough, textDecoration: "line-through" },
	{ tag: t.heading, fontWeight: "bold", color: "var(--code-function)" },
	{ tag: [t.atom, t.bool, t.special(t.bool)], color: "var(--code-value)" },
	{ tag: [t.processingInstruction, t.string, t.inserted], color: "var(--code-string)" },
	{ tag: t.invalid, color: "var(--text-error)" },
]);