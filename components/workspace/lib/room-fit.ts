/** Empty rectangular bounds only. All measurements are in metres. */
export function compareRoomFit(room: { width: number; depth: number }, width: number, depth: number, gap: number) {
    if (![width, depth, room.width, room.depth].every(n => Number.isFinite(n) && n > 0)
        || !Number.isFinite(gap) || gap < 0) return null
    const orientation = (w: number, d: number, rotated: boolean) => {
        const side = (room.width - w) / 2
        const end = (room.depth - d) / 2
        const margin = Math.min(side, end) - gap
        return { rotated, side, end, margin, fits: margin >= -1e-9 }
    }
    return [orientation(width, depth, false), orientation(depth, width, true)]
}
