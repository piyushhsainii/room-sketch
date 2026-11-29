Roof settings and hall circulation
=================================

Whole-roof edits now update every explicit section for the edited property, including saved shape, pitch and axis overrides. Individual section edits retain their scope. Re-enabling a section after choosing no roof restores the building roof type as well.

Roof controls use a native modal dialog with a two-column desktop layout, single-column mobile layout, scrolling body and persistent actions. Escape, close and backdrop dismissal work. The dialog explains roof visibility in Solid versus X-Ray/Cutaway; Preview roof enables visibility, opens the 3D preview and switches to Solid.

Route analysis now treats stair footprints as obstacles so an aisle cannot be falsely verified through a flight. The house draft moves its existing straight stair to x=5.12 with width=0.85 m, retaining its 3.8 m run and 2.7 m rise. A nominal 0.93 m strip remains to the opposite hall boundary, approximately 0.9 m after wall / railing thickness. The kitchen doorway moves ahead of the flight (position=0.55, width=0.8 m). Both floors retain a sampled 0.85 m corridor route. These are design checks, not construction documentation.

Validated by the production build, TypeScript, editor and MCP regression suites, and native WebGL checks of actual geometry changes after whole-roof shape / pitch edits. Browser checks cover section isolation, mobile dialog bounds and persistent actions, Escape dismissal, and Preview roof restoring Solid geometry. One raster test timed out under concurrent browser / compiler load and passed when the MCP suite was rerun alone.
