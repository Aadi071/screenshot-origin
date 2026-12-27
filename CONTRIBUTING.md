# Contributing

Thank you for helping. Small pull requests are the easiest to review.

## Set up

```sh
npm ci
npx playwright install chromium firefox webkit
npm test
npm run typecheck
npm run sample
```

Tests and type checks build first, because the tests run the built code. `npm run sample` opens a small app with the code in its corner.

## Three rules

1. **Nothing private in the code.** Everybody with the picture can read it. When a part of an address could be a record, a name or a search, it becomes `:id`.
2. **Nothing in production, unless the user asks.** When it is not certain that a build is a preview, it counts as production.
3. **Never guess an answer.** The reader gives what the code says, or a reason why there is none.

## Where things are

| File | Job |
|---|---|
| `src/format.ts` | The text in the code |
| `src/pages.ts` | From an address to a page pattern |
| `src/browser/stamp.ts` | Draws the code in the app |
| `src/find.ts` | Finds and reads the code. Node and the web page share it |
| `src/browser/reader.ts`, `reader-page/` | The web page that reads pictures |
| `src/prepare.ts` | The options, the rule for production, and the finished script |
| `src/git.ts` | The commit of a build, and what the local repo knows about it |
| `src/vite.ts` | The Vite plugin |
| `src/read.ts`, `src/report.ts`, `src/cli.ts` | The command |
| `scripts/bundle.mjs` | Makes the two files that run in a browser |

## Tests

`test/pictures-*.test.ts` take real screenshots, change them as chats do, and read them. `test/app.test.ts` builds a small app with Vite and uses it in Chrome. `test/browsers.test.ts` checks the script in Firefox and WebKit. `test/readers.test.ts` compares the command with the web page. A bug fix needs a test that fails without it.

A screenshot that cannot be read is very welcome as a bug report. Please check first that it shows nothing private.

## Good first contributions

- A plugin for another [build tool](docs/build-tools.md), such as Next.js or Rspack
- Another host that says for certain whether a build is a preview, in `isProduction`
- Another router in the README, next to the example for Vue Router
