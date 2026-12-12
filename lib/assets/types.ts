export type AssetGroup = 'Materials' | 'Furniture' | 'Lighting' | 'Architecture' | 'Outdoor';

export type Asset = {
  id: string;
  sourceId: string;
  name: string;
  group: AssetGroup;
  category: string;
  categoryLabel: string;
  image?: string;
  color?: string;
  description: string;
  properties: [string, string][];
};
