import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { CityGlobe } from "./city-globe";

const geocode = vi.hoisted(() => ({ loadCityIndex: vi.fn() }));
vi.mock("@/lib/city-geocode", () => ({ ...geocode, placeCities: vi.fn() }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("CityGlobe (H27)", () => {
  it("says the map could not load and retries", async () => {
    geocode.loadCityIndex.mockRejectedValue(new Error("chunk failed"));
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<CityGlobe title="Origin" data={[]} />));
    await vi.waitFor(() => expect(container.textContent).toContain("couldNotLoadStatistics"));

    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent === "retry");
    await act(async () => retry?.click());
    expect(geocode.loadCityIndex).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });
});
