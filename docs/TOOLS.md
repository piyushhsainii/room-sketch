# Added MCP interfaces

All operations retain their existing names and inputs. Optional flags control registration. The text result retains legacy fields and adds ok, warnings, request_id and data where available. Legacy binary data stays at its original field. structuredContent.result always contains the original result.

| Tools | Main input fields | Result |
| --- | --- | --- |
| plan_workspace_design | source, decided | optional design questions and a structured plan schema |
| list_revisions | project_id, limit, cursor | revision metadata, bounded summary, next |
| get_revision | project_id, revision | parent/source/time and entity diff |
| get_build_activity | run_id, optional after_sequence and limit | owner-scoped confirmed operations, batch progress, checks, save outcomes and a summary of the returned page |
| get_changes_since | project_id, revision | current revision and bounded changes |
| restore_revision | project_id, revision, base_revision, request_id | new revision receipt |
| undo_last_agent_change | project_id, base_revision, request_id | guarded new revision receipt |
| get_catalog_item | id, optional kind | plan-accessible catalog metadata |
| list_materials | domain, style, limit, cursor | paginated material metadata |
| get_scene | project_id, floor, fields, limit, cursor | compact paginated entities |
| get_room_summary | project_id, room_id, floor | contents, finish/light/clearance estimates |
| check_layout | project_id, floor, rules | bounded deterministic issues |
| list_archetypes, get_archetype | optional archetype_id | versioned layout data |
| create_room_from_archetype | project_id, floor_id, archetype_id, x, z, optional dimensions | dry-run preview or saved receipt |
| furnish_room, apply_style | project_id, floor_id, room_id, archetype_id | dry-run preview or saved receipt |
| add_outdoor_terrace | project_id, floor_id, room_id | dry-run preview or saved receipt |
| set_lighting_mood | project_id, floor_id, room_id, mood | dry-run preview or saved receipt |
| propose_custom_object | project_id, bounded dimensions, name, intent, parts, palette | signed proposal and owner approval URL |
| create_custom_object, update_custom_object | approved proposal_id | durable asset ID/version |
| get_custom_object, delete_custom_object | project_id, asset_id | spec/download or archive result |
| render_preview | project_id, views, floor, mode, size, camera, optional operations and brief | capped PNG image blocks and schematic fallback |
| start_job, export_project | project_id, format, scope, floor | durable job ID |
| get_job | job_id | status/progress and signed download URL |
| duplicate_project | project_id, name, request_id | new private project |
| rename_project, archive_project | project_id and name or archived | updated project metadata |

Intent tools default dry_run to true. Writes need the preview base_revision and a UUID request_id. create_project accepts the optional templates gaming-room, cafe, studio-apartment and home-office.

New operation fields include move_furniture delta_x/delta_z, expected_position, if_unmoved and expected_hash. update/delete operations accept expected_hash where implemented. RGB strips accept mode and indoor_anchor. update_light edits strip color/intensity/mode, and set_lighting_mood applies room presets.

Versioned resources use roomsketch://v1/ with design-rules, material-index, archetype-index, catalog-overview and tool-usage.
