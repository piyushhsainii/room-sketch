import { directionMetadata } from './furniture-direction';
import { stairTypes, railingStyles } from './stair-schema';
import { STAIRS_LABELS } from '@/components/workspace/lib/stairs-constants';
// Data-only registry imports: never import the client furniture renderer here.
import { seatFrontAtZero } from '@/components/workspace/lib/furniture-transform';
import { timberline } from '@/components/workspace/lib/timberline';
import { compactHome } from '@/components/workspace/lib/compact-homes';
import { isCurtain } from '@/components/workspace/lib/curtain-placement';
import { FURNITURE_CATALOG, FURNITURE_MODELS } from '@/components/workspace/mesh/furniture-model-registry';
import { MATERIAL_REGISTRY, type MaterialDomain } from '@/components/workspace/lib/constants';
import { CUSTOM_ASSETS } from '@/components/workspace/lib/custom-furniture';
import { GAMING_ASSETS, isGamingAsset, isRug, RUG_FINISHES } from '@/components/workspace/lib/gaming-catalog';
import { LIGHT_FIXTURE_DEFAULTS, LIGHT_FIXTURE_LABELS, LIGHT_PLACEMENT_KIND, type LightFixtureType } from '@/components/workspace/lights-constant';
import { OUTDOOR_OBJECT_TYPES, OUTDOOR_OBJECT_LABELS, OUTDOOR_OBJECT_FOOTPRINTS } from '@/components/workspace/lib/outdoor-constants';
import { DOOR_VARIANTS, WINDOW_VARIANTS, GLAZING_OPTIONS } from '@/components/workspace/lib/opening-options';
import { REFERENCE_FURNITURE_FAMILY, REFERENCE_FURNITURE_INFO } from '@/components/workspace/lib/reference-furniture-info';

const furnitureUses: Record<string, string> = {
  curtain_linen: 'Open pleated linen panels that frame the window and leave the center clear.',
  curtain_blackout: 'Closed pleated drapes for bedrooms, media rooms and privacy.',
  desk: 'Focused work or study; leave chair pullback and screen sightlines.',
  desk_chair: 'Task seating at workstations or study desks.',
  dining_table: 'Shared meals, group work or meetings; allow access around occupied chairs.',
  chair: 'Flexible seating for meetings, classes, dining and waiting.',
  bookcase: 'Wall-side storage for books, samples and supplies.',
  stool_bar: 'Raised counters and short stays; coordinate seat and counter height.',
  sofa: 'Lounge, reception or waiting area; keep access to the seats clear.',
  work_surface: 'Modular workstation, studio workbench, training or meeting table.',
  open_shelving: 'Accessible storage or product display along a wall.',
  room_divider: 'Visual privacy and zoning in shared workspaces, studios or reception.',
  cafe_counter: 'Service, sales or reception counter; plan an approach and staff access.',
  cafe_banquette: 'Wall-backed seating for dining, lounges or waiting areas.',
  cafe_espresso: 'Countertop beverage prep; use height_offset and check access.',
  cafe_display: 'Retail or hospitality display on a support surface; use height_offset.',
  custom_model: 'Bespoke furniture, equipment, display or partition assembled from boxes and cylinders.',
};

const materialUses: Record<string, string> = {
  solid: 'Quiet background, visual contrast or wayfinding.',
  tile: 'Wet areas and clean-up visuals; check the requested domain.',
  wood: 'Warm dry-area finish, wall paneling or accent slats.',
  concrete: 'Neutral utilitarian finish for studios or circulation.',
  brick: 'Textured feature wall or industrial setting.',
  'marble-stone': 'Feature surfaces and reception accents.',
  fabric: 'Soft visual finish for dry, quieter areas.',
  glass: 'Glazed finish where supported by the material domain.',
};

const lightUses = {
  wall_tube: 'Horizontal diffused wall light for utility rooms, vanities and kitchen task zones.',
  wall_globe: 'Warm opal globe with a brass mount for bedside, entry and dining accents.',
  wall_sconce: 'Vertical wall light for corridors, waiting areas and ambient accents.',
  ceiling_pendant: 'Focused overhead light above a table, counter or reception point.',
  ceiling_recessed: 'General ambient coverage with no low-hanging fixture.',
  floor_lamp: 'Local reading, lounge or waiting-area task light.',
  track_lighting: 'Flexible overhead coverage for retail, studios and displays.',
  chandelier: 'Decorative focal light in a lobby, gathering area or tall room.',
  shelf_strip: 'Linear lighting for shelves, display cases or counter tasks.',
  spotlight: 'Accent light for a sign, artwork or focal display.',
  string_lights: 'Decorative path lighting in the editor.',
  outdoor_bollard: 'Low-level outdoor circulation and path lighting.',
} satisfies Record<LightFixtureType, string>;

function seatOrientation(id: string) {
  const front = seatFrontAtZero(id);
  return front === undefined ? {} : { facing_at_zero: front === -1 ? '-Z/north' : '+Z/south', supports_face_toward: true };
}

export function furnitureCatalog() {
  const library = FURNITURE_CATALOG.filter(entry => {
    if (entry.type === 'lamp' || entry.type === 'led_strip') return false;
    const model = FURNITURE_MODELS[entry.type];
    return model && model.available !== false;
  }).map(entry => {
    const model = FURNITURE_MODELS[entry.type]!;
    const home = compactHome(entry.type);
    const cafe = timberline(entry.type);
    return { id: entry.type, label: entry.label, category: entry.category, ...directionMetadata(entry.type),
      ...(cafe && { resizable: true, default_height_offset: cafe.lift }),
      ...(home && { facing_at_zero: '-Z/north', resizable: true, default_height_offset: home.lift }),
      width: model.defaultTargetWidth ?? model.nativeSize[0],
      depth: model.defaultTargetDepth ?? model.nativeSize[2], height: model.defaultTargetHeight ?? model.nativeSize[1],
      suitable_for: furnitureUses[entry.type],
      ...(isCurtain(entry.type) && { mount: 'window', resizable: true }),
      ...(REFERENCE_FURNITURE_INFO[entry.type] && { render_family: REFERENCE_FURNITURE_FAMILY,
        appearance: REFERENCE_FURNITURE_INFO[entry.type], facing_at_zero: '-Z/north', resizable: true }), ...seatOrientation(entry.type) };
  });
  return [...library, ...Object.entries(CUSTOM_ASSETS).map(([id, { label, size }]) => ({
    id, label, category: isGamingAsset(id) ? GAMING_ASSETS[id].category : 'custom', width: size[0], height: size[1], depth: size[2], customizable_glb: true,
    ...directionMetadata(id), ...(isRug(id) && { finishes: Object.keys(RUG_FINISHES), layer: 'floor' }),
    suitable_for: furnitureUses[id], ...seatOrientation(id), ...(id === 'custom_model' ? { shape_assembly: true } : {}),
  }))];
}

export function materialCatalog(fullMaterials: boolean, includeAllDomains = false) {
  const basic = new Set(['plain', 'paint', 'wood', 'solid-white', 'solid-gray', 'solid-beige', 'solid-black', 'tile-ceramic', 'tiles-038-wide', 'concrete', 'stone-weathered-masonry']);
  return Object.entries(MATERIAL_REGISTRY)
    .filter(([id]) => fullMaterials || basic.has(id))
    .map(([id, def]) => ({ id, label: id === 'tiles-038-wide' ? 'White Textured Tile with Grout' : def.label ?? id, category: def.category,
      textured: !!def.textureUrl, roughness: def.roughness, texture_repeat_scale: def.textureUrl ? def.repeatScale : undefined,
      suitable_for: materialUses[def.category],
      domains: def.domains.filter((domain: MaterialDomain) => includeAllDomains || domain === 'wall' || domain === 'door' || domain === 'floor') }))
    .filter(entry => entry.domains.length > 0);
}

export function lightCatalog() {
  return (Object.keys(LIGHT_FIXTURE_DEFAULTS) as LightFixtureType[]).filter(id => id !== 'string_lights').map(id => ({
    id, label: LIGHT_FIXTURE_LABELS[id], anchor: LIGHT_PLACEMENT_KIND[id] === 'free-point' ? 'point' : 'room_wall',
    defaults: LIGHT_FIXTURE_DEFAULTS[id], suitable_for: lightUses[id],
    power_control: { operation: 'update_light', field: 'enabled', default: true, preserves_brightness: true,
      editor: 'Automatic clickable bulb in orbit, split, Walk and Edit in 3D views on every visible floor; Power in object properties.' },
  }));
}

export function outdoorCatalog() {
  return OUTDOOR_OBJECT_TYPES.map(id => ({ id, label: OUTDOOR_OBJECT_LABELS[id],
    width: OUTDOOR_OBJECT_FOOTPRINTS[id].w, depth: OUTDOOR_OBJECT_FOOTPRINTS[id].d,
    suitable_for: { sidewalk: 'Pedestrian route or paved frontage.', patio_umbrella: 'Canopy shade over patio seating.',
      terrace: 'Paved or decked outdoor seating zone.', patio_set: 'Table with two outdoor chairs.', planter: 'Planting and patio boundaries.',
      landscape_tile: 'Planted ground cover beneath landscape objects.', outdoor_string_lights: 'Decorative patio lighting on posts.',
      bollard: 'Pedestrian edge marker.', outdoor_railing: 'Low patio boundary.', awning: 'Shade above a door, window or facade edge.',
      sandwich_board: 'Freestanding menu or storefront sign.', bench: 'Outdoor waiting or rest seating.', crosswalk: 'Marked crossing.', dustbin: 'Waste collection off the main route.', mailbox: 'Delivery at a frontage.' }[id] }));
}

export function openingCatalog() {
  return [...DOOR_VARIANTS.map(id => ({ id, type: 'door' })),
    ...WINDOW_VARIANTS.map(id => ({ id, type: 'window', glazing: GLAZING_OPTIONS,
      suitable_for: id === 'window-storefront' ? 'Wide frontage glazing and sightlines.' : undefined })),
    { id: 'opening-passage', type: 'opening', suitable_for: 'Open passage between rooms.' },
    { id: 'opening-archway', type: 'opening', suitable_for: 'Masonry arch or monumental gateway. Specify height to the crown and arch_rise.' }];
}

export function stairCatalog() {
  return stairTypes.map(id => ({ id, label: STAIRS_LABELS[id], category: 'stairs',
    suitable_for: id === 'stairs-l' || id === 'stairs-u' ? 'Turning flights with a landing; requires a wider footprint.' :
      id === 'stairs-spiral' ? 'Compact circular stair; width and depth are the same diameter.' :
      id === 'stairs-ramp' ? 'Sloping ramp between floors.' : id === 'elevator' ? 'Vertical lift between floors.' : 'Straight flight with clear approach and arrival.',
    operation: 'add_stair', railing_styles: id === 'elevator' ? [] : [...railingStyles], tread_modes: ['closed', 'floating'] }));
}
export function stairRailingCatalog() {
  return railingStyles.map(id => ({ id, label: id.replaceAll('-', ' ') + ' stair railing', category: 'stair-railing',
    sides: ['left', 'right', 'both', 'none'], per_flight: true, operation: 'update_stair', field: 'railing.style' }));
}
