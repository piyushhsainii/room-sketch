import {
  EditorOpening,
  PlacedWallDecor,
  DoorStyle,
  FloorMaterial,
  WallMaterial,
} from "@/components/workspace/lib/constants";
import { PlacedFurniture } from "@/components/workspace/lib/furniture-constants";
import type { BrandTheme } from "@/components/workspace/lib/brand-theme";
import type { OutdoorAnchor, OutdoorObjectType } from "@/components/workspace/lib/outdoor-constants";
import { PlacedStairs } from "@/components/workspace/lib/stairs-constants";
import { WallType } from "@/components/workspace/lib/wall-constants";
import { SceneLight } from "@/components/workspace/lights-constant";

export interface WallPoint {
  x: number;
  z: number;
}

export type RoomDoor = {
  id?: string;
  wall: "north" | "south" | "east" | "west";
  position: number;
  width: number;
  material?: DoorStyle;
  variant?: string;
  height?: number;
  sillHeight?: number;
  swingDirection?: EditorOpening["swingDirection"];
  flipped?: boolean;
};

export interface RoomWindow {
  id?: string;
  wall: "north" | "south" | "east" | "west";
  position: number; // meters from left end of that wall
  width: number; // meters
  height: number; // meters, default 1.2
  sillHeight: number; // meters from floor, default 0.9
  variant?: string;
  glazing?: EditorOpening["glazing"];
}

export interface SceneRoom {
  id: string;
  name: string;
  shape: WallPoint[];
  height: number;
  floor_material: FloorMaterial;
  wall_material: WallMaterial;
  wall_color: string;
  brand_theme?: BrandTheme;
  exterior_wall_material?: WallMaterial;
  baseboard_color?: string;
  ceiling_color?: string;
  wall_overrides?: import('@/components/workspace/lib/scene-config').RoomSceneConfig['wallOverrides'];
  doors: RoomDoor[];
  windows: RoomWindow[];
  railings?: RoomRailing[]; // NEW
}

export type RoomRailing = {
  wall: "north" | "south" | "east" | "west";
  position: number;
  width: number;
  railing_style?:
    | "baluster"
    | "glass"
    | "cable"
    | "solid-panel"
    | "criss-cross";
  railing_height?: number;
  railing_post_spacing?: number;
  railing_width_dim?: number;
  railing_color?: string;
  railing_solid_above?: boolean;
  railing_wall_start?: number;
};

export type SceneOutdoorObject = {
  id: string;
  type: OutdoorObjectType;
  width?: number;
  depth?: number;
  color?: string;
  x: number;
  z: number;
  rotation: number;
  scale: number;
  material_id?: string;
  anchor?: OutdoorAnchor;
  tilt?: number;
};

export type SceneJSON = {
  rooms: SceneRoom[];
  furniture: (PlacedFurniture & { material_id?: string })[];
  door_style?: DoorStyle;
  stairs: PlacedStairs[];
  global_wall_material?: WallMaterial;
  global_floor_material?: FloorMaterial;
  closed_shapes?: {
    id: string;
    label?: string;
    node_ids: string[];
    floor_material?: FloorMaterial;
    wall_material?: WallMaterial;
    wall_overrides?: Record<
      string,
      { color?: string; material?: WallMaterial }
    >;
    cutout?: {
      // NEW
      enabled: boolean;
      toLevel?: string;
      openingOffset?: number;
    };
  }[];
  line_nodes?: { id: string; x: number; z: number }[];
  line_segments?: {
    id: string;
    node_ids: string[];
    thickness?: number;
    height?: number;
    wall_type?: WallType; // NEW
  }[];
  lights?: SceneLight[];
  lights_enabled?: boolean;
  outdoor_objects: SceneOutdoorObject[];
  wall_decor?: PlacedWallDecor[];
  segment_openings?: SceneSegmentOpening[]; // NEW
  saved_views?: {
    lens?: import("../components/workspace/lib/camera-lens").CameraLens;
    id: string;
    label: string;
    position: [number, number, number];
    target: [number, number, number];
  }[];
  ground_material?: string;
  extracted_at: string;
  floorplan_url: string;
};

export type SceneSegmentOpening = {
  swing_direction?: EditorOpening["swingDirection"];
  flipped?: boolean;
  id: string;
  type: "door" | "window" | "opening" | "railing";
  segment_node_ids: string[];
  segment_t: number;
  width: number;
  height: number;
  sill_height?: number;
  material?: DoorStyle;
  variant?: string;
  glazing?: EditorOpening["glazing"];
  railing_style?:
    | "baluster"
    | "glass"
    | "cable"
    | "solid-panel"
    | "criss-cross";
  railing_height?: number;
  railing_post_spacing?: number;
  railing_width_dim?: number;
  railing_color?: string;
  railing_solid_above?: boolean;
  railing_wall_start?: number;
};

export type WorkspaceStatus =
  | "idle"
  | "extracting"
  | "building"
  | "ready"
  | "error";

export type CameraMode = "orbit" | "walk" | "topdown";

export interface RoomConfig {
  roomId: string;
  wallColor: string;
  floorMaterial: FloorMaterial;
}

export interface WorkspaceConfig {
  rooms: RoomConfig[];
  ambientIntensity: number; // 0.5 – 4.0
  wallRoughness: number; // 0.1 – 1.0
  showFurniture: boolean;
  showLabels: boolean;
  fogEnabled: boolean;
}

// export type DoorStyle =
//   | "wood_oak"
//   | "wood_dark"
//   | "wood_white"
//   | "glass_frosted"
//   | "glass_clear"
//   | "metal_steel"
//   | "panel_white";

export interface WorkspaceConfig {
  rooms: RoomConfig[];
  ambientIntensity: number;
  wallRoughness: number;
  showFurniture: boolean;
  showLabels: boolean;
  fogEnabled: boolean;
  doorStyle: DoorStyle; // ← add this
}

export const DEFAULT_WORKSPACE_CONFIG: WorkspaceConfig = {
  rooms: [],
  ambientIntensity: 1.5,
  wallRoughness: 0.82,
  showFurniture: true,
  showLabels: true,
  fogEnabled: true,
  doorStyle: "glass_clear", // ← add this
};
