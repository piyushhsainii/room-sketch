# Design Intelligence

## Review a layout

Open **Display → Design Intelligence** or **Display → Project tools → Design Intelligence**. The review uses the current draft and active floor. It runs in a Web Worker and does not save changes. Switch floors in the editor to review another level.

1. Choose a route width. Expand furniture targets to change the space reserved for storage, kitchen equipment, chair pullback, seating and bed access. These preferences are local to this review.
2. In **Issues**, select a finding to see the involved objects. **Locate** focuses the plan and selects the first item. **Clearance** shows functional zones and **Door swings** shows sampled hinged-leaf travel. Dashed orange zones indicate obstruction.
3. **Routes** starts at the first detected exterior opening, or an incoming stair arrival when there is no exterior opening. Click two points on the map to choose a custom route. The blue line shows the widest sampled route and the orange ring marks a bottleneck. **Heatmap** shows local clearance. A wide area may still be disconnected.
4. **Show in editor** displays review lines in the 2D and 3D views. Editing the floor invalidates the overlay. **Hide review overlay** clears it.
5. **Suggest move** tests nearby translations up to 1.2 m on the four plan axes. The search leaves anchored objects and hosts with dependent furniture or lights alone. A candidate must remove the selected issue, reduce total findings, avoid new findings and preserve measured route widths. Where routes are unverified, review the layout manually. **Apply move** adds one ordinary undoable edit. Closing or cancelling the preview leaves the plan unchanged.

### Interpretation and limits

- Measurements are heuristic, based on rotated rectangular footprints and vertical ranges. Rugs and supported objects have special handling. An edge tuck is allowed for supported chair/table combinations. Complex meshes, moving drawers, irregular furniture, soft materials and individual mobility needs can differ from the model.
- Clearance targets describe design preferences. They do not establish accessibility, egress or regulatory compliance. No single score substitutes for reviewing the individual conflicts.
- The grid uses 10 cm or 20 cm samples. Widths are capped at 2 m. Blocked means no path at least 40 cm wide was found to the sampled destination. A narrow door can read below its nominal width when the grid misses its centre. Door leaves are evaluated separately from open-door routes. Check critical dimensions manually.
- Routes cover room samples, stair landings and the first 50 functional areas. They do not simulate climbing stairs or moving an object through a building. Large grids and complex scenes have explicit limits. Suggestions are bounded local improvements, not a global layout solver.

## MCP usage

The existing read-only **check_layout** tool accepts an optional **design_review** object when scene inspection is enabled. Existing calls keep their previous result shape. Supply one floor for consistent scope. If omitted, the advanced section uses the active floor and the original checks still cover the project.

```json
{
  "project_id": "<project UUID>",
  "floor": "<floor ID>",
  "design_review": {
    "width": 0.9,
    "targets": { "storage": 0.9, "chair": 0.75 },
    "from": { "x": 1.2, "z": 2.1 },
    "to": { "x": 5.8, "z": 4.2 }
  }
}
```

Distances use metres. Omit endpoints for automatic entrance analysis. Findings are paged in groups of 50 using **offset**. Pass the zero-based **suggest_issue** index on the same revision to request a candidate move. A null suggestion means no candidate passed within the search budget. Check revision and object identity, then use the normal preview and save workflow. The review never writes a project.

## Landing page recommendations

**First experiment — a working demonstration immediately after the hero.** Keep the existing plan-to-3D introduction. Add a split image of the same furnished studio with a route and a short explanation of what limited the route. The heading could be **“Will the layout work when you move in?”** Follow it with **“Check door swings, see tight passages and try a furniture move before you commit.”** Use a direct link to the existing guest studio at [/projects/new?template=studio](/projects/new?template=studio) and label it **Explore the studio**. Only call it **Run a layout check** once the link opens the review automatically.

**Second experiment — demonstrate a decision.** Replace one generic feature card with a three-step interaction. Start with two overlapping tables, show the original dashed footprint, then preview the proposed 30 cm move. Give the visitor a before/after toggle. Pair it with a caption explaining that a real project requires confirmation and supports Undo. Use the synthetic fixture, not customer projects.

**Third experiment — show how the assistant works.** In the MCP section pair the prompt “Check the route from my front door to the desk at 90 cm” with the corresponding map, bottleneck and revision-safe preview. Label estimates and avoid promising compliance. Keep WebGL off the initial landing path. Use lightweight stills or SVG until someone chooses the interactive example.

Measure guest studio opens, completed first checks, preview acceptance, undo rate and reopened projects. Record counts only, excluding floor geometry, custom labels and coordinates.
