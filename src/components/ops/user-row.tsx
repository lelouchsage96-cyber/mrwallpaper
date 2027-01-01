import { Sparkles } from "lucide-react";
import { PersonSwitch } from "@/components/ops/person-switch";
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
  onGift?: (on: boolean) => Promise<void>;
  /** Undefined until it is known who may open the mockup page. */
  mockups?: boolean;
  onRole: (role: "user" | "moderator" | "admin") => void;
  onStatus: (status: "active" | "suspended") => void;
  onMockups: (allowed: boolean) => Promise<void>;
}) {
  const who = u.name || u.email || u.userId;
  return (
    <li className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-medium text-fg">
          {(u.name || u.email || "A").charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 text-sm text-fg">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {u.name || u.email || u.userId}
            <ProLabel person={pro} />
          </span>
          {u.email ? <span className="mt-0.5 block truncate text-xs text-muted">{u.email}</span> : null}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:flex">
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
        {/* Admins can always open the studio, so they have no switch. */}
        {u.role !== "admin" && mockups !== undefined ? (
          <PersonSwitch label="Mockup studio" who={who} on={mockups} onChange={onMockups} />
        ) : null}
        {/* An admin or moderator has Pro anyway. The switch stays where it was on, to keep Pro after the role. */}
        {onGift && (!pro || pro.gift) ? (
          <PersonSwitch label="Free Pro" who={who} on={Boolean(pro?.gift)} onChange={onGift} />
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
    : person.paid
      ? ""
      : person.role
        ? ` · with the ${person.role} role`
        : " · free";
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#cdb9ff] px-2 py-0.5 text-[11px] font-semibold text-[#2e1065]">
      <Sparkles className="size-3" aria-hidden="true" />
      Pro{until}
    </span>
  );
}
