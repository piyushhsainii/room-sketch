import { zones, pointInPolygon, roomLights } from './scene-inspection';
import { positionedFurniture } from '@/components/workspace/lib/indoor-anchors';
import { z } from 'zod';
import { MATERIAL_REGISTRY } from '@/components/workspace/lib/constants';
import { catalogIdentityIndex, catalogSearchEnabled, normalizeCatalog } from './catalog-search';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import { LIGHT_FIXTURE_DEFAULTS } from '@/components/workspace/lights-constant';
import { architecturalFields, inspectArchitectureRequirement } from './architectural-requirements';
import { buildRoofFaces, resolveRoofSections } from '@/components/workspace/lib/roof-geometry';

export const requirementStatus = z.enum(['placed', 'approximated', 'needs_custom', 'unsupported']);
const MAX_REQUIREMENTS = 100;
export const requestedRequirementsSchema = z.array(z.object({
  item: z.string().trim().min(1).max(240),
  room_id: z.string().min(1).optional(), floor_id: z.string().min(1).optional(),
  quantity: z.number().int().min(1).max(2000).optional(), excluded: z.boolean().optional(),
  ...architecturalFields,
}).strict()).max(MAX_REQUIREMENTS);

export type Requirement = {
  item: string;
  status: z.infer<typeof requirementStatus>;
  detail: string;
  evidence?: string[];
  catalog_ids?: string[];
};

const gamingRequirements = [
  { key: 'rgb', pattern: /\b(?:rgb\s+(?:led\s+)?(?:lights?|lighting|strips?)|color[- ]changing\s+(?:lights?|lighting))\b/i },
  { key: 'system', pattern: /\b(?:gaming\s+(?:system|setup|pc|computer|console|rig)|battle[- ]?station)\b/i },
  { key: 'rug', pattern: /\b(?:(?:leather|fabric|carpet|round|rectangular|area)\s+)*rugs?\b/i },
  { key: 'tile', pattern: /\b(?:(?:white|textured|textures|ceramic|porcelain|floor)\s+)*tiles?\b/i },
] as const;

export function decomposeRequest(text?: string, requested: readonly { item: string }[] = [], identities?: ReturnType<typeof catalogIdentityIndex>) {
  const items = new Map<string, string>();
  const clean = (value: string) => value.trim().replace(/^(?:and\s+)?(?:an?\s+|the\s+)?/i, '').replace(/[.!?]+$/, '').trim();
  const add = (value: string) => {
    const item = clean(value);
    if (item) items.set(identities ? normalizeCatalog(item) : item.toLowerCase(), item);
  };
  for (const clause of text?.split(/[,;\n]+/) ?? []) {
    const stripped = clause.trim().replace(/^(?:(?:please\s+)?(?:i\s+(?:want|need)(?:\s+to\s+have)?|add|include|build|place|give me|use)\s+)/i, '');
    const parts = stripped.split(/\s+and\s+(?=(?:an?\s+|the\s+)?[\p{L}])/iu);
    for (let start = 0; start < parts.length; start++) {
      const next = `${parts[start]} and ${parts[start + 1] ?? ''}`;
      if (identities?.has(normalizeCatalog(clean(next)))) { add(next); start++; }
      else add(parts[start]);
    }
  }
  requested.forEach(({ item }) => add(item));
  if (identities && items.size > MAX_REQUIREMENTS)
    throw new McpToolError('requirement_limit', `Use at most ${MAX_REQUIREMENTS} distinct requirements per batch.`);
  return [...items.values()];
}

function inspectUnscopedRequirements(document: DesignDocument, text?: string, requested?: readonly { item: string }[]): Requirement[] {
  if (!text?.trim() && !requested?.length) return [];
  const floors = document.projectFloorPlan.floors;
  const furniture = floors.flatMap(({ state }) => state.furniture);
  const enhanced = catalogSearchEnabled();
  const identities = enhanced ? catalogIdentityIndex(true) : undefined;
  const rooms = floors.flatMap(({ state }) => zones(state).map(zone => ({
    id: zone.id, label: zone.name, wallMaterial: zone.rect?.wallMaterial ?? zone.wallMaterial,
    exteriorWallMaterial: zone.rect?.exteriorWallMaterial ?? state.closedShapes.find(shape => shape.id === zone.id)?.exteriorWallMaterial,
    floorMaterial: zone.floorMaterial,
  })));
  const gamingRooms = new Set(rooms.filter(room => /gam(e|ing)|battle.?station/i.test(room.label)).map(room => room.id));
  const roomConfigs = new Map(document.sceneConfig.rooms.map(room => [room.roomId, room]));
  const finishes = enhanced ? rooms.map(room => ({ roomId: room.id, floorMaterial: roomConfigs.get(room.id)?.floorMaterial ?? room.floorMaterial ??
    document.sceneConfig.globalFloorMaterial })) : document.sceneConfig.rooms;
  const lights = floors.flatMap(({ state }) => state.lights);
  const evidence = new Map<string, Set<string>>();
  const record = (kind: string, asset: string | undefined, entityId: string) => {
    if (!asset) return;
    const key = `${kind}:${asset}`;
    const found = evidence.get(key) ?? new Set<string>();
    found.add(entityId);
    evidence.set(key, found);
  };
  if (enhanced) {
    furniture.forEach(piece => {
      record('furniture', piece.type, piece.id);
      record('materials', piece.materialId, piece.id);
    });
    lights.filter(light => light.intensity > 0 && light.mode !== 'music_reactive').forEach(light => record('lights', light.type, light.id));
    floors.forEach(({ state }) => {
      state.openings.forEach(opening => record('openings', opening.variant, opening.id));
      state.outdoorObjects.forEach(object => record('outdoor', object.type, object.id));
      state.stairs.forEach(stair => { if (stair?.id) record('materials', stair.materialId, stair.id); });
      state.lineSegments.forEach(wall => {
        const config = roomConfigs.get(wall.id);
        record('materials', config?.wallMaterial, wall.id);
        record('materials', config?.exteriorWallMaterial, wall.id);
      });
    });
    rooms.forEach(room => {
      const config = roomConfigs.get(room.id);
      const defaultWall = room.wallMaterial ?? config?.wallMaterial ?? document.sceneConfig.globalWallMaterial;
      record('materials', defaultWall, room.id);
      record('materials', config?.exteriorWallMaterial ?? room.exteriorWallMaterial, room.id);
      Object.values(config?.wallOverrides ?? {}).forEach(override => record('materials', override?.material, room.id));
    });
    finishes.forEach(room => record('materials', room.floorMaterial, room.roomId));
  }

  return decomposeRequest(text, requested, identities).map(item => {
    const match = gamingRequirements.find(({ pattern }) => pattern.test(item));
    const exact = (evidence: string[], detail: string): Requirement => ({ item, status: 'placed', evidence, detail });
    const approximate = (evidence: string[], detail: string): Requirement => ({ item, status: 'approximated', evidence, detail });
    const custom = (detail: string): Requirement => ({ item, status: 'needs_custom', detail });
    const missing = (catalog_ids: string[], detail: string): Requirement => ({ item, status: 'unsupported', detail, catalog_ids });
    if (/^(?:two|2)[ -]stor(?:e|ey|y).*(?:house|home|building)$/i.test(item)) {
      return floors.length === 2 ? exact(floors.map(f => f.id), 'Two saved storeys are present.') : missing([], 'Exactly two storeys are required.');
    }
    if (/^(?:cream|beige) exterior walls$/i.test(item)) {
      const finished = rooms.filter(room => String(roomConfigs.get(room.id)?.exteriorWallMaterial ?? room.exteriorWallMaterial) === 'solid-beige');
      return rooms.length && finished.length === rooms.length ? exact(finished.map(room => room.id), 'Cream/beige exterior finish is applied to all rooms.') : missing(['solid-beige'], 'Apply the beige exterior finish to all rooms.');
    }
    if (/^wooden entrance door$/i.test(item)) {
      const doors = floors.flatMap(f => f.state.openings).filter(o => o.type === 'door' && /wood/.test(o.material ?? ''));
      return doors.length ? exact(doors.map(o => o.id), 'Wood-finished doors are present; inspect exterior placement in the preview.') : missing([], 'No wood-finished door is present.');
    }
    if (/^windows?$/i.test(item)) {
      const windows = floors.flatMap(f => f.state.openings).filter(o => o.type === 'window');
      return windows.length ? exact(windows.map(o => o.id), 'Hosted windows are present.') : missing([], 'No windows are present.');
    }
    if (/^garden planters?$/i.test(item)) {
      const planters = floors.flatMap(f => f.state.outdoorObjects).filter(o => o.type === 'planter');
      return planters.length ? exact(planters.map(o => o.id), 'Garden planters are present.') : missing(['planter'], 'No garden planters are present.');
    }
    if (/^stair connecting two floors$/i.test(item)) {
      const allFloors = document.projectFloorPlan.floors;
      const stairs = floors.flatMap(f => f.state.stairs).filter(s => s.toLevel && allFloors.some(f => f.id === s.toLevel) && s.fromLevel !== s.toLevel);
      return stairs.length ? exact(stairs.map(s => s.id), 'A stair connects distinct saved floors.') : missing([], 'No connected stair is present.');
    }
    if (/\broofs?\b/i.test(item)) {
      if (/\b(mansard|gambrel|dome|curved|conical)\b/i.test(item)) return missing([], 'This roof shape is not supported by the current roof builder.');
      const roof = document.projectFloorPlan.roof;
      const type = /\bgabl(?:e|ed)\b/i.test(item) ? 'gable' : /\bhip(?:ped)?\b/i.test(item) ? 'hip' : /\bshed\b/i.test(item) ? 'shed' : /\bflat\b/i.test(item) ? 'flat' : undefined;
      const sections = resolveRoofSections(roof, floors).filter(section => !type || section.type === type);
      const matches = sections.filter(section => {
        if (/\b(?:tile|tiled)\b/i.test(item) && !/tile/.test(section.material ?? '')) return false;
        const color = section.color ?? '#B64A35';
        const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
        if (/\bred\b/i.test(item)) return r > g * 1.25 && r > b * 1.25;
        if (/\bblue\b/i.test(item)) return b > r * 1.25 && b > g * 1.1;
        if (/\bgreen\b/i.test(item)) return g > r * 1.1 && g > b * 1.1;
        if (/\bwhite\b/i.test(item)) return Math.min(r, g, b) > 210;
        if (/\bblack\b/i.test(item)) return Math.max(r, g, b) < 65;
        if (/\bgr[ae]y\b/i.test(item)) return Math.max(r, g, b) - Math.min(r, g, b) < 25;
        return true;
      });
      const evidence = new Set(buildRoofFaces(roof, floors).filter(face => face.kind === 'surface').map(face => face.sectionId));
      const present = matches.filter(section => evidence.has(section.id));
      const compound = /\b(intersecting|cross(?:ed)?|compound)\b/i.test(item);
      const crossing = !compound || present.some((a, i) => present.some((b, j) => i !== j && a.floorId === b.floorId && (a.ridgeAxis ?? 'x') !== (b.ridgeAxis ?? 'x') &&
        Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) && Math.min(a.z + a.depth, b.z + b.depth) > Math.max(a.z, b.z)));
      return present.length && crossing ? exact(present.map(section => section.id), 'Visible roof geometry matches the requested shape, color and compound arrangement.') :
        missing([], 'Roof geometry does not match the requested shape, color or intersecting sections. Use set_roof and inspect its preview.');
    }
    if (/^(?:framed |wall )?(?:art|artwork|painting)s?$/i.test(item)) {
      const art = floors.flatMap(({ state }) => state.wallDecor.filter(decor => decor.type === 'painting').map(decor => decor.id));
      return art.length ? exact(art, 'Framed artwork is mounted in the requested scope.') :
        missing([], 'Mount artwork with add_wall_art and choose a clear wall span.');
    }
    if (match?.key === 'rgb') {
      const rgb = lights.filter(light => {
        if (light.intensity <= 0 || light.mode === 'music_reactive') return false;
        if (light.mode === 'rainbow') return true;
        if (light.type !== 'shelf_strip' || !/^#[0-9a-f]{6}$/i.test(light.color) ||
            light.color.toUpperCase() === LIGHT_FIXTURE_DEFAULTS.shelf_strip.color) return false;
        const [r, g, b] = light.color.slice(1).match(/../g)!.map(value => Number.parseInt(value, 16));
        return Math.max(r, g, b) - Math.min(r, g, b) >= 45;
      });
      if (enhanced && /color[- ]changing/i.test(item) && rgb.length && !rgb.some(light => light.mode === 'rainbow'))
        return approximate(rgb.map(light => light.id), 'Colored fixtures are present. Use rainbow mode for color cycling.');
      return rgb.length ? exact(rgb.map(light => light.id), 'Active colored or color-cycling fixtures are present.') :
        missing(['shelf_strip'], 'No active RGB fixture was placed. Add a color-adjustable light and preview again.');
    }
    if (match?.key === 'system') {
      const tower = furniture.filter(piece => String(piece.type) === 'gaming_pc');
      const monitor = furniture.filter(piece => String(piece.type).startsWith('gaming_monitor'));
      const console = furniture.filter(piece => String(piece.type) === 'gaming_console');
      const wantsConsole = /console/i.test(item), wantsPc = /\b(?:pc|computer|rig|battle.?station)\b/i.test(item);
      if (console.length && !wantsPc) return exact(console.map(piece => piece.id), 'Gaming console and controller are present.');
      if (tower.length && !wantsConsole && (monitor.length || wantsPc)) return exact([...tower, ...monitor].map(piece => piece.id), 'Gaming PC equipment is present.');
      if (enhanced) return missing(wantsConsole ? ['gaming_console'] : wantsPc ? ['gaming_pc', 'gaming_monitor'] : ['gaming_console', 'gaming_pc', 'gaming_monitor'],
        'A catalog gaming system is available. Place the appropriate components and preview again.');
      return custom('No matching gaming system is placed. Use catalog components or request approval for a custom assembly.');
    }
    if (match?.key === 'rug') {
      const finish = item.match(/\b(leather|fabric|carpet)\b/i)?.[1].toLowerCase();
      const rugs = furniture.filter(piece => String(piece.type).startsWith('gaming_rug') &&
        (!/\b(?:round|circular)\b/i.test(item) || String(piece.type).endsWith('_round')) &&
        (!/\brectangular\b/i.test(item) || !String(piece.type).endsWith('_round')));
      const exactRugs = rugs.filter(piece => !finish || piece.materialId === `rug-${finish}`);
      if (exactRugs.length) return exact(exactRugs.map(piece => piece.id), 'The floor rug and requested finish are present.');
      if (rugs.length) return approximate(rugs.map(piece => piece.id), `A rug is present with a different finish. Set rug-${finish} or propose a custom finish.`);
      if (enhanced) return missing(/\b(?:round|circular)\b/i.test(item) ? ['gaming_rug_round'] : /\brectangular\b/i.test(item) ? ['gaming_rug_rect'] : ['gaming_rug_rect', 'gaming_rug_round'],
        'A catalog rug is available. Choose the requested shape and finish and preview again.');
      return custom('No matching floor rug is placed. Use a rug variant or propose a custom object.');
    }
    if (match?.key === 'tile') {
      const targeted = finishes.filter(room => !gamingRooms.size || gamingRooms.has(room.roomId));
      const tiled = targeted.filter(room => /tile/.test(room.floorMaterial ?? ''));
      const exactTiles = tiled.filter(room => {
        const id = String(room.floorMaterial ?? '');
        if (!enhanced) return id === 'tiles-038-wide' || id.startsWith('tiles-010-');
        if (/\bporcelain\b/i.test(item)) return false;
        if (/\bceramic\b/i.test(item) && id !== 'tile-ceramic') return false;
        if (/\bwhite\b/i.test(item) && !/^(?:tile-ceramic$|tiles-038-wide$|tiles-(?:010|079|133a)-)/.test(id)) return false;
        return !/\btextur/i.test(item) || Boolean(MATERIAL_REGISTRY[id]?.textureUrl);
      });
      if (exactTiles.length) return exact(exactTiles.map(room => room.roomId), 'Floor tile matches the requested finish.');
      if (tiled.length) return approximate(tiled.map(room => room.roomId), 'The floor is tiled, but the finish is not verified as white textured tile.');
      return { item, status: 'unsupported', detail: 'No matching floor tile is applied. Check floor-domain materials and preview again.' };
    }
    const key = normalizeCatalog(item);
    const catalogMatches = identities?.get(key) ?? [];
    const placed = catalogMatches.flatMap(entry => [...(evidence.get(`${entry.kind}:${entry.id}`) ?? [])]);
    if (placed.length) return exact([...new Set(placed)], 'A matching catalog item or finish is present.');
    const customObjects = furniture.filter(piece => piece.modelLabel && normalizeCatalog(piece.modelLabel) === key);
    if (customObjects.length) return exact(customObjects.map(piece => piece.id), 'A matching named custom object is present.');
    if (catalogMatches.length) return { item, status: 'unsupported', detail: 'A catalog match exists, but no placement or finish was verified. Check plan access and preview again.',
      catalog_ids: [...new Set(catalogMatches.map(entry => entry.id))].slice(0, 10) };
    if (/\b(floor\s?plan|bedrooms?|bathrooms?|foyer|adjacency|circulation|layout)\b/i.test(item))
      return { item, status: 'unsupported', detail: 'Use a typed architectural requirement with room/floor scope, connections, dimensions or reachability. This is not a custom furniture request.' };
    return custom('No automatic match. Check the catalog, then propose a custom object if the requirement is still unresolved.');
  });
}

type RequestedRequirement = z.infer<typeof requestedRequirementsSchema>[number];

export function inspectRequirements(document: DesignDocument, text?: string, requested?: readonly RequestedRequirement[]): Requirement[] {
  const explicit = new Set(requested?.map(requirement => normalizeCatalog(requirement.item)));
  const inferred = inspectUnscopedRequirements(document, text).filter(requirement => !explicit.has(normalizeCatalog(requirement.item)))
    .map(requirement => {
      if (/\b(?:no|without|exclude|upstairs|downstairs|in the|in room)\b/i.test(requirement.item) ||
          /\b(?:[2-9]\d*|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(requirement.item)) {
        return { ...requirement, status: 'unsupported' as const,
          detail: 'Supply a structured requirement with room_id, floor_id, quantity, or excluded to verify this constraint.' };
      }
      return requirement;
    });
  return [...inferred, ...(requested ?? []).map(requirement => {
    if (requirement.kind && requirement.kind !== 'catalog') return inspectArchitectureRequirement(document, requirement);
    const scoped = structuredClone(document);
    scoped.projectFloorPlan.floors = scoped.projectFloorPlan.floors.filter(floor => !requirement.floor_id || floor.id === requirement.floor_id);
    if (!scoped.projectFloorPlan.floors.length) throw new McpToolError('not_found', 'Requirement floor not found.');
    if (requirement.room_id) {
      const host = scoped.projectFloorPlan.floors.find(floor => zones(floor.state).some(room => room.id === requirement.room_id));
      const room = host && zones(host.state).find(room => room.id === requirement.room_id);
      if (!host || !room) throw new McpToolError('not_found', 'Requirement room not found in the selected floor.');
      const contents = host.state.furniture.filter(item => pointInPolygon(positionedFurniture(item, host.state), room.polygon));
      const lights = roomLights(host.state, room);
      host.state.rooms = host.state.rooms.filter(item => item.id === room.id);
      host.state.closedShapes = host.state.closedShapes.filter(item => item.id === room.id);
      host.state.furniture = contents;
      host.state.lights = lights;
      host.state.openings = host.state.openings.filter(opening => opening.roomId === room.id);
      host.state.wallDecor = host.state.wallDecor.filter(decor => decor.roomId === room.id);
      host.state.outdoorObjects = [];
      host.state.stairs = host.state.stairs.filter(stair => stair && pointInPolygon(
        { x: stair.x + stair.width / 2, z: stair.z + stair.depth / 2 }, room.polygon));
      host.state.lineSegments = host.state.lineSegments.filter(segment =>
        segment.nodeIds.length > 0 && segment.nodeIds.every(id =>
          host.state.lineNodes.some(node => node.id === id && room.polygon.some(point => point.x === node.x && point.z === node.z))));
      scoped.projectFloorPlan.floors = [host];
    }
    const result = inspectUnscopedRequirements(scoped, undefined, [{ item: requirement.item }])[0];
    let count = result.evidence?.length ?? 0;
    if (/gaming\s+(?:pc|computer|rig|system|setup|console)/i.test(requirement.item)) {
      const pieces = scoped.projectFloorPlan.floors.flatMap(floor => floor.state.furniture);
      const evidence = new Set(result.evidence);
      count = pieces.filter(piece => evidence.has(piece.id) && (piece.type === 'gaming_pc' || piece.type === 'gaming_console')).length;
    }
    if (requirement.excluded && result.status === 'needs_custom') return { ...result, status: 'unsupported',
      detail: 'The excluded item could not be identified. Resolve its catalog identity before verifying absence.' } as Requirement;
    if (requirement.excluded) return { ...result, status: count ? 'unsupported' : 'placed',
      detail: count ? 'Excluded item is present in the target scope.' : 'Excluded item is absent from the target scope.' } as Requirement;
    if (requirement.quantity && (count < requirement.quantity || requirement.exact && count !== requirement.quantity)) return { ...result, status: 'unsupported',
      detail: `Verified ${count} of ${requirement.quantity} requested items in the target scope.` } as Requirement;
    return result;
  })];
}
