/**
 * Tiny bilingual helper. Obsidian stores the interface language in
 * localStorage("language"); we read it once and cache it.
 */
export type Lang = "en" | "zh";

let cached: Lang | null = null;

export function uiLang(): Lang {
	if (cached) return cached;
	let raw = "en";
	try {
		raw = window.localStorage.getItem("language") ?? "en";
	} catch {
		/* storage can be unavailable in restricted contexts */
	}
	cached = raw.toLowerCase().startsWith("zh") ? "zh" : "en";
	return cached;
}

/** Pick the string that matches the Obsidian interface language. */
export function t(en: string, zh: string): string {
	return uiLang() === "zh" ? zh : en;
}