'use client'

import { useMemo, useState } from 'react'
import type { Floor } from '../lib/floor-data'
import { buildBuildingHierarchy, filterBuildingHierarchy, type BuildingEntry } from '../lib/building-hierarchy'

export function SceneGraphPanel({ floors, activeFloorId, selectedId, onSelect, onSelectFloor }: {
    floors: readonly Floor[]
    activeFloorId: string
    selectedId: string | null
    onSelect: (floorId: string, id: string) => void
    onSelectFloor: (floorId: string) => void
}) {
    const [query, setQuery] = useState('')
    const [collapsed, setCollapsed] = useState<Record<string, { value: boolean; selection: string }>>({})
    const selection = `${activeFloorId}/${selectedId ?? ''}`
    const hierarchy = useMemo(() => buildBuildingHierarchy(floors), [floors])
    const entries = useMemo(() => filterBuildingHierarchy(hierarchy, query), [hierarchy, query])
    const hasSelection = (entry: BuildingEntry): boolean => entry.floorId === activeFloorId &&
        (entry.entityId === selectedId || !!entry.children?.some(hasSelection))
    const renderEntry = (entry: BuildingEntry, depth: number) => {
        const group = !!entry.children
        const expanded = !!query.trim() || (hasSelection(entry) && collapsed[entry.key]?.selection !== selection) || !(collapsed[entry.key]?.value ?? depth > 0)
        const selected = entry.floorId === activeFloorId && entry.entityId === selectedId
        return <div key={entry.key}>
            <div style={{ display: 'flex', alignItems: 'center', paddingLeft: depth * 12, background: selected ? '#eef2ff' : undefined, borderRadius: 6 }}>
                {group ? <button type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${entry.label}`} aria-expanded={expanded}
                    onClick={() => setCollapsed(prev => ({ ...prev, [entry.key]: { value: expanded, selection } }))}
                    style={{ width: 24, flexShrink: 0, border: 0, background: 'transparent', cursor: 'pointer' }}>{expanded ? '▾' : '▸'}</button> : <span style={{ width: 24, flexShrink: 0 }} />}
                <button type="button" aria-pressed={selected} title={entry.detail ? `${entry.label} — ${entry.detail}` : entry.label}
                    onClick={() => entry.entityId ? onSelect(entry.floorId, entry.entityId) : onSelectFloor(entry.floorId)}
                    style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', textAlign: 'left', padding: '7px 4px', color: selected ? '#4338ca' : '#334155', cursor: 'pointer' }}>
                    <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, fontWeight: group ? 600 : 400 }}>{entry.label}{group ? ` (${entry.children!.length})` : ''}</span>
                    {entry.detail && <span style={{ fontSize: 10, color: '#64748b' }}>{entry.detail}</span>}
                </button>
            </div>
            {group && expanded && entry.children!.map(child => renderEntry(child, depth + 1))}
        </div>
    }
    return <section aria-label="Building browser" style={{ padding: 12, borderBottom: '1px solid #e2e8f0' }}>
        <h3 style={{ fontSize: 12, fontWeight: 700, margin: '0 0 8px' }}>Building</h3>
        <input aria-label="Search building objects" type="search" placeholder="Find rooms, walls, furniture…" value={query} onChange={e => setQuery(e.target.value)}
            style={{ width: '100%', border: '1px solid #cbd5e1', borderRadius: 6, padding: 8, fontSize: 12, marginBottom: 8 }} />
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>{entries.map(entry => renderEntry(entry, 0))}</div>
        {!entries.length && <p style={{ fontSize: 12, color: '#64748b' }}>No matching objects.</p>}
    </section>
}
