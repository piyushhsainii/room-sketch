import type { RoofConfig, RoofSection } from './floor-data'

/** Whole-roof edits include existing overrides; section edits stay local. */
export function updateRoofSettings(roof: RoofConfig, sectionId: string, patch: Partial<RoofConfig & RoofSection>): RoofConfig {
    const section = roof.sections?.find(item => item.id === sectionId)
    if (section) return { ...roof, ...(roof.type === 'none' && patch.type && patch.type !== 'none' && { type: patch.type }),
        sections: roof.sections?.map(item => item.id === section.id ? { ...item, ...patch } : item) }
    return { ...roof, ...patch, ...(roof.sections && { sections: roof.sections.map(item => ({ ...item, ...patch })) }) }
}
