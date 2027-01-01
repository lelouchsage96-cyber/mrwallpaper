import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { NotFoundPage } from "@/components/not-found-page";
import { openFile } from "@/components/pro-sheet";
import { ProView } from "@/components/pro-view";
import type { ProPageData } from "@/lib/pro/catalog";
import { isTrip, tripLine, type Trip } from "@/lib/pro/join";
import { useMyPro } from "@/lib/pro/use-my-pro";
import { pageHead } from "@/lib/seo";
import { getProPage } from "@/lib/server/pro";
import { closeSheet, openSheet } from "@/lib/sheet-history";
import { useSheet } from "@/lib/use-sheet";

type ProSearch = { design?: string; patreon?: Trip };

export const Route = createFileRoute("/pro")({
  validateSearch: (search: Record<string, unknown>): ProSearch => ({
    design: typeof search.design === "string" && /^[a-z0-9]{12,32}$/.test(search.design) ? search.design : undefined,
    patreon: isTrip(search.patreon) ? search.patreon : undefined,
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

function ProPage() {
  const page = Route.useLoaderData();
  const { design, patreon } = Route.useSearch();
  const navigate = useNavigate();
  const { me, standing, refresh, waiting, onJoin } = useMyPro();
  const sheet = useSheet();
  // Said once. It doesn't stay in the address, so a reload or a copied link doesn't say it again.
  const [trip, setTrip] = useState(patreon);
  useEffect(() => {
    if (!patreon) return;
    setTrip(patreon);
    void navigate({ to: "/pro", search: {}, replace: true, resetScroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patreon]);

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
      message={tripLine(trip, me) ?? undefined}
      waiting={waiting}
      onJoin={onJoin}
      onRefresh={refresh}
      openFile={openFile}
    />
  );
}
