/** Motion values stay beside the CSS token contract; Motion expects seconds. */
export const cardMotion = {
  tooltip: .12, tooltipDelayMs: 400, touchTooltipMs: 1800, sparkle: .3,
  tileLift: -2, tilePress: .94, glow: .4, glowHover: .5,
  micro: .14, standard: .24, layout: .38, stagger: .04, entranceLimit: 8,
  rise: 12, lift: -4, press: .98, zoom: 1.03, exitScale: .96, starScale: 1.25, toastMs: 5000,
  spring: { type: 'spring' as const, stiffness: 380, damping: 30 },
  entrance: [.16, 1, .3, 1] as const,
};
