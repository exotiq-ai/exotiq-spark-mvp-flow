// Studio Hero — image preparation shared by render-studio-hero and studio-hero-benchmark:
// - croppedStyleReference: the fixed ARK style image as the v2 render and review see it, cropped (styleReferenceCrop)
//   so its car fills ~78% of the width and its ceiling edge is outside the frame;
// - padToLandscape: a portrait photo placed on a dark 3:2 canvas, so the render starts from a landscape frame.
// Both fall back to the original image on any error.
import { styleReferenceCrop } from "./studioHeroPlan.ts";

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function croppedStyleReference(dataUrl: string | null): Promise<string | null> {
  if (!dataUrl) return null;
  try {
    const { Image } = await import("https://deno.land/x/imagescript@1.2.15/mod.ts");
    const img = await Image.decode(fromBase64(dataUrl.split(",")[1] ?? ""));
    const c = styleReferenceCrop(img.width, img.height);
    const out = new Uint8Array(await img.crop(c.x, c.y, c.w, c.h).encodeJPEG(92));
    return `data:image/jpeg;base64,${toBase64(out)}`;
  } catch (e) {
    console.warn("style reference crop failed, using the original:", e);
    return dataUrl;
  }
}

export async function padToLandscape(dataUrl: string): Promise<{ dataUrl: string; padded: boolean }> {
  try {
    const { Image } = await import("https://deno.land/x/imagescript@1.2.15/mod.ts");
    const img = await Image.decode(fromBase64(dataUrl.split(",")[1] ?? ""));
    if (img.width >= img.height) return { dataUrl, padded: false };
    const h = img.height;
    const w = Math.round(h * 1.5);
    const canvas = new Image(w, h);
    canvas.fill(Image.rgbaToColor(28, 28, 30, 255));
    canvas.composite(img, Math.round((w - img.width) / 2), 0);
    const out = new Uint8Array(await canvas.encodeJPEG(92));
    return { dataUrl: `data:image/jpeg;base64,${toBase64(out)}`, padded: true };
  } catch (e) {
    console.warn("pad failed, using original:", e);
    return { dataUrl, padded: false };
  }
}
