import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHeroApartment } from '../../dashboard/residentialTemplates'
import apartment from '../../landing/apartment.json'
import { reviewArchitecture } from '../lib/architecture-review'
import { FURNITURE_MODELS } from '../mesh/furniture-model-registry'

test('the hero apartment has accessible rooms and valid doors', () => {
    const { plan } = createHeroApartment()
    expect(reviewArchitecture(plan)).toEqual([])
    const { rooms, openings } = plan.floors[0].state
    expect(rooms.reduce((area, room) => area + room.width * room.depth, 0))
        .toBeCloseTo(apartment.width * apartment.depth)
    expect(openings.filter(item => item.type === 'door')).toHaveLength(3)
})

test('the draft places each Blender asset from the hero and draws rugs first', () => {
    const { furniture } = createHeroApartment().plan.floors[0].state
    expect(new Set(furniture.map(item => item.id)).size).toBe(furniture.length)
    const models = furniture.filter(item => FURNITURE_MODELS[item.type]?.trueScale)
    expect(models.map(({ type, x, z }) => [type, x, z])).toEqual(apartment.assets.map(item => item.slice(0, 3)))
    for (const { type } of models) {
        const model = FURNITURE_MODELS[type]!
        expect(existsSync(join(process.cwd(), 'public', model.url))).toBe(true)
    }
    expect(furniture.findLastIndex(item => item.type === 'gaming_rug_rect'))
        .toBeLessThan(furniture.indexOf(models[0]))
})
