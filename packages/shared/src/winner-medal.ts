/** Struck gold looks the same in light and dark, so it does not follow the scheme. */
export const WINNER_GOLD = {
  light: "#fff3b8",
  base: "#f7c948",
  deep: "#c4860c",
  ink: "#4a2f00",
} as const;

const VIEW = 100;
const CENTRE = VIEW / 2;
const LOBES = 14;

function outline(steps: number, reachAt: (step: number, angle: number) => number, start = 0) {
  const points = Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * Math.PI * 2 + start;
    const reach = reachAt(step, angle);
    const x = CENTRE + reach * Math.cos(angle);
    const y = CENTRE + reach * Math.sin(angle);
    return `${step ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
  });
  return `${points.join("")}Z`;
}

/** H60: the seal of a published winner, the same on the web and in the app. */
export const WINNER_MEDAL = {
  view: VIEW,
  centre: CENTRE,
  face: 34,
  edge: outline(LOBES * 10, (_, angle) => 45.5 + 2.5 * Math.cos(angle * LOBES)),
  star: outline(10, (step) => (step % 2 ? 10 : 21), -Math.PI / 2),
};
