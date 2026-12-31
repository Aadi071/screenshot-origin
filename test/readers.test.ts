import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { generate } from "lean-qr";
import sharp from "sharp";
import { beforeAll, expect, test } from "vitest";
import { inspect, read } from "../dist/index.js";
import type { Result } from "../dist/report.js";
import { busyPage, COMMIT, open, ROOT, run, scriptFor, temporaryFolder } from "./fixture.js";

const origin = { commit: COMMIT, changed: false, page: "/orders/:id", width: 1440, height: 900 };
let shot: Buffer;
let plain: Buffer;

beforeAll(async () => {
  const page = await open();
  await busyPage(page);
  plain = await page.screenshot();
  await page.addScriptTag({ content: await scriptFor() });
  shot = await page.screenshot();
});

const cut = (left: number, top: number, width: number, height: number): Promise<Buffer> => sharp(shot).extract({ left, top, width, height }).png().toBuffer();

function codeWith(text: string, square = 4): Buffer {
  const code = generate(text);
  const size = code.size + 8;
  const cells = Array.from({ length: size * size }, (_, i) => (code.get((i % size) - 4, Math.floor(i / size) - 4) ? `<rect x="${i % size}" y="${Math.floor(i / size)}" width="1" height="1"/>` : ""));
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size * square}" height="${size * square}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/>${cells.join("")}</svg>`);
}

test("F7: the command and the web page give the same answer", async ({ expect }) => {
  const dir = temporaryFolder();
  const pictures: Record<string, Buffer> = {
    "full.png": shot,
    "small.jpg": await sharp(shot).resize(720).jpeg({ quality: 60 }).toBuffer(),
    "shrunk.webp": await sharp(shot).resize(1280).webp({ quality: 70 }).toBuffer(),
    "gray.png": await sharp(shot).grayscale().png().toBuffer(),
    "deep.png": await sharp(shot).toColourspace("rgb16").png().toBuffer(),
    "cut.png": await cut(0, 0, 1400, 860),
    "strip.png": await cut(300, 100, 500, 200),
    "part.png": await cut(0, 0, 1410, 900),
    "none.png": plain,
  };
  for (const [name, content] of Object.entries(pictures)) writeFileSync(path.join(dir, name), content);
  const files = Object.keys(pictures).map((name) => path.join(dir, name));

  const command = await run(["read", ...files, "--dir", dir, "--format", "json"]);
  expect(command.stderr).toBe("");
  expect(command.code).toBe(1);
  const results = JSON.parse(command.stdout) as Result[];
  expect(results.map((result) => result.origin !== null)).toEqual([true, true, true, true, true, false, false, false, false]);

  const page = await open();
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(pathToFileURL(path.join(ROOT, "dist/reader.html")).href);
  await page.setInputFiles("input", files);
  await expect.poll(() => page.locator("li").count(), { timeout: 30_000 }).toBe(files.length);
  // The newest is on top.
  const shown = (await page.locator("li > div").evaluateAll((cards) => cards.map((card) =>
    [...card.querySelectorAll<HTMLElement>("h2, dl, p")].map((part) => part.innerText).join(" ")
  ))).reverse().map((text) => text.replace(/\s+/g, " "));
  const expected = results.map(({ file, origin: found, reason }) => {
    const answer = found ? `Commit ${found.commit} Page ${found.page} Window ${found.width} x ${found.height}` : `No code found. ${reason}.`;
    return `${path.basename(file)} ${answer}`;
  });
  expect(shown).toEqual(expected);

  // Nothing leaves the page, even when its code would try.
  expect(requests.filter((url) => !url.startsWith("blob:") && !url.startsWith("file:"))).toEqual([]);
  expect(await page.evaluate(() => fetch("https://example.com").then(() => "sent", () => "blocked"))).toBe("blocked");
});

test("copies a valid result with the keyboard and reports clipboard failures", async () => {
  const page = await open();
  await page.addInitScript(() => {
    const copied: string[] = [];
    Object.defineProperty(window, "copied", { value: copied });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => { copied.push(text); } },
    });
  });
  await page.goto(pathToFileURL(path.join(ROOT, "dist/reader.html")).href);
  await page.setInputFiles("input", { name: "valid.png", mimeType: "image/png", buffer: shot });
  const copy = page.getByRole("button", { name: "Copy" });
  await copy.focus();
  await copy.press("Enter");
  await expect.poll(() => page.getByRole("status").textContent()).toBe("Copied");
  expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([
    `Commit   ${COMMIT}\nPage     /orders/:id\nWindow   1440 x 900`,
  ]);
  await expect.poll(() => page.getByRole("status").textContent(), { timeout: 5000 }).toBe("");

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => { throw new Error("Denied"); } },
    });
  });
  await copy.click();
  await expect.poll(() => page.getByRole("status").textContent()).toBe("Could not copy. Select the text to copy it manually.");
});

test("no copy button for pictures without a code or unreadable files", async () => {
  const page = await open();
  await page.goto(pathToFileURL(path.join(ROOT, "dist/reader.html")).href);
  await page.setInputFiles("input", [
    { name: "plain.png", mimeType: "image/png", buffer: plain },
    { name: "invalid.png", mimeType: "image/png", buffer: Buffer.from("not a picture") },
  ]);
  await expect.poll(() => page.locator("li").count(), { timeout: 30_000 }).toBe(2);
  expect(await page.getByText(/No code found/).isVisible()).toBe(true);
  expect(await page.getByText("This file is not a picture that the browser can open.").isVisible()).toBe(true);
  expect(await page.getByRole("button", { name: "Copy" }).count()).toBe(0);
});

test("F8: a reason when there is no code", async () => {
  const reason = async (image: Buffer): Promise<string | null> => (await inspect(image)).reason;
  expect(await reason(plain)).toMatch(/^The corner was probably cut off, the picture was made too small, or this build does not show a code/);
  expect(await reason(await cut(0, 0, 1400, 860))).toMatch(/cut off/);
  expect(await reason(await cut(0, 0, 1410, 900))).toMatch(/^There is only a part of a code/);
  expect(await reason(await cut(300, 100, 500, 200))).toMatch(/^The picture is only 500 x 200/);
  expect(await reason(await sharp(shot).resize(720).blur(1.6).png().toBuffer())).toMatch(/cut off|blurred/);
  expect(await reason(codeWith("https://example.com/this-is-another-code"))).toMatch(/^The only code in the picture belongs to something else/);
  expect(await reason(codeWith("2|a1b2c3d4e5|/orders|new|1440x900"))).toMatch(/newer version/);
  const { code, stdout } = await run(["read", path.join(ROOT, "package.json")]);
  expect([code, stdout]).toEqual([2, ""]);
});

test("two shapes like the corners of a code are not a part of one", async () => {
  // As the "o" in "Home" and "About" in a dark menu.
  const ring = (x: number): string => `<rect x="${x + 2}" y="102" width="24" height="24" fill="none" stroke="#000" stroke-width="4"/><rect x="${x + 8}" y="108" width="12" height="12"/>`;
  const picture = (between: string): Buffer => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/>${ring(100)}${ring(188)}${between}</svg>`);
  // In a real code, dark and light squares alternate between them.
  const line = Array.from({ length: 7 }, (_, i) => `<rect x="${132 + i * 8}" y="124" width="4" height="4"/>`).join("");
  expect((await inspect(picture(line))).reason).toMatch(/^There is only a part of a code/);
  expect((await inspect(picture(""))).reason).toMatch(/^The corner was probably cut off, the picture was made too small/);
});

test("another code in the picture is ignored, also next to ours", async () => {
  const other = await sharp(codeWith("https://example.com/pay?order=991", 3)).png().toBuffer();
  for (const [left, top] of [[1240, 700], [1263, 789], [40, 40]] as const) {
    expect(await read(await sharp(shot).composite([{ input: other, left, top }]).png().toBuffer()), `${left}, ${top}`).toEqual(origin);
  }
});

test("the code is found in a picture of the whole screen, also with two screens", async () => {
  const around = async (width: number, height: number, left: number, top: number, format: "png" | "jpeg"): Promise<Buffer> =>
    sharp({ create: { width, height, channels: 3, background: "#335577" } }).composite([{ input: shot, left, top }]).toFormat(format, { quality: 70 }).toBuffer();
  expect(await read(await around(1520, 1040, 40, 90, "png"))).toEqual(origin);
  expect(await read(await around(3840, 1400, 120, 60, "jpeg"))).toEqual(origin);
  expect(await read(await sharp(await around(3000, 1400, 120, 60, "png")).resize(2200).png().toBuffer())).toEqual(origin);
});

test("round window corners and inverted colours", async () => {
  for (const radius of [16, 26]) {
    const mask = Buffer.from(`<svg width="1440" height="900"><rect width="1440" height="900" rx="${radius}"/></svg>`);
    expect(await read(await sharp(shot).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer()), `${radius}`).toEqual(origin);
  }
  expect(await read(await sharp(shot).negate({ alpha: false }).png().toBuffer())).toEqual(origin);
});

test("tiny pictures and empty files", async () => {
  for (const size of [1, 2, 20, 40]) {
    expect((await inspect(await sharp({ create: { width: size, height: size, channels: 3, background: "#fff" } }).png().toBuffer())).reason).toMatch(/^The picture is only/);
  }
  await expect(inspect(Buffer.from("no picture"))).rejects.toThrow();
});
