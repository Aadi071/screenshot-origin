// A plugin for Webpack 5, as an example for other build tools:
//
//   import { ScreenshotOriginPlugin } from "./webpack-plugin.mjs";
//   export default { plugins: [new ScreenshotOriginPlugin({ show: "preview" })] };
import { isProduction, prepare } from "screenshot-origin";

export class ScreenshotOriginPlugin {
  constructor(options = {}) {
    this.options = options;
  }

  apply(compiler) {
    const name = "screenshot-origin";
    const { Compilation, sources } = compiler.webpack;
    let script = null;
    compiler.hooks.beforeCompile.tapPromise(name, async () => {
      const production = isProduction(compiler.options.mode ?? "production");
      ({ script } = await prepare(this.options, { root: compiler.context, production }));
    });
    // Webpack puts the script in front of the app's own code.
    compiler.hooks.thisCompilation.tap(name, (compilation) => {
      compilation.hooks.processAssets.tap({ name, stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONS }, () => {
        if (script === null) return;
        for (const { files } of compilation.entrypoints.values().map((entry) => entry.getEntrypointChunk())) {
          for (const file of files) {
            if (file.endsWith(".js")) compilation.updateAsset(file, (code) => new sources.ConcatSource(script, "\n", code));
          }
        }
      });
    });
  }
}
