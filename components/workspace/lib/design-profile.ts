export type BuildingType = 'cafe' | 'restaurant' | 'retail' | 'office' | 'residential' | 'general'

export type DesignProfile = {
    buildingType: BuildingType
    style: string
    mood: string
    palette: { dominant: string; secondary: string; accent: string }
    outdoor?: boolean
}

export const BUILDING_TYPES = ['cafe', 'restaurant', 'retail', 'office', 'residential', 'general'] as const

export function defaultDesignProfile(brief: string, explicitType?: BuildingType): DesignProfile {
    const buildingType = explicitType ?? (
        /caf[eé]|coffee|espresso/i.test(brief) ? 'cafe' :
        /restaurant|bistro|diner|canteen/i.test(brief) ? 'restaurant' :
        /retail|boutique|shop|showroom/i.test(brief) ? 'retail' :
        /office|cowork|workspace/i.test(brief) ? 'office' :
        /home|house|apartment|residen/i.test(brief) ? 'residential' : 'general'
    )
    const warm = buildingType === 'cafe' || buildingType === 'restaurant' || buildingType === 'residential'
    const finish = /industrial|warehouse/i.test(brief)
        ? { style: 'Industrial', mood: 'Warm and grounded', palette: { dominant: '#D5C9B9', secondary: '#8F5944', accent: '#343835' } }
        : /scandi|nordic|japandi/i.test(brief)
            ? { style: 'Scandinavian', mood: 'Soft and quiet', palette: { dominant: '#EBE6D8', secondary: '#AE8F6A', accent: '#596451' } }
            : /minimalist|monochrom/i.test(brief)
                ? { style: 'Minimalist', mood: 'Calm and restrained', palette: { dominant: '#EAE8E3', secondary: '#ACA99E', accent: '#373A3A' } }
                : undefined
    return {
        buildingType,
        style: warm ? 'Warm contemporary' : 'Natural contemporary',
        mood: warm ? 'Inviting and relaxed' : 'Calm and bright',
        palette: warm
            ? { dominant: '#E8DDC9', secondary: '#996F4E', accent: '#465943' }
            : { dominant: '#E3E2D9', secondary: '#9D968A', accent: '#354B52' },
        ...finish,
    }
}
