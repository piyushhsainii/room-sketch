export const GROUPS = ['Furniture', 'Lighting', 'Architecture', 'Outdoor', 'Materials'] as const;
export type AssetGroup = typeof GROUPS[number];

export type Asset = {
  id: string;
  sourceId: string;
  /** UTC day this asset joined the library (YYYY-MM-DD). */
  addedOn?: string;
  aliases?: string[];
  name: string;
  group: AssetGroup;
  category: string;
  categoryLabel: string;
  modelUrl?: string;
  image?: string;
  color?: string;
  description: string;
  properties: [string, string][];
};
