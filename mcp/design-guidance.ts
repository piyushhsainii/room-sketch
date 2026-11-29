export const DESIGN_GUIDANCE = {
  workflow: [
    'Stairs: search_catalog kind stairs or stair_railings, then get_build_schema add_stair,update_stair. Choose straight, L, U, spiral, ramp or elevator to fit the available footprint. Turning stairs need room for both flights and a landing; spiral width and depth are the same diameter. Set tread.mode closed or floating and configure railing.enabled, side, style, height, postSpacing, railingWidth and perFlight overrides explicitly. Styles are baluster, glass, cable, solid-panel and criss-cross. Use update_stair to change geometry/configuration while preserving its ID. Keep a clear approach, arrival and passage beside the flight; verify requested_routes. Native WebGL is authoritative for detailed stairs and railings; schematic previews simplify non-straight flights.',
    'Create roofs with set_roof: flat, gable, hip or shed, visible=true, pitch in degrees, ridgeAxis x/z, overhang, thickness, color and a catalog material from domain roof. Automatic coverage follows rooms across storeys. For crossed gables or separate wings, supply up to 32 rectangular sections with unique IDs and host floorId references; sections replace automatic coverage. Preview exterior or iso_3d to review roofs, and cutaway to inspect interiors.',
    'For a complete workspace, use get_build_schema for required operation fields. Call preview_workspace_build with preview_view and preview_floor to inspect the actual staged plan. Resolve findings before save_workspace_build. Pass the same build input and preview token without the preview controls, then verify the saved revision and floors.',
    'Send the original request_text plus each requested object, effect, and material with its qualifiers in requested_requirements. Read the checklist from preview_changes and apply_changes, including the evidence for each placed or approximated item. Report every unresolved item to the user.',
    'Resolve each requirement in order: exact catalog entry, suitable variant or material swap, then a custom object proposal. Relay proposals to the user and wait for their confirmation. A flagged placeholder is an option only after the user declines a proposal.',
    'Start with activities, capacity, entrances, daylight, storage and circulation. Keep public, staff and service flows distinct when the brief calls for it. Reuse existing geometry and assets where they fit.',
    'Reserve paths, door swings and working clearances before furnishing. Check the actual footprint and height of each object. Put wall-backed storage along usable walls and keep power, plumbing and service access in mind without assuming their locations.',
    'For a fortress or historic monument, plan the clear interior dimensions after wall thickness. Use requested_routes to verify clear paths between the entrance, main rooms, stair approaches and landings at occupied scale. Build tall ramparts and gate walls with add_wall or update_wall and use opening-archway, with height measured to the crown.',
    'Choose the nearest catalog piece first. Use a resizable preset when the form fits and custom_model when a bespoke assembly matters. Use metre dimensions and consistent finishes. Use height_offset for objects supported by counters or shelving.',
    'Check daylight, sightlines, glare, paths and object overlaps in the preview. Treat the schematic as a layout check and the fixture intensities as visual values, not measured illuminance or code compliance.',
    'Read workspace_review with every preview. Resolve blocking findings, use suggested operations where they fit the brief, and preview again. For a saved workspace, review_workspace explains findings and preview_workspace_repairs stages deterministic surface repairs.',
    'Use auto_repair for a draft that may need deterministic site trims. Keep the same setting when applying the signed preview. Use require_ready on final handoff and include the explicit requirements the handoff must satisfy.',
    'If editor_review_render is available, use render_editor_review on the same draft and check the proposal hash, images and asset fallbacks. Use cutaway, exterior and eye-level views for handoffs.',
  ],
  objects: [
    'Focused work: pair work surfaces with task chairs and reachable storage. Keep monitors near side light, away from direct glare. Use dividers for visual privacy while preserving routes.',
    'Meetings, training and studios: choose movable chairs and tables around the activity. Leave a clear presentation or production zone. Use open shelving for accessible supplies and enclosed storage to reduce visual clutter.',
    'Retail, reception and hospitality: position counters where staff can see the entrance and check queue space separately from circulation. Put displays where customers can approach them. Keep product, seating and service footprints distinct.',
    'Residential, wellness and waiting: use quieter seating groups with task light at reading or care positions. Keep rest, washing and storage functions separate where the brief allows.',
    'Outdoor: use sidewalks for pedestrian connections and umbrellas over seating. Place the canopy and its base clear of circulation, and keep other street furniture out of the route.',
  ],
  surfaces: [
    'Choose a surface by domain first. Use list_materials with domain and a query such as stone or marble. Use exterior for facade finishes and stairs for tread finishes. Use update_stair on existing stairs and confirm the saved material_id.',
    'Use an appropriate tile or other hard-surface visual in wet and clean-up areas, tougher-looking hard finishes along busy routes, and wood or textile visuals in quieter dry areas. Confirm real slip, cleanability and acoustic performance separately from appearance.',
    'Use matte paint or plaster as a quiet field. Reserve slats, masonry, pattern or saturated color for intentional accent walls and wayfinding. Keep work and display backgrounds simple when contrast matters.',
    'Clear glazing supports daylight and sightlines. Frosted glazing suits visual privacy where daylight is still useful. Use smoked glazing for deliberate tint and review its effect in the scene.',
  ],
  textures: [
    'Use texture scale and direction to support the actual material. Check plank, tile and slat repetition against opening sizes and normal viewing distance. Pair a strong texture with quieter neighboring surfaces.',
    'Prefer a low-sheen visual for work surfaces and display backdrops when reflections compete with the task. Use reflective finishes sparingly to emphasize a deliberate feature.',
    'The textured flag indicates a visual map. Roughness controls the appearance of reflections. Real-world abrasion, acoustics, hygiene and slip resistance require separate verification.',
  ],
  lighting: [
    'Start with existing daylight and low-level ambient fill. Layer general, task and accent light as needed. Use the scene sun controls to check daylight direction and compare daytime and evening appearance.',
    'Recessed fixtures provide general coverage without a low-hanging object. Pendants belong above a defined table, counter or focal point. Use floor lamps near chairs, and check fixture and cable footprints against the route.',
    'Use sconces for wall light and vertical rhythm, shelf strips for linear display or task lighting, track for flexible coverage and spots for focal accents. Use outdoor bollards along paths where low fixtures make sense.',
    'Start with catalog anchor, height and intensity defaults, then adjust a layer at a time. Keep work and care areas evenly lit, soften lounge lighting and avoid direct reflections in screens and glazing.',
    'When RGB shelf-strip support is enabled, use a room edge at baseboard or cove level, or an approved furniture host. Preview set_lighting_mood to recolor strips in one room, or update_light to change an individual strip.',
  ],
} as const;

export const GUIDANCE_TOPICS = ['workflow', 'objects', 'surfaces', 'textures', 'lighting'] as const;

export const WORKSPACE_BRIEF = `Start with the purpose, activities, users and existing constraints. Read get_capabilities, get_design_guidance and the project revision when editing. Plan circulation before furnishing and use search_catalog for supported materials and fixtures. For every new build, send the same design_brief in preview_changes and apply_changes. State the building type, style, mood, floor and wall materials, facade and roof finishes, outdoor access and seating intent, and general, task, accent and decorative lighting intent. Put concrete material and fixture choices in the operations where supported. Review completed finishes and reasons for skipped items before applying. Save only as authorized.`;
