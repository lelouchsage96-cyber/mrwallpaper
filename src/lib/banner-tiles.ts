/**
 * Splits a wide banner into the three portrait tiles used for a pinned
 * 3-post TikTok banner. Each tile is 3:4 (the shape TikTok's profile grid
 * shows), cut from the centre of the image so the three line up when pinned.
 * Runs in the browser on the full-resolution download; no server work.
 */
export type BannerTile = { data: Uint8Array; filename: string; mime: string };

const POSITIONS = ["left", "middle", "right"] as const;

export function tileRects(width: number, height: number) {
  // Widest 3 × (3:4) strip that fits, centred.
  let tileW = Math.floor(width / 3);
  let tileH = Math.round((tileW * 4) / 3);
  if (tileH > height) {
    tileH = height;
    tileW = Math.floor((tileH * 3) / 4);
  }
  const x0 = Math.floor((width - tileW * 3) / 2);
  const y0 = Math.floor((height - tileH) / 2);
  return POSITIONS.map((position, i) => ({ position, x: x0 + i * tileW, y: y0, w: tileW, h: tileH }));
}

export async function splitBannerIntoTiles(
  bytes: Uint8Array,
  mime: string,
  filename: string,
): Promise<BannerTile[]> {
  // Copy into a plain ArrayBuffer-backed view; TS rejects SharedArrayBuffer-typed views as BlobPart.
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime || "image/jpeg" }));
  try {
    const stem = filename.replace(/\.[^.]+$/, "") || "banner";
    const tiles: BannerTile[] = [];
    for (const [index, rect] of tileRects(bitmap.width, bitmap.height).entries()) {
      const canvas = document.createElement("canvas");
      canvas.width = rect.w;
      canvas.height = rect.h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas is not available");
      ctx.drawImage(bitmap, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode tile"))), "image/jpeg", 0.92),
      );
      tiles.push({
        data: new Uint8Array(await blob.arrayBuffer()),
        filename: `${stem}-${index + 1}-${rect.position}.jpg`,
        mime: "image/jpeg",
      });
    }
    return tiles;
  } finally {
    bitmap.close();
  }
}
