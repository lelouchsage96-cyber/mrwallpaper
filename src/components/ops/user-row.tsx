import { Sparkles } from "lucide-react";
import { t } from "@/lib/i18n/en";
import type { ProPerson } from "@/lib/server/pro";
import type { OpsUserRow } from "@/lib/types";

/** One account on the admin's Users page. */
export function UserRow({
  user: u,
  pro,
  onGift,
  mockups,
  onRole,
  onStatus,
  onMockups,
}: {
  user: OpsUserRow;
  pro?: ProPerson;
  /** Left out until it is known who has Pro. */
  onGift?: (on: boolean) => void;
  /** Undefined until it is known who may open the mockup page. */
  mockups?: boolean;
  onRole: (role: "user" | "moderator" | "admin") => void;
  onStatus: (status: "active" | "suspended") => void;
  onMockups: (allowed: boolean) => void;
}) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-medium text-fg">
        {(u.name || u.email || "A").charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1 text-sm text-fg">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {u.name || u.email || u.userId}
          <ProLabel person={pro} />
        </span>
        {u.email ? <span className="mt-0.5 block text-xs text-muted">{u.email}</span> : null}
      </span>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t.ops.role}
          value={u.role === "creator" ? "user" : u.role}
          className="h-11 rounded-md bg-surface px-3 text-sm text-fg"
          onChange={(e) => onRole(e.target.value as "user" | "moderator" | "admin")}
        >
          <option value="user">{t.ops.roleLabels.user}</option>
          <option value="moderator">{t.ops.roleLabels.moderator}</option>
          <option value="admin">{t.ops.roleLabels.admin}</option>
        </select>
        <select
          aria-label={t.ops.accountStatus}
          value={u.status}
          className="h-11 rounded-md bg-surface px-3 text-sm text-fg"
          onChange={(e) => onStatus(e.target.value as "active" | "suspended")}
        >
          <option value="active">active</option>
          <option value="suspended">suspended</option>
        </select>
        {u.role === "moderator" && mockups !== undefined ? (
          <label className="flex h-11 items-center gap-2 rounded-md bg-surface px-3 text-sm text-fg">
            <input type="checkbox" className="size-4" checked={mockups} onChange={(e) => onMockups(e.target.checked)} />
            Mockup page
          </label>
        ) : null}
        {onGift && (!pro || pro.gift) ? (
          <label className="flex h-11 items-center gap-2 rounded-md bg-surface px-3 text-sm text-fg">
            <input type="checkbox" className="size-4" checked={Boolean(pro)} onChange={(e) => onGift(e.target.checked)} />
            Free Pro
          </label>
        ) : null}
      </div>
    </li>
  );
}

/** Beside the name, because it is a membership and not a role: an admin or a moderator can have it too. */
function ProLabel({ person }: { person: ProPerson | undefined }) {
  if (!person) return null;
  const until = person.until
    ? ` until ${new Date(person.until).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
    : person.gift
      ? " · free"
      : "";
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#cdb9ff] px-2 py-0.5 text-[11px] font-semibold text-[#2e1065]">
      <Sparkles className="size-3" aria-hidden="true" />
      Pro{until}
    </span>
  );
}
