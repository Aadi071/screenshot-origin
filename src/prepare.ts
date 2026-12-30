import { readFile } from "node:fs/promises";
import type { Corner, Settings } from "./browser/stamp.js";
import { COMMIT_LENGTH } from "./format.js";
import { builtFrom, isCommit } from "./git.js";

export type { Corner } from "./browser/stamp.js";

export interface Options {
  /**
   * - `preview` (default): everywhere except in the production build
   * - `always`: for everyone
   * - `key`: in every build, but hidden until the key is pressed
   */
  show?: "preview" | "always" | "key";
  /** For `show: "key"`. Default: `Alt+Shift+O`. */
  key?: string;
  /** Where the code is. A list draws one in each corner, for people who crop their pictures. Default: `bottom-right`. */
  corner?: Corner | Corner[];
  /** Page patterns such as `/customers/:name`. The first one that fits is used. */
  pages?: string[];
  /** The commit, when neither Git nor the host knows it. */
  commit?: string;
}

/** What is known about a build. */
export interface Build {
  /** A folder in the Git repo. */
  root: string;
  production: boolean;
  env?: Record<string, string | undefined>;
}

export type Prepared = ({ script: string; commit: string } | { script: null; commit: null }) & { warning?: string };

export class SetupError extends Error {}

const SHOW = ["preview", "always", "key"];
const MODIFIERS = ["alt", "option", "shift", "ctrl", "control", "meta", "cmd"];
const CORNERS = ["bottom-right", "bottom-left", "top-right", "top-left"];

/** The script for the page, or null when this build must not have one. */
export async function prepare(options: Options, build: Build): Promise<Prepared> {
  const { show = "preview", key = "Alt+Shift+O", pages = [] } = options;
  const corners = [options.corner ?? "bottom-right"].flat() as Corner[];
  if (!SHOW.includes(show)) throw new SetupError(`"show" has to be one of ${SHOW.join(", ")}, not "${show}"`);
  if (show === "key") {
    const parts = key.split("+").map((part) => part.trim());
    if (!parts.pop()) throw new SetupError("A shortcut cannot end with an empty key");
    const unknown = parts.find((part) => !MODIFIERS.includes(part.toLowerCase()));
    if (unknown !== undefined) throw new SetupError(unknown ? `Unknown modifier "${unknown}" in "key"` : '"key" contains an empty modifier');
  }
  const wrong = corners.find((corner) => !CORNERS.includes(corner));
  if (wrong !== undefined || corners.length === 0) throw new SetupError(`"corner" has to be one of ${CORNERS.join(", ")}, not "${wrong ?? ""}"`);
  const page = pages.find((pattern) => !pattern.startsWith("/"));
  if (page !== undefined) throw new SetupError(`Each of "pages" has to start with a slash, not "${page}"`);
  if (options.commit !== undefined && !isCommit(options.commit)) throw new SetupError(`"commit" has to be 7 to 64 characters from 0-9 and a-f, not "${options.commit}"`);
  const warning = options.key !== undefined && show !== "key" ? 'The "key" option is ignored unless you set show: "key" (--show key on the command line).' : undefined;
  if (show === "preview" && build.production) return { script: null, commit: null, warning };

  const commit = options.commit?.slice(0, COMMIT_LENGTH) ?? (await builtFrom(build.root, build.env ?? process.env));
  const settings: Settings = { commit, corners: [...new Set(corners)], pages, key: show === "key" ? key : "" };
  const script = await readFile(new URL("./stamp.js", import.meta.url), "utf8");
  // A "<" could end a script that is written into the HTML.
  const text = JSON.stringify(settings).replaceAll("<", "\\u003c");
  return { script: script.replace("SCREENSHOT_ORIGIN", () => text), commit, warning };
}

/**
 * Previews on Vercel, Netlify and Render are built in production mode too. There, the host knows better.
 * Everything that is not surely a preview counts as production.
 */
export function isProduction(mode: string, env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL_ENV) return env.VERCEL_ENV === "production";
  if (env.NETLIFY && env.CONTEXT) return env.CONTEXT === "production";
  if (env.RENDER) return env.IS_PULL_REQUEST !== "true";
  return /prod/i.test(mode);
}
