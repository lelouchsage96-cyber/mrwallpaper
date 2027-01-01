/**
 * Saves a finished picture file on the visitor's device.
 *
 * iPhones and iPads put a plain download into Files, where few people look, so
 * there the share sheet opens instead ("Save Image" puts it in Photos). It only
 * opens straight from a tap: when the file took too long to arrive the answer is
 * "tap", and the next tap on the button opens it.
 */
export type Saved =
  | "saved"
  | "tap"
  | "cancelled"
  | "failed"
  /** The address no longer leads to a file: its time ran out. */
  | "gone";

let ready: { url: string; file: File } | null = null;

const isApple = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function clickLink(href: string, filename: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function savePicture(url: string, filename: string): Promise<Saved> {
  try {
    let file = ready?.url === url ? ready.file : null;
    if (!file) {
      const response = await fetch(url);
      if (!response.ok) return response.status === 404 || response.status === 403 ? "gone" : "failed";
      const blob = await response.blob();
      file = new File([blob], filename, { type: blob.type || "image/jpeg" });
    }
    if (isApple() && navigator.canShare?.({ files: [file] })) {
      ready = { url, file };
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        const name = error instanceof DOMException ? error.name : "";
        if (name === "NotAllowedError") return "tap";
        if (name === "AbortError") return "cancelled";
        return "failed";
      }
      ready = null;
      return "saved";
    }
    const address = URL.createObjectURL(file);
    clickLink(address, filename);
    window.setTimeout(() => URL.revokeObjectURL(address), 10_000);
    return "saved";
  } catch {
    return "failed";
  }
}
