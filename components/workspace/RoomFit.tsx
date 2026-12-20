import { useState } from 'react'
import type { FloorPlanState } from './lib/constants'
import { measurementUnits, type Unit } from '@/lib/account-preferences'
import { compareRoomFit } from './lib/room-fit'

export function RoomFit({ plan, unit }: { plan: FloorPlanState; unit: Unit }) {
    const rooms = plan.rooms.filter(room => !room.cutout?.enabled)
    const [selected, setSelected] = useState('')
    const [dimensions, setDimensions] = useState(['', '', '0'])
    const room = rooms.find(item => item.id === selected) ?? rooms[0]
    const units = measurementUnits(unit)
    const [width, depth, gap] = dimensions.map(text => text.trim() ? units.toMetres(Number(text)) : NaN)
    const options = room && compareRoomFit(room, width, depth, gap)
    const format = (n: number) => units.length(n).toFixed(3) + ' ' + units.lengthLabel
    const input = 'mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-2 py-2'
    return <details className="rounded-xl border border-neutral-200 p-3 text-sm">
        <summary className="cursor-pointer font-medium">Check furniture fit</summary>
        {!room ? <p className="mt-3">Draw a rectangular room on this floor to check its dimensions.</p> : <>
            <p className="my-3 leading-5 text-neutral-600">Compare a centred item in an empty rectangular room. This checks plan dimensions only. Allow for wall finishes, doors, other furniture and delivery access separately.</p>
            <label>Room on this floor
                <select className={input} value={room.id} onChange={event => setSelected(event.target.value)}>
                    {rooms.map(item => <option key={item.id} value={item.id}>{item.label} · {format(item.width)} × {format(item.depth)}</option>)}
                </select>
            </label>
            <div className="my-3 grid gap-3 sm:grid-cols-3">
                {['Item width', 'Item depth', 'Gap on each side'].map((label, index) => <label key={label}>{label} ({units.lengthLabel})
                    <input className={input} min="0" step="any" type="number" value={dimensions[index]}
                        onChange={event => setDimensions(dimensions.map((v, i) => i === index ? event.target.value : v))} />
                </label>)}
            </div>
            <div role="status" className="space-y-2">
                {options ? options.map(option => <div key={String(option.rotated)} className="rounded-lg bg-neutral-100 p-3">
                    <strong>{option.rotated ? 'Rotated 90°' : 'As entered'} · {option.fits ? 'Fits within room dimensions' : 'Insufficient space'}</strong>
                    <p>Each side {format(option.side)} · Each end {format(option.end)}</p>
                    {!option.fits && <p>Short by {format(-option.margin)} per side on the tighter axis.</p>}
                </div>) : 'Enter positive dimensions and a gap of zero or more.'}
            </div>
        </>}
    </details>
}
