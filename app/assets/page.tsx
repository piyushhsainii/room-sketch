import type { Metadata } from 'next';
import AssetLibrary from '@/components/assets/AssetLibrary';
import { getAssetCatalog } from '@/lib/assets/catalog';

// Refresh the badge clock without a redeploy.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Asset library',
  description: 'Explore RoomSketch materials, furniture, light fixtures, and architectural assets by category.',
  alternates: { canonical: '/assets' },
};

export default function AssetsPage() {
  return <AssetLibrary assets={getAssetCatalog()} asOf={Date.now()} />;
}
