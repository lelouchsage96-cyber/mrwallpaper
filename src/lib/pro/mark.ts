/**
 * Long side of the picture everyone may see. Sharp as a tile and in the sheet,
 * soft and blocky as soon as it fills a phone's screen.
 */
export const MARKED_EDGE = 480;

/** Changes with the way the picture is drawn, so older copies can be told apart and replaced. */
export const MARK_VERSION = 3;

/** How bright a picture is, from 0 to 1. */
function brightness(picture: CanvasImageSource): number {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 16;
  const draw = canvas.getContext("2d");
  if (!draw) return 0;
  draw.drawImage(picture, 0, 0, 16, 16);
  const { data } = draw.getImageData(0, 0, 16, 16);
  let sum = 0;
  for (let at = 0; at < data.length; at += 4) sum += 0.299 * data[at]! + 0.587 * data[at + 1]! + 0.114 * data[at + 2]!;
  return sum / 256 / 255;
}

/**
 * The public preview of a Pro design, as picture libraries do it: the whole
 * picture, but small, with the name repeated across all of it. The mark is part
 * of the picture, so it can't be lifted off the page or cropped away.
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

  // White letters get lost on a pale picture, so there they are stronger and their edge is darker.
  const pale = Math.min(1, Math.max(0, (brightness(picture) - 0.25) / 0.4));
  const size = Math.round(Math.min(canvas.width, canvas.height) * 0.06);
  draw.font = `700 ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  draw.textBaseline = "middle";
  draw.textAlign = "center";
  draw.lineWidth = Math.max(0.7, size * 0.09);
  draw.strokeStyle = `rgb(0 0 0 / ${0.06 + 0.1 * pale})`;
  draw.fillStyle = `rgb(255 255 255 / ${0.2 + 0.16 * pale})`;
  const word = "MrWallpaper";
  const across = draw.measureText(word).width + size * 2.2;
  const down = size * 4.2;
  const reach = Math.hypot(canvas.width, canvas.height) / 2;
  draw.translate(canvas.width / 2, canvas.height / 2);
  draw.rotate(-Math.PI / 6);
  for (let row = -Math.ceil(reach / down); row * down <= reach; row += 1) {
    const shift = row % 2 === 0 ? 0 : across / 2;
    for (let x = -Math.ceil(reach / across) * across - shift; x <= reach + across; x += across) {
      draw.strokeText(word, x, row * down);
      draw.fillText(word, x, row * down);
    }
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas"))), "image/jpeg", 0.58),
  );
}
