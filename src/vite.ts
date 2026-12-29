import type { Plugin } from "vite";
import { builtFrom } from "./git.js";
import { isProduction, prepare, type Options } from "./prepare.js";

export type { Options } from "./prepare.js";

const NAME = "virtual:screenshot-origin";
const ID = `\0${NAME}`;

/** While developing, the commit changes without a new build: ask again when the page comes back or got new code. */
const STAY_UPDATED = `
if (import.meta.hot) {
  const ask = () => import.meta.hot.send("screenshot-origin:ask");
  import.meta.hot.on("screenshot-origin:commit", (commit) => window.screenshotOrigin.setCommit(commit));
  import.meta.hot.on("vite:afterUpdate", ask);
  addEventListener("focus", ask);
  ask();
}`;

export function screenshotOrigin(options: Options = {}): Plugin {
  let root = process.cwd();
  let production = true;
  let serving = false;
  let told = false;
  return {
    name: "screenshot-origin",
    configResolved(config) {
      root = config.root;
      serving = config.command === "serve";
      production = !serving && isProduction(config.mode);
    },
    configureServer(server) {
      if (options.commit) return;
      server.ws.on("screenshot-origin:ask", async (_, client) => client.send("screenshot-origin:commit", await builtFrom(root, process.env)));
    },
    async buildStart() {
      const { script, commit, warning } = await prepare(options, { root, production });
      // Frameworks build twice: for the browser and for the server.
      if (told) return;
      told = true;
      if (warning) this.warn(warning);
      if (serving) return;
      if (script === null) this.info("no code, because this is a production build");
      else if (commit) this.info(`the code shows commit ${commit}`);
      else this.warn('the commit is not known. Set "commit" to show it');
    },
    resolveId: (id) => (id === NAME ? ID : undefined),
    async load(id, extra) {
      if (id !== ID) return undefined;
      const { script } = extra?.ssr ? { script: null } : await prepare(options, { root, production });
      return script === null ? "export {};" : script + (serving ? STAY_UPDATED : "");
    },
    transformIndexHtml: {
      order: "pre",
      handler: () => (production && (options.show ?? "preview") === "preview" ? [] : [{ tag: "script", attrs: { type: "module" }, children: `import "${NAME}";`, injectTo: "head-prepend" }]),
    },
  };
}
