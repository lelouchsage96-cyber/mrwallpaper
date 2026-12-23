/**
 * The public page of a catalogue item. Wallpapers, PFPs and banners share one
 * table and are told apart by `canonical_path`.
 */
export function itemPath(row: { id: string; slug?: string | null; canonical_path?: string | null }): string {
  const kind = /^\/(pfp|banner)\//.exec(row.canonical_path ?? "")?.[1] ?? "wallpaper";
  return `/${kind}/${row.slug || row.id}`;
}
