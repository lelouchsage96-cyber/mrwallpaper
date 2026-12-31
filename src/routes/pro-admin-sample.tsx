// TEST COPY ONLY. Never ship: the two admin pages with made-up people, no sign-in and no real data.
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ProAdminView } from "@/components/ops/pro-admin";
import { UserRow } from "@/components/ops/user-row";
import packs from "@/lib/pro-demo-data.json";
import { EMPTY_CATALOG, weekNumber } from "@/lib/pro/catalog";
import type { ProAdmin } from "@/lib/server/pro";
import type { OpsUserRow } from "@/lib/types";

export const Route = createFileRoute("/pro-admin-sample")({
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  validateSearch: (search: Record<string, unknown>): { start?: number } => ({ start: search.start === 1 ? 1 : undefined }),
  component: Sample,
});

const people = [
  { userId: "a", name: "Sample Admin", email: "admin@example.com", role: "admin", status: "active" },
  { userId: "b", name: "Sample Member", email: "member@example.com", role: "user", status: "active" },
  { userId: "c", name: "Sample Moderator", email: "moderator@example.com", role: "moderator", status: "active" },
  { userId: "d", name: "Sample Visitor", email: "visitor@example.com", role: "user", status: "active" },
] as OpsUserRow[];
const pro = {
  b: { userId: "b", until: null, gift: false },
  c: { userId: "c", until: 1800000000000, gift: false },
  a: { userId: "a", until: null, gift: true },
} as const;

function Sample() {
  const { start } = Route.useSearch();
  const [note, setNote] = useState<string | null>(null);
  const items = packs.flatMap((pack) => pack.items);
  const data: ProAdmin = start
    ? { catalog: EMPTY_CATALOG, pictures: {}, freeId: null, keysSet: false, connected: false, messages: false, lastCheck: null, members: 0 }
    : {
        catalog: {
          ...EMPTY_CATALOG,
          open: true,
          joinUrl: "https://www.patreon.com/",
          campaignId: "1",
          tiers: [{ id: "10", title: "Pro", amountCents: 300 }],
          proTierIds: ["10"],
          weekly: { week: weekNumber(Date.now()), itemId: items[0]!.id },
          packs,
        },
        pictures: Object.fromEntries(items.map((item) => [item.id, `/pro-samples/${item.id}-card.jpg`])),
        freeId: items[0]!.id,
        keysSet: true,
        connected: true,
        messages: true,
        lastCheck: Date.now() - 3_600_000,
        members: 3,
      };
  const nothing = () => setNote("This is a sample, so nothing is saved.");
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-8">
      <ProAdminView data={data} note={note} setNote={setNote} run={async () => nothing()} reload={nothing} />
      <section>
        <h2 className="mb-4 font-display text-4xl text-fg">Users</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-elevated">
          {people.map((user) => (
            <UserRow key={user.userId} user={user} pro={pro[user.userId as keyof typeof pro]} onGift={nothing} mockups={false} onRole={nothing} onStatus={nothing} onMockups={nothing} />
          ))}
        </ul>
      </section>
    </main>
  );
}
