export const furnitureVariants = [
    { type: 'sofa_loveseat', label: 'Linen Loveseat', icon: 'Sofa', category: 'seating', base: 'sofa', size: [1.55, .86, .88] },
    { type: 'sofa_daybed', label: 'Bolster Daybed', icon: 'Sofa', category: 'seating', base: 'sofa', size: [2, .68, .86] },
    { type: 'bed_platform', label: 'Low Platform Bed', icon: 'Bed', category: 'bedroom', base: 'bed_double', size: [1.95, .82, 2.22] },
    { type: 'bed_canopy', label: 'Four Poster Bed', icon: 'Bed', category: 'bedroom', base: 'bed_double', size: [1.86, 2.15, 2.16] },
    { type: 'cabinet_fluted', label: 'Fluted Sideboard', icon: 'Archive', category: 'storage', base: 'cabinet_bed', size: [1.68, .78, .47] },
    { type: 'cabinet_tall', label: 'Tall Linen Cabinet', icon: 'Archive', category: 'storage', base: 'cabinet_bed', size: [.96, 2.04, .54] },
] as const
export type FurnitureVariantId = typeof furnitureVariants[number]['type']
