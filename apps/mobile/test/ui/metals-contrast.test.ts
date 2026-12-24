import { metalOf } from "@/theme/metals";
import { ratio, rgb } from "./contrast";

it.each([1, 2, 3, 4])("the place %i reads on both ends of its medal's face (H60)", (rank) => {
  const { base, ink, light } = metalOf(rank);
  for (const ground of [base, light])
    expect(ratio(rgb(ink), rgb(ground))).toBeGreaterThanOrEqual(4.5);
});
