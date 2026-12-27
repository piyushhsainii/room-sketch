import { Box3, Mesh, NoColorSpace, Triangle, Vector3 } from 'three'
import { counterDimensions, defaultCounter } from '../lib/counter-profile'
import { counterSurface, counterTemplate } from '../lib/counter-geometry'
import type { PlacedFurniture } from '../lib/furniture-constants'
import { oakRoughness } from '../lib/furniture-surface'

const vanity: PlacedFurniture = {
    id: 'vanity', type: 'commode', x: 0, z: 0, rotation: 0, scale: 1,
    counterProfile: defaultCounter,
}

test('only explicitly configured cabinets with sufficient clearance get the new geometry', () => {
    expect(counterDimensions({ ...vanity, counterProfile: undefined }, 1,.6,.8)).toBeUndefined()
    expect(counterDimensions({ ...vanity, type:'bed_double' }, 1,.6,.8)).toBeUndefined()
    expect(counterDimensions(vanity,.39,.6,.8)).toBeUndefined()
    expect(counterDimensions(vanity,1,NaN,.8)).toBeUndefined()
    const dimensions = counterDimensions({ ...vanity, counterProfile:{ ...defaultCounter, thickness: 300, radius: 0 } }, .4,.3,.4)
    expect(dimensions).toMatchObject({ thickness:.048, radius:.006 })
})

test.each(['commode', 'kitchen_sink', 'kitchen_cabinet_base'] as const)('%s retains its fitted bounds and forms a watertight solid', type => {
    for (const [w,d,h,radius] of [[.4,.3,.4,6], [1,.65,.9,38], [2,1.1,1.2,160]]) {
        const spec = counterDimensions({ ...vanity, type, counterProfile: { ...defaultCounter, radius } },w,d,h)!
        for (const coarse of [true,false]) {
            const geometry = counterSurface(spec, coarse ? 4 : 12)
            const index = geometry.index!, position = geometry.attributes.position
            const edges = new Map<string, number>()
            const point = (i:number) => new Vector3().fromBufferAttribute(position, i)
            let minArea = Infinity
            for (let i=0;i<index.count;i+=3) {
                const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
                const triangle = new Triangle(point(a), point(b), point(c))
                minArea = Math.min(minArea, triangle.getArea())
                for (const [from,to] of [[a,b],[b,c],[c,a]]) {
                    const key = [Math.min(from,to),Math.max(from,to)].join(',')
                    edges.set(key, (edges.get(key) ?? 0) + Math.sign(to-from))
                }
            }
            expect(minArea).toBeGreaterThan(1e-10)
            expect([...edges.values()].every(net => net === 0)).toBe(true)
            expect(Array.from(geometry.attributes.normal.array).every(Number.isFinite)).toBe(true)
            const template = counterTemplate({...spec,arched:true},coarse)
            const bounds = new Box3().setFromObject(template.model)
            bounds.getSize(new Vector3()).toArray().forEach((value,i)=>expect(value).toBeCloseTo([w,h,d][i],4))
            expect(bounds.min.y).toBeCloseTo(0,5)
            expect(template.model.children.filter(child=>child instanceof Mesh).length).toBeLessThanOrEqual(6)
            geometry.dispose()
        }
    }
})

test('duplicates reuse their buffers until the last release', async () => {
    const spec = counterDimensions(vanity,1,.6,.8)!
    const templates = Array.from({length:100},()=>counterTemplate(spec,false))
    const leases = templates.map(template => template.retain())
    expect(new Set(templates.map(template => template.model)).size).toBe(1)
    const dispose = jest.spyOn((templates[0].model.children[0] as Mesh).geometry,'dispose')
    const last = leases.pop()!
    leases.forEach(release=>release())
    await Promise.resolve()
    expect(dispose).not.toHaveBeenCalled()
    last()
    await Promise.resolve()
    expect(dispose).toHaveBeenCalledTimes(1)
})

test('oak variation is linear and shared', () => {
    const map = oakRoughness()
    expect(map).toBe(oakRoughness())
    expect(map.colorSpace).toBe(NoColorSpace)
    const channel = Array.from(map.image.data!).filter((_,i)=>i%4===1)
    expect(Math.min(...channel)).toBeLessThan(122)
    expect(Math.max(...channel)).toBeGreaterThan(122)
})
