import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import webpack from "webpack";
import { inspect } from "../dist/index.js";
import { git, open, repo, temporaryFolder } from "./fixture.js";

async function built(dir: string, mode: "production" | "development", use = true): Promise<string> {
  const { ScreenshotOriginPlugin } = (await import(new URL("../examples/webpack-plugin.mjs", import.meta.url).href)) as { ScreenshotOriginPlugin: new () => webpack.WebpackPluginInstance };
  const out = temporaryFolder();
  const stats = await new Promise<webpack.Stats>((resolve, reject) => {
    webpack({ context: dir, mode, entry: "./main.js", output: { path: out }, plugins: use ? [new ScreenshotOriginPlugin()] : [] }, (error, done) => (error ? reject(error) : resolve(done!)));
  });
  expect(stats.toJson({ all: false, errors: true }).errors).toEqual([]);
  return readFileSync(path.join(out, "main.js"), "utf8");
}

test("F10: the sample plugin for Webpack", async () => {
  const dir = repo({ "main.js": 'document.body.textContent = "Built with Webpack";' });
  const [development, production, without] = await Promise.all([built(dir, "development"), built(dir, "production"), built(dir, "production", false)]);
  expect(production).toBe(without);
  const page = await open();
  await page.route("http://app.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body>" }));
  await page.goto("http://app.test/orders/991");
  await page.addScriptTag({ content: development });
  expect((await inspect(await page.screenshot())).origin).toEqual({ commit: git(dir, "rev-parse", "HEAD").slice(0, 10), changed: false, page: "/orders/:id", width: 1440, height: 900 });
  expect(await page.textContent("body")).toBe("Built with Webpack");
});
