import { drawJpeg } from "@/lib/encode-plate";
import { drawMarked, MARK_VERSION } from "@/lib/pro/mark";
import { MAX_ORIGINAL_BYTES } from "@/lib/upload-limit";

/** What the admin's browser makes from one design before it is stored. */
export type PreparedDesign = {
  file: File;
  title: string;
  width: number;
  height: number;
  preview: Blob;
  card: Blob;
  /** What everyone sees: small, with the MrWallpaper mark drawn into it. */
  marked: Blob;
  blur: string;
};

/** "violet_dunes-02 (1).png" -> "Violet dunes 02" */
export function titleFromFile(name: string): string {
  const words = name
    .replace(/\.[^.]+$/, "")
    .replace(/\(\d+\)/g, " ")
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return words ? words[0]!.toUpperCase() + words.slice(1, 80) : "Untitled";
}

export async function prepareDesign(file: File): Promise<PreparedDesign | "type" | "size"> {
  if (file.size > MAX_ORIGINAL_BYTES) return "size";
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return "type";
  try {
    const long = Math.max(picture.width, picture.height);
    const [preview, card] = [await drawJpeg(picture, Math.min(1600, long), 0.84), await drawJpeg(picture, Math.min(1000, long), 0.76)];
    return {
      file,
      title: titleFromFile(file.name),
      width: picture.width,
      height: picture.height,
      preview: preview.blob,
      card: card.blob,
      marked: await drawMarked(picture),
      blur: blurred(picture),
    };
  } finally {
    picture.close();
  }
}

async function open<T>(address: string, use: (picture: ImageBitmap) => Promise<T>): Promise<T> {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error("picture");
  const picture = await createImageBitmap(await answer.blob());
  try {
    return await use(picture);
  } finally {
    picture.close();
  }
}

/** The marked picture of a design that is stored already. */
export const markFrom = (address: string): Promise<Blob> => open(address, drawMarked);

/** A design small enough to show OpenAI for next to nothing, as text. */
export const smallPicture = (address: string): Promise<string> =>
  open(address, async (picture) => (await drawJpeg(picture, Math.min(512, Math.max(picture.width, picture.height)), 0.8)).dataUrl);

/** What everyone else may see of a new upload while members have it first. */
export async function earlyPictures(preview: Blob): Promise<{ marked: Blob; blur: string }> {
  const picture = await createImageBitmap(preview);
  try {
    return { marked: await drawMarked(picture), blur: blurred(picture, 20, "image/webp") };
  } finally {
    picture.close();
  }
}

/** Sends a prepared design to a pack. With `wallpaperId` it is one from the free gallery that becomes Pro. */
export async function addDesign(packId: string, design: PreparedDesign, wallpaperId?: string): Promise<boolean> {
  const form = new FormData();
  form.set("pack", packId);
  if (wallpaperId) form.set("wallpaper", wallpaperId);
  form.set("title", design.title);
  form.set("width", String(design.width));
  form.set("height", String(design.height));
  form.set("blur", design.blur);
  form.set("full", design.file);
  form.set("preview", design.preview);
  form.set("card", design.card);
  form.set("marked", design.marked);
  form.set("mark", String(MARK_VERSION));
  const response = await fetch("/api/pro/add", { method: "POST", body: form }).catch(() => null);
  return response?.ok ?? false;
}

/**
 * The picture boiled down to about a dozen dots across and spread out again.
 * The detail is gone from the file, so no browser trick can bring it back.
 */
export function blurred(picture: ImageBitmap, across = 48, type = "image/jpeg"): string {
  const shape = picture.height / picture.width;
  const shrink = (source: CanvasImageSource, width: number): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.max(1, Math.round(width * shape));
    const draw = canvas.getContext("2d");
    if (!draw) throw new Error("canvas");
    draw.imageSmoothingEnabled = true;
    draw.imageSmoothingQuality = "high";
    draw.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  // Down in steps, so every part of the picture counts.
  let small: CanvasImageSource = picture;
  for (const width of [640, 160, 40, 12]) small = shrink(small, width);
  const text = shrink(small, across).toDataURL(type, 0.7);
  // A browser that can't write this kind answers with a PNG, which is bigger than a JPEG.
  return text.startsWith(`data:${type}`) ? text : shrink(small, across).toDataURL("image/jpeg", 0.7);
}
