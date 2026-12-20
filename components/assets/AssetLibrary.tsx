'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ArrowRight, Armchair, Box, Check, ChevronDown, Copy, DoorOpen, Layers, Lightbulb, PanelTop, Plus, Search, SlidersHorizontal, Trees, X } from 'lucide-react';
import { isCurtain } from '@/components/workspace/lib/curtain-placement';
import { RoomSketchLogo } from '@/components/ui/RoomSketchLogo';
import { GROUPS, type Asset, type AssetGroup } from '@/lib/assets/types';
import { isNewAsset, newestAssets } from '@/lib/assets/recency';
import styles from './AssetLibrary.module.css';

const SofaViewer = dynamic(() => import('./SofaViewer'), { ssr: false, loading: () => <div role="status" aria-label="Loading viewer" className="ra-skeleton aspect-square w-full rounded-xl" /> });

const GROUP_ICONS = { Materials: Layers, Furniture: Armchair, Lighting: Lightbulb, Architecture: DoorOpen, Outdoor: Trees };
const DESCRIPTIONS: Record<AssetGroup, string> = { Materials: 'Surfaces, textures & finishes', Furniture: 'Objects for everyday spaces', Lighting: 'Fixtures for every atmosphere', Architecture: 'Openings, levels & circulation', Outdoor: 'Landscape, terraces & streets' };
const categorySlug = (label: string) => label.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function AssetCarousel({ children, label }: { children: React.ReactNode; label: string }) {
  const track = useRef<HTMLUListElement>(null);
  const move = (direction: number) => track.current?.scrollBy({ left: direction * track.current.clientWidth * .8, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  return <div><div className={styles.carouselControls}><span>Swipe or scroll to explore</span><button aria-label={`Previous ${label}`} onClick={() => move(-1)}>←</button><button aria-label={`Next ${label}`} onClick={() => move(1)}>→</button></div><ul ref={track} className={styles.carousel} tabIndex={0} aria-label={label} onKeyDown={event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1); } }}>{children}</ul></div>;
}

function Preview({ asset, large = false }: { asset: Asset; large?: boolean }) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const Icon = asset.category.includes('windows') ? PanelTop : GROUP_ICONS[asset.group] ?? Box;
  return <span className={styles.preview} data-material={asset.group === 'Materials'} data-large={large} style={{ backgroundColor: asset.group === 'Materials' ? asset.color : undefined }}>
    {asset.image && failedImage !== asset.image
      ? <Image src={asset.image} alt="" fill sizes={large ? '320px' : '(max-width: 599px) 45vw, 200px'} className={asset.group === 'Materials' ? styles.texture : styles.object} onError={() => setFailedImage(asset.image!)} />
      : asset.group !== 'Materials' && <span className={styles.parametric}><Icon size={large ? 76 : 44} strokeWidth={1} aria-hidden="true" /><span>Parametric asset</span></span>}
  </span>;
}

function AssetCard({ asset, asOf, selected, onSelect }: { asset: Asset; asOf: number; selected: boolean; onSelect: (asset: Asset) => void }) {
  const fresh = isNewAsset(asset, asOf);
  return <li><button className={styles.asset} aria-pressed={selected} aria-label={`Inspect ${asset.name}${fresh ? ', new asset' : ''}`} onClick={() => onSelect(asset)}>
    <span className={styles.assetVisual}><Preview asset={asset} />{fresh && <span className={styles.newBadge} aria-hidden="true">New</span>}{selected && <span className={styles.selectedCheck}><Check size={13} strokeWidth={2} aria-hidden="true" /></span>}</span>
    <span className={styles.assetName}>{asset.name}</span>
    <span className={styles.assetMeta}>{asset.group === 'Materials' ? asset.properties.find(p => p[0] === 'Surface')?.[1] : asset.modelUrl ? 'View in 3D' : asset.image ? '3D asset' : 'Parametric'}</span>
  </button></li>;
}

function AssetDetails({ asset, interactive = false }: { asset: Asset; interactive?: boolean }) {
  const [copiedId, setCopiedId] = useState('');
  const [copyFailed, setCopyFailed] = useState(false);
  async function copyId() {
    try { await navigator.clipboard.writeText(asset.sourceId); setCopiedId(asset.id); setCopyFailed(false); }
    catch { setCopyFailed(true); }
  }
  return <div className={interactive && asset.modelUrl ? styles.dialogSplit : undefined}>
    <div className={styles.detailPreview}>{interactive && asset.modelUrl
      ? <SofaViewer url={asset.modelUrl} name={asset.name} poster={asset.image}
          curtain={isCurtain(asset.sourceId) ? asset.sourceId : undefined} />
      : <Preview key={asset.id} asset={asset} large />}</div>
    <div className={styles.detailBody}>
    <p className={styles.eyebrow}>{asset.group} / {asset.categoryLabel}</p>
    <h2 className={styles.detailTitle}>{asset.name}</h2>
    <p className={styles.detailDescription}>{asset.description}</p>
    <div className={styles.propertyList}>
      <details open><summary>Asset details<Plus size={18} aria-hidden="true" /></summary><dl>{asset.properties.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details>
      <details><summary>How to use<Plus size={18} aria-hidden="true" /></summary><p>Open a project, then find {asset.group === 'Materials' ? 'this finish in the material picker for a compatible surface' : `this asset in the ${asset.group.toLowerCase()} tools`}. Select it there to apply or place it in your scene.</p></details>
    </div>
    <Link href="/projects/new" className={styles.primary}>Open the editor<ArrowRight size={16} aria-hidden="true" /></Link>
    <button className={styles.copy} onClick={copyId}><Copy size={14} aria-hidden="true" />{copiedId === asset.id ? 'Asset ID copied' : 'Copy asset ID'}</button>
    <p role="status" className={styles.copyStatus}>{copyFailed ? 'Copy unavailable. You can select the ID below.' : ''}</p>
    <code className={styles.assetId}>{asset.sourceId}</code>
    </div>
  </div>;
}

export default function AssetLibrary({ assets, asOf, categoryPage = false }: { assets: Asset[]; asOf: number; categoryPage?: boolean }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'featured' | 'newest'>('featured');
  const [group, setGroup] = useState<AssetGroup | 'All'>('All');
  const [category, setCategory] = useState('All');
  const [finish, setFinish] = useState('All');
  const [maxWidth, setMaxWidth] = useState('');
  const finishes = Array.from(new Set(assets.flatMap(a => a.properties.filter(([key]) => /finish|texture|surface/i.test(key)).map(([,value]) => value)))).sort();
  const [selectedId, setSelectedId] = useState<string>();
  const [inspecting, setInspecting] = useState<Asset | null>(null);
  const match = inspecting && /^(sofa|armchair)_/.test(inspecting.sourceId) ? assets.find(item => item.modelUrl && item.sourceId === (inspecting.sourceId.startsWith('armchair_')
    ? inspecting.sourceId.replace(/^armchair_/, 'sofa_') : inspecting.sourceId.replace(/^sofa_/, 'armchair_'))) : undefined;
  const dialog = useRef<HTMLDialogElement>(null);

  const categories = useMemo(() => Array.from(new Set(assets.map(a => a.category))).map(id => ({ id, label: assets.find(a => a.category === id)!.categoryLabel, group: assets.find(a => a.category === id)!.group, count: assets.filter(a => a.category === id).length })), [assets]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return assets.filter(a => (group === 'All' || a.group === group) && (category === 'All' || a.category === category) && (finish === 'All' || a.properties.some(([,value]) => value === finish)) && (!maxWidth || (() => { const size = a.properties.find(([key]) => /width|size|footprint/i.test(key)); if (!size) return false; const width = parseFloat(size[1]); return width <= Number(maxWidth) * (size[1].includes('cm') ? 100 : 1); })()) && (!term || [a.name, a.sourceId, a.categoryLabel, a.group, ...(a.aliases ?? []), ...a.properties.map(p => p.join(' '))].join(' ').toLocaleLowerCase().includes(term)));
  }, [assets, query, group, category, finish, maxWidth]);
  const ordered = useMemo(() => sort === 'newest' ? newestAssets(filtered, asOf) : filtered, [filtered, sort, asOf]);
  const selected = ordered.find(asset => asset.id === selectedId) ?? ordered[0];
  const sections = categories.map(c => ({ ...c, assets: filtered.filter(a => a.category === c.id) })).filter(c => c.assets.length);

  function chooseGroup(next: AssetGroup | 'All') { setGroup(next); setCategory('All'); }
  const selectAsset = useCallback((asset: Asset) => {
    setSelectedId(asset.id);
    if (asset.modelUrl || window.matchMedia('(max-width: 1099px)').matches) {
      setInspecting(asset);
      if (!dialog.current?.open) dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    }
  }, []);
  const renderCard = (asset: Asset) => <AssetCard key={asset.id} asset={asset} asOf={asOf} selected={selected?.id === asset.id} onSelect={selectAsset} />;

  function reset() { setQuery(''); setGroup('All'); setCategory('All'); setFinish('All'); setMaxWidth(''); setSort('featured'); }

  return <div className={styles.page}>
    <a className={styles.skip} href="#asset-catalog">Skip to assets</a>
    <header className={styles.header}><Link href="/" aria-label="RoomSketch home"><RoomSketchLogo width={136} /></Link><nav aria-label="Main navigation"><Link href="/dashboard">Projects</Link><Link href="/community">Community</Link><Link href="/assets" aria-current="page">Assets</Link></nav><Link href="/projects/new" className={styles.headerCta}>Start designing<ArrowRight size={16} aria-hidden="true" /></Link></header>
    <main className={styles.main}>
      <div className={styles.compactIntro}><h1>{categoryPage ? assets[0]?.categoryLabel : 'Good spaces start with the details.'}</h1><Link href="/assets">{categoryPage ? '← All assets' : `${assets.length} assets to explore`}</Link></div>
      <div className={styles.toolbar}>
        <div className={styles.search}><Search size={18} aria-hidden="true" /><input type="search" aria-label="Search assets" placeholder="Search furniture, objects, finishes…" value={query} onChange={e => setQuery(e.target.value)} />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={16} /></button>}</div>
        <div className={styles.sortControls}>
          <label htmlFor="asset-sort">Sort by</label>
          <select id="asset-sort" value={sort} onChange={e => setSort(e.target.value === 'newest' ? 'newest' : 'featured')}>
            <option value="featured">Featured</option>
            <option value="newest">Newest</option>
          </select>
        </div>
        <span className={styles.resultCount} role="status">{filtered.length} {filtered.length === 1 ? 'asset' : 'assets'}</span>
      </div>
      {categoryPage && <div className={styles.facets}><label>Texture / finish<select value={finish} onChange={e => setFinish(e.target.value)}><option value="All">All finishes</option>{finishes.map(value => <option key={value}>{value}</option>)}</select></label><label>Maximum width (m)<input type="number" min="0" step="0.1" placeholder="Any size" value={maxWidth} onChange={e => setMaxWidth(e.target.value)} /></label><button onClick={reset}>Clear filters</button></div>}
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label="Asset categories"><p className={styles.eyebrow}>Browse library</p><button className={styles.all} aria-pressed={group === 'All' && category === 'All'} onClick={() => chooseGroup('All')}><Box size={17} strokeWidth={1.5} />All assets<span>{assets.length}</span></button>
          {GROUPS.map(g => { const Icon = GROUP_ICONS[g]; return <details key={g} open={group === 'All' || group === g} className={styles.categoryGroup}><summary><Icon size={17} strokeWidth={1.5} aria-hidden="true" />{g}<ChevronDown size={14} aria-hidden="true" /></summary><div><button aria-pressed={group === g && category === 'All'} onClick={() => chooseGroup(g)}>All {g.toLowerCase()}<span>{assets.filter(a => a.group === g).length}</span></button>{categories.filter(c => c.group === g).map(c => <button key={c.id} aria-pressed={category === c.id} onClick={() => { setGroup(g); setCategory(c.id); }}>{c.label}<span>{c.count}</span></button>)}</div></details>; })}
          <p className={styles.sidebarNote}>The same library you use in the editor.<br />Made to mix, match, and make your own.</p>
        </aside>
        <div className={styles.catalog} id="asset-catalog" tabIndex={-1}>
          <div className={styles.mobileFilters}><SlidersHorizontal size={16} aria-hidden="true" /><label>Category<select aria-label="Filter asset category" value={category} onChange={e => { setCategory(e.target.value); setGroup('All'); }}><option value="All">All categories</option>{GROUPS.map(g => <optgroup key={g} label={g}>{categories.filter(c => c.group === g).map(c => <option key={c.id} value={c.id}>{c.label} ({c.count})</option>)}</optgroup>)}</select></label></div>
          <div className={styles.groupTabs} aria-label="Asset type filters"><button aria-pressed={group === 'All'} onClick={() => chooseGroup('All')}>All</button>{GROUPS.map(g => <button key={g} aria-pressed={group === g} onClick={() => chooseGroup(g)}>{g}</button>)}</div>
          {sections.length === 0 ? <div className={styles.empty}><Search size={28} strokeWidth={1.2} aria-hidden="true" /><h2>No assets found</h2><p>Try a different name, material, or category.</p><button onClick={reset}>Clear filters<ArrowRight size={16} /></button></div> : sort === 'newest' ? <ul className={styles.grid} aria-label="Newest assets">{ordered.map(renderCard)}</ul> : sections.map(section => {
            return <section className={styles.section} key={section.id} aria-labelledby={`heading-${section.id}`}><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>{section.group}</p><h2 id={`heading-${section.id}`}><Link className={styles.categoryLink} href={`/assets/${categorySlug(section.label)}`}>{section.label}<ArrowRight size={18} aria-hidden="true" /><span>Browse all</span></Link><span>{section.assets.length}</span></h2></div><p>{DESCRIPTIONS[section.group]}</p></div>
              {categoryPage ? <ul className={styles.grid}>{section.assets.map(renderCard)}</ul> : <AssetCarousel label={section.label}>{section.assets.map(renderCard)}</AssetCarousel>}
            </section>;
          })}
        </div>
        {selected && <aside className={styles.inspector} aria-label="Selected asset"><div className={styles.inspectorTop}><span className={styles.eyebrow}>A closer look</span><span className={styles.selectedLabel}><span />Selected</span></div><AssetDetails key={selected.id} asset={selected} /></aside>}
      </div>
      <footer className={styles.footer}><span>Small details. Endless possibilities.</span><Link href="/projects/new">Make something yours<ArrowRight size={16} aria-hidden="true" /></Link></footer>
    </main>
    <dialog data-model={!!inspecting?.modelUrl} onClose={() => setInspecting(null)} className={styles.dialog} ref={dialog} aria-labelledby="mobile-asset-title"><div className={styles.dialogHeader}><h2 id="mobile-asset-title">{inspecting?.name ?? 'Asset preview'}</h2>
      {match && <button className={styles.match} onClick={() => selectAsset(match)}>View matching {match.sourceId.startsWith('armchair_') ? 'armchair' : 'sofa'}<ArrowRight size={15} aria-hidden="true" /></button>}
      <button onClick={() => dialog.current?.close()} aria-label="Close asset preview"><X size={20} /></button></div>{inspecting && <AssetDetails interactive key={inspecting.id} asset={inspecting} />}</dialog>
  </div>;
}
