import { timberline } from './timberline'
import compact from './compact.json'

// Geometry bounds and mounting elevations come from build-compact-homes.py.
export type CompactHomeId = keyof typeof compact
export function compactHome(type: string) {
    return Object.hasOwn(compact, type) ? compact[type as CompactHomeId] : undefined
}

export function furnitureAliases(type: string) {
    return type === 'commode'
        ? ['bathroom vanity', 'vessel sink vanity', 'basin', 'washbasin', 'wash basin']
        : compactHome(type)?.aliases ?? timberline(type)?.aliases ?? []
}
