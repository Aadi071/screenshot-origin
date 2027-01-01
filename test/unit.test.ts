import { describe, expect, test } from "vitest";
import { parse, write } from "../dist/format.js";
import { urlOf } from "../dist/git.js";
import { isProduction, prepare } from "../dist/index.js";
import { cleanPattern, pathOf, patternOf } from "../dist/pages.js";
import { markdown, type Result } from "../dist/report.js";
import { ROOT } from "./fixture.js";

describe("page patterns", () => {
  test.each([
    ["/", "/"],
    ["/orders", "/orders"],
    ["/orders/", "/orders"],
    ["/orders/991", "/orders/:id"],
    ["/orders/991/edit", "/orders/:id/edit"],
    ["/orders/INV-2024-001", "/orders/:id"],
    ["/users/3f2504e0-4f89-11d3-9a0c-0305e82c3301", "/users/:id"],
    ["/files/V1StGXR8_Z5jdHi6B-myT", "/files/:id"],
    ["/files/xKqLmPzRtYbNcVdWfGhJ", "/files/:id"],
    ["/files/abcdefghijklmnopqrstuvwxyzabc", "/files/:id"],
    ["/users/asha@example.com", "/users/:id"],
    ["/users/@asha", "/users/:id"],
    ["/search/asha%20verma", "/search/:id"],
    ["/search/a%7Cb", "/search/:id"],
    ["/calls/+4917612345", "/calls/:id"],
    ["/broken/%E0%A4%A", "/broken/:id"],
    ["/v2/reports", "/v2/reports"],
    ["/accountSettings/two-factor", "/accountSettings/two-factor"],
    ["/caf%C3%A9/men%C3%BC", "/café/menü"],
    ["/%E0%A4%B9%E0%A4%BF%E0%A4%A8%E0%A5%8D%E0%A4%A6%E0%A5%80", "/हिन्दी"],
    ["/index.html", "/index.html"],
  ])("%s is %s", (path, pattern) => {
    expect(patternOf(path, [])).toBe(pattern);
  });

  test("patterns of the app come first", () => {
    const pages = ["/customers/new", "/customers/:name", "/docs/*", "/teams/[team]/people/$person"];
    expect(patternOf("/customers/asha", pages)).toBe("/customers/:name");
    expect(patternOf("/customers/new", pages)).toBe("/customers/new");
    expect(patternOf("/customers/asha/orders", pages)).toBe("/customers/asha/orders");
    expect(patternOf("/docs/a/b/c", pages)).toBe("/docs/*");
    expect(patternOf("/teams/red/people/asha", pages)).toBe("/teams/[team]/people/$person");
    expect(patternOf("/orders/5", pages)).toBe("/orders/:id");
  });

  test.each(["/docs/[...slug]", "/docs/[[...parts]]", "/docs/:path(.*)*", "/docs/*"])("%s covers the rest of the address", (pattern) => {
    expect(patternOf("/docs/asha/notes", [pattern])).toBe(pattern);
    expect(patternOf("/v2/docs/asha/notes", [`/v2${pattern}`])).toBe(`/v2${pattern}`);
    expect(patternOf("/docs/asha", [pattern])).toBe(pattern);
    expect(patternOf("/other/asha/notes", [pattern])).toBe("/other/asha/notes");
    expect(patternOf("/docs/asha/notes/edit", [`${pattern}/edit`])).toBe("/docs/asha/notes/edit");
  });

  test("only optional catch-alls match when nothing follows", () => {
    expect(patternOf("/docs", ["/docs/[...slug]", "/docs/[[...slug]]"])).toBe("/docs/[[...slug]]");
    expect(patternOf("/docs", ["/docs/:path(.*)*"])).toBe("/docs/:path(.*)*");
    expect(patternOf("/docs", ["/docs/*"])).toBe("/docs/*");
  });

  test("fixed parts from pages are kept, even with a digit", () => {
    expect(patternOf("/settings/2fa", ["/settings/2fa"])).toBe("/settings/2fa");
    expect(patternOf("/storage/s3", ["/storage/s3"])).toBe("/storage/s3");
    expect(patternOf("/auth/oauth2/callback", ["/auth/oauth2/callback"])).toBe("/auth/oauth2/callback");
    expect(patternOf("/settings/2fa/991", ["/settings/2fa/:id"])).toBe("/settings/2fa/:id");
    // Without `pages`, and through `setPage` (`cleanPattern`), a part with a digit is still hidden.
    expect(patternOf("/settings/2fa", [])).toBe("/settings/:id");
    expect(cleanPattern("/settings/2fa")).toBe("/settings/:id");
    expect(cleanPattern("/orders/991")).toBe("/orders/:id");
  });

  test.each([":lang?", "[[lang]]"])("an optional %s never puts the person's name in the code", (lang) => {
    const pattern = `/${lang}/users/:name`;
    expect(patternOf("/users/asha", [pattern])).toBe(pattern);
    expect(patternOf("/users/asha", [pattern, "/users/*"])).toBe(pattern);
    expect(patternOf("/en/users/asha", [pattern])).toBe(pattern);
    expect(patternOf("/users", [pattern])).toBe("/users");
    expect(patternOf("/en/users/new/edit", [pattern])).toBe("/en/users/new/edit");
  });

  test("optional parts can be skipped independently, even when a fixed part also fits", () => {
    const pattern = "/:lang?/teams/[[team]]/people/:name";
    for (const path of ["/teams/people/asha", "/teams/red/people/asha", "/fr/teams/people/asha", "/fr/teams/red/people/asha"]) {
      expect(patternOf(path, [pattern])).toBe(pattern);
    }
    expect(patternOf("/docs", ["/:lang?/docs/*"])).toBe("/:lang?/docs/*");
    expect(patternOf("/fr/docs/a/b", ["/:lang?/docs/*"])).toBe("/:lang?/docs/*");
    expect(patternOf("/people/asha", ["/:lang?/[[team]]/people/:name"])).toBe("/:lang?/[[team]]/people/:name");
  });

  test("a final optional marker belongs to the pattern, not the search", () => {
    const pattern = "/users/:name?";
    expect(patternOf("/users", [pattern])).toBe(pattern);
    expect(patternOf("/users/asha", [pattern])).toBe(pattern);
    expect(cleanPattern(pattern)).toBe(pattern);
    expect(cleanPattern("/:lang?/users/:name?")).toBe("/:lang?/users/:name?");
    expect(cleanPattern("/users/:name??q=asha")).toBe(pattern);
    expect(cleanPattern("/users/:name?q=asha")).toBe("/users/:name");
    expect(cleanPattern("/users?next=/private")).toBe("/users");
    expect(cleanPattern("/#/users/:name?#top")).toBe("/#/users/:name?");
  });

  test("a Vue Router parameter with a custom expression keeps the path after ?/", () => {
    const pattern = "/users/:id(\\d+)?/edit";
    expect(cleanPattern(pattern)).toBe(pattern);
    expect(cleanPattern(pattern + "?q=asha")).toBe(pattern);
    expect(patternOf("/users/42/edit", [pattern])).toBe(pattern);
  });

  test("a real address that is given as a pattern is cleaned", () => {
    expect(cleanPattern("/orders/991?q=asha")).toBe("/orders/:id");
    expect(cleanPattern("/orders/:orderId#top")).toBe("/orders/:orderId");
    expect(cleanPattern("orders/:orderId")).toBe("/orders/:orderId");
    expect(cleanPattern("/a|b/{my id}")).toBe("/:id/{my_id}");
  });

  test("addresses after a #", () => {
    expect(patternOf(pathOf({ pathname: "/", hash: "#/orders/991?q=asha" }), [])).toBe("/#/orders/:id");
    expect(patternOf(pathOf({ pathname: "/app/", hash: "#!/orders/991" }), [])).toBe("/app/#/orders/:id");
    expect(patternOf(pathOf({ pathname: "/orders/", hash: "#top" }), [])).toBe("/orders");
    expect(patternOf(pathOf({ pathname: "/", hash: "#/customers/asha" }), ["/#/customers/:name"])).toBe("/#/customers/:name");
  });
});

describe("format", () => {
  const origin = { commit: "a1b2c3d4e5", changed: false, page: "/orders/:id", width: 1440, height: 900 };

  test("what is written is read", () => {
    expect(write("a1b2c3d4e5", "/orders/:id", 1440, 900)).toBe("1|a1b2c3d4e5|/orders/:id|1440x900");
    expect(parse("1|a1b2c3d4e5|/orders/:id|1440x900")).toEqual(origin);
    expect(parse(write("a1b2c3d4e5+", "/orders/:id", 1440, 900))).toEqual({ ...origin, changed: true });
    expect(parse(write("", "/", 1, 2))).toEqual({ commit: null, changed: false, page: "/", width: 1, height: 2 });
  });

  test("a long page is cut", () => {
    const page = (parse(write("a1b2c3d4e5", `/${"é".repeat(80)}`, 1, 1)) as typeof origin).page;
    expect(page).toMatch(/^\/é+…$/);
    expect(new TextEncoder().encode(page).length).toBeLessThanOrEqual(56);
  });

  test("a newer format is recognised", () => {
    expect(parse("2|a1b2c3d4e5|/orders|more|1440x900")).toBe("newer");
  });

  test.each(["", "https://example.com", "1|x|/a|1x1", "1|a1b2c3d4e5|orders|1x1", "1|a1b2c3d4e5|/a|1x", "1|a1b2c3d4e5|/\u001b[31mred|1x1", "1|a1b2c3d4e5|/a\u202eb|1x1", "1|--help|/a|1x1", "WIFI:S:guest;;"])("%j is not ours", (text) => {
    expect(parse(text)).toBeUndefined();
  });
});

describe("production", () => {
  test.each<[string, Record<string, string>, boolean]>([
    ["production", {}, true],
    ["prod-eu", {}, true],
    ["staging", {}, false],
    ["", {}, false],
    ["production", { VERCEL_ENV: "preview" }, false],
    ["staging", { VERCEL_ENV: "production" }, true],
    ["production", { NETLIFY: "true", CONTEXT: "deploy-preview" }, false],
    ["production", { NETLIFY: "true", CONTEXT: "production" }, true],
    ["production", { CONTEXT: "deploy-preview" }, true],
    ["production", { RENDER: "true", IS_PULL_REQUEST: "true" }, false],
    ["production", { RENDER: "true", IS_PULL_REQUEST: "false" }, true],
    ["production", { CF_PAGES: "1", CF_PAGES_BRANCH: "topic" }, true],
  ])("mode %j with %j: %s", (mode, env, expected) => {
    expect(isProduction(mode, env)).toBe(expected);
  });
});

test.each([
  ["git@github.com:acme/shop.git", "https://github.com/acme/shop/tree/abc1234"],
  ["https://github.com/acme/shop", "https://github.com/acme/shop/tree/abc1234"],
  ["https://asha:secret@github.com/acme/shop.git", "https://github.com/acme/shop/tree/abc1234"],
  ["ssh://git@github.com:22/acme/shop.git", "https://github.com/acme/shop/tree/abc1234"],
  ["git@gitlab.com:acme/web/shop.git", "https://gitlab.com/acme/web/shop/-/tree/abc1234"],
  ["https://bitbucket.org/acme/shop.git", "https://bitbucket.org/acme/shop/src/abc1234"],
  ["https://git.example.com/shop.git", null],
  ["C:/repos/shop", null],
  ["/srv/shop.git", null],
])("link for %s", (remote, url) => {
  expect(urlOf(remote, "abc1234")).toBe(url);
});

test.each([
  [{ show: "never" }, /"show" has to be/],
  [{ show: "key", key: "Alt+Shfit+O" }, /Shfit/],
  [{ show: "key", key: "Alt++O" }, /modifier/],
  [{ show: "key", key: "Alt+ " }, /empty key/],
  [{ show: "key", key: "" }, /empty key/],
  [{ corner: "middle" }, /"corner" has to be/],
  [{ corner: [] }, /"corner" has to be/],
  [{ pages: ["orders"] }, /start with a slash/],
  [{ commit: "main" }, /"commit" has to be/],
])("wrong option %j", async (options, message) => {
  await expect(prepare(options as never, { root: ROOT, production: true })).rejects.toThrow(message);
});

test.each(["F8", " Option + sHiFt + O ", "Ctrl+Alt+O", "Control+Cmd+O", "Meta+O"])("valid key %s", async (key) => {
  const { script } = await prepare({ show: "key", key, commit: "a1b2c3d" }, { root: ROOT, production: true });
  expect(script).toBeTruthy();
});

test("the commit option takes the 64 characters of a repo with SHA-256", async () => {
  expect((await prepare({ commit: "a1b2c3d4".repeat(8) }, { root: ROOT, production: false })).commit).toBe("a1b2c3d4a1");
});

test("an explicit key needs key mode, even when a preview script is omitted", async () => {
  const build = { root: ROOT, production: true };
  const preview = await prepare({ key: "F8" }, build);
  expect(preview.script).toBeNull();
  expect(preview.warning).toContain('show: "key"');
  expect((await prepare({ show: "always", key: "F8", commit: "a1b2c3d" }, build)).warning).toBeDefined();
  expect((await prepare({ show: "key", key: "F8", commit: "a1b2c3d" }, build)).warning).toBeUndefined();
  expect((await prepare({}, build)).warning).toBeUndefined();
});

test("the settings cannot end the script tag", async () => {
  const { script } = await prepare({ commit: "a1b2c3d", pages: ["/</script><script>alert(1)"] }, { root: ROOT, production: false });
  expect(script).not.toContain("</script");
});

describe("markdown report", () => {
  const result = (subject: string): Result => ({
    file: "shot.png",
    origin: { commit: "abc1234def", changed: false, page: "/orders/:id", width: 1440, height: 900 },
    reason: null,
    git: {
      known: { subject, date: "2026-12-24" },
      url: "https://github.com/acme/shop/tree/abc1234def",
      main: { name: "origin/main", behind: 3, ahead: 0 },
    },
  });

  test("a small table with a link to the commit", () => {
    expect(markdown(result("Fix the totals"))).toBe([
      "|  |  |",
      "| --- | --- |",
      '| Commit | [abc1234def](https://github.com/acme/shop/tree/abc1234def) (24 Dec 2026, "` Fix the totals `") |',
      "| Page | ` /orders/:id ` |",
      "| Window | 1440 x 900 |",
      "| Note | This commit is 3 behind origin/main |",
    ].join("\n"));
  });

  test("a difficult commit message cannot break the table or notify anybody", () => {
    const table = markdown(result("Fix a|b <b>bold</b> in C:\\path, thanks @asha and @acme/shop, see #21 and the ` character"));
    expect(table).toContain('"`` Fix a\\|b <b>bold</b> in C:\\path, thanks @asha and @acme/shop, see #21 and the ` character ``"');
    // Every row still has exactly two cells.
    for (const row of table.split("\n")) expect(row.replace(/\\\|/g, "").split("|")).toHaveLength(4);
  });

  test("no code, and a commit the build did not know", () => {
    expect(markdown({ file: "shot.png", origin: null, reason: "the picture has no code", git: null })).toBe("No code found. the picture has no code.");
    const unknown: Result = { file: "shot.png", origin: { commit: null, changed: true, page: "/", width: 800, height: 600 }, reason: null, git: null };
    expect(markdown(unknown)).toContain("| Commit | not known |");
    expect(markdown(unknown)).toContain("The build had changes that are not in this commit");
  });
});
