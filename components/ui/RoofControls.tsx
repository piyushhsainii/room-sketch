'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Layers3 } from 'lucide-react'
import { updateRoofSettings } from '../workspace/lib/roof-settings'
import type { Floor, RoofConfig, RoofSection } from '../workspace/lib/floor-data'
import { ROOF_TYPES } from '../workspace/lib/roof-schema'

export function RoofControls({ roof, floors, activeFloorId, onChange, inspection = 'solid', onPreviewRoof }: {
    roof: RoofConfig; floors: Floor[]; activeFloorId: string; onChange: (roof: RoofConfig) => void; inspection?: string; onPreviewRoof?: () => void
}) {
    const [open, setOpen] = useState(false), dialog = useRef<HTMLDialogElement>(null), heading = useId()
    useEffect(() => { if (open) dialog.current?.showModal() }, [open])
    const [selected, setSelected] = useState('building')
    const section = roof.sections?.find(section => section.id === selected)
    const settings: RoofConfig & Partial<RoofSection> = section ? { ...roof, ...section } : roof
    const update = (patch: Partial<RoofConfig & RoofSection>) => onChange(updateRoofSettings(roof, section?.id ?? 'building', patch))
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
        {label}<input type="number" aria-label={label} value={settings[key] ?? fallback} min={min} max={max} step={step}
            onChange={event => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value)) update({ [key]: Math.min(max, Math.max(min, value)) }) }} />
    </label>
    return <>
        <button type="button" aria-label="Roof settings" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '10px 12px', border: '1px solid #D8CEC1', borderRadius: 12, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}><Layers3 size={15} /> Roof</button>
        {open && createPortal(<dialog ref={dialog} className="ra-roof-controls" aria-labelledby={heading} onCancel={() => setOpen(false)} onClose={() => setOpen(false)}
            onClick={e => { if (e.target === e.currentTarget) { const b = e.currentTarget.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) setOpen(false) } }}>
            <header><div><h2 id={heading}>Roof settings</h2><p>Changes update your draft immediately.</p></div><button type="button" aria-label="Close roof settings" onClick={() => setOpen(false)}><X size={18} /></button></header>
            <div className="roof-body">
            <div className="roof-visibility">
            <label><input type="checkbox" checked={roof.visible} onChange={e => onChange({ ...roof, visible: e.target.checked })} /> Show roof in Solid view</label>
                {onPreviewRoof && <button type="button" disabled={roof.type === 'none'} onClick={() => { onPreviewRoof(); setOpen(false) }}>Preview roof</button>}
            </div>
            <p className="roof-hint" role="status">{inspection !== 'solid' ? 'Roofs are hidden in X-Ray and Cutaway. Preview roof switches to Solid view.' : !roof.visible ? 'The roof is hidden. Enable visibility to see your changes.' : 'Your roof is visible in Solid view.'}</p>
            <label>Apply changes to <select aria-label="Roof section" value={section?.id ?? 'building'} onChange={e => setSelected(e.target.value)}>
                <option value="building">Entire roof · all sections</option>
                {roof.sections?.map((item, i) => <option key={item.id} value={item.id}>Section {i + 1} · {floors.find(f => f.id === item.floorId)?.label}</option>)}
            </select></label>
            <p className="roof-hint">{section ? 'Only this section will change.' : roof.sections?.length ? `Changes apply to all ${roof.sections.length} existing sections. Select a section to edit it separately.` : 'The roof follows your rooms automatically.'}</p>
            <div className="roof-grid">
            <label>Shape <select aria-label="Roof shape" value={settings.type} onChange={e => onChange({ ...updateRoofSettings(roof, section?.id ?? 'building', { type: e.target.value as RoofConfig['type'] }), visible: section ? roof.visible || e.target.value !== 'none' : e.target.value !== 'none' })}>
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
            </div>
            {section && <details><summary>Section position and size</summary>
                <label>Floor <select aria-label="Roof host floor" value={section.floorId} onChange={e => update({ floorId: e.target.value })}>
                    {floors.map(floor => <option key={floor.id} value={floor.id}>{floor.label}</option>)}
                </select></label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {numeric('x', 'X (m)', 0, -1000, 1000, .1)}{numeric('z', 'Z (m)', 0, -1000, 1000, .1)}
                    {numeric('width', 'Width (m)', 5, .2, 100, .1)}{numeric('depth', 'Depth (m)', 5, .2, 100, .1)}
                </div>
                {numeric('heightOffset', 'Height above walls (m)', 0, 0, 10, .1)}
                <button onClick={() => { onChange({ ...roof, sections: roof.sections?.filter(item => item.id !== section.id) }); setSelected('building') }}>Remove section</button>
            </details>}
            </div>
            <footer><div><button type="button" onClick={add} disabled={!floors.find(f => f.id === activeFloorId)?.state.rooms.length || (roof.sections?.length ?? 0) >= 32}>Add section</button></div><button type="button" className="roof-done" onClick={() => setOpen(false)}>Done</button></footer>
            <style>{`
.ra-roof-controls{position:fixed;inset:0;margin:auto;width:min(600px,calc(100vw - 32px));max-height:calc(100dvh - 48px);padding:0;border:1px solid #e5e5e5;border-radius:18px;background:#fff;color:#262626;box-shadow:0 24px 80px #0004;font:13px/1.45 system-ui,sans-serif;overflow:hidden;box-sizing:border-box}
.ra-roof-controls[open]{display:flex;flex-direction:column}.ra-roof-controls::backdrop{background:#17171766;backdrop-filter:blur(3px)}
.ra-roof-controls header,.ra-roof-controls footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 22px;flex-shrink:0}.ra-roof-controls header{border-bottom:1px solid #eee}.ra-roof-controls h2{margin:0;font-size:18px;font-weight:600}.ra-roof-controls header p{margin:4px 0 0;color:#737373;font-size:12px}
.ra-roof-controls .roof-body{padding:18px 22px;overflow-y:auto;overscroll-behavior:contain;min-height:0}.ra-roof-controls .roof-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:16px}.ra-roof-controls label{display:grid;gap:7px;font-weight:500}.ra-roof-controls .roof-visibility{display:flex;align-items:center;justify-content:space-between;gap:12px}.ra-roof-controls .roof-visibility label{display:flex;align-items:center;gap:9px}
.ra-roof-controls input:not([type=checkbox]),.ra-roof-controls select{box-sizing:border-box;width:100%;min-width:0;height:40px;border:1px solid #d4d4d4;background:#fff;border-radius:9px;padding:8px 10px;color:#262626;font:inherit}.ra-roof-controls input[type=color]{padding:4px}.ra-roof-controls input[type=checkbox]{width:16px;height:16px;accent-color:#262626;flex-shrink:0}
.ra-roof-controls button{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:8px 12px;border:1px solid #d4d4d4;background:#fff;border-radius:9px;cursor:pointer;font:inherit;white-space:nowrap}.ra-roof-controls button:disabled{opacity:.45;cursor:not-allowed}.ra-roof-controls .roof-hint{margin:10px 0 16px;color:#737373;font-size:12px}.ra-roof-controls details{margin-top:20px;border-top:1px solid #eee;padding-top:16px}.ra-roof-controls summary{cursor:pointer;font-weight:500}.ra-roof-controls details>label{margin:12px 0}
.ra-roof-controls footer{border-top:1px solid #eee;background:#fafafa}.ra-roof-controls .roof-done{background:#171717;border-color:#171717;color:#fff;min-width:80px}.ra-roof-controls :focus-visible{outline:2px solid #4338ca;outline-offset:2px}
@media(max-width:480px){.ra-roof-controls .roof-grid{grid-template-columns:1fr}.ra-roof-controls header,.ra-roof-controls footer,.ra-roof-controls .roof-body{padding:16px}.ra-roof-controls .roof-visibility{align-items:flex-start}}
            `}</style>
        </dialog>, document.body)}
    </>
}
