import type { MouseEvent } from "react";
import { SoftLink } from "@/components/soft-link";

export function Breadcrumbs({
  items,
}: {
  /**
   * `onClick` makes that crumb navigate inside the app (no page reload) and
   * runs first, e.g. to close an overlay before leaving the page.
   */
  items: { name: string; href?: string; onClick?: (event: MouseEvent<HTMLAnchorElement>) => void }[];
}) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, i) => {
          const href = item.href;
          const name = item.name.replace(/^title\s*:\s*/i, "");
          return (
            <li key={`${item.name}-${i}`} className="flex items-center gap-1.5">
              {i > 0 ? <span aria-hidden="true">/</span> : null}
              {href && item.onClick ? (
                <SoftLink href={href} onClick={item.onClick} className="hover:text-fg">
                  {name}
                </SoftLink>
              ) : href ? (
                <a href={href} className="hover:text-fg">
                  {name}
                </a>
              ) : (
                <span className="text-fg">{name}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
