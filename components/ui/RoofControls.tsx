'use client'

import { useState } from 'react'
import type { Floor, RoofConfig, RoofSection } from '../workspace/lib/floor-data'
import { ROOF_TYPES } from '../workspace/lib/roof-schema'

export function RoofControls({ roof, floors, activeFloorId, onChange }: {
    roof: RoofConfig; floors: Floor[]; activeFloorId: string; onChange: (roof: RoofConfig) => void
}) {
    const [selected, setSelected] = useState('building')
    const section = roof.sections?.find(section => section.id === selected)
    const settings = section ?? roof
    const update = (patch: Partial<RoofConfig & RoofSection>) => onChange(section
        ? { ...roof, sections: roof.sections?.map(item => item.id === section.id ? { ...item, ...patch } : item) }
        : { ...roof, ...patch })
    const add = () => {
        const floor = floors.find(floor => floor.id === activeFloorId)
        if (!floor?.state.rooms.length || (roof.sections?.length ?? 0) >= 32) return
        const rooms = floor.state.rooms, x = Math.min(...rooms.map(room => room.x)), z = Math.min(...rooms.map(room => room.z))
        const id = crypto.randomUUID()
        const next: RoofSection = { id, floorId: floor.id, type: roof.type === 'none' ? 'gable' : roof.type,
            x, z, width: Math.max(...rooms.map(room => room.x + room.width)) - x,
            depth: Math.max(...rooms.map(room => room.z + room.depth)) - z,
            pitch: roof.pitch ?? 30, ridgeAxis: roof.ridgeAxis ?? 'x' }
        onChange({ ...roof, visible: true, type: roof.type === 'none' ? 'gable' : roof.type, sections: [...(roof.sections ?? []), next] })
        setSelected(id)
    }
    const numeric = (key: 'pitch' | 'overhang' | 'thickness' | 'parapet' | 'x' | 'z' | 'width' | 'depth' | 'heightOffset', label: string, fallback: number, min: number, max: number, step: number) => <label style={{ display: 'grid', gap: 5 }}>
        {label}<input type="number" aria-label={label} value={(settings as RoofSection)[key] ?? fallback} min={min} max={max} step={step}
            onChange={event => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value)) update({ [key]: Math.min(max, Math.max(min, value)) }) }} />
    </label>
    return <details style={{ position: 'relative', fontSize: 12 }}>
        <summary style={{ cursor: 'pointer', padding: '10px 12px', border: '1px solid #D8CEC1', borderRadius: 10 }}>Roof</summary>
        <div className="ra-roof-controls" style={{ position: 'absolute', top: 44, left: 0, zIndex: 100, width: 300, maxHeight: '70vh', overflowY: 'auto', padding: 16,
            background: '#FBF8F2', color: '#403A34', border: '1px solid #D8CEC1', borderRadius: 14, boxShadow: '0 12px 32px #0002', display: 'grid', gap: 12 }}>
            <label><input type="checkbox" checked={roof.visible} onChange={e => onChange({ ...roof, visible: e.target.checked })} /> Show roof in solid view</label>
            <label>Editing <select aria-label="Roof section" value={section?.id ?? 'building'} onChange={e => setSelected(e.target.value)}>
                <option value="building">Building defaults</option>
                {roof.sections?.map((item, i) => <option key={item.id} value={item.id}>Section {i + 1} · {floors.find(f => f.id === item.floorId)?.label}</option>)}
            </select></label>
            <label>Shape <select aria-label="Roof shape" value={settings.type} onChange={e => update({ type: e.target.value as RoofConfig['type'], ...(!section && { visible: e.target.value !== 'none' }) })}>
                {ROOF_TYPES.map(type => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
            </select></label>
            {settings.type !== 'none' && <>
                {settings.type !== 'flat' && <>
                    {numeric('pitch', 'Pitch (degrees)', 30, 5, 65, 1)}
                    {settings.type !== 'hip' && <label>Ridge direction <select aria-label="Ridge direction" value={settings.ridgeAxis ?? 'x'} onChange={e => update({ ridgeAxis: e.target.value as 'x' | 'z' })}>
                        <option value="x">East–west</option><option value="z">North–south</option>
                    </select></label>}
                </>}
                {numeric('overhang', 'Overhang (m)', roof.overhang ?? (settings.type === 'flat' ? .12 : .25), 0, 2, .05)}
                {numeric('thickness', 'Thickness (m)', roof.thickness ?? (settings.type === 'flat' ? .15 : .12), .04, .5, .01)}
                {settings.type === 'flat' && numeric('parapet', 'Parapet (m)', 0, 0, 2, .05)}
                <label>Color <input type="color" aria-label="Roof color" value={settings.color ?? roof.color ?? (settings.type === 'flat' ? '#54504B' : '#B64A35')} onChange={e => update({ color: e.target.value })} /></label>
                <label>Finish <select aria-label="Roof finish" value={settings.material ?? roof.material ?? 'paint'} onChange={e => update({ material: e.target.value as RoofConfig['material'] })}>
                    <option value="paint">Painted</option><option value="tiles">Tile</option><option value="wood-oak">Wood</option><option value="solid-gray">Matte gray</option>
                </select></label>
            </>}
            {section && <>
                <label>Floor <select aria-label="Roof host floor" value={section.floorId} onChange={e => update({ floorId: e.target.value })}>
                    {floors.map(floor => <option key={floor.id} value={floor.id}>{floor.label}</option>)}
                </select></label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {numeric('x', 'X (m)', 0, -1000, 1000, .1)}{numeric('z', 'Z (m)', 0, -1000, 1000, .1)}
                    {numeric('width', 'Width (m)', 5, .2, 100, .1)}{numeric('depth', 'Depth (m)', 5, .2, 100, .1)}
                </div>
                {numeric('heightOffset', 'Height above walls (m)', 0, 0, 10, .1)}
                <button onClick={() => { onChange({ ...roof, sections: roof.sections?.filter(item => item.id !== section.id) }); setSelected('building') }}>Remove section</button>
            </>}
            <button onClick={add} disabled={!floors.find(f => f.id === activeFloorId)?.state.rooms.length || (roof.sections?.length ?? 0) >= 32}>Add section on active floor</button>
            <p style={{ margin: 0, lineHeight: 1.5 }}>{roof.sections?.length ? 'Sections replace automatic coverage. Overlapping sections form intersecting roofs.' : 'Automatic coverage follows rooms and leaves space for upper floors. Add sections for separate wings.'}</p>
            <style>{`.ra-roof-controls label{display:grid;gap:5px}.ra-roof-controls input:not([type=checkbox]),.ra-roof-controls select{width:100%;min-width:0;border:1px solid #D8CEC1;background:#FFFDF9;border-radius:7px;padding:7px;color:#403A34}.ra-roof-controls input[type=color]{height:34px;padding:3px}.ra-roof-controls button{padding:8px;border:1px solid #D8CEC1;background:#F0E8DB;border-radius:7px;cursor:pointer}.ra-roof-controls :focus-visible{outline:2px solid #966B48;outline-offset:2px}`}</style>
        </div>
    </details>
}
