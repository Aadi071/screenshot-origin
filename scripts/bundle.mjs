// Makes the two files that run in a browser: the script for the app, and the page that reads pictures.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

async function bundle(entry, notice) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2022",
    write: false,
    banner: { js: `/*! screenshot-origin, MIT, https://github.com/Aadi071/screenshot-origin. ${notice} */` },
  });
  return outputFiles[0].text;
}

const [stamp, reader, html] = await Promise.all([
  bundle("src/browser/stamp.ts", "Includes lean-qr, MIT, Copyright (c) 2021-2025 David Evans"),
  bundle("src/browser/reader.ts", "Includes jsQR, Apache-2.0, https://github.com/cozmo/jsQR"),
  readFile("reader-page/index.html", "utf8"),
]);
if (stamp.split("SCREENSHOT_ORIGIN").length !== 2) throw new Error("The script has to use its settings exactly once");
await writeFile("dist/stamp.js", stamp);

// Only this script and this style may run, and nothing may be sent or loaded.
const hash = (text) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
const code = reader.replaceAll("</script", "<\\/script");
const style = /<style>(.*?)<\/style>/s.exec(html)[1];
const policy = `default-src 'none'; script-src ${hash(code)}; style-src ${hash(style)}; img-src blob:; base-uri 'none'; form-action 'none'`;
await writeFile(
  "dist/reader.html",
  html
    .replace("<meta charset=\"utf-8\">", (charset) => `${charset}\n<meta http-equiv="Content-Security-Policy" content="${policy}">`)
    .replace("<script></script>", () => `<script>${code}</script>`),
);

// Both files contain parts of these packages.
const licences = await Promise.all(["lean-qr", "jsqr"].map(async (name) => `${name}\n\n${await readFile(`node_modules/${name}/LICENSE`, "utf8")}`));
await writeFile("dist/THIRD-PARTY-LICENSES.txt", licences.join(`\n\n${"-".repeat(80)}\n\n`));
