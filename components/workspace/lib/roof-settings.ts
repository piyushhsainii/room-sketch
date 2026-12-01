import type { RoofConfig, RoofSection } from './floor-data'

export function isFloorRoofVisible(roof: RoofConfig, floorId: string) {
    return roof.visible && roof.type !== 'none' && roof.floorVisibility?.[floorId] !== false
}

export function setFloorRoofVisibility(roof: RoofConfig, floorId: string, visible: boolean, floorIds: string[]): RoofConfig {
    const previous = !roof.visible && visible ? Object.fromEntries(floorIds.map(id => [id, false])) : roof.floorVisibility
    return { ...roof, visible: visible || roof.visible, floorVisibility: { ...previous, [floorId]: visible } }
}

export function setRoofVisibility(roof: RoofConfig, visible: boolean, floorIds: string[]): RoofConfig {
    return { ...roof, visible, floorVisibility: Object.fromEntries(floorIds.map(id => [id, roof.floorVisibility?.[id] ?? true])) }
}

/** Whole-roof edits include existing overrides; section edits stay local. */
export function updateRoofSettings(roof: RoofConfig, sectionId: string, patch: Partial<RoofConfig & RoofSection>): RoofConfig {
    const section = roof.sections?.find(item => item.id === sectionId)
    if (section) return { ...roof, ...(roof.type === 'none' && patch.type && patch.type !== 'none' && { type: patch.type }),
        sections: roof.sections?.map(item => item.id === section.id ? { ...item, ...patch } : item) }
    return { ...roof, ...patch, ...(roof.sections && { sections: roof.sections.map(item => ({ ...item, ...patch })) }) }
}
