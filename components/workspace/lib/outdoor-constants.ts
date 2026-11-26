export const OUTDOOR_OBJECT_TYPES = ['crosswalk', 'dustbin', 'bench', 'mailbox', 'sidewalk', 'patio_umbrella', 'terrace', 'landscape_tile', 'patio_set', 'planter', 'outdoor_string_lights', 'bollard', 'outdoor_railing', 'awning', 'sandwich_board'] as const;
export type OutdoorObjectType = typeof OUTDOOR_OBJECT_TYPES[number];

export type OutdoorAnchor =
  | { kind: 'object' | 'terrace' | 'opening'; targetId: string; offsetX?: number; offsetZ?: number }
  | { kind: 'facade'; targetId: string; side: 'north' | 'south' | 'east' | 'west'; position: number };

export type PlacedOutdoorObject = {
  id: string;
  type: OutdoorObjectType;
  x: number;
  z: number;
  rotation: number;
  scale: number;
  materialId?: string;
  width?: number;
  depth?: number;
  color?: string;
  tilt?: number;
  anchor?: OutdoorAnchor;
};

export const OUTDOOR_OBJECT_FOOTPRINTS: Record<
  OutdoorObjectType,
  { w: number; d: number }
> = {
  crosswalk: { w: 2.0, d: 3.0 },
  dustbin: { w: 0.5, d: 0.5 },
  bench: { w: 1.6, d: 0.5 },
  mailbox: { w: 0.35, d: 0.35 },
  sidewalk: { w: 6, d: 2 },
  patio_umbrella: { w: 2.6, d: 2.6 },
  terrace: { w: 5, d: 3 }, landscape_tile: { w: 2, d: 2 },
  patio_set: { w: 2.2, d: 1.8 }, planter: { w: 0.65, d: 0.65 },
  outdoor_string_lights: { w: 4, d: 0.4 }, bollard: { w: 0.2, d: 0.2 },
  outdoor_railing: { w: 2, d: 0.15 }, awning: { w: 2.4, d: 1.3 },
  sandwich_board: { w: 0.54, d: 0.45 },
};

export function outdoorFootprint(object: PlacedOutdoorObject) {
  const base = Object.hasOwn(OUTDOOR_OBJECT_FOOTPRINTS, object.type) ? OUTDOOR_OBJECT_FOOTPRINTS[object.type] : { w: 0.5, d: 0.5 };
  return { w: object.width ?? base.w, d: object.depth ?? base.d };
}

export function outdoorBounds(object: PlacedOutdoorObject) {
  const { w, d } = outdoorFootprint(object);
  const c = Math.abs(Math.cos(object.rotation)), s = Math.abs(Math.sin(object.rotation));
  const halfScale = (object.scale ?? 1) / 2;
  const hw = (c * w + s * d) * halfScale, hd = (s * w + c * d) * halfScale;
  return { minX: object.x - hw, maxX: object.x + hw, minZ: object.z - hd, maxZ: object.z + hd };
}

export const OUTDOOR_OBJECT_LABELS: Record<OutdoorObjectType, string> = {
  crosswalk: "Crosswalk",
  dustbin: "Dustbin",
  bench: "Bench",
  mailbox: "Mailbox",
  sidewalk: 'Sidewalk',
  patio_umbrella: 'Patio Umbrella',
  terrace: 'Terrace / Deck', landscape_tile: 'Landscaping Tile', patio_set: 'Patio Table & Chairs',
  planter: 'Outdoor Planter', outdoor_string_lights: 'Outdoor String Lights', bollard: 'Bollard',
  outdoor_railing: 'Outdoor Railing', awning: 'Wall Awning', sandwich_board: 'Sandwich Board',
};

// Which outdoor types render as a flat ground decal (no volume, no
// bounding-box selection outline) vs. a normal freestanding object.
export const OUTDOOR_FLAT_TYPES: Set<OutdoorObjectType> = new Set([
  "crosswalk",
  'sidewalk', 'terrace', 'landscape_tile',
]);
