import timberline from './timberline.json'
import compact from './compact.json'
import studio from './studio.json'
import sofas from './sofas.json'
import type { FurnitureVariantId } from './furniture-variants'
import {
  FURNITURE_CATALOG,
  FURNITURE_MODELS,
} from "../mesh/furniture-model-registry";
import { CUSTOM_ASSETS, FURNITURE_SIZE_MULTIPLIER, isCustomAsset, modelBounds, type CustomAssetId, type ModelPart } from "./custom-furniture";
import { FurnitureCategory } from "./constants";
import { GAMING_ASSETS, isGamingAsset } from './gaming-catalog';
import type { CurtainAsset } from './curtain-placement';
import type { IndoorAnchor } from './indoor-anchors';

export type FurnitureType =
  | keyof typeof timberline
  | keyof typeof compact
  | keyof typeof studio
  | keyof typeof sofas
  | FurnitureVariantId
  | CurtainAsset
  | CustomAssetId
  | "sofa"
  | "sofa_l"
  | "single_sofa"
  | "bed"
  | "bed_single"
  | "bed_double"
  | "bed_bunk"
  | "dining_table"
  | "desk"
  | "dressing_table"
  | "wardrobe"
  | "bathtub"
  | "toilet"
  | "plant"
  | "chair"
  | "desk_chair"
  | "coffee_table"
  | "side_table"
  | "lamp"
  | "mirror"
  | "kitchen_stove"
  | "chimney"
  | "commode"
  | "shower"
  | "shoe_rack"
  | "led_strip"
  | "wall_panel_pvc"
  | "painting"
  | "lounge_recliner"
  | "bench"
  | "stool_bar"
  | "bookcase"
  | "cabinet_bed"
  | "coat_rack"
  | "ceiling_fan"
  | "kitchen_cabinet_base"
  | "kitchen_cabinet_wall"
  | "kitchen_countertop_slab"
  | "kitchen_sink"
  | "kitchen_fridge"
  | "kitchen_island"
  | "kitchen_dishwasher"
  | "kitchen_backsplash_panel";

export type FurnitureVariant = "modern" | "classical";

export type FurnitureOrientation = "left" | "right";

export type PlacedFurniture = {
  id: string;
  type: FurnitureType;
  x: number;
  z: number;
  rotation: number;
  scale: number;
  materialId?: string;
  /** Base-color replacement that retains the selected finish's grain/roughness maps. */
  materialTint?: string;
  textureSize?: number; // Multiplier for the physical size of one finish tile
  partMaterials?: Partial<Record<'wood' | 'upholstery' | 'metal', { materialId?: string; tint?: string }>>;
  variant?: FurnitureVariant;
  orientation?: FurnitureOrientation;
  heightOffset?: number;
  targetWidth?: number;
  targetDepth?: number;
  heightScale?: number;
  targetHeight?: number;
  finishPalette?: { wood: string; upholstery: string; metal: string };
  /** Optional millimetre dimensions, retained when the cabinet is resized. */
  counterProfile?: { version: 1; radius: number; thickness: number; arched: boolean };
  modelParts?: ModelPart[];
  modelLabel?: string;
  workstation?: boolean;
  /** Saved power for legacy lamp/LED-strip furniture. New builds use native lights. */
  lightEnabled?: boolean;
  /** Curtain position. Assets retain their authored open/closed pose until edited. */
  curtainOpen?: boolean;
  indoorAnchor?: IndoorAnchor;
  rotationOffset?: number;
  /** Escape hatch: force procedural fallback rendering even if a GLTF model
   *  is registered for this type (debugging / while a new asset is broken). */
  forceProcedural?: boolean;
};

export function getFurnitureFootprint(
  type: FurnitureType,
  scale: number | undefined,
) {
  if (isCustomAsset(type)) {
    const [width, , depth] = CUSTOM_ASSETS[type].size;
    return { w: width * (scale ?? 1), d: depth * (scale ?? 1) };
  }
  const def = FURNITURE_MODELS[type];
  const s = scale ?? 1;
  const w =
    (def?.defaultTargetWidth ?? def?.nativeSize?.[0] ?? 1) *
    s *
    (def?.trueScale ? 1 : FURNITURE_SIZE_MULTIPLIER);
  const d =
    (def?.defaultTargetDepth ?? def?.nativeSize?.[2] ?? 1) *
    s *
    (def?.trueScale ? 1 : FURNITURE_SIZE_MULTIPLIER);
  return { w, d };
}

export function getFurnitureFootprintFor(
  f: Pick<PlacedFurniture, 'type' | 'targetWidth' | 'targetDepth' | 'modelParts'> & { scale?: number },
  scale = f.scale ?? 1,
) {
  const size = f.type === 'custom_model' && f.modelParts?.length ? modelBounds(f.modelParts).size : undefined;
  const base = size ? { w: size[0], d: size[2] } : getFurnitureFootprint(f.type, 1);
  const factor = isGamingAsset(f.type) || FURNITURE_MODELS[f.type]?.trueScale ? 1 : FURNITURE_SIZE_MULTIPLIER;
  return {
    w: (f.targetWidth === undefined ? base.w : f.targetWidth * factor) * scale,
    d: (f.targetDepth === undefined ? base.d : f.targetDepth * factor) * scale,
  };
}

export function customFurnitureSize(f: PlacedFurniture, id: CustomAssetId): [number, number, number] {
  const { w, d } = getFurnitureFootprintFor(f);
  const height = id === 'custom_model' && f.modelParts?.length ? modelBounds(f.modelParts).size[1] : CUSTOM_ASSETS[id].size[1];
  return [w, (f.targetHeight ?? height) * (f.scale ?? 1), d];
}

export const FURNITURE_LABELS: Record<string, string> = Object.fromEntries(
  FURNITURE_CATALOG.map((e) => [e.type, e.label]),
);
export const PLAN_FURNITURE_FALLBACK = '#7E715F';
export const PLAN_FURNITURE_SELECTED = '#625BC1';
export const FURNITURE_COLORS: Record<FurnitureType, string> = {
  ...Object.fromEntries(Object.keys(GAMING_ASSETS).map(id => [id, id.startsWith('gaming_rug') ? '#806454' : '#615988'])) as Record<keyof typeof GAMING_ASSETS, string>,
  custom_model: '#727C78',
  curtain_linen: '#91785D',
  curtain_blackout: '#54777C',
  work_surface: '#927559',
  open_shelving: '#746558',
  room_divider: '#73837D',
  cafe_counter: '#6B654E',
  cafe_banquette: '#79856B',
  cafe_espresso: '#8E774F',
  cafe_display: '#6E8589',
  ...Object.fromEntries(Object.keys(timberline).map(id => [id, id === 'timberline_booth' ? '#842D34' : '#A77D56'])) as Record<keyof typeof timberline, string>,
  ...Object.fromEntries(Object.entries(compact).map(([id, item]) =>
    [id, item.category === 'kitchen' ? '#687361' : item.category === 'bathroom' ? '#667F88' : '#866F57']
  )) as Record<keyof typeof compact, string>,
  ...Object.fromEntries(Object.entries(studio).map(([id, item]) => [id, item.planColor])) as Record<keyof typeof studio, string>,
  ...Object.fromEntries(Object.keys(sofas).map(id => [id, '#786758'])) as Record<keyof typeof sofas, string>,
  sofa: '#8A806F',
  bed: '#82789B',
  dining_table: '#9B7D5F',
  desk: '#6E829B',
  desk_chair: '#718496', // near `desk`
  wardrobe: "rgba(70,60,50,0.88)",
  bathtub: '#6B868D',
  toilet: '#838383',
  plant: '#418C41',
  chair: '#897F6D',
  coffee_table: "rgba(140,118,88,0.88)",
  side_table: '#947C5C', // near `coffee_table`
  single_sofa: '#8E7E68',
  lamp: '#927F4D',
  mirror: '#76838D',
  kitchen_stove: "rgba(90,95,100,0.88)",
  chimney: "rgba(60,65,70,0.88)",
  commode: '#82827E',
  shower: '#6C888F',
  shoe_rack: "rgba(120,95,70,0.88)",
  led_strip: '#938057',
  wall_panel_pvc: '#848078',
  painting: "rgba(120,105,85,0.88)",
  lounge_recliner: "rgb(185, 94, 3)",
  bench: '#8A7E6E', // near `sofa`
  stool_bar: '#8E816B', // near `chair`
  bookcase: "rgba(90,70,55,0.88)", // near `wardrobe`
  cabinet_bed: "rgba(80,68,58,0.88)", // near `wardrobe`
  coat_rack: "rgba(100,85,68,0.88)",
  ceiling_fan: '#7F8286',
  sofa_loveseat: '#806B50', sofa_daybed: '#826B54',
  bed_platform: '#81725A', bed_canopy: '#915943',
  cabinet_tall: '#866649', cabinet_fluted: '#A97D54',
  sofa_l: '#8A7E6B',
  bed_single: '#877C9E',
  bed_double: "rgba(128,116,152,0.88)",
  bed_bunk: "rgba(120,110,148,0.88)",
  dressing_table: '#927C92',
  kitchen_cabinet_base: '#967855',
  kitchen_cabinet_wall: '#967B59',
  kitchen_countertop_slab: '#86827C',
  kitchen_sink: '#7C8082',
  kitchen_fridge: '#828281',
  kitchen_island: "rgba(145,115,82,0.88)",
  kitchen_dishwasher: '#828280',
  kitchen_backsplash_panel: '#84817A',
};

export const CATEGORY_LABELS: Record<FurnitureCategory, string> = {
  custom: 'Custom Models',
  seating: "Seating",
  tables: "Tables",
  bedroom: "Bedroom",
  kitchen: "Kitchen",
  bathroom: "Bathroom",
  storage: "Storage",
  decor: "Decor",
  lighting: "Lighting",
  wall: "Wall",
};
