import { firefox, webkit } from "@playwright/test";
import { expect, test } from "vitest";
import { inspect } from "../dist/index.js";
import { COMMIT, scriptFor } from "./fixture.js";

const HTML = `<!doctype html><body style="margin:0;font:14px sans-serif">
<style>dialog::backdrop { background: rgb(0 0 0 / .7) } button { position: fixed; right: 0; bottom: 0; width: 150px; height: 40px }</style>
<h1>Orders</h1><button onclick="this.textContent = 'Clicked'">Chat</button><dialog><button>Close</button></dialog>`;

test.each([firefox, webkit].map((type) => [type.name(), type] as const))("the code works in %s", async (_, type) => {
  const browser = await type.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await page.route("http://app.test/**", (route) => route.fulfill({ contentType: "text/html", body: HTML }));
    await page.goto("http://app.test/orders/991?q=asha");
    await page.addScriptTag({ content: await scriptFor() });
    const read = async () => (await inspect(await page.screenshot())).origin;
    const origin = { commit: COMMIT, changed: false, page: "/orders/:id", width: 1280, height: 720 };
    expect(await read()).toEqual(origin);

    await page.mouse.click(1280 - 30, 720 - 10);
    expect(await page.textContent("button")).toBe("Clicked");

    await page.evaluate(() => history.pushState(null, "", "/invoices"));
    // Longer than the time between two looks at the address in browsers without the Navigation API.
    await page.waitForTimeout(500);
    expect(await read()).toEqual({ ...origin, page: "/invoices" });

    await page.setViewportSize({ width: 1000, height: 640 });
    await page.evaluate(() => document.querySelector("dialog")!.showModal());
    await page.waitForTimeout(300);
    expect(await read()).toEqual({ ...origin, page: "/invoices", width: 1000, height: 640 });
  } finally {
    await browser.close();
  }
});
