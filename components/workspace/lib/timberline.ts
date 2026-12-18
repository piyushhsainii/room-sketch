import pack from './timberline.json'

export type TimberlineId = keyof typeof pack
export function timberline(type: string) {
  return Object.hasOwn(pack, type) ? pack[type as TimberlineId] : undefined
}
export function timberlinePlacement(id: string) {
  if (id === 'timberline_pendant') return 'ceiling' as const
  if (id === 'timberline_order' || id === 'timberline_pickup') return 'against_wall' as const
  if (id === 'timberline_espresso' || id === 'timberline_pastry') return 'on_surface' as const
  if (id === 'timberline_deck') return 'floor_layer' as const
  if (id === 'timberline_parasol' || id === 'timberline_terrace_set' || id === 'timberline_shaded_set') return 'outside' as const
  return 'floor' as const
}
export const timberlinePlacementLabels = {
  ceiling: 'Ceiling pendant (set height to suit the ceiling)',
  against_wall: 'Wall plaque', on_surface: 'Place on a counter',
  floor_layer: 'Floor platform', outside: 'Terrace or patio', floor: 'Floor',
}
