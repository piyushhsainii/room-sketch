# Shared wall editing and building hierarchy

## Plan

1. Use one immutable wall-move operation for rectangular wall dragging, corner resizing and numeric room dimensions. Discover overlapping collinear room boundaries, move adjoining boundaries together, carry coincident polygon wall nodes, constrain room sizes and keep hosted openings inside their walls. Keep edits within the existing floor history and persistence model.
2. Expose a searchable building browser in the editor's Scene panel. Organize floors into rooms (rectangular and polygonal), with walls, openings and contained objects beneath them. Show unassigned objects at floor level. Selection switches floors and uses the existing properties inspector.
3. Verify geometry using physical wall compilation and opening projection regressions, hierarchy membership tests, TypeScript and the editor suite.

## Boundaries

This change preserves the saved document format. Shared rectangular wall moves carry overlapping polygon edges; arbitrary polygon vertex reshaping remains the existing node editor's operation. Room containment in the browser is derived from object centers, not saved ownership. Renderers, collision checks and exports continue to consume the existing shared geometry.

## Implemented behavior

- Wall dragging, rectangular corner handles, numeric width/depth and wall-position controls use `shared-wall-editing.ts`. A connected collinear partition resizes adjoining rectangular rooms and carries overlapping polygon wall edges. Minimum sizes, perpendicular opening spans and dimension locks constrain the operation. Openings stay hosted, and groups on shortened rectangular walls preserve their spacing.
- Scene → Building lists floors, rectangular/polygon rooms, walls, openings and objects. Search retains parent context. Selecting an object switches floors and displays its existing inspector below the browser. Canvas selections reveal their hierarchy. Scene materials remain available in a collapsible section.
- Properties changes record floor history; label selections have an editable inspector. Numeric room origins are labeled West wall / North wall to make their boundary-editing behavior explicit.
- Regression coverage includes physical wall compilation, shared opening projection, export coordinates, minimum sizes, locks, mixed walls, save conversion, undo/redo, hierarchy ownership/search and server-rendered browser controls. Interactive browser acceptance has not been run for this change.
