/** Data-only furniture knowledge shared by the renderer and MCP catalog. */
export const REFERENCE_FURNITURE_FAMILY = 'reference-modern-v1'
export const REFERENCE_FURNITURE_INFO: Record<string, string> = {
    sofa: 'Rounded sage upholstery, separate seat and back cushions, a contrasting pillow and short oak legs.',
    single_sofa: 'Compact upholstered armchair with soft arms, a contrasting pillow and short oak legs.',
    lounge_recliner: 'Soft upholstered lounge chair with rounded arms, back cushion and oak feet.',
    chair: 'Oak dining chair with an upholstered seat, open back and slender legs.',
    desk_chair: 'Dark task chair with padded seat and back, armrests and a five-spoke wheeled base.',
    stool_bar: 'Round oak seat on slender dark metal legs with a circular footrest.',
    desk: 'Light oak desktop on slender dark metal legs; workstation=true adds monitor, keyboard and mouse.',
    coffee_table: 'Rounded oak coffee table with lower shelf, book and small ceramic dish.',
    side_table: 'Round oak top on a slim pedestal with a broad circular base.',
    dining_table: 'Oval oak dining table with a central pedestal and broad circular foot.',
    bookcase: 'Tall open oak bookcase with six shelves and individually modeled books.',
    cabinet_bed: 'Low oak cabinet with separate doors, small handles and raised metal feet.',
    commode: 'Floating-style oak bathroom vanity with drawers, pale stone top, vessel basin and dark faucet.',
    bathtub: 'Freestanding oval ceramic tub with an open recessed basin, rounded rim, drain, faucet and draped towel.',
    toilet: 'Rounded pale ceramic toilet with a separate tank, seat, pedestal and flush button.',
    kitchen_cabinet_base: 'Muted sage base cabinet with separate doors, slim brass handles, recessed plinth and pale stone top.',
    kitchen_cabinet_wall: 'Pale upper cabinet with separate doors and small brass handles; set height_offset to mount above a counter.',
    kitchen_island: 'Three-door sage island with brass handles, recessed plinth and an overhanging pale stone worktop; stools are separate assets.',
    kitchen_sink: 'Sage sink cabinet with pale worktop, inset sink surface, drain and dark faucet.',
    kitchen_stove: 'Sage cooking cabinet with dark glass cooktop, four burner rings and separate oven front.',
}
export const REFERENCE_FURNITURE = new Set(Object.keys(REFERENCE_FURNITURE_INFO))

/** Grounded template bounds in metres; kept data-only for anchors and MCP.
 * Regression tests compare these values with the actual generated geometry. */
export const REFERENCE_FURNITURE_HEIGHTS: Record<string, number> = {
    sofa: .915, single_sofa: .915, lounge_recliner: .915,
    chair: .8483333333, desk_chair: .9433333333, stool_bar: .7775,
    desk: .7666666667, coffee_table: .4541666667, side_table: .54,
    dining_table: .75, bookcase: 1.9066666667, cabinet_bed: .7091666667,
    commode: .8, bathtub: .692, toilet: .795,
    kitchen_cabinet_base: .964, kitchen_cabinet_wall: .716,
    kitchen_island: .964, kitchen_sink: 1.21, kitchen_stove: .976,
}
