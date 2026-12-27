import type { MaterialDef } from '../lib/constants'

export const glazes = {
    emerald: '#17583F',
    ivory: '#F1EDE1',
    lagoon: '#236779',
    clay: '#B86047',
}

export const tileOptions = {
    glaze: Object.keys(glazes) as (keyof typeof glazes)[],
    finish: ['gloss', 'satin', 'matte'],
    bond: ['staggered', 'stacked'],
    width: [200, 300],
} as const

export type SubwayTile = { [K in keyof typeof tileOptions]: typeof tileOptions[K][number] }
export type SubwayId = `tile-subway-${SubwayTile['glaze']}-${SubwayTile['finish']}-${SubwayTile['bond']}-${SubwayTile['width']}`

export function subwayId({ glaze, finish, bond, width }: SubwayTile): SubwayId {
    return `tile-subway-${glaze}-${finish}-${bond}-${width}`
}

// Use the existing material ID in saved projects so undo, per-face edits,
// import and export all retain the exact same set of parameters.
export const subwayTiles = new Map<string, SubwayTile>()
export const subwayMaterials: Record<string, MaterialDef> = {}
for (const glaze of tileOptions.glaze) {
    for (const finish of tileOptions.finish) {
        for (const bond of tileOptions.bond) {
            for (const width of tileOptions.width) {
                const tile = { glaze, finish, bond, width }
                const id = subwayId(tile)
                subwayTiles.set(id, tile)
                subwayMaterials[id] = {
                    label: `Subway · ${glaze} · ${finish} · ${bond} · ${width} mm`,
                    color: glazes[glaze], roughness: { gloss: .18, satin: .38, matte: .68 }[finish], metalness: 0,
                    repeatScale: 1000 / (width * 2), // 2 columns × 4 rows per square repeat
                    category: 'tile', domains: ['wall'],
                }
            }
        }
    }
}
