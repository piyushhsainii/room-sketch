import { timberline, timberlinePlacement, timberlinePlacementLabels } from '@/components/workspace/lib/timberline';
import { compactHome, furnitureAliases } from '@/components/workspace/lib/compact-homes';
import { isCurtain } from '@/components/workspace/lib/curtain-placement';
import studio from '@/components/workspace/lib/studio.json';
import sofas from '@/components/workspace/lib/sofas.json';
import 'server-only';

import { existsSync } from 'node:fs';
import path from 'node:path';
import { MATERIAL_REGISTRY as LEGACY_MATERIALS } from '@/components/workspace/texture/materials-registry';
import { FURNITURE_CATALOG, MATERIAL_REGISTRY, OPENING_VARIANT_LABELS, STAIRS_FOOTPRINTS } from '@/components/workspace/lib/constants';
import { getPreviewUrl, FURNITURE_MODELS } from '@/components/workspace/mesh/furniture-model-registry';
import { getFurnitureFootprintFor, type FurnitureType } from '@/components/workspace/lib/furniture-constants';
import { resolvedFurnitureHeight } from '@/components/workspace/lib/furniture-dimensions';
import { CUSTOM_ASSETS } from '@/components/workspace/lib/custom-furniture';
import { GAMING_ASSETS } from '@/components/workspace/lib/gaming-catalog';
import { LIGHT_FIXTURE_DEFAULTS, LIGHT_FIXTURE_LABELS } from '@/components/workspace/lights-constant';
import { OUTDOOR_OBJECT_FOOTPRINTS, OUTDOOR_OBJECT_LABELS } from '@/components/workspace/lib/outdoor-constants';
import { STAIRS_LABELS } from '@/components/workspace/lib/stairs-constants';
import { GROUPS, type Asset, type AssetGroup } from './types';
import { ASSET_RELEASE_DATES, compactHomesReleaseDate } from './releases';

const titleCase = (id: string) => id.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const materialLabels: Record<string, string> = { tile: 'Tile', wood: 'Wood', 'marble-stone': 'Stone & marble', metal: 'Metal', fabric: 'Fabric', leather: 'Leather', brick: 'Brick', concrete: 'Concrete', solid: 'Solid colours', glass: 'Glass', wallpaper: 'Wallpaper', 'pvc-panel': 'Wall panels', outdoor: 'Outdoor finishes', wicker: 'Wicker' };
const categoryLabels: Record<string, string> = { seating: 'Seating', tables: 'Tables & desks', bedroom: 'Bedroom', kitchen: 'Kitchen', bathroom: 'Bathroom', storage: 'Storage', decor: 'Decor', lighting: 'Lamps & fans', custom: 'Custom & café', gaming: 'Gaming & media' };
const localImage = (url?: string) => url?.startsWith('/') && existsSync(path.join(process.cwd(), 'public', url)) ? url : undefined;
const dimensions = (values: number[]) => values.map(n => Number(n.toFixed(2))).join(' × ') + ' m';

export function getAssetCatalog(): Asset[] {
  const assets: Asset[] = [];
  const hideLegacyFurniture = (process.env.HIDE_LEGACY_FURNITURE ??
    String(process.env.VERCEL_ENV === 'production')) === 'true';
  const add = (group: AssetGroup, category: string, categoryLabel: string, data: Omit<Asset, 'group' | 'category' | 'categoryLabel'>) => assets.push({ group, category: `${group}-${category}`, categoryLabel, ...data, addedOn: ASSET_RELEASE_DATES[data.id] ?? data.addedOn, image: group === 'Materials' ? data.image : localImage(`/previews/studio/${group}-${data.sourceId}.webp`) ?? data.image });

  // Both material pickers are still used in the editor. Prefer the universal
  // definition when IDs overlap, retaining the older picker's unique finishes.
  for (const [id, material] of Object.entries({ ...LEGACY_MATERIALS, ...MATERIAL_REGISTRY })) {
    add('Materials', material.category, materialLabels[material.category] ?? titleCase(material.category), {
      id: `material:${id}`, sourceId: id, name: material.label ?? titleCase(id),
      image: localImage(material.textureUrl) ?? localImage(material.preview), color: material.color,
      description: 'A finish from the RoomSketch material library. Apply it to compatible surfaces in the editor.',
      properties: [['Applies to', material.domains.map(titleCase).join(', ')], ['Surface', material.roughness >= .6 ? 'Matte' : material.roughness >= .3 ? 'Satin' : 'Polished'], ['Roughness', String(material.roughness)], ['Metalness', String(material.metalness)], ['Texture', material.textureUrl ? 'Textured finish' : 'Solid finish']],
    });
  }
  for (const item of FURNITURE_CATALOG) {
    const model = FURNITURE_MODELS[item.type];
    if (model?.available === false) continue;
    const custom = CUSTOM_ASSETS[item.type as keyof typeof CUSTOM_ASSETS];
    const gaming = Object.hasOwn(GAMING_ASSETS, item.type);
    const design = studio[item.type as keyof typeof studio];
    if (design) {
      const { group, label, url, width, depth, height, finish } = design;
      add('Furniture', group, titleCase(group), {
        id: 'furniture:' + item.type, sourceId: item.type, name: label, modelUrl: url,
        image: localImage(getPreviewUrl(item.type)),
        description: label + ' in ' + finish + '. Find it under ' + categoryLabels[item.category] + ' in the editor.',
        properties: [['Finish', finish], ['Estimated width × depth × height', [width, depth, height].map(v => Math.round(v * 100)).join(' × ') + ' cm']],
      });
      continue;
    }
    const cafe = timberline(item.type);
    if (cafe && model) {
      const { width, depth, height, finish } = cafe;
      add('Furniture', item.category, categoryLabels[item.category], {
        id: 'furniture:' + item.type, sourceId: item.type, name: item.label, modelUrl: model.url,
        image: getPreviewUrl(item.type), aliases: cafe.aliases,
        // Set the public release date in ASSET_RELEASE_DATES when actually deployed.
        addedOn: process.env.VERCEL_ENV === 'production' ? undefined : '2026-12-18',
        description: item.label + ' in ' + finish + '. Original Blender asset for a working café.',
        properties: [['Finish', finish], ['Width × depth × height', [width, depth, height].map(v => Number((v*100).toFixed(1))).join(' × ')+' cm'],
          ['Placement', timberlinePlacementLabels[timberlinePlacement(item.type)]]],
      });
      continue;
    }
    const home = compactHome(item.type);
    if (home && model) {
      const { width, depth, height, lift, finish } = home;
      const addedOn = compactHomesReleaseDate(process.env.VERCEL_ENV === 'production');
      add('Furniture', item.category, categoryLabels[item.category], {
        id: 'furniture:' + item.type, sourceId: item.type, name: item.label, modelUrl: model.url, addedOn,
        image: getPreviewUrl(item.type), aliases: furnitureAliases(item.type),
        description: item.label + ' in ' + finish + '. ' + (lift
          ? 'Place against a wall. Adjust mounting height in the editor.'
          : 'Place and rotate in your floor plan.'),
        properties: [['Finish', finish], ['Width × depth × height', [width, depth, height].map(v => Number((v * 100).toFixed(1))).join(' × ') + ' cm'],
          ['Placement', lift ? 'Wall · ' + Math.round(lift * 100) + ' cm above floor' : 'Floor']],
      });
      continue;
    }
    const sofa = sofas[item.type as keyof typeof sofas];
    const curtain = isCurtain(item.type);
    if (hideLegacyFurniture && !sofa && !curtain && item.type !== 'commode') continue;
    const chair = item.type.startsWith('armchair_');
    const category = sofa ? (chair ? 'armchairs' : 'sofas') : gaming ? 'gaming' : item.category;
    const placement = { type: item.type as FurnitureType, scale: 1, x: 0, z: 0, rotation: 0, id: item.type };
    const { w, d } = getFurnitureFootprintFor(placement);
    const size = custom?.size ?? (model && item.type !== 'lamp' ? [w, resolvedFurnitureHeight(placement), d] : undefined);
    add('Furniture', category, categoryLabels[category] ?? titleCase(category), {
      id: `furniture:${item.type}`, sourceId: item.type, name: item.label, aliases: furnitureAliases(item.type), addedOn: item.newSince,
      image: localImage(getPreviewUrl(item.type)), modelUrl: sofa?.url ?? (curtain ? localImage(model?.url) : undefined),
      description: item.type === 'commode' ? 'Oak bathroom vanity with drawers, a stone top, vessel basin and dark faucet.' : sofa ? `${sofa.label} in ${sofa.finish}. Find it under Seating in the editor.` : curtain ? 'Choose this curtain under Furniture in the editor, then click a window to hang it. Select the placed curtain to open or close it.' : 'Place, rotate, and arrange this asset in your floor plan. Adjust its finish and dimensions in the editor.',
      properties: sofa ? [['Finish', sofa.finish], ['Width × depth × height', [sofa.width, sofa.depth, sofa.height].map(v => Math.round(v * 100)).join(' × ') + ' cm'], ['Seat height (approx.)', sofa.seat + ' cm']] : [['Category', categoryLabels[category] ?? titleCase(category)], ['Asset type', custom ? 'Parametric model' : 'Furniture model'], ...(size ? [['Default model size (W × H × D)', dimensions([...size])]] as [string, string][] : [])],
    });
  }
  for (const [id, name] of Object.entries(LIGHT_FIXTURE_LABELS)) {
    const defaults = LIGHT_FIXTURE_DEFAULTS[id as keyof typeof LIGHT_FIXTURE_DEFAULTS];
    add('Lighting', 'fixtures', 'Light fixtures', { id: `light:${id}`, sourceId: id, name, color: defaults.color, description: 'A configurable light fixture. Adjust colour, intensity, and placement in your scene.', properties: [['Default colour', defaults.color], ['Default intensity', String(defaults.intensity)], ['Default height offset', `${defaults.heightOffset} m`]] });
  }
  for (const [id, name] of Object.entries(OPENING_VARIANT_LABELS)) {
    const category = id.startsWith('door') ? 'doors' : id.startsWith('window') ? 'windows' : 'openings';
    add('Architecture', category, titleCase(category), { id: `opening:${id}`, sourceId: id, name, description: 'An architectural opening for your floor plan. Configure its width, height, and finish in the editor.', properties: [['Category', titleCase(category)], ['Placement', 'Wall opening'], ['Size', 'Adjustable in editor']] });
  }
  for (const [id, name] of Object.entries(STAIRS_LABELS)) {
    const footprint = STAIRS_FOOTPRINTS[id as keyof typeof STAIRS_FOOTPRINTS];
    add('Architecture', 'stairs', 'Stairs & circulation', { id: `stairs:${id}`, sourceId: id, name, description: 'Connect levels in your design with configurable circulation elements.', properties: [['Category', 'Stairs & circulation'], ...(footprint ? [['Default footprint (W × D)', dimensions([footprint.w, footprint.d])]] as [string, string][] : []), ['Size', 'Adjustable in editor']] });
  }
  for (const [id, name] of Object.entries(OUTDOOR_OBJECT_LABELS)) {
    const footprint = OUTDOOR_OBJECT_FOOTPRINTS[id as keyof typeof OUTDOOR_OBJECT_FOOTPRINTS];
    add('Outdoor', 'landscape', 'Landscape & outdoor', { id: `outdoor:${id}`, sourceId: id, name, description: 'Extend your design outdoors with landscape, terrace, and street elements.', properties: [['Category', 'Outdoor'], ['Default footprint (W × D)', dimensions([footprint.w, footprint.d])]] });
  }
  const order = ['Furniture-sofas', 'Furniture-armchairs', 'Furniture-dining-seating', 'Furniture-dining-tables', 'Furniture-media-consoles', 'Furniture-poufs', 'Furniture-bookcases', 'Furniture-table-lamps', 'Furniture-styling', 'Furniture-beds', 'Furniture-wardrobes', 'Furniture-side-tables', 'Furniture-floor-lamps', 'Furniture-seating', 'Materials-tile', 'Materials-wood', 'Materials-marble-stone', 'Materials-metal'];
  return assets.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || (order.includes(a.category) ? order.indexOf(a.category) : 99) - (order.includes(b.category) ? order.indexOf(b.category) : 99));
}
