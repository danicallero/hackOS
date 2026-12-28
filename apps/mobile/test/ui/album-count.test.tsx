import { screen } from "@testing-library/react-native";

jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/auth-client", () => ({ getSessionCookie: jest.fn() }));

import { AlbumCount } from "@/components/album-count";
import { renderMobile } from "./render";

const complete = () => screen.queryByTestId("album-complete", { includeHiddenElements: true });

it.each([
  [0, 8, false],
  [3, 8, false],
  [8, 8, true],
  [0, 0, false],
])("%i of %i shows the goal, with a check only when it is met: %s (H44, #935)", async (collected, total, done) => {
  await renderMobile(<AlbumCount collected={collected} total={total} />);
  expect(screen.getByText(`${collected} / ${total}`)).toBeTruthy();
  expect(screen.getByLabelText(`${collected} of ${total} companies collected`)).toBeTruthy();
  expect(Boolean(complete())).toBe(done);
});
