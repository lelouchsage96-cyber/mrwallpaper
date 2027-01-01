import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { useCallback, useMemo, useState, type MouseEvent } from "react";
import { showActionToast } from "@/components/action-toast";
import { ProView } from "@/components/pro-view";
import type { MyPro, ProPreview } from "@/lib/server/pro";
import { cn } from "@/lib/utils";

const VISITOR: MyPro = { signedIn: false, connected: false, pro: false, until: null, status: "none", gift: false, role: null, pictures: {}, shelf: [] };

/** The Pro page as a visitor and as a member will see it, with a bar to switch between the two. */
export function ProPreviewView({ preview }: { preview: ProPreview }) {
  const { page, files } = preview;
  const [member, setMember] = useState(false);
  const [design, setDesign] = useState<string>();
  const me = useMemo<MyPro>(
    () =>
      member
        ? { ...VISITOR, signedIn: true, pro: true, pictures: Object.fromEntries(Object.entries(files).map(([id, file]) => [id, file.card])) }
        : VISITOR,
    [member, files],
  );

  const openFile = useCallback(async (id: string) => files[id] ?? ({ ok: false, why: "gone" } as const), [files]);

  /** The buttons that lead to Patreon look as they will, and lead nowhere. */
  function hold(event: MouseEvent) {
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!link || (link.host !== "www.patreon.com" && link.host !== "patreon.com" && link.pathname !== "/auth/patreon/start")) return;
    event.preventDefault();
    event.stopPropagation();
    showActionToast("In the preview, this button does nothing.");
  }

  return (
    <div onClickCapture={hold} className="pb-16">
      <ProView
        page={page}
        me={me}
        standing={member ? "member" : "visitor"}
        design={design}
        onDesign={setDesign}
        onJoin={() => undefined}
        onRefresh={() => undefined}
        openFile={openFile}
      />
      <div
        role="group"
        aria-label="Preview"
        className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-40 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[18px] bg-black px-4 py-2.5 text-sm text-white shadow-[0_16px_50px_-10px_rgb(0_0_0_/_0.9)] ring-1 ring-white/25 lg:bottom-5"
      >
        <p className="flex items-center gap-2">
          <Eye className="size-4 shrink-0" aria-hidden="true" />
          Only you can see this
        </p>
        <div className="flex items-center gap-1">
          {(["A visitor", "A member"] as const).map((label, index) => (
            <button
              key={label}
              type="button"
              aria-pressed={member === Boolean(index)}
              onClick={() => setMember(Boolean(index))}
              className={cn("h-9 rounded-full px-3 font-medium", member === Boolean(index) ? "bg-white text-black" : "text-white/80 hover:text-white")}
            >
              {label}
            </button>
          ))}
          <Link to="/ops/pro" className="h-9 rounded-full px-3 font-medium leading-9 text-white/80 hover:text-white">
            Back
          </Link>
        </div>
      </div>
    </div>
  );
}
