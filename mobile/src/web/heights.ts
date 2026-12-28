const SOURCE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/";
const SEA_LEVEL = 128;

/** Terrarium heights: metres = red * 256 + green + blue / 256 - 32768. Depths are brought back to sea level. */
export function flattenSea(pixels: Uint8ClampedArray): boolean {
  let changed = false;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] < SEA_LEVEL) {
      pixels[i] = SEA_LEVEL;
      pixels[i + 1] = 0;
      pixels[i + 2] = 0;
      changed = true;
    }
  }
  return changed;
}

/** One tile of heights without the sea bed, which would dig a cliff along the coast. */
export async function heightTile({ url }: { url: string }, abort: AbortController): Promise<{ data: ArrayBuffer | ImageBitmap }> {
  const response = await fetch(`${SOURCE}${url.replace("heights://", "")}.png`, { signal: abort.signal });
  if (!response.ok) throw new Error(`heights ${response.status}`);
  const file = await response.blob();
  const image = await createImageBitmap(file, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { data: await file.arrayBuffer() };
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  if (!flattenSea(pixels.data)) return { data: image };
  return { data: await createImageBitmap(pixels, { colorSpaceConversion: "none", premultiplyAlpha: "none" }) };
}
