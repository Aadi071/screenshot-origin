# Adding a build tool

A plugin has one job: put a script into the page. `prepare` makes that script, finds the commit, and applies the rule for production.

```ts
import { isProduction, prepare } from "screenshot-origin";

const { script, commit } = await prepare(options, {
  root: "/path/to/the/app",
  production: isProduction(mode),
});
```

- `options` are the same as for Vite: `show`, `key`, `corner`, `pages` and `commit`. Wrong ones throw a `SetupError`.
- `root` is a folder in the Git repo.
- `production` decides for `show: "preview"`. `isProduction` takes the mode of the build tool, and knows the previews of Vercel, Netlify and Render.
- `script` is plain JavaScript for the browser, without imports. It is `null` when this build must not have one. Then add nothing at all, not even an empty file.
- `commit` is empty when nobody knows it. A warning is helpful then.
- If `prepare` returns a `warning`, show it once. For example, `key` has no effect without `show: "key"`.

The script can run before or after the app starts, and running it twice does no harm.

[`examples/webpack-plugin.mjs`](../examples/webpack-plugin.mjs) is a small, complete example, and `test/webpack.test.ts` shows how to test one. The most important test: a production build with your plugin is the same as one without it.
