import type { Asset } from './types';

const DAY_MS = 86_400_000;
export const NEW_ASSET_DAYS = 30;

function releaseTime(date: string | undefined) {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
    const stamp = Date.parse(date + 'T00:00:00Z');
    return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === date ? stamp : NaN;
}

export function isNewAsset(asset: Pick<Asset, 'addedOn'>, now: number): boolean {
    const age = now - releaseTime(asset.addedOn);
    return age >= 0 && age < NEW_ASSET_DAYS * DAY_MS;
}

export function newestAssets<T extends Pick<Asset, 'addedOn'>>(assets: readonly T[], now: number): T[] {
    return assets.map((asset, index) => ({ asset, index, release: releaseTime(asset.addedOn) }))
        .map(row => ({ ...row, release: row.release <= now ? row.release : -1 }))
        .sort((a,b) => b.release - a.release || a.index - b.index)
        .map(row => row.asset);
}
