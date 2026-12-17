'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { getPreviewUrl, FURNITURE_CATALOG } from './mesh/furniture-model-registry'
import { FURNITURE_CATALOG as completeCatalog } from './lib/constants'
import { CATEGORY_LABELS } from './lib/furniture-constants'
import { isCurtain } from './lib/curtain-placement'
import { furnitureAliases } from './lib/compact-homes'
import studio from './lib/studio.json'
import sofas from './lib/sofas.json'
import library from '../assets/AssetLibrary.module.css'
import styles from './FurniturePicker.module.css'

function category(item: typeof FURNITURE_CATALOG[number]) {
    if (isCurtain(item.type)) return 'Curtains'
    const group = studio[item.type as keyof typeof studio]?.group
    if (group) return group.replaceAll('-', ' ').replace(/\b\w/g, c => c.toUpperCase())
    if (Object.hasOwn(sofas, item.type)) return item.type.startsWith('armchair_') ? 'Armchairs' : 'Sofas'
    return CATEGORY_LABELS[item.category]
}

export function FurnitureFlyoutContent({ selected, onPick, anchor }: {
    selected: string
    onPick: (type: string) => void
    anchor?: DOMRect
}) {
    const [query, setQuery] = useState('')
    const [filter, setFilter] = useState('')
    const [closed, setClosed] = useState(new Set<string>())
    const [expanded, setExpanded] = useState<{ scope: string; name: string | null }>()
    const list = useRef<HTMLDivElement>(null)
    const groups = useMemo(() => {
        const result = new Map<string, typeof FURNITURE_CATALOG>()
        for (const item of (anchor ? FURNITURE_CATALOG : completeCatalog)) {
            const name = category(item)
            if (!result.has(name)) result.set(name, [])
            result.get(name)!.push(item)
        }
        const curtains = result.get('Curtains')
        result.delete('Curtains')
        return curtains ? [['Curtains', curtains] as const, ...result] : [...result]
    }, [anchor])
    const term = query.trim().toLowerCase()
    const visible = groups.flatMap(([name, items]) => {
        if (filter && name !== filter) return []
        const matches = items.filter(item => [
            name, item.label, CATEGORY_LABELS[item.category], item.type, ...furnitureAliases(item.type),
            isCurtain(item.type) ? 'drapes window treatment' : '',
        ].join(' ').toLowerCase().includes(term))
        return matches.length ? [{ name, matches }] : []
    })
    const scope = JSON.stringify([selected, filter, term])
    const selectedGroup = visible.find(group => group.matches.some(item => item.type === selected))
    const active = expanded?.scope === scope ? expanded.name : selectedGroup?.name ?? visible[0]?.name
    useLayoutEffect(() => {
        if (anchor || !list.current) return
        const container = list.current
        const target = container.querySelector('[aria-pressed="true"]') ?? container.querySelector('[aria-expanded="true"]')
        if (!target) return
        const offset = target.getBoundingClientRect().top - container.getBoundingClientRect().top
        container.scrollTop += offset - (selectedGroup?.name === active ? 56 : 0)
    }, [anchor, scope, active, selectedGroup?.name])

    return <aside aria-label="Furniture picker" className={styles.picker}
        style={anchor ? { left: `clamp(8px, ${anchor.right + 10}px, 100vw - 348px)`, top: `clamp(8px, ${anchor.top}px, 100dvh - min(600px, 90dvh) - 8px)` } : {position:"static", width:"100%", maxHeight:"none", minHeight:0, border:0, boxShadow:"none", padding:0}}
        onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation() }}>
        <header>
            <strong>{anchor ? "Furniture" : "Replace with"}</strong>
            <select aria-label="Furniture category" value={filter} onChange={e => setFilter(e.target.value)}>
                <option value="">All categories</option>
                {groups.map(([name]) => <option key={name}>{name}</option>)}
            </select>
        </header>
        <label className={styles.search}><Search size={16} aria-hidden />
            <input type="search" placeholder="Search furniture…" aria-label="Search furniture" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div ref={list} className={styles.list} key={filter + ':' + term}>
            {!visible.length && <p role="status">No matching furniture.</p>}
            {visible.map(({name, matches}) => {
                const key = filter + ':' + term + ':' + name
                const open = anchor ? !closed.has(key) : active === name
                return <section key={name}>
                    <button className={styles.heading} aria-expanded={open} onClick={() => anchor ? setClosed(previous => {
                        const next = new Set(previous)
                        if (open) next.add(key)
                        else next.delete(key)
                        return next
                    }) : setExpanded({ scope, name: open ? null : name })}>{name} <small>{matches.length}</small><ChevronDown size={15} aria-hidden /></button>
                    {anchor && open && name === 'Curtains' && <p>Choose a curtain, then click a window or open passage in the floor plan.</p>}
                    {open && <div className={styles.grid}>{matches.map(item =>
                        <button key={item.type} className={library.asset} aria-pressed={item.type === selected} onClick={() => onPick(item.type)}>
                            <span className={library.assetVisual}>
                                <span className={library.preview}>
                                    <img className={library.object} alt="" loading="lazy" decoding="async" src={getPreviewUrl(item.type) ?? `/previews/studio/Furniture-${item.type}.webp`} />
                                </span>
                                {item.type === selected && <span className={library.selectedCheck}><Check size={13} aria-hidden /></span>}
                            </span>
                            <span className={library.assetName}>{item.label}</span>
                        </button>
                    )}</div>}
                </section>
            })}
        </div>
    </aside>
}
