import { useNavigate } from "@tanstack/react-router";
import type { AnchorHTMLAttributes, MouseEvent, Ref } from "react";

/** An ordinary click. Modified ones (new tab, etc.) keep the browser's behaviour. */
export function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * A plain `<a href>` (so it works before hydration, and crawlers follow it)
 * that navigates inside the app on an ordinary click instead of reloading the
 * page. Modified clicks (new tab, etc.) keep the browser's behaviour.
 */
export function SoftLink({
  href,
  onClick,
  replace,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; replace?: boolean; ref?: Ref<HTMLAnchorElement> }) {
  const navigate = useNavigate();
  function handle(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || !isPlainClick(event) || (props.target && props.target !== "_self")) return;
    event.preventDefault();
    void navigate({ href, replace });
  }
  return <a href={href} onClick={handle} {...props} />;
}
