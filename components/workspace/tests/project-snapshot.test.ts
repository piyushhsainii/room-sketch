jest.mock('@/lib/supabase/server', () => ({
    createServerSupabaseClient: jest.fn(),
    getSupabaseServerClient: jest.fn(),
}))

import { GET } from '@/app/api/projects/[id]/snapshot/route'
import { createServerSupabaseClient, getSupabaseServerClient } from '@/lib/supabase/server'
import { DEFAULT_FP, DEFAULT_SCENE_CONFIG } from '@/components/workspace/lib/constants'
import { NextRequest } from 'next/server'
import sharp from 'sharp'
import { migrateToMultiFloor } from '../lib/migrateToMultiFloor'

const id = '11111111-1111-4111-8111-111111111111'
const project = {
    id, user_id: 'owner', published: false, share_enabled: true, share_token: 'active',
    floorplan_editor_state: {
        revision: null,
        floorPlanState: { ...DEFAULT_FP, rooms: [{ id: 'room', label: 'Lounge', x: 0, z: 0, width: 6, depth: 5 }] },
        sceneConfig: DEFAULT_SCENE_CONFIG,
    },
    floorplan_url: '/original-upload.png', render_url: null,
    thumbnail_url: 'https://storage.example.test/old-camera.jpg',
}
let filters: Record<string, unknown>
const read = jest.fn()
const render = (query = '') => GET(new NextRequest('https://example.test/api/projects/' + id + '/snapshot' + query),
    { params: Promise.resolve({ id }) })

beforeEach(() => {
    filters = {}
    read.mockImplementation(async () => ({
        data: Object.entries(filters).every(([key, value]) => project[key as keyof typeof project] === value) ? project : null,
    }))
    const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters[key] = value; return query },
        maybeSingle: read,
    }
    jest.mocked(getSupabaseServerClient).mockReturnValue({ from: () => query } as never)
    jest.mocked(createServerSupabaseClient).mockResolvedValue({
        auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
    } as never)
})

test('a share token renders the saved structure as a social-sized PNG without a thumbnail', async () => {
    const response = await render('?token=active')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    const png = Buffer.from(await response.arrayBuffer())
    expect(await sharp(png).metadata()).toMatchObject({ width: 1200, height: 630, hasAlpha: false })
    const { channels } = await sharp(png).stats()
    expect(channels.some(channel => channel.stdev > 5)).toBe(true)
    expect(filters).toMatchObject({ id, share_enabled: true, share_token: 'active' })
})

test.each(['?token=revoked', '?token=revoked&public=1', '?public=1'])('private geometry is hidden for %s', async query => {
    expect((await render(query)).status).toBe(404)
})

test('the owner can render a private dashboard image', async () => {
    expect((await render()).status).toBe(200)
    expect(filters.user_id).toBe('owner')
})

test('another signed-in user cannot render a private image', async () => {
    jest.mocked(createServerSupabaseClient).mockResolvedValue({
        auth: { getUser: async () => ({ data: { user: { id: 'stranger' } } }) },
    } as never)
    expect((await render()).status).toBe(404)
})

test('published images can be rendered without a session', async () => {
    project.published = true
    try { expect((await render('?public=1')).status).toBe(200) }
    finally { project.published = false }
})

test('owner and share links produce identical images even with a camera thumbnail present', async () => {
    const owned = Buffer.from(await (await render()).arrayBuffer())
    filters = {}
    jest.mocked(createServerSupabaseClient).mockClear()
    const shared = Buffer.from(await (await render('?token=active')).arrayBuffer())
    expect(shared.equals(owned)).toBe(true)
    expect(createServerSupabaseClient).not.toHaveBeenCalled()
})

test('disabled share links cannot fetch a preview, even with their correct token', async () => {
    project.share_enabled = false
    try { expect((await render('?token=active')).status).toBe(404) }
    finally { project.share_enabled = true }
})

test('upload-only previews use the original floorplan after authorization', async () => {
    read.mockResolvedValueOnce({ data: { ...project, floorplan_editor_state: null, scene_json: null } })
    const response = await render('?token=active')
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('https://example.test/original-upload.png')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
})

test('an upload fallback cannot execute an unsafe URL scheme', async () => {
    read.mockResolvedValueOnce({ data: { ...project, floorplan_editor_state: null, scene_json: null, floorplan_url: 'javascript:alert(1)' } })
    expect((await render('?token=active')).status).toBe(404)
})

test('legacy floorplans without scene settings still render a preview', async () => {
    read.mockResolvedValueOnce({ data: { ...project, floorplan_editor_state: { floorPlanState: project.floorplan_editor_state.floorPlanState } } })
    expect((await render('?token=active')).status).toBe(200)
})

test('an empty selected floor cannot hide the saved floorplan preview', async () => {
    const baseline = Buffer.from(await (await render()).arrayBuffer())
    const plan = migrateToMultiFloor(project.floorplan_editor_state.floorPlanState)
    plan.floors.unshift({ ...plan.floors[0], id: 'empty', order: -1, state: DEFAULT_FP })
    plan.activeFloorId = 'empty'
    read.mockResolvedValueOnce({ data: { ...project, floorplan_editor_state: { projectFloorPlan: plan, sceneConfig: DEFAULT_SCENE_CONFIG } } })
    const preview = await render('?token=active')
    expect(preview.status).toBe(200)
    expect(Buffer.from(await preview.arrayBuffer()).equals(baseline)).toBe(true)
})
