import { cpSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { build, createServer } from "vite";
import { expect, test } from "vitest";
import { inspect } from "../dist/index.js";
import { screenshotOrigin, type Options } from "../dist/vite.js";
import { commit, open, repo, ROOT, scriptFor, temporaryFolder, write } from "./fixture.js";

/** The sample app in its own repo. */
function app(): { dir: string; sha: string } {
  const dir = repo();
  for (const file of ["index.html", "main.js"]) cpSync(path.join(ROOT, "sample-app", file), path.join(dir, file));
  return { dir, sha: commit(dir, "Add the app").slice(0, 10) };
}

/** Git and the browser can need a while on a busy computer. */
const SLOW = { timeout: 20_000 };

const read = async (page: Page) => (await inspect(await page.screenshot())).origin;

async function built(dir: string, options: Options | undefined, mode = "production"): Promise<{ files: Record<string, string>; out: string }> {
  const out = temporaryFolder();
  await build({ root: dir, configFile: false, mode, logLevel: "silent", build: { outDir: out, emptyOutDir: true }, plugins: options ? [screenshotOrigin(options)] : [] });
  const names = readdirSync(out, { recursive: true, encoding: "utf8" }).filter((name) => /\.\w+$/.test(name));
  return { out, files: Object.fromEntries(names.map((name) => [name.replaceAll("\\", "/"), readFileSync(path.join(out, name), "utf8")])) };
}

/** Open the built files without a server. */
async function visit(files: Record<string, string>, url: string): Promise<Page> {
  const page = await open();
  await page.route("http://app.test/**", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill({ contentType: name.endsWith(".js") ? "text/javascript" : "text/html", body: files[name] ?? files["index.html"]! });
  });
  await page.goto(url);
  return page;
}

test("F4: a production build is the same as without the plugin", async () => {
  const { dir } = app();
  const [without, withPlugin, preview] = await Promise.all([built(dir, undefined), built(dir, {}), built(dir, {}, "preview")]);
  expect(withPlugin.files).toEqual(without.files);
  expect(JSON.stringify(withPlugin.files)).not.toMatch(/screenshot-?origin/i);
  // The check above can fail: other builds do have the script.
  expect(JSON.stringify(preview.files)).toMatch(/screenshotOrigin/);
});

test("F1, F3, F6: a preview build shows commit, page and size, and follows the address", async () => {
  const { dir, sha } = app();
  const { files } = await built(dir, { pages: ["/customers/:name"] }, "preview");
  const page = await visit(files, "http://app.test/orders/991?q=asha");
  const origin = { commit: sha, changed: false, page: "/orders/:id", width: 1440, height: 900 };
  expect(await read(page)).toEqual(origin);
  await page.click("text=Customer");
  expect(await read(page)).toEqual({ ...origin, page: "/customers/:name" });
  await page.click("header >> text=Orders");
  expect(await read(page)).toEqual({ ...origin, page: "/orders" });
  await page.goBack();
  expect(await read(page)).toEqual({ ...origin, page: "/customers/:name" });
  await page.setViewportSize({ width: 1000, height: 700 });
  expect(await read(page)).toEqual({ ...origin, page: "/customers/:name", width: 1000, height: 700 });
  // The app can tell the pattern itself, for this address only.
  await page.evaluate(() => window.screenshotOrigin!.setPage("/people/[slug]"));
  expect((await read(page))?.page).toBe("/people/[slug]");
  await page.click("text=Order 991");
  expect((await read(page))?.page).toBe("/orders/:id");
});

test("F6: browsers without the Navigation API", async ({ expect }) => {
  const page = await open();
  await page.route("http://app.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body>Old" }));
  await page.addInitScript(() => delete (window as { navigation?: unknown }).navigation);
  await page.goto("http://app.test/orders/991");
  expect(await page.evaluate(() => "navigation" in window)).toBe(false);
  await page.addScriptTag({ content: await scriptFor() });
  await page.evaluate(() => history.pushState(null, "", "/invoices"));
  await expect.poll(async () => (await read(page))?.page, SLOW).toBe("/invoices");
});

test("F5: it blocks no clicks, stays above dialogs, and is hidden from screen readers", async () => {
  const { dir } = app();
  const { files } = await built(dir, {}, "preview");
  const page = await visit(files, "http://app.test/orders");
  const code = page.locator("canvas[data-screenshot-origin]");
  const box = (await code.boundingBox())!;
  expect([box.x + box.width, box.y + box.height]).toEqual([1440, 900]);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 10);
  expect(await page.textContent("#chat")).toBe("Clicked 1 times");
  expect(await code.getAttribute("aria-hidden")).toBe("true");
  const withCode = await page.locator("html").ariaSnapshot();
  await code.evaluate((canvas) => canvas.remove());
  expect(await page.locator("html").ariaSnapshot()).toBe(withCode);

  await page.reload();
  await page.click("#open");
  expect((await read(page))?.page).toBe("/orders");
  // The dialog can still be used, also with the keyboard.
  await page.keyboard.press("Enter");
  expect(await page.locator("dialog").isVisible()).toBe(false);
});

test("styles of the app do not change it, and it returns when the app removes it", async () => {
  const page = await open();
  await page.route("http://app.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><style>canvas { width: 100% !important; opacity: .1 !important; display: none !important; filter: blur(4px) } * { max-width: 20px; box-sizing: border-box; border: 3px solid red }</style><body>Styled" }),
  );
  await page.goto("http://app.test/orders");
  await page.addScriptTag({ content: await scriptFor() });
  expect((await read(page))?.page).toBe("/orders");
  await page.evaluate(() => {
    document.querySelector("canvas")!.remove();
    history.pushState(null, "", "/invoices");
  });
  expect((await read(page))?.page).toBe("/invoices");
});

test("two corners, and a key", async () => {
  const page = await open();
  await page.route("http://app.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body><input>" }));
  await page.goto("http://app.test/orders");
  await page.addScriptTag({ content: await scriptFor({ show: "key", corner: ["bottom-left", "top-right"] }) });
  expect(await read(page)).toBeNull();
  await page.keyboard.press("o");
  expect(await read(page)).toBeNull();
  await page.keyboard.press("Alt+Shift+O");
  const shot = await page.screenshot();
  for (const clip of [{ x: 0, y: 450, width: 720, height: 450 }, { x: 720, y: 0, width: 720, height: 450 }]) {
    expect((await inspect(await page.screenshot({ clip }))).origin?.page).toBe("/orders");
  }
  expect((await inspect(shot)).origin?.page).toBe("/orders");
  await page.keyboard.press("Alt+Shift+O");
  expect(await read(page)).toBeNull();
});

test("the key works in a production build", async () => {
  const { dir, sha } = app();
  const { files } = await built(dir, { show: "key", key: "F8" });
  const page = await visit(files, "http://app.test/orders");
  expect(await read(page)).toBeNull();
  await page.keyboard.press("F8");
  expect((await read(page))?.commit).toBe(sha);
});

test("while developing, uncommitted changes and new commits are shown without a reload", async ({ expect }) => {
  const { dir, sha } = app();
  const server = await createServer({ root: dir, configFile: false, logLevel: "silent", server: { port: 0, host: "127.0.0.1" }, plugins: [screenshotOrigin()], cacheDir: temporaryFolder() });
  try {
    await server.listen();
    const { port } = server.httpServer!.address() as { port: number };
    const page = await open();
    await page.goto(`http://127.0.0.1:${port}/orders`);
    const state = async () => {
      const origin = await read(page);
      return origin && `${origin.commit}${origin.changed ? "+" : ""}`;
    };
    await expect.poll(state, SLOW).toBe(sha);
    await page.evaluate(() => ((window as { stays?: boolean }).stays = true));
    // A file that Git knows. On a CI server, new ones do not count.
    write(dir, { "a.txt": "changed" });
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await expect.poll(state, SLOW).toBe(`${sha}+`);
    const next = commit(dir, "Next").slice(0, 10);
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await expect.poll(state, SLOW).toBe(next);
    expect(await page.evaluate(() => (window as { stays?: boolean }).stays)).toBe(true);
  } finally {
    await server.close();
  }
});

test("server code gets no script", async () => {
  const dir = repo({ "entry.js": 'import "virtual:screenshot-origin"; export const answer = 42;' });
  const out = temporaryFolder();
  await build({ root: dir, configFile: false, mode: "preview", logLevel: "silent", build: { ssr: "entry.js", outDir: out, emptyOutDir: true }, plugins: [screenshotOrigin()] });
  expect(readFileSync(path.join(out, readdirSync(out)[0]!), "utf8")).toMatch(/^(?!.*canvas).*42/s);
});
