export type Unit = 'metric' | 'imperial'
export type Preferences = { fullName: string; unit: Unit }

export function readPreferences(metadata: Record<string, unknown> | undefined, email: string): Preferences {
    const name = metadata?.full_name
    return {
        fullName: typeof name === 'string' && name.trim() ? name.trim() : email.split('@')[0],
        unit: metadata?.roomsketch_unit === 'imperial' ? 'imperial' : 'metric',
    }
}

export function preferenceMetadata({ fullName, unit }: Preferences) {
    const name = fullName.trim()
    if (!name || name.length > 100 || !['metric', 'imperial'].includes(unit)) {
        throw new Error('Invalid preferences')
    }
    return { full_name: name, roomsketch_unit: unit }
}

export function measurementUnits(unit: Unit) {
    const imperial = unit === 'imperial'
    const metresPerUnit = imperial ? 0.3048 : 1
    return {
        lengthLabel: imperial ? 'ft' : 'm',
        areaLabel: imperial ? 'ft²' : 'm²',
        length: (metres: number) => metres / metresPerUnit,
        area: (squareMetres: number) => squareMetres / (metresPerUnit ** 2),
        toMetres: (distance: number) => distance * metresPerUnit,
    }
}
