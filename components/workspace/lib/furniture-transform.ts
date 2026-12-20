/** Plan angles turn clockwise in X/Z; Three's Y rotation turns the other way. */
export function furnitureYaw(rotation: number, offset = 0) {
    return -rotation + offset
}

/** These authored seat models face +Z; the editor's front edge is -Z. */
export const SEATING_MODEL_YAW = Math.PI

/** Local seat front after model corrections. The procedural gaming seats face +Z. */
export const seatFront = (id: string) => id === 'gaming_chair' || id === 'gaming_bean_bag' ? 1 : -1
