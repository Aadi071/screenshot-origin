/** Only letters, in words. Anything else could be a record number, a key, an email address or a search. */
const WORDS = /^[\p{L}\p{M}]+(?:[-_.][\p{L}\p{M}]+)*$/u;
const API_VERSION = /^v\d$/;

/** Random keys can have letters only, but they are long or change case all the time. */
const looksRandom = (part: string): boolean => /[^-_.]{25}/.test(part) || (part.match(/\p{Ll}\p{Lu}/gu) ?? []).length > 3;

const isName = (part: string): boolean => API_VERSION.test(part) || (WORDS.test(part) && !looksRandom(part));

/** How routers write "any value": `:id`, `[id]`, `(group)`, `$id`, `{id}` and `*`. */
const isPlaceholder = (part: string): boolean => /^[:[($\{*]/.test(part);

const split = (path: string): string[] => path.split("/").filter(Boolean);

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The part of an address that names the page. Some apps keep it after a `#`. */
export function pathOf({ pathname, hash }: { pathname: string; hash: string }): string {
  const [, inHash] = /^#!?(\/[^?#]*)/.exec(hash) ?? [];
  return inHash ? `${pathname.replace(/\/$/, "")}/#${inHash}` : pathname;
}

function matches(pattern: string[], parts: string[]): boolean {
  const last = pattern.at(-1) ?? "";
  const optional = last === "*" || /^\[\[\.\.\.[^[\]]+\]\]$/.test(last) || /^:\w+\(\.\*\)\*$/.test(last);
  const catchAll = optional || /^\[\.\.\.[^[\]]+\]$/.test(last);
  if (!catchAll && pattern.length !== parts.length) return false;

  // Keep [...slug] in the check because it needs at least one part.
  const required = optional ? pattern.slice(0, -1) : pattern;
  return required.every((part, i) => part === "*" || (parts[i] !== undefined && (isPlaceholder(part) || part === parts[i])));
}

// Keep a named parameter's final "?" as well as the "?/" and "#/" used by routers.
const routeOnly = (pattern: string): string =>
  pattern.replace(/((?:^|\/):[\w-]+\?(?=[?#]|$))|[?#](?!\/).*/g, "$1");

/** Join a pattern that the app gave. Fixed parts from `pages` stay as written: the developer put them in the build. */
const joinPattern = (pattern: string, keepFixedParts: boolean): string =>
  join(split(routeOnly(pattern)).map((part) => (keepFixedParts || part === "#" || isPlaceholder(part) || isName(part) ? part : ":id")));

/** A pattern from `setPage` is checked too, in case it is a real address. */
export const cleanPattern = (pattern: string): string => joinPattern(pattern, false);

const isOptional = (part: string): boolean => /^:[\w-]+\?$|^\[\[[\w-]+\]\]$/.test(part);

function matchesPage(pattern: string[], parts: string[]): boolean {
  const last = pattern.findLastIndex(isOptional);
  if (last === -1) return matches(pattern, parts);

  // Keep both possible positions after an optional part. The next fixed word
  // may also fit the placeholder, as in /:lang?/users against /users.
  let positions = new Set([0]);
  for (const part of pattern.slice(0, last + 1)) {
    const next = isOptional(part) ? new Set(positions) : new Set<number>();
    const placeholder = isPlaceholder(part);
    for (const i of positions) {
      if (i < parts.length && (placeholder || part === parts[i])) next.add(i + 1);
    }
    if (!next.size) return false;
    positions = next;
  }
  const tail = pattern.slice(last + 1);
  return [...positions].some((i) => matches(tail, parts.slice(i)));
}

/** `/orders/991` as `/orders/:id`. The first pattern that fits is used, and without one it is worked out. */
export function patternOf(path: string, patterns: string[]): string {
  const parts = split(path).map(decode);
  const known = patterns.find((pattern) => matchesPage(split(pattern), parts));
  return known ? joinPattern(known, true) : join(parts.map((part) => (part === "#" || isName(part) ? part : ":id")));
}

const join = (parts: string[]): string => `/${parts.join("/")}`.replace(/[|\p{C}\p{Z}]/gu, "_");
