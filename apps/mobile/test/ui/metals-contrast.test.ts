import { WINNER_GOLD as GOLD } from "@hackos/shared/winner-medal";
import { ratio, rgb } from "./contrast";

it("the winner badge reads on both ends of its gold (H60)", () => {
  for (const ground of [GOLD.base, GOLD.light])
    expect(ratio(rgb(GOLD.ink), rgb(ground))).toBeGreaterThanOrEqual(4.5);
});
