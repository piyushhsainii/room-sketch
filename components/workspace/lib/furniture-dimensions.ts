import type { PlacedFurniture } from './furniture-constants'
import { CUSTOM_ASSETS, FURNITURE_SIZE_MULTIPLIER, isCustomAsset, modelBounds } from './custom-furniture'
import { FURNITURE_MODELS, type FurnitureModelDef } from '../mesh/furniture-model-registry'
import { REFERENCE_FURNITURE_HEIGHTS } from './reference-furniture-info'

/** Height used by renderers and surface hosts. Explicit height is an absolute
 * target before uniform scaling; heightScale replaces uniform vertical scale. */
export function resolvedFurnitureHeight(item: PlacedFurniture, measuredHeight?: number, model?: FurnitureModelDef) {
    if (item.targetHeight !== undefined) return item.targetHeight * (item.scale ?? 1)
    if (isCustomAsset(item.type)) {
        const height = item.type === 'custom_model' && item.modelParts?.length
            ? modelBounds(item.modelParts).size[1] : CUSTOM_ASSETS[item.type].size[1]
        return height * (item.scale ?? 1)
    }
    const def = model ?? FURNITURE_MODELS[item.type]
    const referenceHeight = !model && !item.forceProcedural && item.variant !== 'classical'
        ? REFERENCE_FURNITURE_HEIGHTS[item.type] : undefined
    const base = def?.defaultTargetHeight ?? referenceHeight ??
        (measuredHeight ?? def?.nativeSize[1] ?? .75) * FURNITURE_SIZE_MULTIPLIER
    return base * (item.heightScale ?? item.scale ?? 1)
}
