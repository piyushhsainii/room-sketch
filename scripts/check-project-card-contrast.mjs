import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const css = readFileSync(new URL('../components/dashboard/project-card.tokens.module.css', import.meta.url), 'utf8');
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
  check(theme,'Title / solid footer',rgb(tokens.primary),rgb(tokens.card));
  check(theme,'Actions / solid footer',rgb(tokens.primary),rgb(tokens.card),3);
  check(theme,'More / solid control',rgb(tokens.primary),rgb(tokens.control),3);
  check(theme,'Hover open badge',rgb(tokens['on-accent']),rgb(tokens.accent),3);
}
const report = `# Project cards

The 4:3 card keeps its preview unobstructed above a solid footer. The title and three actions use the footer's surface for contrast; More has its own solid surface. Hover and keyboard focus reveal a neutral outline and a corner open-project badge.

- The preview opens the project. Star, Share and visibility are separate buttons. Left and Right move between them. Home and End jump to the first and last button.
- A closed lock means private and an open lock means published to Community. Only owners can change publication. Unpublishing offers Undo for five seconds.
- More appears on hover and keyboard focus. Touch users always have access. The menu supports arrows, Home, End, Escape and Tab.
- Details includes the project status, metrics and edit time. The favorite tooltip includes the star count when positive.

## Contrast

| Theme | Pair / state | Foreground | Background | Computed | Minimum |
| --- | --- | --- | --- | --- | --- |
${rows.join('\n')}
`;
if(process.argv.includes('--write')) writeFileSync(new URL('../docs/PROJECT-CARD-DESIGN.md',import.meta.url),report);
console.log(`PASS: ${rows.length} contrast combinations.`);
