// Studio Hero — the fixed ARK style image as the v2 render and review see it: cropped (styleReferenceCrop) so its
// car fills ~78% of the width and its ceiling edge is outside the frame. Falls back to the original on any error.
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
