import { SoftLink } from "@/components/soft-link";

/**
 * Shown when a search was misspelled and the results are for the corrected
 * words. The link makes the corrected search the real one, so the URL, the
 * search box and later visits all use the right spelling.
 */
export function SpellingNotice({ q, corrected, href }: { q: string; corrected: string; href: string }) {
  return (
    <p className="mt-5 text-sm text-muted" aria-live="polite">
      Showing results for{" "}
      <SoftLink href={href} className="font-medium text-fg underline underline-offset-2">
        {corrected}
      </SoftLink>
      . Nothing matched “{q}”.
    </p>
  );
}
