import type { Found } from "./find.js";
import type { Details } from "./git.js";

export type Result = Found & {
  file: string;
  /** What the local copy of the repo knows. Null without a repo or a commit. */
  git: Details | null;
};

const day = (date: string): string => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function distance({ name, behind, ahead }: NonNullable<Details["main"]>): string {
  if (ahead > 0) return `This commit is not in ${name}. It has ${ahead} of its own and is ${behind} behind`;
  return behind > 0 ? `This commit is ${behind} behind ${name}` : `This is the newest commit of ${name}`;
}

export function text({ origin, reason, git }: Result): string {
  if (!origin) return `No code found. ${reason}.`;
  const { commit, changed, page, width, height } = origin;
  const about = git?.known ? `   (${day(git.known.date)}, "${git.known.subject}")` : "";
  const notes = [
    changed && "The build had changes that are not in this commit",
    !commit && 'The build did not know its commit. Set "commit" in the options',
    commit && git && !git.known && "This commit is not in the local copy. Try `git fetch`, or `--dir` for another repo",
    git?.main && distance(git.main),
  ].filter(Boolean);
  return [
    `Commit   ${commit ? `${commit}${changed ? "+" : ""}${about}` : "not known"}`,
    `Page     ${page}`,
    `Window   ${width} x ${height}`,
    ...(git?.url ? [`Open     ${git.url}`] : []),
    ...(notes.length > 0 ? ["", ...notes] : []),
  ].join("\n");
}
