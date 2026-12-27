import { getFurnitureFootprintFor, type PlacedFurniture } from './lib/furniture-constants'
import { resolvedFurnitureHeight } from './lib/furniture-dimensions'
import { counterFits, counterLimits, defaultCounter, type CounterProfile } from './lib/counter-profile'

export function CounterControls({ item, onChange }: {
    item: PlacedFurniture
    onChange: (profile: CounterProfile | undefined) => void
}) {
    const { w, d } = getFurnitureFootprintFor(item)
    const height = resolvedFurnitureHeight(item)
    const fits = counterFits(w, d, height)
    const limits = counterLimits(w, d, height)
    const profile = item.counterProfile
    const basin = item.type !== 'kitchen_cabinet_base'
    const fields = [
        { key: 'radius', label: 'Corner radius', min: 6 },
        { key: 'thickness', label: 'Top thickness', min: 18 },
    ] as const

    return <fieldset className="space-y-2 rounded-lg border p-2 text-xs">
        <legend className="px-1 font-medium">Countertop</legend>
        {!fits && <p role="status">Allow 400 mm width, 300 mm depth and 400 mm height for the cutout and edge clearance.</p>}
        {!profile && <button type="button" className="rounded border px-2 py-1 disabled:opacity-50"
            disabled={!fits} onClick={() => onChange(defaultCounter)}>
            {basin ? 'Fit rounded top with inset basin' : 'Fit rounded top'}
        </button>}
        {profile?.version === 1 && fits && <>
            {fields.map(({ key, label, min }) => {
                const value = Math.max(min, Math.min(limits[key], profile[key]))
                return <label key={key} className="flex items-center justify-between gap-1">
                    {label} (mm)
                    <input type="number" className="w-20 rounded border p-1" key={value}
                        defaultValue={value} min={min} max={limits[key]} step={1}
                        onKeyDown={event => {
                            if (event.key === 'Enter') event.currentTarget.blur()
                            if (event.key === 'Escape') {
                                event.stopPropagation()
                                event.currentTarget.value = String(value)
                                event.currentTarget.blur()
                            }
                        }}
                        onBlur={event => {
                            const input = event.currentTarget
                            const next = Number.isFinite(input.valueAsNumber)
                                ? Math.min(limits[key], Math.max(min, Math.round(input.valueAsNumber))) : value
                            input.value = String(next)
                            if (value !== next) onChange({ ...profile, [key]: next })
                        }} />
                </label>
            })}
            <label className="flex items-center gap-2">
                <input type="checkbox" checked={profile.arched}
                    onChange={event => onChange({ ...profile, arched: event.target.checked })} />
                Brass arch trim
            </label>
        </>}
        {profile && <button type="button" className="rounded border px-2 py-1" onClick={() => onChange(undefined)}>Restore original cabinet</button>}
    </fieldset>
}
