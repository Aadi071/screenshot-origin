import { correction, generate, mode } from "lean-qr";
import { write } from "../format.js";
import { cleanPattern, pathOf, patternOf } from "../pages.js";

export type Corner = "bottom-right" | "bottom-left" | "top-right" | "top-left";

/** What the build puts into the script. */
export interface Settings {
  commit: string;
  corners: Corner[];
  pages: string[];
  /** Such as "Alt+Shift+O". Empty when the code is always visible. */
  key: string;
}

/** The build writes the settings here. */
declare const SCREENSHOT_ORIGIN: Settings;

/** White squares around the code. */
const BORDER = 2;

/** Pixels for one square. Whole ones, so that it is sharp at 125 % and when zoomed out. */
function squareSize(): number {
  const twoCssPixels = 2 * devicePixelRatio;
  // Chats make wide pictures about 1280 pixels wide. A square must still be more than one pixel then.
  const forWideWindows = (innerWidth * devicePixelRatio) / 1000;
  return Math.max(2, Math.ceil(Math.max(twoCssPixels, forWideWindows) - 0.05));
}

function keyTest(keys: string): (event: KeyboardEvent) => boolean {
  const parts = keys.toLowerCase().split("+").map((part) => part.trim());
  const key = parts.pop()!;
  const has = (...names: string[]): boolean => names.some((name) => parts.includes(name));
  return (event) =>
    // With Alt on a Mac, `key` is another letter. `code` is the place on the keyboard.
    [event.key.toLowerCase(), event.code.toLowerCase(), event.code.toLowerCase().replace(/^(key|digit)/, "")].includes(key) &&
    event.altKey === has("alt", "option") &&
    event.shiftKey === has("shift") &&
    event.ctrlKey === has("ctrl", "control") &&
    event.metaKey === has("meta", "cmd");
}

function start({ commit, corners, pages, key }: Settings): Window["screenshotOrigin"] {
  let visible = !key;
  let given: { path: string; pattern: string } | undefined;
  let drawn = "";

  const canvases = corners.map((corner) => {
    const canvas = document.createElement("canvas");
    const [vertical, horizontal] = corner.split("-") as [string, string];
    canvas.setAttribute("aria-hidden", "true");
    canvas.setAttribute("data-screenshot-origin", "");
    // In the browser's top layer, an open dialog does not cover it.
    canvas.setAttribute("popover", "manual");
    // "important", so that no style of the app changes it.
    const style = { all: "initial", display: "block", position: "fixed", inset: "auto", [vertical]: "0", [horizontal]: "0", "z-index": "2147483647", "pointer-events": "none" };
    for (const [name, value] of Object.entries(style)) canvas.style.setProperty(name, value, "important");
    return canvas;
  });

  const toTop = (): void => {
    for (const canvas of canvases) {
      if (!visible) {
        canvas.remove();
        continue;
      }
      // Next to <body>, because apps replace what is inside it.
      if (!canvas.isConnected) document.documentElement.append(canvas);
      canvas.hidePopover?.();
      canvas.showPopover?.();
    }
  };

  /**
   * Keep a whole number of squares between the code and the edge of the window. Otherwise, a scroll bar of 15 pixels
   * puts it between two pixels of a picture at half the size.
   */
  const align = (): void => {
    if (!visible) return;
    const square = squareSize();
    for (const canvas of canvases) {
      for (const [side, end] of [["right", innerWidth], ["bottom", innerHeight]] as const) {
        if (canvas.style[side] === "auto") continue;
        canvas.style.setProperty(side, "0", "important");
        const gap = Math.round((end - canvas.getBoundingClientRect()[side]) * devicePixelRatio);
        canvas.style.setProperty(side, `${((square - (gap % square)) % square) / devicePixelRatio}px`, "important");
      }
    }
  };

  const draw = (): void => {
    if (!visible) return;
    if (canvases.some((canvas) => !canvas.isConnected)) toTop();
    const path = pathOf(location);
    const page = given?.path === path ? given.pattern : patternOf(path, pages);
    const text = write(commit, page, innerWidth, innerHeight);
    const square = squareSize();
    const next = `${text} ${square} ${devicePixelRatio}`;
    if (next === drawn) return;
    drawn = next;

    // At least level M. A higher one is used when it fits in the same size.
    const code = generate(text, { minCorrectionLevel: correction.M, modes: [mode.numeric, mode.alphaNumeric, mode.ascii, mode.utf8] });
    const size = (code.size + 2 * BORDER) * square;
    for (const canvas of canvases) {
      canvas.width = canvas.height = size;
      for (const side of ["width", "height"]) canvas.style.setProperty(side, `${size / devicePixelRatio}px`, "important");
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, size, size);
      context.fillStyle = "#000";
      for (let y = 0; y < code.size; y++) {
        for (let x = 0; x < code.size; x++) {
          if (code.get(x, y)) context.fillRect((x + BORDER) * square, (y + BORDER) * square, square, square);
        }
      }
    }
    align();
  };

  addEventListener("resize", draw);
  // Also when a scroll bar comes or goes.
  new ResizeObserver(align).observe(document.documentElement);
  if ("navigation" in window) navigation.addEventListener("currententrychange", draw);
  else setInterval(draw, 200);

  // Something else came to the top: a dialog, a menu or a video.
  const changed = ({ target }: Event): void => {
    if (visible && !canvases.includes(target as HTMLCanvasElement)) toTop();
  };
  document.addEventListener("toggle", changed, true);
  document.addEventListener("fullscreenchange", changed);

  if (key) {
    const pressed = keyTest(key);
    addEventListener("keydown", (event) => {
      if (event.repeat || !pressed(event)) return;
      visible = !visible;
      toTop();
      draw();
      align();
    });
  }
  draw();

  return {
    setPage(pattern) {
      given = { path: pathOf(location), pattern: cleanPattern(pattern) };
      draw();
    },
    setCommit(next) {
      commit = next;
      draw();
    },
  };
}

window.screenshotOrigin ??= start(SCREENSHOT_ORIGIN);
