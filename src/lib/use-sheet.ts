import { useSyncExternalStore } from "react";
import { onSheetChange, sheetNow } from "./sheet-history";

/** The sheet that is open on this page, by the id it was opened with. */
export const useSheet = (): string | undefined => useSyncExternalStore(onSheetChange, sheetNow, () => undefined);
