import { z } from 'zod';

export const stairTypes = ['stairs-straight', 'stairs-l', 'stairs-u', 'stairs-spiral', 'stairs-ramp', 'elevator'] as const;
export const railingStyles = ['baluster', 'glass', 'cable', 'solid-panel', 'criss-cross'] as const;
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const material = z.string().min(1).max(100);
const side = z.object({ enabled: z.boolean(), style: z.enum(railingStyles), height: z.number().min(.3).max(2), color: color.optional(),
  postSpacing: z.number().min(.05).max(2).optional(), railingWidth: z.number().min(.01).max(.2).optional() }).strict();
export const railingSchema = side.extend({ side: z.enum(['left', 'right', 'both', 'none']), materialId: material.optional(),
  perFlight: z.array(z.object({ flightIndex: z.number().int().min(0).max(1), left: side.optional(), right: side.optional() }).strict()).max(2).optional() }).strict();
export const treadSchema = z.object({ mode: z.enum(['closed', 'floating']), depth: z.number().min(.05).max(2).optional(),
  thickness: z.number().min(.01).max(.3).optional(), gap: z.number().min(0).max(.2).optional() }).strict();
export const skirtSchema = z.object({ enabled: z.boolean(), perFlight: z.array(z.object({ flightIndex: z.number().int().min(0).max(1),
  sides: z.array(z.enum(['left', 'right', 'front', 'back'])).max(4) }).strict()).max(2), materialId: material.optional(), color: color.optional() }).strict();
export const stairOptions = {
  type: z.enum(stairTypes).optional().describe('Editor stair type. Defaults to stairs-straight on creation.'),
  steps: z.number().int().min(3).max(48).optional(), steps_1: z.number().int().min(3).max(24).optional(), steps_2: z.number().int().min(3).max(24).optional(),
  flight_width: z.number().min(.6).max(2).optional(), landing_thickness: z.number().min(.04).max(.5).optional(), show_center_wall: z.boolean().optional(),
  railing: railingSchema.optional().describe('Complete railing config. Supports side, all five styles and perFlight overrides. Nested names match editor fields.'),
  tread: treadSchema.optional(), skirt: skirtSchema.optional(),
};
