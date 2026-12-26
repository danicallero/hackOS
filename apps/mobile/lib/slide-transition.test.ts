import type { EntryAnimationsValues, ExitAnimationsValues } from "react-native-reanimated";
import { slideIn, slideOut } from "./slide-transition";

const entry = { targetOriginX: 0, windowWidth: 466 } as EntryAnimationsValues;
const exit = { currentOriginX: 0, windowWidth: 466 } as ExitAnimationsValues;

describe("slide transitions (#1897)", () => {
  it("come to rest on the layout, whatever it is by then", () => {
    for (const side of ["left", "right"] as const) {
      const { initialValues, animations } = slideIn(side)(entry);
      expect(animations).toEqual({ transform: [{ translateX: 0 }] });
      expect(initialValues).not.toHaveProperty("originX");
    }
  });

  it("start and end one window away on their own side", () => {
    expect(slideIn("right")(entry).initialValues).toEqual({ transform: [{ translateX: 466 }] });
    expect(slideIn("left")(entry).initialValues).toEqual({ transform: [{ translateX: -466 }] });
    expect(slideOut("right")(exit).animations).toEqual({ transform: [{ translateX: 466 }] });
    expect(slideOut("left")(exit).animations).toEqual({ transform: [{ translateX: -466 }] });
  });
});
