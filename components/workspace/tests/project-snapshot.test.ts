jest.mock('@/lib/supabase/server', () => ({
    createServerSupabaseClient: jest.fn(),
    getSupabaseServerClient: jest.fn(),
}))

import { GET } from '@/app/api/projects/[id]/snapshot/route'
import { createServerSupabaseClient, getSupabaseServerClient } from '@/lib/supabase/server'
import { DEFAULT_FP, DEFAULT_SCENE_CONFIG } from '@/components/workspace/lib/constants'
import { NextRequest } from 'next/server'
import sharp from 'sharp'

const id = '11111111-1111-4111-8111-111111111111'
const project = {
    id, user_id: 'owner', published: false, share_enabled: true, share_token: 'active',
    floorplan_editor_state: {
        revision: null,
        floorPlanState: { ...DEFAULT_FP, rooms: [{ id: 'room', label: 'Lounge', x: 0, z: 0, width: 6, depth: 5 }] },
        sceneConfig: DEFAULT_SCENE_CONFIG,
    },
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

test.each(['?token=revoked', '?public=1'])('private geometry is hidden for %s', async query => {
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
