/**
 * Wording for in-site notifications. Kept free of `@/` imports so it runs
 * under `node --experimental-strip-types --test` without a bundler.
 */

export type FollowedCount = { name: string; slug: string; n: number };

/**
 * The words of one person's daily "new wallpapers" notification, from the
 * counts of today's new wallpapers in the categories they follow.
 */
export function tasteDigestText(counts: FollowedCount[]): { title: string; body: string; href: string } | null {
  const rows = counts.filter((row) => row.n > 0).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  if (!rows.length) return null;
  const total = rows.reduce((sum, row) => sum + row.n, 0);
  const noun = (n: number) => (n === 1 ? "wallpaper" : "wallpapers");
  if (rows.length === 1) {
    const [only] = rows;
    return {
      title: `${only.n} new ${only.name} ${noun(only.n)}`,
      body: `Added today in ${only.name}, a category you follow.`,
      href: `/wallpapers/${only.slug}`,
    };
  }
  const shown = rows.slice(0, 3).map((row) => `${row.n} ${row.name}`);
  const rest = rows.length - shown.length;
  return {
    title: `${total} new ${noun(total)} in categories you follow`,
    body: `${shown.join(", ")}${rest > 0 ? ` and ${rest} more ${rest === 1 ? "category" : "categories"}` : ""}.`,
    href: `/wallpapers/${rows[0].slug}`,
  };
}
