import { readFileSync } from 'node:fs'
import path from 'node:path'
import { emptyDocument } from '../document'
import { parseWorkspaceBuild, stageWorkspaceBuild } from '../workspace-build'

const fixture = () => parseWorkspaceBuild(readFileSync(path.join(__dirname, '../../examples/verification-campus.build.json'), 'utf8'))
const stage = (build = fixture()) => stageWorkspaceBuild({ name: 'Verification Campus', document: emptyDocument() }, build, true)

test('complete campus passes all floors, source-side shared cuts, requirements and routes', () => {
    const result = stage()
    expect(result.ready).toBe(true)
    expect(result.review.findings).toEqual([])
    expect(result.review.circulation.routes).toHaveLength(25)
    expect(result.review.circulation.routes.every(r => r.connected)).toBe(true)
    expect(result.routes).toHaveLength(6)
    expect(result.routes.every(r => r.connected)).toBe(true)
    expect(result.requirements).toHaveLength(14)
    expect(result.requirements.every(r => r.status === 'placed')).toBe(true)
    expect(result.readiness).toMatchObject({ geometry_valid: true, circulation_verified: true, native_visual_review: 'not_reviewed' })
    // Later explicit terraces suppress frontage completion; no early-batch invented surfaces survive.
    expect(result.document.projectFloorPlan.floors.map(f => f.state.outdoorObjects.length)).toEqual([5, 5, 5])
    expect(result.document.projectFloorPlan.roof.sections).toHaveLength(4)
})

test('removing the only mixed-wall studio passage blocks the campus', () => {
    const build = fixture()
    build.batches = build.batches.map(batch => batch.filter(op => !('ref' in op && op.ref === 'g-studio-link')))
    const result = stage(build)
    expect(result.ready).toBe(false)
    expect(result.requirements.find(r => 'id' in r && r.id === 'g-spine-to-g-studio')?.status).not.toBe('placed')
    expect(result.routes.find(r => r.label === 'Entry to quiet studio')?.connected).toBe(false)
})

test('a wall inserted across entry circulation is caught despite nearby door symbols', () => {
    const build = fixture()
    build.batches.push([{ op: 'add_wall', floor_id: 'ground', ref: 'bad-partition',
        start: { x: 7, z: 13 }, end: { x: 11, z: 13 }, wall_thickness: .18 }])
    const result = stage(build)
    expect(result.ready).toBe(false)
    expect(result.routes.find(r => r.label === 'Entry to quiet studio')?.connected).toBe(false)
})

test('a reversed stair fails the required uphill direction', () => {
    const build = fixture()
    for (const op of build.batches.flat()) if (op.op === 'add_stair' && op.ref === 'main-u-stair') op.rotation = 180
    const result = stage(build)
    expect(result.ready).toBe(false)
    expect(result.requirements.find(r => 'id' in r && r.id === 'u-heading')?.status).not.toBe('placed')
})

test('missing workstation is rejected even when circulation remains clear', () => {
    const build = fixture()
    build.batches = build.batches.map(batch => batch.filter(op => !('ref' in op && op.ref === 'f-team-desk-0')))
    const result = stage(build)
    expect(result.ready).toBe(false)
    expect(result.requirements.filter(r => r.item === 'desk' && r.status !== 'placed')).toHaveLength(1)
})
