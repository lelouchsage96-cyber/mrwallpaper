import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ErrorState } from "@/components/empty-state";
import { UserRow } from "@/components/ops/user-row";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n/en";
import { getOpsSession, listOpsUsers, updateOpsUser } from "@/lib/server/ops";
import { listMockupAccess, setMockupAccess } from "@/lib/server/mockup-access";
import { giftPro, listProMembers, type ProPerson } from "@/lib/server/pro";
import type { OpsUserRow } from "@/lib/types";

export const Route = createFileRoute("/ops/users")({ component: OpsUsersPage });

function OpsUsersPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<OpsUserRow[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Moderators switched on for the private mockup page; null until known.
  const [mockups, setMockups] = useState<Set<string> | null>(null);
  // Who has Pro, whatever their role; null until known.
  const [pro, setPro] = useState<Map<string, ProPerson> | null>(null);

  function load() {
    setError(false);
    void getOpsSession()
      .then((s) => {
        if (!s.canAdmin) {
          void navigate({ to: "/ops" });
          return;
        }
        return listOpsUsers();
      })
      .then((res) => {
        if (!res) return;
        setUsers(res.items);
        void listMockupAccess()
          .then((r) => setMockups(new Set(r.userIds)))
          .catch(() => setMockups(null));
        void listProMembers()
          .then((r) => setPro(new Map(r.people.map((person) => [person.userId, person]))))
          .catch(() => setPro(null));
      })
      .catch(() => setError(true));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (!users) return [];
    const needle = q.trim().toLowerCase();
    if (!needle) return users;
    if (needle === "pro" && pro) return users.filter((u) => pro.has(u.userId));
    return users.filter((u) =>
      [u.name, u.email, u.role, u.status, u.userId].some((v) => v?.toLowerCase().includes(needle)),
    );
  }, [users, q, pro]);

  async function changeRole(userId: string, role: "user" | "moderator" | "admin") {
    const res = await updateOpsUser({ data: { userId, role } });
    if (!res.ok) {
      setMsg(res.message ?? t.ops.failed);
      return;
    }
    setUsers((prev) => (prev ? prev.map((x) => (x.userId === userId ? { ...x, role } : x)) : prev));
    if (role !== "moderator") setMockups((prev) => (prev ? new Set([...prev].filter((id) => id !== userId)) : prev));
  }

  async function changeStatus(userId: string, status: "active" | "suspended") {
    await updateOpsUser({ data: { userId, status } });
    setUsers((prev) => (prev ? prev.map((x) => (x.userId === userId ? { ...x, status } : x)) : prev));
  }

  async function changeMockups(userId: string, allowed: boolean) {
    const res = await setMockupAccess({ data: { userId, allowed } }).catch(() => null);
    if (!res?.ok) {
      setMsg(t.ops.failed);
      return;
    }
    setMockups((prev) => {
      const next = new Set(prev ?? []);
      if (allowed) next.add(userId);
      else next.delete(userId);
      return next;
    });
  }

  async function gift(userId: string, on: boolean) {
    const res = await giftPro({ data: { userId, on } }).catch(() => null);
    if (!res) {
      setMsg(t.ops.failed);
      return;
    }
    setPro((prev) => {
      const next = new Map(prev ?? []);
      if (res.person) next.set(userId, res.person);
      else next.delete(userId);
      return next;
    });
  }

  if (error) return <ErrorState onRetry={load} />;
  if (!users) return <div className="h-48 animate-pulse rounded-xl bg-elevated" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-fg">{t.ops.users}</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">{t.ops.usersHint}</p>
        {msg ? <p className="mt-2 text-sm text-muted">{msg}</p> : null}
      </div>
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t.ops.searchAccounts}
        aria-label={t.ops.searchAccounts}
        type="search"
      />
      {filtered.length === 0 ? (
        <p className="rounded-xl bg-elevated px-4 py-10 text-center text-sm text-muted">{t.ops.noUsers}</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-elevated">
          {filtered.map((u) => (
            <UserRow
              key={u.userId}
              user={u}
              pro={pro?.get(u.userId)}
              onGift={pro ? (on) => void gift(u.userId, on) : undefined}
              mockups={mockups?.has(u.userId)}
              onRole={(role) => void changeRole(u.userId, role)}
              onStatus={(status) => void changeStatus(u.userId, status)}
              onMockups={(allowed) => void changeMockups(u.userId, allowed)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
