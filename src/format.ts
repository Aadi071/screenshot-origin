/** What a code says about the app in the picture. */
export interface Origin {
  /** The first 10 characters of the commit. Null when the build did not know it. */
  commit: string | null;
  /** The build had changes that are not in the commit. */
  changed: boolean;
  /** A page pattern such as `/orders/:id`, never the real address. */
  page: string;
  /** Size of the browser window in CSS pixels. */
  width: number;
  height: number;
}

const VERSION = 1;
export const COMMIT_LENGTH = 10;

/** Keeps the code at 37 squares or fewer. */
const LONGEST_PAGE = 56;

const bytes = (text: string): number => new TextEncoder().encode(text).length;

function shorten(page: string): string {
  if (bytes(page) <= LONGEST_PAGE) return page;
  const letters = [...page];
  while (bytes(letters.join("")) > LONGEST_PAGE - 3) letters.pop();
  return `${letters.join("")}…`;
}

/** Such as `1|a1b2c3d4e5|/orders/:id|1440x900`. A `+` after the commit means uncommitted changes. */
export const write = (commit: string, page: string, width: number, height: number): string => `${VERSION}|${commit}|${shorten(page)}|${width}x${height}`;

/** Undefined for any other text, and "newer" for a format that this version does not know yet. */
export function parse(text: string): Origin | "newer" | undefined {
  // The text comes from a picture that anybody can make, so nothing in it may control a terminal.
  const [, version, commit, changed, rest] = /^(\d{1,3})\|([0-9a-f]{7,40})?(\+)?\|(\/[^\p{C}\p{Z}]*)$/u.exec(text) ?? [];
  if (!version || !rest) return undefined;
  if (Number(version) > VERSION) return "newer";
  const [, page, width, height] = /^([^|]+)\|(\d{1,5})x(\d{1,5})$/.exec(rest) ?? [];
  if (!page) return undefined;
  return { commit: commit ?? null, changed: changed !== undefined, page, width: Number(width), height: Number(height) };
}
