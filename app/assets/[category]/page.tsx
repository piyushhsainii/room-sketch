import { notFound } from 'next/navigation';
import AssetLibrary from '@/components/assets/AssetLibrary';
import { getAssetCatalog } from '@/lib/assets/catalog';

export const revalidate = 3600;

const slug = (label: string) => label.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export default async function AssetCategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const assets = getAssetCatalog().filter(asset => slug(asset.categoryLabel) === category);
  if (!assets.length) notFound();
  return <AssetLibrary assets={assets} asOf={Date.now()} categoryPage />;
}
