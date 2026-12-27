import jsQR from "jsqr";
import { parse, type Origin } from "./format.js";

/** Pixels in the order red, green, blue, alpha. */
export interface Picture {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

export type Found = { origin: Origin; reason: null } | { origin: null; reason: string };

/** One value for each pixel: 0 is black, 255 is white. */
interface Gray {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One of the three large squares in the corners of a QR code. */
interface Eye {
  x: number;
  y: number;
  /** Width of one square of the code. */
  square: number;
}

interface Code extends Box {
  square: number;
}

/** What was found on the way. It explains why there is no answer. */
interface Seen {
  part: boolean;
  unreadable: boolean;
  newer: boolean;
  other: boolean;
}

/** Room for a code on a sharp screen, with a task bar next to it. */
const CORNER = 320;
/** Larger pictures were not made small by a chat, so they are not enlarged as a whole. */
const LARGE = 4_000_000;

/** The browser and Node share all of this, so that both give the same answer. */
export function find(picture: Picture): Found {
  const gray = toGray(picture);
  const { width, height } = gray;
  const seen: Seen = { part: false, unreadable: false, newer: false, other: false };
  const side = { width: Math.min(CORNER, width), height: Math.min(CORNER, height) };
  const [right, bottom] = [width - side.width, height - side.height];
  const corner = (x: number, y: number): Box => ({ x, y, ...side });
  const all = { x: 0, y: 0, width, height };
  const some = width * height > LARGE ? [1] : [1, 2];
  const steps: [Gray, Box, number[]][] = [
    [gray, corner(right, bottom), [1, 2, 3]],
    [gray, all, some],
    ...[corner(0, bottom), corner(right, 0), corner(0, 0)].map((box): [Gray, Box, number[]] => [gray, box, [3]]),
    // Some dark modes invert the whole page.
    [inverted(gray), all, some],
  ];
  for (const [image, box, scales] of steps) {
    for (const scale of scales) {
      const origin = search(image, box, scale, seen);
      if (origin) return { origin, reason: null };
    }
  }
  return { origin: null, reason: reasonFor(gray, seen) };
}

function search(gray: Gray, box: Box, scale: number, seen: Seen): Origin | undefined {
  const image = enlarge(gray, box, scale);
  const dark = darkPixels(image);
  const found = findEyes(image, dark);
  const at = lookUp(image, dark);
  seen.part ||= found.some((one) => found.some((other) => areNeighbours(one, other, at)));
  const eyes = found.map((eye) => ({ x: box.x + eye.x / scale, y: box.y + eye.y / scale, square: eye.square / scale }));
  for (const code of codes(eyes)) {
    const text = decode(gray, code);
    const origin = text === undefined ? undefined : parse(text);
    if (origin === "newer") seen.newer = true;
    else if (origin) return origin;
    else if (text === undefined) seen.unreadable = true;
    else seen.other = true;
  }
  return undefined;
}

function reasonFor({ width, height }: Gray, seen: Seen): string {
  if (seen.newer) return "The code was made by a newer version of screenshot-origin. Update this reader";
  if (seen.unreadable && !seen.other) return "There is a code, but it is too blurred to read. Ask for the original picture instead of a copy from the chat";
  if (seen.part && !seen.other) return "There is only a part of a code. The corner was probably cut off or covered. Ask for a screenshot of the full window";
  const other = seen.other ? "The only code in the picture belongs to something else. " : "";
  if (width < CORNER || height < CORNER) return `${other}The picture is only ${width} x ${height}, so the corner with the code was probably cut off. Ask for a screenshot of the full window`;
  return `${other}The corner was probably cut off, the picture was made too small, or this build does not show a code. Production builds have none by default`;
}

function toGray({ data, width, height }: Picture): Gray {
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
  return { data: gray, width, height };
}

const inverted = ({ data, ...size }: Gray): Gray => ({ data: data.map((value) => 255 - value), ...size });

/** Weights of the four nearest pixels (Catmull-Rom). It keeps edges sharper than mixing two. */
const weights = (t: number): number[] => [(((2 - t) * t - 1) * t) / 2, ((3 * t - 5) * t * t + 2) / 2, (((4 - 3 * t) * t + 1) * t) / 2, ((t - 1) * t * t) / 2];

/** For each new pixel: its four old neighbours, and how much each counts. */
function plan(length: number, from: number, end: number, scale: number): { at: Int32Array; share: Float32Array } {
  const at = new Int32Array(length * 4);
  const share = new Float32Array(length * 4);
  for (let i = 0; i < length; i++) {
    const place = from + (i + 0.5) / scale - 0.5;
    const first = Math.floor(place);
    weights(place - first).forEach((weight, j) => {
      at[i * 4 + j] = Math.min(end - 1, Math.max(0, first - 1 + j));
      share[i * 4 + j] = weight;
    });
  }
  return { at, share };
}

/** A part of the picture, made larger. */
function enlarge(gray: Gray, box: Box, scale: number): Gray {
  if (scale === 1 && box.width === gray.width && box.height === gray.height) return gray;
  const [width, height] = [Math.round(box.width * scale), Math.round(box.height * scale)];
  const data = new Uint8ClampedArray(width * height);
  const across = plan(width, box.x, gray.width, scale);
  const down = plan(height, box.y, gray.height, scale);
  // First each needed row to its new width, then the rows to the new height.
  const top = down.at[0]!;
  const rows = new Float32Array((down.at.at(-1)! - top + 1) * width);
  for (let y = 0; y < rows.length / width; y++) {
    const row = (top + y) * gray.width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let j = x * 4; j < x * 4 + 4; j++) sum += gray.data[row + across.at[j]!]! * across.share[j]!;
      rows[y * width + x] = sum;
    }
  }
  for (let y = 0; y < height; y++) {
    const [a, b, c, d] = [0, 1, 2, 3].map((j) => (down.at[y * 4 + j]! - top) * width) as [number, number, number, number];
    const [p, q, r, s] = [...down.share.subarray(y * 4, y * 4 + 4)] as [number, number, number, number];
    for (let x = 0; x < width; x++) data[y * width + x] = rows[a + x]! * p + rows[b + x]! * q + rows[c + x]! * r + rows[d + x]! * s;
  }
  return { data, width, height };
}

/** The text of one code. It is cut out and gets a clean white border, so nothing around it matters. */
function decode(gray: Gray, code: Code): string | undefined {
  const { square } = code;
  const [x, y] = [Math.max(0, code.x - square), Math.max(0, code.y - square)];
  const box = { x, y, width: Math.min(gray.width, code.x + code.width + square) - x, height: Math.min(gray.height, code.y + code.height + square) - y };
  // About this many pixels for one square. Another number can help when the first one fails.
  for (const wanted of [4, 3, 5]) {
    const part = enlarge(gray, box, wanted / square);
    const border = 3 * wanted;
    const [width, height] = [part.width + 2 * border, part.height + 2 * border];
    const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let row = 0; row < part.height; row++) {
      for (let column = 0; column < part.width; column++) {
        const at = ((row + border) * width + column + border) * 4;
        pixels.fill(part.data[row * part.width + column]!, at, at + 3);
      }
    }
    const text = jsQR.default(pixels, width, height, { inversionAttempts: "dontInvert" })?.data;
    if (text) return text;
  }
  return undefined;
}

/** 1 for pixels that are darker than their surroundings. */
function darkPixels({ data, width, height }: Gray): Uint8Array {
  const around = 14;
  const line = width + 1;
  const sums = new Uint32Array(line * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[y * width + x]!;
      sums[(y + 1) * line + x + 1] = sums[y * line + x + 1]! + row;
    }
  }
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const [above, below] = [Math.max(0, y - around), Math.min(height, y + around + 1)];
    for (let x = 0; x < width; x++) {
      const left = x > around ? x - around : 0;
      const right = x + around < width ? x + around + 1 : width;
      // The sums may pass the end of their numbers. The difference is still right.
      const sum = (sums[below * line + right]! - sums[below * line + left]! - sums[above * line + right]! + sums[above * line + left]!) >>> 0;
      if (data[y * width + x]! * (below - above) * (right - left) < sum * 0.9) dark[y * width + x] = 1;
    }
  }
  return dark;
}

type LookUp = (x: number, y: number) => number;

/** The value of the dark pixels at any place, and 0 outside the picture. */
const lookUp = ({ width, height }: Gray, dark: Uint8Array): LookUp => (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? dark[Math.floor(y) * width + Math.floor(x)]! : 0);

/** Dark, light, dark, light, dark with the widths 1, 1, 3, 1, 1: the large squares of a QR code look like this from every side. */
function isEye(a: number, b: number, c: number, d: number, e: number): boolean {
  const square = (a + b + c + d + e) / 7;
  const one = (run: number): boolean => Math.abs(run - square) <= 0.7 * square;
  return square >= 1 && Math.abs(c - 3 * square) <= 1.2 * square && one(a) && one(b) && one(d) && one(e);
}

function findEyes(gray: Gray, dark: Uint8Array): Eye[] {
  const { width, height } = gray;
  const at = lookUp(gray, dark);

  /** The middle of the five runs through a point, up and down. */
  const middleOf = (x: number, y: number, limit: number): number | undefined => {
    const walk = (step: number): [number, number, number] => {
      let place = y;
      return [1, 0, 1].map((value) => {
        const from = place;
        while (place >= 0 && place < height && Math.abs(place - y) < limit && at(x, place) === value) place += step;
        return Math.abs(place - from);
      }) as [number, number, number];
    };
    const [up, down] = [walk(-1), walk(1)];
    return isEye(up[2], up[1], up[0] + down[0] - 1, down[1], down[2]) ? y + (down[0] - up[0] + 1) / 2 : undefined;
  };

  /** Compare all 7 x 7 squares, and the light ones around them. Letters and selected radio buttons can have the right widths too. */
  const looksLikeEye = (x: number, y: number, square: number): boolean => {
    let wrong = 0;
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const [column, row] = [x + i * square, y + j * square];
        // The edge of the picture can be right next to it.
        if (column < 0 || row < 0 || column >= width || row >= height) continue;
        const light = Math.max(Math.abs(i), Math.abs(j)) % 2 === 0 && (i !== 0 || j !== 0);
        if (at(column, row) !== (light ? 0 : 1)) wrong++;
      }
    }
    return wrong <= 8;
  };

  const eyes: Eye[] = [];
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let [a, b, c, d, start] = [0, 0, 0, 0, 0];
    for (let x = 1; x <= width; x++) {
      if (x < width && dark[row + x] === dark[row + x - 1]) continue;
      const e = x - start;
      start = x;
      if (dark[row + x - 1] && isEye(a, b, c, d, e)) {
        const total = a + b + c + d + e;
        const square = total / 7;
        const centre = x - e - d - c / 2;
        const middle = middleOf(Math.floor(centre), y, total);
        const isNew = middle !== undefined && !eyes.some((eye) => Math.hypot(eye.x - centre, eye.y - middle) < 3 * square);
        if (isNew && looksLikeEye(centre, middle, square)) eyes.push({ x: centre, y: middle, square });
      }
      [a, b, c, d] = [b, c, d, e];
    }
  }
  return eyes;
}

/** Whether they are two corners of the same code, with `one` on the left of the other or above it. */
function areNeighbours(one: Eye, other: Eye, at: LookUp): boolean {
  const { square } = one;
  const [x, y] = [other.x - one.x, other.y - one.y];
  const [near, far] = [Math.min(Math.abs(x), Math.abs(y)), Math.max(x, y)];
  if (near >= 2 * square || far <= 12 * square || far >= 45 * square || Math.abs(other.square - square) >= 0.3 * square) return false;

  // Two letters can look like corners too. But in a code, dark and light squares alternate on a line between them.
  // The distance is always 14, 18, 22 or more squares, which gives the exact width of one.
  const squares = 14 + 4 * Math.max(0, Math.round((far / square - 14) / 4));
  const step = far / squares;
  let right = 0;
  for (let i = 5; i <= squares - 5; i++) {
    const [along, across] = [i * step, 3 * step];
    const dark = x > y ? at(one.x + along, one.y + across) : at(one.x + across, one.y + along);
    if (dark === i % 2) right++;
  }
  return right >= 0.8 * (squares - 9);
}

/** Three of them in the corners of a square are one code. Screenshots are never turned. */
function codes(eyes: Eye[]): Code[] {
  return eyes.flatMap((topLeft) => {
    const { square } = topLeft;
    const close = (a: number, b: number): boolean => Math.abs(a - b) < 2 * square;
    return eyes
      .filter(({ x, y }) => close(y, topLeft.y) && x - topLeft.x > 12 * square && x - topLeft.x < 45 * square)
      .flatMap((topRight) => {
        const size = topRight.x - topLeft.x;
        const edge = 3.5 * square;
        const complete = eyes.some(({ x, y }) => close(x, topLeft.x) && close(y, topLeft.y + size));
        return complete ? [{ x: topLeft.x - edge, y: topLeft.y - edge, width: size + 2 * edge, height: size + 2 * edge, square }] : [];
      });
  });
}
