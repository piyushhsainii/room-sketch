/** Plan angles turn clockwise in X/Z; Three's Y rotation turns the other way. */
export function furnitureYaw(rotation: number, offset = 0) {
    return -rotation + offset
}

/** These authored seat models face +Z; the editor's front edge is -Z. */
export const SEATING_MODEL_YAW = Math.PI
