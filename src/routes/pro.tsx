import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { NotFoundPage } from "@/components/not-found-page";
import { rememberPro } from "@/components/pro-tile";
import { ProView } from "@/components/pro-view";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import type { ProPageData } from "@/lib/pro/catalog";
import { pageHead } from "@/lib/seo";
import { getMyPro, getProPage, openProDesign, type MyPro } from "@/lib/server/pro";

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

const openFile = (id: string) => openProDesign({ data: { id } });

function ProPage() {
  const page = Route.useLoaderData();
  const { design, patreon } = Route.useSearch();
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  const [me, setMe] = useState<MyPro | null>(null);
  const [wentToJoin, setWentToJoin] = useState(false);
  const userId = user?.id ?? null;

  const refresh = useCallback(() => {
    void getMyPro()
      .then((answer) => {
        setMe(answer);
        rememberPro(answer.pro);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    // A visitor who isn't signed in has nothing to ask the server about.
    if (!isPending && userId) refresh();
  }, [isPending, userId, refresh]);

  // Coming back from Patreon's tab: Pro may have been switched on meanwhile.
  useEffect(() => {
    if (!wentToJoin || !userId || me?.pro) return;
    const look = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [wentToJoin, userId, me?.pro, refresh]);

  return (
    <ProView
      page={page}
      me={me}
      design={design}
      onDesign={(id) => void navigate({ to: "/pro", search: { design: id }, replace: true, resetScroll: false })}
      message={patreon ? ANSWERS[patreon] : undefined}
      waiting={wentToJoin}
      onJoin={() => setWentToJoin(true)}
      onRefresh={refresh}
      openFile={openFile}
    />
  );
}
