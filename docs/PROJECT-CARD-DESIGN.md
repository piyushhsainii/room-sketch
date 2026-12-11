# Project card action-bar update

## Complete source

The full updated component is in `components/dashboard/ProjectCard.tsx`, shared tile behavior in `ProjectActionTile.tsx`, styles in `ProjectCard.module.css`, tokens in `project-card.tokens.css`, and Motion values in `project-card.motion.ts`. `ArchitectAgentMenu.tsx` adds an optional external trigger while preserving existing callers.

## Before / after

- Removed the visible metadata rows and AI strip; metadata is available in the title tooltip and More → Details. This keeps the card face focused on the project.
- Replaced the footer with five equal action tiles; Share and Unpublish no longer appear twice in More. This makes frequent actions directly available.
- Replaced the Open label with a circular arrow link, retaining the stretched target. This preserves native navigation and independent controls.
- Reserved two title lines, aligned all content at an 8px inset, and matched skeleton geometry. This keeps rows stable for long names.
- Added separate accent and neutral radial layers, a bottom-half mask, and 1.5% dither. This provides depth without obscuring media.
- Sparkles opens/closes the existing Architect panel, as requested in clarification; it does not pause agent jobs. Active dots and pressed state describe panel visibility.

## Gradient contrast

Generated with `node scripts/check-project-card-contrast.mjs --write`. Values use sRGB luminance after alpha compositing. Bounds assume **both radial peaks overlap at full hover opacity**, plus both black and white dither extremes. Real gradients are less intense. Text minimum is 4.5:1; icons and focus rings minimum 3:1. Active tile tint is composited over the gradient, including during hover.

| Theme | Panel state | Worst text | Worst icon / dot | Worst focus ring |
| --- | --- | --- | --- | --- |
| Light | AI closed | 6.03:1 | 3.54:1 | 4.21:1 |
| Light | AI open | 5.14:1 | 3.06:1 | 3.65:1 |
| Dark | AI closed | 8.01:1 | 4.39:1 | 4.39:1 |
| Dark | AI open | 5.22:1 | 3.12:1 | 3.12:1 |

## All checked pairs

| Theme | Pair / state | Foreground | Background | Computed | Minimum |
| --- | --- | --- | --- | --- | --- |
| Light | primary / page | #202820 | #dce1d8 | 11.40:1 | 4.5:1 |
| Light | secondary / page | #424d43 | #dce1d8 | 6.66:1 | 4.5:1 |
| Light | tertiary / page | #586359 | #dce1d8 | 4.73:1 | 4.5:1 |
| Light | focus ring / page | #315a3c | #dce1d8 | 5.95:1 | 3:1 |
| Light | primary / card | #202820 | #e9ede5 | 12.78:1 | 4.5:1 |
| Light | secondary / card | #424d43 | #e9ede5 | 7.46:1 | 4.5:1 |
| Light | tertiary / card | #586359 | #e9ede5 | 5.30:1 | 4.5:1 |
| Light | focus ring / card | #315a3c | #e9ede5 | 6.66:1 | 3:1 |
| Light | primary / well | #202820 | #f4f6f0 | 13.92:1 | 4.5:1 |
| Light | secondary / well | #424d43 | #f4f6f0 | 8.12:1 | 4.5:1 |
| Light | tertiary / well | #586359 | #f4f6f0 | 5.77:1 | 4.5:1 |
| Light | focus ring / well | #315a3c | #f4f6f0 | 7.26:1 | 3:1 |
| Light | primary / control | #202820 | #ffffff | 15.15:1 | 4.5:1 |
| Light | secondary / control | #424d43 | #ffffff | 8.84:1 | 4.5:1 |
| Light | tertiary / control | #586359 | #ffffff | 6.28:1 | 4.5:1 |
| Light | focus ring / control | #315a3c | #ffffff | 7.90:1 | 3:1 |
| Light | primary button | #ffffff | #315a3c | 7.90:1 | 4.5:1 |
| Light | AI Active | #315a3c | #e9ede5 | 6.66:1 | 4.5:1 |
| Light | published semantic | #245b35 | #e4efe4 | 6.77:1 | 4.5:1 |
| Light | error / destructive hover or confirmation | #9e2929 | #fceaea | 6.46:1 | 4.5:1 |
| Light | control border / raised control | #7e827e | #ffffff | 3.90:1 | 3:1 |
| Light | Draft / Uploaded overlay / dark render | #ffffff | #060606 | 20.29:1 | 4.5:1 |
| Light | Published overlay / dark render | #c1eac5 | #060606 | 15.31:1 | 4.5:1 |
| Light | Error overlay / dark render | #ffd4d4 | #060606 | 15.09:1 | 4.5:1 |
| Light | Draft / Uploaded overlay / near-white render | #ffffff | #5b5b5b | 6.74:1 | 4.5:1 |
| Light | Published overlay / near-white render | #c1eac5 | #5b5b5b | 5.09:1 | 4.5:1 |
| Light | Error overlay / near-white render | #ffd4d4 | #5b5b5b | 5.02:1 | 4.5:1 |
| Light | Draft / Uploaded overlay / white worst-case | #ffffff | #5c5c5c | 6.71:1 | 4.5:1 |
| Light | Published overlay / white worst-case | #c1eac5 | #5c5c5c | 5.06:1 | 4.5:1 |
| Light | Error overlay / white worst-case | #ffd4d4 | #5c5c5c | 4.99:1 | 4.5:1 |
| Dark | primary / page | #f4f7f2 | #151b17 | 16.18:1 | 4.5:1 |
| Dark | secondary / page | #d9e1d6 | #151b17 | 13.06:1 | 4.5:1 |
| Dark | tertiary / page | #bdcbb9 | #151b17 | 10.33:1 | 4.5:1 |
| Dark | focus ring / page | #a4d6a6 | #151b17 | 10.61:1 | 3:1 |
| Dark | primary / card | #f4f7f2 | #202922 | 13.86:1 | 4.5:1 |
| Dark | secondary / card | #d9e1d6 | #202922 | 11.19:1 | 4.5:1 |
| Dark | tertiary / card | #bdcbb9 | #202922 | 8.85:1 | 4.5:1 |
| Dark | focus ring / card | #a4d6a6 | #202922 | 9.09:1 | 3:1 |
| Dark | primary / well | #f4f7f2 | #303c32 | 10.69:1 | 4.5:1 |
| Dark | secondary / well | #d9e1d6 | #303c32 | 8.63:1 | 4.5:1 |
| Dark | tertiary / well | #bdcbb9 | #303c32 | 6.82:1 | 4.5:1 |
| Dark | focus ring / well | #a4d6a6 | #303c32 | 7.01:1 | 3:1 |
| Dark | primary / control | #f4f7f2 | #3e4b40 | 8.50:1 | 4.5:1 |
| Dark | secondary / control | #d9e1d6 | #3e4b40 | 6.87:1 | 4.5:1 |
| Dark | tertiary / control | #bdcbb9 | #3e4b40 | 5.43:1 | 4.5:1 |
| Dark | focus ring / control | #a4d6a6 | #3e4b40 | 5.58:1 | 3:1 |
| Dark | primary button | #17251a | #a4d6a6 | 9.69:1 | 4.5:1 |
| Dark | AI Active | #a4d6a6 | #202922 | 9.09:1 | 4.5:1 |
| Dark | published semantic | #c1eac5 | #2a4630 | 7.85:1 | 4.5:1 |
| Dark | error / destructive hover or confirmation | #ffd4d4 | #632c2c | 8.11:1 | 4.5:1 |
| Dark | control border / raised control | #abb2ab | #3e4b40 | 4.25:1 | 3:1 |
| Dark | Draft / Uploaded overlay / dark render | #ffffff | #060606 | 20.29:1 | 4.5:1 |
| Dark | Published overlay / dark render | #c1eac5 | #060606 | 15.31:1 | 4.5:1 |
| Dark | Error overlay / dark render | #ffd4d4 | #060606 | 15.09:1 | 4.5:1 |
| Dark | Draft / Uploaded overlay / near-white render | #ffffff | #5b5b5b | 6.74:1 | 4.5:1 |
| Dark | Published overlay / near-white render | #c1eac5 | #5b5b5b | 5.09:1 | 4.5:1 |
| Dark | Error overlay / near-white render | #ffd4d4 | #5b5b5b | 5.02:1 | 4.5:1 |
| Dark | Draft / Uploaded overlay / white worst-case | #ffffff | #5c5c5c | 6.71:1 | 4.5:1 |
| Dark | Published overlay / white worst-case | #c1eac5 | #5c5c5c | 5.06:1 | 4.5:1 |
| Dark | Error overlay / white worst-case | #ffd4d4 | #5c5c5c | 4.99:1 | 4.5:1 |
| Light | AI closed: primary / gradient bound | #202820 | #d2d7cf | 10.33:1 | 4.5:1 |
| Light | AI closed: secondary / gradient bound | #424d43 | #d2d7cf | 6.03:1 | 4.5:1 |
| Light | AI closed: rest tile icon / gradient bound | #424d43 | #c5cdc3 | 5.42:1 | 3:1 |
| Light | AI closed: focus / rest tile | #315a3c | #c5cdc3 | 4.84:1 | 3:1 |
| Light | AI closed: hover tile icon / gradient bound | #202820 | #bcc5ba | 8.54:1 | 3:1 |
| Light | AI closed: focus / hover tile | #315a3c | #bcc5ba | 4.45:1 | 3:1 |
| Light | AI closed: active tile icon / gradient bound | #315a3c | #b5c0b4 | 4.21:1 | 3:1 |
| Light | AI closed: focus / active tile | #315a3c | #b5c0b4 | 4.21:1 | 3:1 |
| Light | AI closed: unavailable tile icon / gradient bound | #586359 | #bcc5ba | 3.54:1 | 3:1 |
| Light | AI closed: focus / unavailable tile | #315a3c | #bcc5ba | 4.45:1 | 3:1 |
| Light | AI closed: primary / gradient bound | #202820 | #d6dad2 | 10.72:1 | 4.5:1 |
| Light | AI closed: secondary / gradient bound | #424d43 | #d6dad2 | 6.26:1 | 4.5:1 |
| Light | AI closed: rest tile icon / gradient bound | #424d43 | #c9d0c6 | 5.61:1 | 3:1 |
| Light | AI closed: focus / rest tile | #315a3c | #c9d0c6 | 5.01:1 | 3:1 |
| Light | AI closed: hover tile icon / gradient bound | #202820 | #bfc8bd | 8.84:1 | 3:1 |
| Light | AI closed: focus / hover tile | #315a3c | #bfc8bd | 4.61:1 | 3:1 |
| Light | AI closed: active tile icon / gradient bound | #315a3c | #b8c3b7 | 4.35:1 | 3:1 |
| Light | AI closed: focus / active tile | #315a3c | #b8c3b7 | 4.35:1 | 3:1 |
| Light | AI closed: unavailable tile icon / gradient bound | #586359 | #bfc8bd | 3.66:1 | 3:1 |
| Light | AI closed: focus / unavailable tile | #315a3c | #bfc8bd | 4.61:1 | 3:1 |
| Light | AI open: primary / gradient bound | #202820 | #bdc9bc | 8.81:1 | 4.5:1 |
| Light | AI open: secondary / gradient bound | #424d43 | #bdc9bc | 5.14:1 | 4.5:1 |
| Light | AI open: rest tile icon / gradient bound | #424d43 | #b1c0b2 | 4.66:1 | 3:1 |
| Light | AI open: focus / rest tile | #315a3c | #b1c0b2 | 4.16:1 | 3:1 |
| Light | AI open: hover tile icon / gradient bound | #202820 | #a9b9aa | 7.38:1 | 3:1 |
| Light | AI open: focus / hover tile | #315a3c | #a9b9aa | 3.85:1 | 3:1 |
| Light | AI open: active tile icon / gradient bound | #315a3c | #a3b5a5 | 3.65:1 | 3:1 |
| Light | AI open: focus / active tile | #315a3c | #a3b5a5 | 3.65:1 | 3:1 |
| Light | AI open: unavailable tile icon / gradient bound | #586359 | #a9b9aa | 3.06:1 | 3:1 |
| Light | AI open: focus / unavailable tile | #315a3c | #a9b9aa | 3.85:1 | 3:1 |
| Light | AI open: primary / gradient bound | #202820 | #c0cdc0 | 9.17:1 | 4.5:1 |
| Light | AI open: secondary / gradient bound | #424d43 | #c0cdc0 | 5.35:1 | 4.5:1 |
| Light | AI open: rest tile icon / gradient bound | #424d43 | #b5c3b5 | 4.83:1 | 3:1 |
| Light | AI open: focus / rest tile | #315a3c | #b5c3b5 | 4.32:1 | 3:1 |
| Light | AI open: hover tile icon / gradient bound | #202820 | #acbdad | 7.66:1 | 3:1 |
| Light | AI open: focus / hover tile | #315a3c | #acbdad | 3.99:1 | 3:1 |
| Light | AI open: active tile icon / gradient bound | #315a3c | #a7b8a8 | 3.78:1 | 3:1 |
| Light | AI open: focus / active tile | #315a3c | #a7b8a8 | 3.78:1 | 3:1 |
| Light | AI open: unavailable tile icon / gradient bound | #586359 | #acbdad | 3.17:1 | 3:1 |
| Light | AI open: focus / unavailable tile | #315a3c | #acbdad | 3.99:1 | 3:1 |
| Dark | AI closed: primary / gradient bound | #f4f7f2 | #343c35 | 10.52:1 | 4.5:1 |
| Dark | AI closed: secondary / gradient bound | #d9e1d6 | #343c35 | 8.49:1 | 4.5:1 |
| Dark | AI closed: rest tile icon / gradient bound | #d9e1d6 | #3d483e | 7.11:1 | 3:1 |
| Dark | AI closed: focus / rest tile | #a4d6a6 | #3d483e | 5.78:1 | 3:1 |
| Dark | AI closed: hover tile icon / gradient bound | #f4f7f2 | #445245 | 7.69:1 | 3:1 |
| Dark | AI closed: focus / hover tile | #a4d6a6 | #445245 | 5.04:1 | 3:1 |
| Dark | AI closed: active tile icon / gradient bound | #a4d6a6 | #48584a | 4.61:1 | 3:1 |
| Dark | AI closed: focus / active tile | #a4d6a6 | #48584a | 4.61:1 | 3:1 |
| Dark | AI closed: unavailable tile icon / gradient bound | #bdcbb9 | #445245 | 4.91:1 | 3:1 |
| Dark | AI closed: focus / unavailable tile | #a4d6a6 | #445245 | 5.04:1 | 3:1 |
| Dark | AI closed: primary / gradient bound | #f4f7f2 | #384039 | 9.92:1 | 4.5:1 |
| Dark | AI closed: secondary / gradient bound | #d9e1d6 | #384039 | 8.01:1 | 4.5:1 |
| Dark | AI closed: rest tile icon / gradient bound | #d9e1d6 | #404c42 | 6.73:1 | 3:1 |
| Dark | AI closed: focus / rest tile | #a4d6a6 | #404c42 | 5.46:1 | 3:1 |
| Dark | AI closed: hover tile icon / gradient bound | #f4f7f2 | #475549 | 7.30:1 | 3:1 |
| Dark | AI closed: focus / hover tile | #a4d6a6 | #475549 | 4.79:1 | 3:1 |
| Dark | AI closed: active tile icon / gradient bound | #a4d6a6 | #4b5b4d | 4.39:1 | 3:1 |
| Dark | AI closed: focus / active tile | #a4d6a6 | #4b5b4d | 4.39:1 | 3:1 |
| Dark | AI closed: unavailable tile icon / gradient bound | #bdcbb9 | #475549 | 4.66:1 | 3:1 |
| Dark | AI closed: focus / unavailable tile | #a4d6a6 | #475549 | 4.79:1 | 3:1 |
| Dark | AI open: primary / gradient bound | #f4f7f2 | #465b48 | 6.86:1 | 4.5:1 |
| Dark | AI open: secondary / gradient bound | #d9e1d6 | #465b48 | 5.54:1 | 4.5:1 |
| Dark | AI open: rest tile icon / gradient bound | #d9e1d6 | #4d644f | 4.80:1 | 3:1 |
| Dark | AI open: focus / rest tile | #a4d6a6 | #4d644f | 3.90:1 | 3:1 |
| Dark | AI open: hover tile icon / gradient bound | #f4f7f2 | #536c55 | 5.34:1 | 3:1 |
| Dark | AI open: focus / hover tile | #a4d6a6 | #536c55 | 3.51:1 | 3:1 |
| Dark | AI open: active tile icon / gradient bound | #a4d6a6 | #577159 | 3.27:1 | 3:1 |
| Dark | AI open: focus / active tile | #a4d6a6 | #577159 | 3.27:1 | 3:1 |
| Dark | AI open: unavailable tile icon / gradient bound | #bdcbb9 | #536c55 | 3.41:1 | 3:1 |
| Dark | AI open: focus / unavailable tile | #a4d6a6 | #536c55 | 3.51:1 | 3:1 |
| Dark | AI open: primary / gradient bound | #f4f7f2 | #4a5e4c | 6.46:1 | 4.5:1 |
| Dark | AI open: secondary / gradient bound | #d9e1d6 | #4a5e4c | 5.22:1 | 4.5:1 |
| Dark | AI open: rest tile icon / gradient bound | #d9e1d6 | #516853 | 4.55:1 | 3:1 |
| Dark | AI open: focus / rest tile | #a4d6a6 | #516853 | 3.69:1 | 3:1 |
| Dark | AI open: hover tile icon / gradient bound | #f4f7f2 | #566f58 | 5.09:1 | 3:1 |
| Dark | AI open: focus / hover tile | #a4d6a6 | #566f58 | 3.34:1 | 3:1 |
| Dark | AI open: active tile icon / gradient bound | #a4d6a6 | #5a745c | 3.12:1 | 3:1 |
| Dark | AI open: focus / active tile | #a4d6a6 | #5a745c | 3.12:1 | 3:1 |
| Dark | AI open: unavailable tile icon / gradient bound | #bdcbb9 | #566f58 | 3.25:1 | 3:1 |
| Dark | AI open: focus / unavailable tile | #a4d6a6 | #566f58 | 3.34:1 | 3:1 |

## Behavior

- Five roving toolbar targets: Left/Right, Home/End, Enter/Space. Menu supports Up/Down, Home/End, Escape and Tab; closing restores trigger focus.
- Tooltips wait 400ms and fade/scale in 120ms. Touch long-press shows the same tooltip without activating the action.
- Favorite uses sequential springs; the assistant icon crossfades and pulses once for 300ms. Reduced motion disables translation, scaling, pulses, shimmer and glow movement.
- Unpublish remains optimistic with a five-second Undo toast outside the card. Requests are serialized and failed requests restore confirmed state.
- Publication chips use Live for published projects; Draft/Uploaded/Error remain truthful single-word states. Public cards preserve the same five positions but mark owner-only actions unavailable.
- Existing FLIP grid, share/export dialog, theme support, snapshot source and shared-thumbnail route transition remain in place.
