import sharp from "sharp";
import { find, type Found } from "./find.js";
import type { Origin } from "./format.js";

/** Find the code in a picture, or say why there is none. Takes the path or the content of a PNG, JPEG, WebP, GIF or AVIF file. */
export async function inspect(image: string | Uint8Array): Promise<Found> {
  const { data, info } = await sharp(image).autoOrient().toColourspace("srgb").flatten({ background: "#fff" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return find({ data, width: info.width, height: info.height });
}

/** Null when there is no code in the picture. */
export async function read(image: string | Uint8Array): Promise<Origin | null> {
  return (await inspect(image)).origin;
}
