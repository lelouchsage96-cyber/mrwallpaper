import type { ReactNode } from "react";

const LINK = /\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g;

/** Plain text that may hold links written as [words](/path) or [words](https://…). */
export function LinkedText({ children }: { children: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of children.matchAll(LINK)) {
    const [whole, words, href] = match;
    if (match.index > last) parts.push(children.slice(last, match.index));
    parts.push(
      <a
        key={match.index}
        href={href}
        {...(href.startsWith("https:") ? { target: "_blank", rel: "noreferrer" } : {})}
        className="font-medium text-fg underline underline-offset-4"
      >
        {words}
      </a>,
    );
    last = match.index + whole.length;
  }
  if (last < children.length) parts.push(children.slice(last));
  return <>{parts}</>;
}
