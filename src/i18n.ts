/**
 * Tiny bilingual helper. Obsidian mirrors the interface language into the moment
 * locale (`en-gb`, `zh-cn`, ...), which any window can read without touching
 * browser storage — plugin state belongs in `loadData`/`saveData` instead.
 */
export type Lang = "en" | "zh";

let cached: Lang | null = null;

export function uiLang(): Lang {
	if (cached) return cached;
	const locale = (window as unknown as { moment?: { locale?: () => string } }).moment?.locale?.() ?? "en";
	cached = locale.toLowerCase().startsWith("zh") ? "zh" : "en";
	return cached;
}

/** Pick the string that matches the Obsidian interface language. */
export function t(en: string, zh: string): string {
	return uiLang() === "zh" ? zh : en;
}