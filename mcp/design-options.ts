import { createHash } from 'node:crypto';
import studio from '@/components/workspace/lib/studio.json';
import sofas from '@/components/workspace/lib/sofas.json';
import { furnitureCatalog, materialCatalog } from './catalog';

const themes = [
  { name: 'Quiet coastal', match: /coastal|scandi|light oak|japandi/i, finish: /oak|linen|cream|cane|sand|ivory|rattan/i, floor: /oak|wood|parquet/i, exterior: /plaster|paint|timber|wood/i, accent: 'sea glass' },
  { name: 'Walnut library', match: /traditional|walnut|mid.?century/i, finish: /walnut|leather|brass|cognac|teak|chocolate/i, floor: /walnut|parquet|wood/i, exterior: /stone|plaster|brick/i, accent: 'ochre' },
  { name: 'Gallery loft', match: /loft|industrial|concrete/i, finish: /steel|black|charcoal|metal|leather|concrete/i, floor: /concrete|stone|terrazzo/i, exterior: /concrete|brick|metal/i, accent: 'rust' },
  { name: 'Garden house', match: /organic|earthy|garden|mediterranean/i, finish: /moss|sage|olive|terracotta|cane|oak|clay/i, floor: /wood|stone|travertine|terracotta/i, exterior: /stucco|stone|plaster|paint/i, accent: 'olive' },
];

export function designOptions(seed: string, style: string, full: boolean) {
  // Stable per role so extending one collection doesn't reshuffle unrelated rooms.
  const rank = (role: string, id: string) => createHash('sha256').update(JSON.stringify([seed, role, id])).digest('hex');
  function sample<T extends { id: string }>(role: string, items: T[], preferred: (item: T) => boolean, count = 2) {
    return items.map(item => ({ item, score: Number(!preferred(item)) + rank(role, item.id) }))
      .sort((a,b) => a.score.localeCompare(b.score)).slice(0,count).map(({item}) => item.id);
  }
  const theme = themes.find(t => t.match.test(style)) ?? themes[parseInt(rank('theme','')[0],16) % themes.length];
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
    [group, sample(group, items, m => theme.finish.test(m.finish), group === 'styling' ? items.length : 2)]));
  furniture.armchairs = furniture.sofas?.map(id => id.replace(/^sofa_/, 'armchair_')).filter(id => available.has(id)) ?? [];
  const layouts = ['Window reading nook and inward-facing conversation group', 'Media wall and offset lounge with dining beside the kitchen',
    'Paired seats framing a view and a low bookcase defining the dining zone', 'Floating sofa with a clear passage behind and a wall-side dining bench'];
  return { variation_seed: seed, concept: theme.name, accent: theme.accent,
    layout_idea: layouts[parseInt(rank('layout','')[0],16) % layouts.length], furniture,
    materials: { dry: surfaces('dry','floor',theme.floor), wet: surfaces('wet','floor',/tile|terrazzo|porcelain/i),
      kitchen: surfaces('prep','floor',/tile|stone|concrete|terrazzo/i), exterior: surfaces('outside','wall',theme.exterior),
      walls: surfaces('walls','wall',/paint|plaster|limewash|stucco/i) } };
}
