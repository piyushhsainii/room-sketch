import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const css = readFileSync(new URL('../components/dashboard/project-card.tokens.css', import.meta.url), 'utf8');
const [lightSource, darkSource] = css.split('.theme:where');
const parse = source => Object.fromEntries([...source.matchAll(/--pc-([\w-]+):\s*(#[\da-f]{6}|rgba\([^)]+\))/gi)].map(match => [match[1], match[2]]));
const light = parse(lightSource), dark = { ...light, ...parse(darkSource) };
const rgb = hex => hex.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
const luminance = color => color.map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum,value,index) => sum + value * [.2126,.7152,.0722][index], 0);
const ratio = (a,b) => (Math.max(luminance(a),luminance(b)) + .05) / (Math.min(luminance(a),luminance(b)) + .05);
const composite = (color,background) => { const [r,g,b,a] = color.match(/[\d.]+/g).map(Number); return [r,g,b].map((value,index) => value*a+background[index]*(1-a)); };
const hex = color => '#' + color.map(value => Math.round(value).toString(16).padStart(2,'0')).join('');
const rows = [];
function check(theme,role,foreground,background,minimum=4.5) {
  const result = ratio(foreground,background);
  rows.push(`| ${theme} | ${role} | ${hex(foreground)} | ${hex(background)} | ${result.toFixed(2)}:1 | ${minimum}:1 |`);
  assert(result >= minimum, `${theme} ${role}: ${result.toFixed(2)} < ${minimum}`);
}
for (const [theme,tokens] of [['Light',light],['Dark',dark]]) {
  // Covers all combinations used by cards, gallery states, menu, tooltip and toast.
  for (const surface of ['page','card','well','control']) {
    for (const tone of ['primary','secondary','tertiary']) check(theme,`${tone} / ${surface}`,rgb(tokens[tone]),rgb(tokens[surface]));
    check(theme,`focus ring / ${surface}`,rgb(tokens.accent),rgb(tokens[surface]),3);
  }
  check(theme,'primary button',rgb(tokens['on-accent']),rgb(tokens.accent));
  check(theme,'AI Active',rgb(tokens.accent),rgb(tokens.card));
  check(theme,'published semantic',rgb(tokens.success),rgb(tokens['success-bg']));
  check(theme,'error / destructive hover or confirmation',rgb(tokens.danger),rgb(tokens['danger-bg']));
  check(theme,'control border / raised control',composite(tokens['ui-border'],rgb(tokens.control)),rgb(tokens.control),3);
  for (const [image,color] of [['dark render','#101010'],['near-white render','#fefefe'],['white worst-case','#ffffff']]) {
    const background = composite(tokens.scrim,rgb(color));
    for (const [status,tone] of [['Draft / Uploaded','on-scrim'],['Published','overlay-success'],['Error','overlay-danger']]) check(theme,`${status} overlay / ${image}`,rgb(tokens[tone]),background);
  }
}

const gradientRows = [];
const value = name => Number(css.match(new RegExp(`--pc-${name}:\\s*([\\d.]+)`))[1]);
const blend = (foreground,background,alpha) => foreground.map((channel,index) => channel*alpha+background[index]*(1-alpha));
for (const [theme,tokens] of [['Light',light],['Dark',dark]]) {
  for (const [state,glowToken] of [['AI closed','neutral-glow'],['AI open','glow-color']]) {
    // Conservative upper bound: both radial peaks at full hover opacity, then both noise extremes.
    const peak = composite(tokens[glowToken],composite(tokens[glowToken],rgb(tokens.card)));
    const backgrounds = [blend([0,0,0],peak,value('grain-opacity')),blend([255,255,255],peak,value('grain-opacity'))];
    let textMin=Infinity, iconMin=Infinity, ringMin=Infinity;
    for (const background of backgrounds) {
      for (const tone of ['primary','secondary']) {
        check(theme,`${state}: ${tone} / gradient bound`,rgb(tokens[tone]),background);
        textMin=Math.min(textMin,ratio(rgb(tokens[tone]),background));
      }
      for (const [tile,tint,tone] of [['rest','tile-tint','secondary'],['hover','tile-hover-tint','primary'],['active','tile-active-tint','accent'],['unavailable','tile-hover-tint','tertiary']]) {
        const tileBg=blend(rgb(tokens.accent),background,value(tint)/100);
        check(theme,`${state}: ${tile} tile icon / gradient bound`,rgb(tokens[tone]),tileBg,3);
        iconMin=Math.min(iconMin,ratio(rgb(tokens[tone]),tileBg));
        ringMin=Math.min(ringMin,ratio(rgb(tokens.accent),tileBg));
        check(theme,`${state}: focus / ${tile} tile`,rgb(tokens.accent),tileBg,3);
      }
    }
    gradientRows.push(`| ${theme} | ${state} | ${textMin.toFixed(2)}:1 | ${iconMin.toFixed(2)}:1 | ${ringMin.toFixed(2)}:1 |`);
  }
}
const report = `# Project card action-bar update

## Complete source

The full updated component is in \`components/dashboard/ProjectCard.tsx\`, shared tile behavior in \`ProjectActionTile.tsx\`, styles in \`ProjectCard.module.css\`, tokens in \`project-card.tokens.css\`, and Motion values in \`project-card.motion.ts\`. \`ArchitectAgentMenu.tsx\` adds an optional external trigger while preserving existing callers.

## Before / after

- Removed the visible metadata rows and AI strip; metadata is available in the title tooltip and More → Details. This keeps the card face focused on the project.
- Replaced the footer with five equal action tiles; Share and Unpublish no longer appear twice in More. This makes frequent actions directly available.
- Replaced the Open label with a circular arrow link, retaining the stretched target. This preserves native navigation and independent controls.
- Reserved two title lines, aligned all content at an 8px inset, and matched skeleton geometry. This keeps rows stable for long names.
- Added separate accent and neutral radial layers, a bottom-half mask, and 1.5% dither. This provides depth without obscuring media.
- Sparkles opens/closes the existing Architect panel, as requested in clarification; it does not pause agent jobs. Active dots and pressed state describe panel visibility.

## Gradient contrast

Generated with \`node scripts/check-project-card-contrast.mjs --write\`. Values use sRGB luminance after alpha compositing. Bounds assume **both radial peaks overlap at full hover opacity**, plus both black and white dither extremes. Real gradients are less intense. Text minimum is 4.5:1; icons and focus rings minimum 3:1. Active tile tint is composited over the gradient, including during hover.

| Theme | Panel state | Worst text | Worst icon / dot | Worst focus ring |
| --- | --- | --- | --- | --- |
${gradientRows.join('\n')}

## All checked pairs

| Theme | Pair / state | Foreground | Background | Computed | Minimum |
| --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

## Behavior

- Five roving toolbar targets: Left/Right, Home/End, Enter/Space. Menu supports Up/Down, Home/End, Escape and Tab; closing restores trigger focus.
- Tooltips wait 400ms and fade/scale in 120ms. Touch long-press shows the same tooltip without activating the action.
- Favorite uses sequential springs; the assistant icon crossfades and pulses once for 300ms. Reduced motion disables translation, scaling, pulses, shimmer and glow movement.
- Unpublish remains optimistic with a five-second Undo toast outside the card. Requests are serialized and failed requests restore confirmed state.
- Publication chips use Live for published projects; Draft/Uploaded/Error remain truthful single-word states. Public cards preserve the same five positions but mark owner-only actions unavailable.
- Existing FLIP grid, share/export dialog, theme support, snapshot source and shared-thumbnail route transition remain in place.
`;
if(process.argv.includes('--write')) writeFileSync(new URL('../docs/PROJECT-CARD-DESIGN.md',import.meta.url),report);
console.log(gradientRows.join('\n'));
console.log(`PASS: ${rows.length} contrast combinations.`);
