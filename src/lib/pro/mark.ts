/** Long side of the picture everyone may see. Sharp on a phone's tile, too small to be a wallpaper. */
export const MARKED_EDGE = 960;

/**
 * The public preview of a Pro design: the whole picture, clear but small, with
 * a light MrWallpaper pattern across it. The mark is part of the picture, and
 * it repeats, so it can't be lifted off the page or cropped away.
 */
export async function drawMarked(picture: ImageBitmap): Promise<Blob> {
  const scale = Math.min(1, MARKED_EDGE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const draw = canvas.getContext("2d");
  if (!draw) throw new Error("canvas");
  draw.imageSmoothingQuality = "high";
  draw.drawImage(picture, 0, 0, canvas.width, canvas.height);

  const size = Math.round(Math.min(canvas.width, canvas.height) * 0.056);
  draw.font = `500 ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  draw.textBaseline = "middle";
  draw.fillStyle = "rgb(255 255 255 / 0.19)";
  // A soft dark edge keeps it readable on pale designs.
  draw.shadowColor = "rgb(0 0 0 / 0.28)";
  draw.shadowBlur = size * 0.16;
  const word = "MrWallpaper";
  const across = draw.measureText(word).width + size * 4.2;
  const down = size * 6.4;
  const reach = Math.hypot(canvas.width, canvas.height) / 2;
  draw.translate(canvas.width / 2, canvas.height / 2);
  draw.rotate(-Math.PI / 7);
  for (let row = -Math.ceil(reach / down); row * down <= reach; row += 1) {
    const shift = row % 2 === 0 ? 0 : across / 2;
    for (let x = -Math.ceil(reach / across) * across - shift; x <= reach; x += across) draw.fillText(word, x, row * down);
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas"))), "image/jpeg", 0.78),
  );
}
