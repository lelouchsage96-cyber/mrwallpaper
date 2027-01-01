import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { NotFoundPage } from "@/components/not-found-page";
import { openFile } from "@/components/pro-sheet";
import { ProView } from "@/components/pro-view";
import type { ProPageData } from "@/lib/pro/catalog";
import { useMyPro } from "@/lib/pro/use-my-pro";
import { pageHead } from "@/lib/seo";
import { getProPage } from "@/lib/server/pro";
import { closeSheet, openSheet } from "@/lib/sheet-history";
import { useSheet } from "@/lib/use-sheet";

type ProSearch = { design?: string; patreon?: string };

export const Route = createFileRoute("/pro")({
  validateSearch: (search: Record<string, unknown>): ProSearch => ({
    design: typeof search.design === "string" && /^[a-z0-9]{12,32}$/.test(search.design) ? search.design : undefined,
    patreon: typeof search.patreon === "string" && /^[a-z]{1,10}$/.test(search.patreon) ? search.patreon : undefined,
  }),
  loader: async (): Promise<ProPageData> => {
    const page = await getProPage();
    // Not opened yet: the address doesn't exist for anyone.
    if (!page) throw notFound();
    return page;
  },
  staleTime: 60_000,
  head: ({ loaderData }) =>
    loaderData
      ? pageHead({
          title: "MrWallpaper Pro: members-only wallpaper packs",
          description: "Original MrWallpaper designs in packs made for members, plus one Pro design free for everyone each week.",
          path: "/pro",
        })
      : { meta: [{ title: "Page not found | MrWallpaper" }, { name: "robots", content: "noindex" }] },
  notFoundComponent: NotFoundPage,
  component: ProPage,
});

const ANSWERS: Record<string, string> = {
  ok: "You’re in. Every pack below is unlocked.",
  join: "Your Patreon is connected. Once you join there, Pro switches on here by itself.",
  no: "Nothing was connected. You can try again whenever you like.",
  again: "That took a little too long. Tap Connect Patreon once more.",
  error: "Patreon didn’t answer just now. Please try again in a few minutes.",
};

function ProPage() {
  const page = Route.useLoaderData();
  const { design, patreon } = Route.useSearch();
  const navigate = useNavigate();
  const { me, standing, refresh, waiting, onJoin } = useMyPro();
  const sheet = useSheet();

  function onDesign(id: string | undefined) {
    if (id) openSheet(id);
    else if (sheet) closeSheet();
    // Opened by its address: there is no step to go back.
    else void navigate({ to: "/pro", search: {}, replace: true, resetScroll: false });
  }

  return (
    <ProView
      page={page}
      me={me}
      standing={standing}
      design={sheet ?? design}
      onDesign={onDesign}
      message={patreon ? ANSWERS[patreon] : undefined}
      waiting={waiting}
      onJoin={onJoin}
      onRefresh={refresh}
      openFile={openFile}
    />
  );
}
