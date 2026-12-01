import { z } from 'zod'

export const ROOF_TYPES = ['none', 'flat', 'gable', 'hip', 'shed'] as const
const finish = {
    type: z.enum(ROOF_TYPES),
    pitch: z.number().finite().min(5).max(65).optional().describe('Slope in degrees, ignored for flat roofs.'),
    ridgeAxis: z.enum(['x', 'z']).optional().describe('Ridge direction; shed rises across the perpendicular axis.'),
    overhang: z.number().finite().min(0).max(2).optional(),
    thickness: z.number().finite().min(.04).max(.5).optional(),
    parapet: z.number().finite().min(0).max(2).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    material: z.string().min(1).max(100).optional(),
}
export const roofSectionSchema = z.object({
    ...finish, id: z.string().min(1).max(100), floorId: z.string().min(1).max(100),
    x: z.number().finite().min(-1000).max(1000), z: z.number().finite().min(-1000).max(1000),
    width: z.number().finite().min(.2).max(100), depth: z.number().finite().min(.2).max(100),
    heightOffset: z.number().finite().min(0).max(10).optional(),
}).strict()
export const roofConfigSchema = z.object({ ...finish, visible: z.boolean(),
    floorVisibility: z.record(z.string().min(1).max(100), z.boolean()).optional().describe('Optional roof visibility by saved floor ID. Omitted floors are visible; global visible is the master switch.'),
    sections: z.array(roofSectionSchema).max(32).optional(),
}).strict().superRefine((roof, ctx) => {
    const ids = new Set<string>()
    if (Object.keys(roof.floorVisibility ?? {}).length > 20) ctx.addIssue({ code: 'custom', path: ['floorVisibility'], message: 'Maximum 20 floor visibility entries.' })
    roof.sections?.forEach((section, index) => {
        if (ids.has(section.id)) ctx.addIssue({ code: 'custom', path: ['sections', index, 'id'], message: 'Roof section IDs must be unique.' })
        ids.add(section.id)
    })
})
