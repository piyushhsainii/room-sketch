import { getPreviewUrl } from './mesh/furniture-model-registry'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Copy, Trash2 } from 'lucide-react'
import { FurnitureFlyoutContent } from './FurnitureFlyoutContent'
import { FURNITURE_CATALOG } from './lib/constants'
import type { PlacedFurniture } from './lib/furniture-constants'
import { getMaterialsFor } from './texture/universalMaterials'

export type FurnitureTab = 'catalog' | 'finish' | 'translate' | 'rotate' | 'scale'
export const FurnitureTabContext = createContext<FurnitureTab>('catalog')
const materials = getMaterialsFor('furniture')
const categories = Array.from(new Set(materials.map(m => m.category)))

type Props = {
    item: PlacedFurniture
    patch: (changes: Partial<PlacedFurniture>) => void
    replace: (next: PlacedFurniture) => void
    duplicate?: () => void
    remove: () => void
    custom: ReactNode
    curtains: ReactNode
    styleOptions: ReactNode
    move: ReactNode
    resize: ReactNode
    rotate: ReactNode
}

export function FurnitureInspector({ item, patch, replace, duplicate, remove, custom, curtains, styleOptions, move, resize, rotate }: Props) {
    const tab = useContext(FurnitureTabContext)
    const current = FURNITURE_CATALOG.find(entry => entry.type === item.type)
    function pick(value: string) {
        const type = FURNITURE_CATALOG.find(entry => entry.type === value)?.type as PlacedFurniture['type'] | undefined
        if (!type || type === item.type) return
        const { id, x, z, rotation, scale, heightOffset, indoorAnchor, rotationOffset } = item
        replace({ id, type, x, z, rotation, scale, heightOffset, indoorAnchor, rotationOffset })
    }
    return <div className="flex min-h-0 flex-col gap-3 p-4 text-[13px]">
        <div className="flex shrink-0 items-center gap-2 border-b border-(--asset-line) pb-3">
            <img alt="" className="size-12 rounded bg-(--asset-well) object-contain" src={getPreviewUrl(item.type) ?? '/previews/studio/Furniture-' + item.type + '.webp'} />
            <strong className="flex-1 truncate" aria-live="polite">{item.modelLabel || current?.label || item.type}</strong>
            {duplicate && <button aria-label="Duplicate furniture" className="cursor-pointer rounded p-2 hover:bg-neutral-100" onClick={duplicate}><Copy size={16}/></button>}
            <button aria-label="Delete furniture" className="cursor-pointer rounded p-2 hover:bg-red-50 hover:text-red-700" onClick={remove}><Trash2 size={16}/></button>
        </div>
        {tab === 'catalog' ? <>
            {curtains}
            <FurnitureFlyoutContent selected={item.type} onPick={pick} />
        </> : <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain">
            {tab === 'finish' && <>{styleOptions}<Finish item={item} patch={patch} />{custom}</>}
            {tab === 'translate' && move}
            {tab === 'rotate' && rotate}
            {tab === 'scale' && resize}
        </div>}
    </div>
}

export function TextureSize({ item, patch }: Pick<Props, 'item' | 'patch'>) {
    const selected = materials.find(m => m.id === item.materialId)
    if (!selected?.textureUrl && !selected?.normalMapUrl) return null
    return <label className="flex items-center justify-between gap-2 text-xs">
        Texture size
        <select className="rounded border border-(--asset-line) p-2" value={item.textureSize ?? 1}
            onChange={e => patch({ textureSize: Number(e.target.value) })}>
            {[.25, .5, .75, 1, 1.25, 1.5, 2, 3, 4].map(size =>
                <option key={size} value={size}>{size * 100}%{size === 1 ? ' (default)' : ''}</option>)}
        </select>
    </label>
}

function Finish({ item, patch }: Pick<Props, 'item' | 'patch'>) {
    const [category, setCategory] = useState('')
    const active = materials.find(m => m.id === item.materialId)
    const color = item.materialTint ?? active?.swatch ?? '#ffffff'
    function apply(materialId?: string, materialTint?: string) {
        patch({ materialId, materialTint, textureSize: materialId ? item.textureSize : undefined, partMaterials: undefined })
    }
    return <>
        <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 font-medium">Color
                <input type="color" className="h-8 w-10 cursor-pointer" value={color}
                    onChange={e => apply(active?.id ?? 'paint', e.target.value)} />
                <span className="font-mono text-xs uppercase">{item.materialTint ?? ''}</span>
            </label>
            <button className="cursor-pointer underline" onClick={() => apply()}>Reset finish</button>
        </div>
        <div className="flex items-center justify-between">
            <strong>Material</strong>
            <select aria-label="Material category" className="rounded border border-(--asset-line) p-2 capitalize"
                value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">All materials</option>
                {categories.map(name => <option key={name} value={name}>{name.replaceAll('-', ' ')}</option>)}
            </select>
        </div>
        <TextureSize item={item} patch={patch} />
        <div className="grid grid-cols-3 gap-2 p-1">
            {materials.filter(m => !category || m.category === category).map(m =>
                <button key={m.id} aria-pressed={active?.id === m.id} onClick={() => apply(m.id)}
                    className="cursor-pointer rounded p-1 text-left text-xs hover:bg-(--asset-well) aria-pressed:ring-2">
                    <span className="mb-1 block aspect-square rounded bg-cover" style={{backgroundColor:m.swatch, backgroundImage:m.thumbnail ? 'url(' + m.thumbnail + ')' : undefined}} />
                    {m.label}
                </button>)}
        </div>
    </>
}
