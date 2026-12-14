jest.mock("@/lib/auth-client", () => ({ authClient: {} }));

import { screen } from "@testing-library/react-native";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { renderMobile } from "./render";

const blurIntensities = (): number[] =>
  [...JSON.stringify(screen.toJSON()).matchAll(/"intensity":(\d+)/g)].map((match) =>
    Number(match[1]),
  );

describe("TopEdgeBlur", () => {
  it("draws no blur at rest when its strength follows scroll progress", async () => {
    await renderMobile(<TopEdgeBlur strong height={120} progress={{ value: 0 } as never} />);
    expect(blurIntensities().every((value) => value === 0)).toBe(true);
  });

  it("keeps a firm band (creator sheets) at one layer of intensity 60", async () => {
    await renderMobile(<TopEdgeBlur dark firm height={120} />);
    const values = blurIntensities();
    expect(values).toContain(60);
    expect(values).not.toContain(100);
  });

  it("keeps a plain band at intensity 18", async () => {
    await renderMobile(<TopEdgeBlur height={120} />);
    expect(blurIntensities()).toContain(18);
  });

  it("stacks two full layers only for a detail's scroll-revealed bar", async () => {
    await renderMobile(<TopEdgeBlur strong height={120} />);
    expect(blurIntensities().filter((value) => value === 100).length).toBeGreaterThanOrEqual(2);
  });
});
