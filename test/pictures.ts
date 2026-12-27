import { chromium } from "@playwright/test";
import sharp, { type Sharp } from "sharp";
import { expect, test } from "vitest";
import { inspect, type Origin } from "../dist/index.js";
import { busyPage, COMMIT, open, scriptFor } from "./fixture.js";

const toWidth = (width: number) => (image: Sharp, now: number): Sharp => image.resize(Math.min(now, width));

/** What chats and mail programs do to a picture. */
const CHANGES: Record<string, (image: Sharp, width: number) => Sharp> = {
  "no change": (image) => image,
  "JPEG at 60": (image) => image.jpeg({ quality: 60 }),
  "half size": (image, width) => image.resize(Math.round(width / 2)),
  "half size, JPEG at 60": (image, width) => image.resize(Math.round(width / 2)).jpeg({ quality: 60 }),
  "1280 wide": toWidth(1280),
  "1280 wide, JPEG at 60": (image, width) => toWidth(1280)(image, width).jpeg({ quality: 60 }),
  "1600 wide, WebP at 70": (image, width) => toWidth(1600)(image, width).webp({ quality: 70 }),
};

export interface Setup {
  width: number;
  height: number;
  /** Pixels of the screen for one CSS pixel. */
  scale: number;
  dark?: boolean;
  /** Show a scroll bar, which Playwright hides otherwise. */
  scrollBar?: boolean;
  /** HTML without a doctype. */
  old?: boolean;
  url?: string;
  page?: string;
}

/** Take a real screenshot, change it in each way, and read it. */
export function readable({ width, height, scale, dark = false, scrollBar = false, old = false, url, page: expected = "/orders/:id" }: Setup): void {
  test(`${width} x ${height} at ${scale * 100} %, ${expected}${dark ? ", dark" : ""}${scrollBar ? ", scroll bar" : ""}${old ? ", old HTML" : ""}`, async () => {
    // With parts of a pixel, only Chrome's own scaling draws as on a real computer. Playwright's is less sharp.
    const own = Number.isInteger(scale) && !scrollBar ? undefined : await chromium.launch({ ignoreDefaultArgs: scrollBar ? ["--hide-scrollbars"] : [], args: [`--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`] });
    const page = own ? await (await own.newContext({ viewport: null })).newPage() : await open({ viewport: { width, height }, deviceScaleFactor: scale });
    await busyPage(page, { dark, scrollBar, old, ...(url && { url }) });
    await page.addScriptTag({ content: await scriptFor() });
    if (scrollBar) expect(await page.evaluate(() => innerWidth - document.documentElement.clientWidth)).toBe(15);
    const shot = await page.screenshot();
    const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, scale: devicePixelRatio }));
    expect(size.scale).toBeCloseTo(scale);
    await (own ?? page.context()).close();
    const origin: Origin = { commit: COMMIT, changed: false, page: expected, width: size.width, height: size.height };
    const all: [string, Origin | string][] = [];
    for (const [name, change] of Object.entries(CHANGES)) {
      const found = await inspect(await change(sharp(shot), (await sharp(shot).metadata()).width).toBuffer());
      all.push([name, found.origin ?? found.reason!]);
    }
    expect(Object.fromEntries(all)).toEqual(Object.fromEntries(Object.keys(CHANGES).map((name) => [name, origin])));
  });
}

export const LONG = { url: "http://app.test/organizations/17/projects/4/settings/members", page: "/organizations/:id/projects/:id/settings/members" };
