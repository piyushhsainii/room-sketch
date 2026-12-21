/** Plan angles turn clockwise in X/Z; Three's Y rotation turns the other way. */
export function furnitureYaw(rotation: number, offset = 0) {
    return -rotation + offset
}

/** These authored seat models face +Z; the editor's front edge is -Z. */
export const SEATING_MODEL_YAW = Math.PI

/** The visible front at zero plan rotation, after the model's authored yaw correction.
 * Backless seats and user-authored furniture have no declared direction.
 * For corner seating, this is the primary seat row (along its width).
 */
export function seatFrontAtZero(type: string): -1 | 1 | undefined {
    if (/^(sofa(?:_.*)?|single_sofa|lounge_recliner|chair|desk_chair|armchair_.+|studio_chair_.+|studio_dining_banquette|timberline_booth)$/.test(type) &&
        type !== 'sofa_daybed') return -1
    if (/^(cafe_banquette|gaming_chair|gaming_bean_bag)$/.test(type)) return 1
}

type PlanPoint = { x: number; z: number }
type SeatHeading = { type: string; rotation: number; rotationOffset?: number }

/** World-space unit direction of the visible seat front. Offsets are Three yaw. */
export function seatFront(seat: SeatHeading): PlanPoint | undefined {
    const front = seatFrontAtZero(seat.type)
    if (front === undefined) return
    const yaw = furnitureYaw(seat.rotation, seat.rotationOffset)
    return { x: front * Math.sin(yaw), z: front * Math.cos(yaw) }
}

/** Resolve an intended spatial heading into the stored clockwise plan rotation. */
export function seatRotationToward(seat: Omit<SeatHeading, 'rotation'> & PlanPoint, point: PlanPoint): number | undefined {
    const front = seatFrontAtZero(seat.type)
    const dx = point.x - seat.x, dz = point.z - seat.z
    if (front === undefined || Math.hypot(dx, dz) < .001) return
    const rotation = Math.atan2(-front * dx, front * dz) + (seat.rotationOffset ?? 0)
    return ((rotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
}
