import { createHash } from 'node:crypto';
import studio from '@/components/workspace/lib/studio.json';
import sofas from '@/components/workspace/lib/sofas.json';
import { furnitureCatalog, materialCatalog } from './catalog';

const themes = [
  { name: 'Quiet coastal', match: /coastal|scandi|light oak|japandi/i, finish: /oak|linen|cream|cane|sand|ivory|rattan/i, exterior: /plaster|paint|timber|wood/i, accent: 'sea glass',
    palette: { dominant: '#F1EEE4', secondary: '#AE8960', accent: '#356B70' }, floors: ['wood-floor-043', 'wood-floor-021', 'wood-floor-038'] },
  { name: 'Walnut library', match: /traditional|walnut|mid.?century/i, finish: /walnut|leather|brass|cognac|teak|chocolate/i, exterior: /stone|plaster|brick/i, accent: 'ochre',
    palette: { dominant: '#EFE4D4', secondary: '#714735', accent: '#AC682D' }, floors: ['wood-floor-024', 'wood-floor-060', 'wood-floor-009'] },
  { name: 'Gallery loft', match: /loft|industrial|concrete/i, finish: /steel|black|charcoal|metal|leather|concrete/i, exterior: /concrete|brick|metal/i, accent: 'rust',
    palette: { dominant: '#E1E0DC', secondary: '#514944', accent: '#A14C32' }, floors: ['concrete-smooth', 'wood-floor-024', 'wood-floor-038'] },
  { name: 'Garden house', match: /organic|earthy|garden|mediterranean/i, finish: /moss|sage|olive|terracotta|cane|oak|clay/i, exterior: /stucco|stone|plaster|paint/i, accent: 'olive',
    palette: { dominant: '#EFE9D9', secondary: '#985E43', accent: '#506343' }, floors: ['wood-floor-009', 'wood-floor-043', 'wood-floor-060'] },
];

export function interiorScheme(seed: string, style: string) {
  const hash = createHash('sha256').update(JSON.stringify([seed, 'theme', ''])).digest('hex');
  const match = themes.findIndex(t => t.match.test(style));
  const index = match >= 0 ? match : seed ? parseInt(hash[0], 16) % themes.length : 3;
  const { floors, palette } = themes[index];
  const offset = seed ? parseInt(hash.slice(1, 5), 16) : 0;
  return { theme: themes[index], palette, offset, floors: floors.map((_, i) => floors[(i + offset) % floors.length]) };
}

export function designOptions(seed: string, style: string, full: boolean) {
  // Stable per role so extending one collection doesn't reshuffle unrelated rooms.
  const rank = (role: string, id: string) => createHash('sha256').update(JSON.stringify([seed, role, id])).digest('hex');
  function sample<T extends { id: string }>(role: string, items: T[], preferred: (item: T) => boolean, count = 2) {
    return items.map(item => ({ item, score: Number(!preferred(item)) + rank(role, item.id) }))
      .sort((a,b) => a.score.localeCompare(b.score)).slice(0,count).map(({item}) => item.id);
  }
  const { theme, palette, floors } = interiorScheme(seed, style);
  const materials = materialCatalog(full, true);
  function surfaces(role: string, domain: 'floor' | 'wall', pattern: RegExp) {
    const pool = materials.filter(m => m.domains.includes(domain) && pattern.test(m.id + ' ' + m.label));
    return sample(role, pool, m => m.textured);
  }
  const groups = new Map<string, { id: string; finish: string }[]>();
  const available = new Set(furnitureCatalog().map(x => x.id));
  for (const [id, model] of Object.entries({...studio, ...sofas})) {
    if (!available.has(id) || id.startsWith('armchair_') || id === 'studio_dining_outdoor') continue;
    const group = 'group' in model ? model.group : 'sofas';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push({id, finish: model.finish});
  }
  const furniture = Object.fromEntries(Array.from(groups, ([group, items]) =>
    [group, sample(group, items, m => theme.finish.test(m.finish), group === 'styling' ? items.length : group === 'beds' ? 6 : 2)]));
  furniture.armchairs = furniture.sofas?.map(id => id.replace(/^sofa_/, 'armchair_')).filter(id => available.has(id)) ?? [];
  const layouts = ['Window reading nook and inward-facing conversation group', 'Media wall and offset lounge with dining beside the kitchen',
    'Paired seats framing a view and a low bookcase defining the dining zone', 'Floating sofa with a clear passage behind and a wall-side dining bench'];
  return { variation_seed: seed, concept: theme.name, accent: theme.accent, palette,
    layout_idea: layouts[parseInt(rank('layout','')[0],16) % layouts.length], furniture,
    materials: { dry: full ? floors : ['wood'], wet: surfaces('wet','floor',/^tiles-(007|038|095|084|072|030)-/i),
      kitchen: surfaces('prep','floor',/^(tiles-(038|008|030)-|concrete-smooth)/i), exterior: surfaces('outside','wall',theme.exterior),
      walls: full ? ['wood-slat-oak', 'fabric-panel-tan', 'paint'] : ['wood', 'paint'] } };
}
