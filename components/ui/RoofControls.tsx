'use client'

import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Layers3 } from 'lucide-react'
import { updateRoofSettings, isFloorRoofVisible, setFloorRoofVisibility, setRoofVisibility } from '../workspace/lib/roof-settings'
import type { Floor, RoofConfig, RoofSection } from '../workspace/lib/floor-data'
import { ROOF_TYPES } from '../workspace/lib/roof-schema'
import { menuButton } from './editor-menu-theme'

export function RoofControls({ roof, floors, activeFloorId, onChange, inspection = 'solid', onPreviewRoof, visibilityOnly = false }: {
    roof: RoofConfig; floors: Floor[]; activeFloorId: string; onChange: (roof: RoofConfig) => void; inspection?: string; onPreviewRoof?: () => void; visibilityOnly?: boolean
}) {
    const [open, setOpen] = useState(false), trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), heading = useId()
    const [position, setPosition] = useState({ left: 12, top: 70, width: 380, maxHeight: 550 })
    const panelId = heading + '-panel'
    const close = () => { setOpen(false); trigger.current?.focus() }
    useLayoutEffect(() => {
        if (!open) return
        const measure = () => {
            const anchor = trigger.current?.getBoundingClientRect()
            if (!anchor) return
            const width = Math.min(380, window.innerWidth - 24), top = anchor.bottom + 8
            setPosition({ left: Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12)), top, width,
                maxHeight: Math.max(120, window.innerHeight - top - 12) })
        }
        measure()
        const scroll = (event: Event) => { if (!(event.target instanceof Node) || !panel.current?.contains(event.target)) measure() }
        window.addEventListener('resize', measure)
        window.addEventListener('scroll', scroll, true)
        return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', scroll, true) }
    }, [open])
    useEffect(() => {
        if (!open) return
        panel.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
        const outside = (event: PointerEvent) => {
            if (event.target instanceof Node && !panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false)
        }
        const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); setOpen(false); trigger.current?.focus() } }
        document.addEventListener('pointerdown', outside)
        document.addEventListener('keydown', escape)
        return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
    }, [open])
    const floorIds = floors.map(floor => floor.id)
    const visibleFloors = floors.filter(floor => isFloorRoofVisible(roof, floor.id)).length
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
        onChange(setFloorRoofVisibility({ ...roof, type: roof.type === 'none' ? 'gable' : roof.type, sections: [...(roof.sections ?? []), next] }, floor.id, true, floorIds))
        setSelected(id)
    }
    const numeric = (key: 'pitch' | 'overhang' | 'thickness' | 'parapet' | 'x' | 'z' | 'width' | 'depth' | 'heightOffset', label: string, fallback: number, min: number, max: number, step: number) => <label style={{ display: 'grid', gap: 5 }}>
        {label}<input type="number" aria-label={label} value={settings[key] ?? fallback} min={min} max={max} step={step}
            onChange={event => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value)) update({ [key]: Math.min(max, Math.max(min, value)) }) }} />
    </label>
    return <>
        <button ref={trigger} type="button" aria-label="Roof settings" aria-haspopup="dialog" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}
            className={visibilityOnly ? menuButton + ' border border-neutral-200 bg-white hover:bg-neutral-100 aria-expanded:bg-neutral-100' : undefined}
            style={visibilityOnly ? undefined : { display: 'inline-flex', alignItems: 'center', gap: 7, padding: '10px 12px', border: '1px solid #D8CEC1', borderRadius: 12, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}><Layers3 size={15} /> Roof</button>
        {open && createPortal(<div ref={panel} id={panelId} role="dialog" aria-modal="false" className="ra-roof-controls" aria-labelledby={heading} style={position}>
            <header><div><h2 id={heading}>{visibilityOnly ? 'Roof visibility' : 'Roof settings'}</h2><p>{visibilityOnly ? 'Changes apply to this preview.' : 'Changes update your draft immediately.'}</p></div><button type="button" aria-label="Close roof settings" onClick={close}><X size={18} /></button></header>
            <div className="roof-body">
            <div className="roof-visibility">
            <label><input type="checkbox" checked={roof.visible && (!visibilityOnly || roof.type !== 'none')} disabled={visibilityOnly && roof.type === 'none'} onChange={e => onChange(setRoofVisibility(roof, e.target.checked, floorIds))} /> Show roofs in Solid view</label>
                {onPreviewRoof && <button type="button" disabled={roof.type === 'none' || !floors.some(floor => roof.floorVisibility?.[floor.id] !== false)} onClick={() => { onPreviewRoof(); close() }}>Preview roof</button>}
            </div>
            <p className="roof-hint" role="status">{roof.type === 'none' ? (visibilityOnly ? 'This project has no configured roof.' : 'Choose a roof shape to enable roofs.') : inspection !== 'solid' ? 'Roofs are hidden in X-Ray and Cutaway. Preview roof switches to Solid view.' : `${visibleFloors} of ${floors.length} floor roofs enabled.`}</p>
            <fieldset className="roof-floor-visibility"><legend>Roofs by floor</legend>
                {floors.map(floor => <label key={floor.id} className="roof-floor-row">
                    <span>{floor.label}{floor.id === activeFloorId && <small>Current floor</small>}</span>
                    <input type="checkbox" role="switch" aria-label={`Roof on ${floor.label}`} checked={isFloorRoofVisible(roof, floor.id)} disabled={roof.type === 'none'}
                        onChange={e => onChange(setFloorRoofVisibility(roof, floor.id, e.target.checked, floorIds))} />
                </label>)}
            </fieldset>
            {!visibilityOnly && <>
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
            </>}
            </div>
            <footer style={visibilityOnly ? { justifyContent: 'flex-end' } : undefined}>{!visibilityOnly && <div><button type="button" onClick={add} disabled={!floors.find(f => f.id === activeFloorId)?.state.rooms.length || (roof.sections?.length ?? 0) >= 32}>Add section</button></div>}<button type="button" className="roof-done" onClick={close}>Done</button></footer>
            <style>{`
.ra-roof-controls{position:fixed;z-index:1100;display:flex;flex-direction:column;margin:0;padding:0;border:1px solid #e5e5e5;border-radius:14px;background:#fff;color:#262626;box-shadow:0 12px 36px #0003;font:12px/1.45 var(--landing-font, Inter),ui-sans-serif,system-ui,sans-serif;overflow:hidden;box-sizing:border-box}

.ra-roof-controls header,.ra-roof-controls footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;flex-shrink:0}.ra-roof-controls header{border-bottom:1px solid #eee}.ra-roof-controls h2{margin:0;font-size:15px;font-weight:600}.ra-roof-controls header p{margin:4px 0 0;color:#737373;font-size:12px}
.ra-roof-controls .roof-body{padding:12px 14px;overflow-y:auto;overscroll-behavior:contain;min-height:0}.ra-roof-controls .roof-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}.ra-roof-controls label{display:grid;gap:7px;font-weight:500}.ra-roof-controls .roof-visibility{display:flex;align-items:center;justify-content:space-between;gap:12px}.ra-roof-controls .roof-visibility label{display:flex;align-items:center;gap:9px}
.ra-roof-controls input:not([type=checkbox]),.ra-roof-controls select{box-sizing:border-box;width:100%;min-width:0;height:36px;border:1px solid #d4d4d4;background:#fff;border-radius:9px;padding:8px 10px;color:#262626;font:inherit}.ra-roof-controls input[type=color]{padding:4px}.ra-roof-controls input[type=checkbox]{width:16px;height:16px;accent-color:#262626;flex-shrink:0}
.ra-roof-controls button{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:8px 12px;border:1px solid #d4d4d4;background:#fff;border-radius:9px;cursor:pointer;font:inherit;white-space:nowrap}.ra-roof-controls button:disabled{opacity:.45;cursor:not-allowed}.ra-roof-controls .roof-hint{margin:10px 0 16px;color:#737373;font-size:12px}.ra-roof-controls details{margin-top:20px;border-top:1px solid #eee;padding-top:16px}.ra-roof-controls summary{cursor:pointer;font-weight:500}.ra-roof-controls details>label{margin:12px 0}
.ra-roof-controls footer{border-top:1px solid #eee;background:#fafafa}.ra-roof-controls .roof-done{background:#171717;border-color:#171717;color:#fff;min-width:80px}.ra-roof-controls :focus-visible{outline:2px solid #4338ca;outline-offset:2px}
.ra-roof-controls .roof-floor-visibility{margin:16px 0;padding:0;border:0}.ra-roof-controls legend{font-weight:600;padding:0 0 6px}.ra-roof-controls .roof-floor-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0}.ra-roof-controls .roof-floor-row small{display:block;color:#737373;font-size:10px;font-weight:400}.ra-roof-controls input[type=checkbox][role=switch]{position:relative;appearance:none;width:32px;height:18px;border-radius:999px;background:#d4d4d4;margin:0;cursor:pointer}.ra-roof-controls input[role=switch]::before{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0002;transition:transform .15s}.ra-roof-controls input[role=switch]:checked{background:#171717}.ra-roof-controls input[role=switch]:checked::before{transform:translateX(14px)}
@media(max-width:480px){.ra-roof-controls .roof-grid{grid-template-columns:1fr}.ra-roof-controls header,.ra-roof-controls footer,.ra-roof-controls .roof-body{padding:16px}.ra-roof-controls .roof-visibility{align-items:flex-start}}
            `}</style>
        </div>, document.body)}
    </>
}
