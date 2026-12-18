import { timberline, timberlinePlacement } from '@/components/workspace/lib/timberline';
import { compactHome, furnitureAliases } from '@/components/workspace/lib/compact-homes';
import { isCurtain } from '@/components/workspace/lib/curtain-placement';
import studio from '@/components/workspace/lib/studio.json';
import sofas from '@/components/workspace/lib/sofas.json';
import parts from '@/components/workspace/lib/furniture-authored-materials.json';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { MATERIAL_REGISTRY } from '@/components/workspace/lib/constants';
import { FURNITURE_MODELS } from '@/components/workspace/mesh/furniture-model-registry';
import { furnitureCatalog, lightCatalog, materialCatalog, openingCatalog, outdoorCatalog, stairCatalog, stairRailingCatalog } from './catalog';
import { McpToolError } from './errors';

export const catalogKinds = ['furniture', 'materials', 'openings', 'lights', 'outdoor', 'stairs', 'stair_railings'] as const;
export const surfaceDomains = ['floor', 'wall', 'door', 'ceiling', 'exterior', 'roof', 'furniture', 'outdoor', 'stairs', 'window'] as const;
type CatalogKind = typeof catalogKinds[number];
type SurfaceDomain = typeof surfaceDomains[number];

const dimension = z.number().positive().max(1000);
const dimensions = z.object({ w: dimension.optional(), d: dimension.optional(), h: dimension.optional() }).strict();
const tag = z.string().trim().min(1).max(60);
export const filtersSchema = z.object({ category: tag.optional(), room_type: tag.optional(), style: tag.optional(), max_size: dimensions.optional() }).strict();
export const cursorSchema = z.string().regex(/^\d{1,4}\.[0-9a-f]{16}$/);

type FurnitureEntry = ReturnType<typeof furnitureCatalog>[number];
type MaterialEntry = ReturnType<typeof materialCatalog>[number];
type LightEntry = ReturnType<typeof lightCatalog>[number];
type OpeningEntry = ReturnType<typeof openingCatalog>[number];
type OutdoorEntry = ReturnType<typeof outdoorCatalog>[number];
type RawEntry = FurnitureEntry | MaterialEntry | LightEntry | OpeningEntry | OutdoorEntry | ReturnType<typeof stairCatalog>[number] | ReturnType<typeof stairRailingCatalog>[number];
type Placement = 'floor' | 'floor_layer' | 'on_surface' | 'against_wall' | 'ceiling' | 'outside';
export type CatalogMetadata = {
  kind: CatalogKind;
  aliases: string[];
  status: 'builtin' | 'custom';
  dimensions?: { w: number; d: number; h?: number };
  clearance?: { front: number; sides: number };
  room_types?: string[];
  styles?: string[];
  anchor_points?: string[];
  placement_rules?: Placement[];
  tintable_parts?: string[];
  emissive_parts?: string[];
  default_materials?: Record<string, string>;
  surface_domains?: SurfaceDomain[];
  ceiling_color?: string;
};
type CatalogEntry = RawEntry & CatalogMetadata;

const aliases: Record<string, string[]> = {
  sofa: ['settee', 'couch', 'divan', 'lounge sofa'], sofa_l: ['sectional', 'corner sofa', 'corner couch'],
  lounge_recliner: ['recliner', 'lounge armchair'], desk: ['work desk', 'writing desk', 'computer desk'],
  desk_chair: ['office chair', 'task chair', 'swivel chair'], bookcase: ['bookshelf', 'book shelf'],
  kitchen_island: ['breakfast island', 'island counter', 'kitchen island'], commode: furnitureAliases('commode'),
  bathtub: ['oval bathtub', 'freestanding tub'], dining_table: ['oval dining table', 'pedestal dining table'],
  bed_double: ['double mattress', 'full bed'], kitchen_stove: ['cooktop', 'range'], stool_bar: ['counter stool', 'bar seat'],
  cafe_counter: ['coffee counter', 'service counter', 'point of sale counter'], cafe_espresso: ['espresso machine', 'coffee machine'],
  cafe_banquette: ['booth seating', 'banquette'], gaming_pc: ['gaming system', 'gaming pc', 'gaming computer', 'pc tower', 'battle station', 'battlestation', 'gaming rig'],
  gaming_console: ['gaming system', 'gaming console', 'console', 'video game system', 'console and controller'],
  gaming_monitor: ['single monitor', 'computer screen'], gaming_monitor_dual: ['dual monitors', 'twin screens'],
  gaming_monitor_ultrawide: ['ultrawide monitor', 'wide screen'], gaming_keyboard: ['backlit keyboard', 'rgb keyboard'],
  gaming_desk: ['gaming table', 'gamer desk'], gaming_desk_l: ['corner gaming desk', 'l desk'], gaming_chair: ['gamer chair'],
  gaming_media_wall: ['media wall', 'tv stand', 'television wall'], gaming_soundbar: ['sound bar'],
  gaming_speakers: ['speakers', 'speaker pair'], gaming_headphones: ['headphone stand', 'headset stand'], gaming_bean_bag: ['beanbag', 'bean bag chair'],
  gaming_display_ledge: ['display ledge', 'floating display shelf'], gaming_acoustic_panels: ['hexagon acoustic panels', 'sound panels'],
  gaming_neon_sign: ['neon sign', 'led wall sign'], gaming_poster: ['poster frames', 'picture frame'], gaming_cable_tray: ['cable management tray', 'wire tray'],
  gaming_rug_rect: ['rug', 'area rug', 'leather rug', 'fabric rug', 'carpet rug', 'rectangular rug'],
  gaming_rug_round: ['rug', 'area rug', 'leather rug', 'fabric rug', 'carpet rug', 'round rug', 'circular rug'],
  'tiles-038-wide': ['white textured tiles', 'white tile with grout', 'white floor tiles'],
  'stone-weathered-masonry': ['stone', 'stone wall', 'ashlar', 'historic masonry', 'medieval stone', 'fortress stone', 'castle masonry'],
  'marble-014-honed': ['honed white marble', 'matte marble', 'marble treads'],
  'marble-travertine-010': ['travertine', 'travertine stone', 'honed stone'],
  'opening-archway': ['arched passage', 'stone arch', 'monumental gateway', 'arched gateway'],
  'tile-ceramic': ['ceramic tiles'], shelf_strip: ['rgb lighting', 'rgb strip', 'led strips', 'under shelf lighting', 'linear light'],
  curtain_linen: ['curtains', 'drapes', 'window treatment', 'open panels', 'linen'],
  curtain_blackout: ['curtains', 'drapes', 'window treatment', 'privacy', 'room darkening'],
  wall_tube: ['tube light', 'linear wall light', 'vanity bar', 'batten'],
  wall_globe: ['globe sconce', 'opal wall light', 'bedside wall lamp'],
  ceiling_pendant: ['pendant', 'hanging light'], ceiling_recessed: ['downlight', 'can light'], wall_sconce: ['sconce', 'wall light'],
  patio_set: ['bistro set', 'terrace seating'], patio_umbrella: ['parasol', 'outdoor umbrella'], awning: ['overdoor canopy', 'window canopy'],
  terrace: ['patio', 'deck'], outdoor_string_lights: ['fairy lights', 'festoon lights'], bollard: ['post barrier'],
};

const onSurface = new Set(['gaming_monitor', 'gaming_monitor_dual', 'gaming_monitor_ultrawide', 'gaming_keyboard',
  'gaming_console', 'gaming_soundbar', 'gaming_speakers', 'gaming_headphones', 'cafe_espresso', 'cafe_display']);
const onWall = new Set(['gaming_acoustic_panels', 'gaming_neon_sign', 'gaming_poster', 'gaming_display_ledge', 'gaming_blind']);
const emissive = new Set(['gaming_pc', 'gaming_monitor', 'gaming_monitor_dual', 'gaming_monitor_ultrawide', 'gaming_keyboard',
  'gaming_desk', 'gaming_desk_l', 'gaming_console', 'gaming_neon_sign', 'gaming_media_wall']);
const roomTypes: Record<string, string[]> = {
  seating: ['living room', 'office', 'retail'], tables: ['living room', 'office', 'dining room'], gaming: ['gaming room', 'home office'],
  'floor-layer': ['gaming room', 'living room', 'bedroom'], kitchen: ['kitchen', 'cafe'], bedroom: ['bedroom', 'studio apartment'],
  bathroom: ['bathroom'], storage: ['living room', 'office', 'retail'],
};
const materialStyles: Record<string, string[]> = {
  solid: ['minimal', 'modern'], tile: ['modern', 'contemporary'], wood: ['warm', 'scandinavian'], concrete: ['industrial', 'minimal'],
  brick: ['industrial', 'rustic'], 'marble-stone': ['luxury', 'classical'], fabric: ['warm', 'residential'], glass: ['modern', 'minimal'],
};

export function normalizeCatalog(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function catalogSearchEnabled() {
  return process.env.MCP_CATALOG_SEARCH === undefined ? process.env.NODE_ENV !== 'production' : process.env.MCP_CATALOG_SEARCH === 'true';
}

function metadata(entry: RawEntry, kind: CatalogKind): CatalogEntry {
  const base = { ...entry, kind, aliases: aliases[entry.id] ?? [], status: 'builtin' } as const;
  if (kind === 'furniture') {
    const item = entry as FurnitureEntry;
    if (isCurtain(item.id)) return { ...base, dimensions: { w: item.width, d: item.depth, h: item.height },
      room_types: ['bedroom', 'living room', 'dining room'], anchor_points: ['window'],
      placement_rules: ['against_wall'], tintable_parts: ['upholstery'] };
    const cafe = timberline(item.id);
    if (cafe) {
      const rule = timberlinePlacement(item.id);
      return { ...base, aliases: [...cafe.aliases, 'Blender', cafe.finish],
        dimensions: { w: cafe.width, d: cafe.depth, h: cafe.height }, room_types: cafe.rooms,
        styles: ['contemporary', 'warm timber'], placement_rules: [rule],
        ...(rule === 'on_surface' && { anchor_points: ['surface'] }),
        ...(rule === 'against_wall' && { anchor_points: ['room_edge'] }),
        ...(item.id === 'timberline_booth' && { tintable_parts: ['upholstery'] }),
      };
    }
    const home = compactHome(item.id);
    if (home) return { ...base, aliases: [...home.aliases, 'Blender', home.finish],
      dimensions: { w: home.width, d: home.depth, h: home.height },
      room_types: home.rooms, styles: ['contemporary', 'compact'],
      placement_rules: [home.lift ? 'against_wall' : 'floor'],
      anchor_points: home.lift ? ['room_edge'] : undefined };
    const design = studio[item.id as keyof typeof studio] ?? sofas[item.id as keyof typeof sofas];
    if (design) {
      const group = 'group' in design ? design.group : 'seating';
      const surface = group === 'table-lamps' || /^studio_decor_(books|frame|runner|bowl|olive|celadon)$/.test(item.id);
      const rooms = ['beds', 'wardrobes'].includes(group) ? ['bedroom']
        : group.startsWith('dining-') ? ['dining room', 'kitchen', 'cafe']
        : ['side-tables', 'table-lamps', 'styling', 'poufs'].includes(group) ? ['living room', 'bedroom', 'dining room']
        : ['living room', 'office'];
      return { ...base, aliases: ['Blender', group, design.finish], dimensions: { w: item.width, d: item.depth, h: item.height },
        room_types: rooms, styles: ['contemporary', ...(/oak|linen|walnut|cane|ivory/.test(design.finish) ? ['warm'] : [])],
        placement_rules: [surface ? 'on_surface' : 'floor'], anchor_points: surface ? ['surface'] : undefined,
        tintable_parts: parts[item.id as keyof typeof parts] ?? [] };
    }
    const mounted = onWall.has(item.id);
    const supported = onSurface.has(item.id);
    const rug = item.category === 'floor-layer';
    const gaming = item.id.startsWith('gaming_');
    return { ...base, dimensions: { w: item.width, d: item.depth, h: item.height },
      room_types: item.id.startsWith('cafe_') ? ['cafe', 'restaurant', 'retail'] : roomTypes[item.category],
      styles: gaming ? ['modern', 'gaming', 'cyberpunk'] : undefined,
      clearance: item.id === 'gaming_chair' || item.id === 'desk_chair' ? { front: .9, sides: .3 }
        : item.category === 'seating' ? { front: .6, sides: .3 } : undefined,
      tintable_parts: rug ? ['finish'] : emissive.has(item.id) || ['gaming_chair', 'gaming_headphones'].includes(item.id)
        ? ['accent'] : FURNITURE_MODELS[item.id]?.materialSlots,
      emissive_parts: emissive.has(item.id) ? ['accent'] : undefined,
      default_materials: rug ? { surface: 'rug-fabric' } : undefined,
      anchor_points: mounted ? ['room_edge'] : supported ? ['surface'] : item.id.startsWith('gaming_desk') ? ['surface', 'underside'] : undefined,
      placement_rules: [rug ? 'floor_layer' : mounted ? 'against_wall' : supported ? 'on_surface' : 'floor'],
    };
  }
  if (kind === 'materials') {
    const item = entry as MaterialEntry;
    const surface_domains: SurfaceDomain[] = [...item.domains];
    if (item.domains.includes('wall') || item.domains.includes('outdoor')) surface_domains.push('exterior');
    if (item.domains.includes('wall')) surface_domains.push('roof');
    const ceiling_color = item.category === 'solid' && item.domains.includes('wall') ? MATERIAL_REGISTRY[item.id]?.color : undefined;
    if (ceiling_color) surface_domains.push('ceiling');
    return { ...base, styles: item.id === 'stone-weathered-masonry' ? ['historic', 'classical', 'rustic'] : materialStyles[item.category], surface_domains, ceiling_color };
  }
  if (kind === 'lights') {
    const item = entry as LightEntry;
    return { ...base, anchor_points: item.id === 'shelf_strip' ? [item.anchor, 'room_edge', 'surface', 'underside'] : [item.anchor],
      placement_rules: [item.id === 'outdoor_bollard' ? 'outside'
      : item.id === 'floor_lamp' ? 'floor' : item.anchor === 'room_wall' ? 'against_wall' : 'ceiling'], emissive_parts: ['light source'] };
  }
  if (kind === 'outdoor') {
    const item = entry as OutdoorEntry;
    const anchor_points = item.id === 'awning' ? ['facade', 'opening'] : item.id === 'patio_set' ? ['terrace']
      : item.id === 'patio_umbrella' ? ['object'] : undefined;
    return { ...base, dimensions: { w: item.width, d: item.depth }, anchor_points, placement_rules: ['outside'] };
  }
  return base;
}

function rawCatalog(kind: CatalogKind, fullMaterials: boolean, allDomains = false): RawEntry[] {
  switch (kind) {
    case 'furniture': return furnitureCatalog();
    case 'materials': return materialCatalog(fullMaterials, allDomains);
    case 'openings': return openingCatalog();
    case 'lights': return lightCatalog();
    case 'outdoor': return outdoorCatalog();
    case 'stairs': return stairCatalog();
    case 'stair_railings': return stairRailingCatalog();
  }
}

function entriesFor(kind: CatalogKind | undefined, fullMaterials: boolean, legacyMaterialDomains = false) {
  return (kind ? [kind] : catalogKinds).flatMap(type => rawCatalog(type, fullMaterials, !legacyMaterialDomains).map(entry => metadata(entry, type)));
}

function label(entry: CatalogEntry) {
  return 'label' in entry ? entry.label : entry.id;
}

export function catalogIdentityIndex(fullMaterials: boolean) {
  const index = new Map<string, CatalogEntry[]>();
  for (const entry of entriesFor(undefined, fullMaterials)) {
    const names = new Set([entry.id, label(entry), ...entry.aliases].map(normalizeCatalog));
    for (const name of names) {
      const matches = index.get(name) ?? [];
      matches.push(entry);
      index.set(name, matches);
    }
  }
  return index;
}

export function getCatalogItem(id: string, kind: CatalogKind | undefined, fullMaterials: boolean) {
  return entriesFor(kind, fullMaterials).find(entry => entry.id === id);
}

function editDistance(source: string, target: string) {
  let previous = Array.from({ length: target.length + 1 }, (_, i) => i);
  for (let i = 0; i < source.length; i++) {
    const row = [i + 1];
    for (let j = 0; j < target.length; j++) {
      row.push(Math.min(row[j] + 1, previous[j + 1] + 1, previous[j] + Number(source[i] !== target[j])));
    }
    previous = row;
  }
  return previous[target.length];
}

function scoreEntry(entry: CatalogEntry, query: string) {
  const id = normalizeCatalog(entry.id);
  const name = normalizeCatalog(label(entry));
  const synonyms = entry.aliases.map(normalizeCatalog);
  if (query === id) return { score: 100, reason: 'id' };
  if (query === name) return { score: 95, reason: 'name' };
  if (synonyms.includes(query)) return { score: 90, reason: 'alias' };
  const terms = query.split(' ');
  const identity = [id, name, ...synonyms].join(' ');
  if (terms.every(term => identity.includes(term))) return { score: 80, reason: 'name or alias terms' };
  const usage = normalizeCatalog([
    'suitable_for' in entry ? entry.suitable_for : undefined,
    'appearance' in entry ? entry.appearance : undefined,
    'category' in entry ? entry.category : undefined, ...(entry.styles ?? []), ...(entry.room_types ?? []),
  ].join(' '));
  if (terms.every(term => `${identity} ${usage}`.includes(term))) return { score: 70, reason: 'use, style or room terms' };
  const words = identity.split(' ');
  const matching = terms.filter(term => words.some(word => word === term ||
    (term.length >= 4 && Math.abs(word.length - term.length) <= 1 && editDistance(word, term) <= 1))).length;
  return { score: matching === terms.length ? 60 : matching * 10, reason: matching === terms.length ? 'close spelling' : 'partial terms' };
}

type CatalogSearch = {
  kind?: CatalogKind; query: string; domain?: SurfaceDomain; filters?: z.infer<typeof filtersSchema>;
  limit: number; cursor?: string; offset?: number;
};

function matchesFilters(entry: CatalogEntry, filters: CatalogSearch['filters']) {
  if (!filters) return true;
  if (filters.category && (!('category' in entry) || normalizeCatalog(filters.category) !== normalizeCatalog(entry.category))) return false;
  if (filters.room_type && !entry.room_types?.some(room => normalizeCatalog(room) === normalizeCatalog(filters.room_type!))) return false;
  if (filters.style && !entry.styles?.some(style => normalizeCatalog(style) === normalizeCatalog(filters.style!))) return false;
  return (['w', 'd', 'h'] as const).every(axis => {
    const max = filters.max_size?.[axis];
    const size = entry.dimensions?.[axis];
    return max === undefined || (size !== undefined && size <= max);
  });
}

export function searchCatalog(args: CatalogSearch, fullMaterials: boolean) {
  const { kind, domain, filters, limit, cursor, offset } = args;
  const query = normalizeCatalog(args.query);
  const digest = createHash('sha256').update(JSON.stringify([kind, domain, query, filters, fullMaterials])).digest('hex').slice(0, 16);
  if (cursor && !cursor.endsWith(`.${digest}`)) throw new McpToolError('invalid_cursor', 'Use the cursor from the same catalog search and filters.');
  const start = cursor ? Number(cursor.split('.')[0]) : offset ?? 0;
  const legacyMaterialDomains = kind === 'materials' && (!domain || ['floor', 'wall', 'door'].includes(domain));
  const candidates = entriesFor(kind, fullMaterials, legacyMaterialDomains)
    .filter(entry => (!domain || entry.surface_domains?.includes(domain)) && matchesFilters(entry, filters))
    .map(entry => ({ entry, ...(query ? scoreEntry(entry, query) : { score: 100, reason: 'matches filters' }) }))
    .sort((a, b) => b.score - a.score);
  const matches = candidates.filter(candidate => candidate.score >= 60);
  const output = (candidate: { entry: CatalogEntry; reason: string }) => ({ ...candidate.entry, match_reason: candidate.reason });
  const next = matches.length > start + limit ? start + limit : null;
  return {
    entries: matches.slice(start, start + limit).map(output),
    next_offset: next,
    next_cursor: next === null ? null : `${next}.${digest}`,
    ...(start >= matches.length && matches.length > 0 && { hint: 'No more catalog matches at this offset.' }),
    ...(!matches.length && {
      alternatives: (candidates.length ? candidates : entriesFor(kind, fullMaterials, legacyMaterialDomains)
        .filter(entry => !domain || entry.surface_domains?.includes(domain))
        .map(entry => ({ entry, reason: 'outside requested filters' }))).slice(0, 3).map(output),
      hint: 'No catalog entry matched this query and filters. Try another search, or ask the user before creating a custom object.',
    }),
  };
}

export function legacyCatalogSearch(kind: CatalogKind, query: string, domain: string | undefined, offset: number, limit: number, fullMaterials: boolean) {
  const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const entries = rawCatalog(kind, fullMaterials).filter(entry => (!domain || ('domains' in entry && entry.domains.some(item => item === domain))) &&
    terms.every(term => normalize(JSON.stringify(entry)).includes(term)));
  return { entries: entries.slice(offset, offset + limit), next_offset: entries.length > offset + limit ? offset + limit : null };
}
