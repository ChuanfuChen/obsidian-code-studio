import esbuild from "esbuild";
import process from "process";

const production = process.argv[2] === "production";

const banner = `/*
Code Studio — an Obsidian plugin.
MIT License. Bundled third-party code keeps its own license; see THIRD-PARTY-NOTICES.md.
*/`;

const context = await esbuild.context({
  banner: { js: banner },
  entryPoints: ["src/main.ts"],
  bundle: true,
  // `@codemirror/state` and `@codemirror/view` must stay external: Obsidian resolves
  // them to the instances its own editor runs on. Bundling a second copy makes the
  // editor reject every extension the plugin registers and every note renders blank.
  external: [
    "obsidian",
    "electron",
    // Obsidian exposes these through the `require` it hands to plugins, and they are the
    // exact instances its own editor runs on. Bundling a second copy makes the editor
    // reject the extension set and every note renders blank. Language modes are not in
    // that registry, so those stay bundled and simply resolve their imports here.
    "@codemirror/state",
    "@codemirror/view",
    "@codemirror/language",
    "@codemirror/commands",
    "@codemirror/search",
    "@codemirror/autocomplete",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
  ],
  format: "cjs",
  target: "es2018",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  outfile: "main.js",
  minify: production,
  platform: "browser",
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}