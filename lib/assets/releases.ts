// Use the release's UTC calendar day, not the deploy timestamp or file mtime.
// Unlisted assets can still set addedOn via the catalog entry. Missing dates
// intentionally mean "unknown", not "new".
export const ASSET_RELEASE_DATES: Readonly<Partial<Record<string, string>>> = {
    // 'furniture:asset_id': 'YYYY-MM-DD',
};

const PACK: { releasedOn?: string; previewSince: string } = {
    // Set releasedOn to the real date when the compact-home pack goes public.
    previewSince: '2026-12-17',
};

export function compactHomesReleaseDate(isPublic: boolean) {
    return PACK.releasedOn ?? (isPublic ? undefined : PACK.previewSince);
}
