/** Add "screenshot-origin/client" to "types" in your tsconfig.json to use these in the app. */
interface Window {
  /** Missing when this build does not show a code. */
  screenshotOrigin?: {
    /** Tell the pattern of the current page, such as `/customers/:name`. It is forgotten when the address changes. */
    setPage(pattern: string): void;
    setCommit(commit: string): void;
  };
}

declare module "virtual:screenshot-origin" {}
