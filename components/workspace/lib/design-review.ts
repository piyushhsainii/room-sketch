import type { FloorPlanState } from './constants'
import { defaults, inspectGeometry, type Finding, type Targets, type Point } from './design-geometry'
import { circulation, type Query } from './design-routes'
import { containsPoint } from './space-topology'
import type { PlacedStairs } from './stairs-constants'

export type ReviewRequest = Query & { floorId: string; targets?: Partial<Targets>; incoming?: PlacedStairs[] }
export type Move = Point & { id: string; distance: number }
export function moveItem(fp: FloorPlanState, move: Move) {
    return { ...fp, furniture: fp.furniture.map(f => f.id === move.id ? { ...f, x: move.x, z: move.z } : f) }
}

export function reviewFloor(original: FloorPlanState, request: ReviewRequest) {
    const fp = request.incoming?.length ? { ...original, stairs: [...original.stairs,
        ...request.incoming.filter(s => !original.stairs.some(t => t.id === s.id))] } : original
    const targets = { ...defaults, ...request.targets }
    if (!Number.isFinite(request.width) || request.width < .4 || request.width > 2 ||
        Object.values(targets).some(v => !Number.isFinite(v) || v < .1 || v > 3)) throw Error('Invalid clearance target.')
    if (fp.furniture.length + fp.stairs.length > 600 || fp.rooms.length > 100 || fp.lineNodes.length > 1000 ||
        fp.openings.length > 500 || fp.closedShapes.length > 100) throw Error('Floor too large for interactive review.')
    // Bound the worst case before building large lists of overlapping pairs.
    const count = fp.furniture.length + fp.stairs.length
    if (count * (count + fp.openings.length) > 160000 ||
        fp.closedShapes.reduce((n, s) => n + s.nodeIds.length, 0) > 10000 ||
        fp.lineSegments.reduce((n, s) => n + s.nodeIds.length, 0) > 4000) throw Error('Too many objects for one floor review.')
    const geometry = inspectGeometry(fp, targets, request.width)
    const navigation = circulation(fp, geometry, request, request.floorId)
    return { ...geometry, ...navigation }
}
export type Review = ReturnType<typeof reviewFloor>
export type Overlay = { obstacles: Review['obstacles']; zones: Review['zones']; issues: Finding[]; path: Point[] }
export const issueKey = (issue: Finding) => JSON.stringify([issue.rule, ...[...issue.ids].sort()])

/** Try nearby translations, keeping the original immutable. Never move a
 * supported object or a host with dependent furniture or lights. */
export function proposeMove(fp: FloorPlanState, request: ReviewRequest, before: Review, index: number) {
    const issue = before.issues[index]
    if (!issue || !before.field || before.field.values.length > 20000 || before.obstacles.length > 100 || before.walls.length > 160) return
    const baseline = new Map(before.issues.map(i => [issueKey(i), i.available ?? 0]))
    const candidates = fp.furniture.filter(f => issue.ids.includes(f.id) && !f.indoorAnchor &&
        !('locked' in f && f.locked) && ![...fp.furniture, ...fp.lights].some(other => other.indoorAnchor?.targetId === f.id))
    let reviewed = 0
    for (const distance of [.1, .2, .3, .45, .6, .8, 1, 1.2]) for (const item of candidates) {
        const room = before.spaces.find(s => containsPoint(item, s.polygon))
        if (!room) continue
        for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const move = { id: item.id, x: item.x + dx*distance, z: item.z + dz*distance, distance }
            if (!containsPoint(move, room.polygon)) continue
            const proposed = moveItem(fp, move)
            const issues = inspectGeometry(proposed, { ...defaults, ...request.targets }, request.width).issues
            if (issues.some(i => issueKey(i) === issueKey(issue) || !baseline.has(issueKey(i)))) continue
            if (++reviewed > 4) return
            const after = reviewFloor(proposed, request)
            if (after.issues.length >= before.issues.length || after.issues.some(i => issueKey(i) === issueKey(issue) || !baseline.has(issueKey(i)))) continue
            if (after.issues.some(i => (i.available ?? 0) < (baseline.get(issueKey(i)) ?? 0) - .001)) continue
            if (before.routes.some((route,i) => route.width > (after.routes[i]?.width ?? 0) + .001)) continue
            return { move, after }
        }
    }
}
