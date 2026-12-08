import { qrRevealPath, qrShape } from "./qr-reveal";

describe("QR reveal (H28)", () => {
  const shape = qrShape("badge-123");

  it("draws the three finders apart and leaves the center clear", () => {
    const center = shape.size / 2;
    expect(shape.finders).toHaveLength(3);
    expect(shape.modules.every((m) => Math.hypot(m.x - center, m.y - center) > 2)).toBe(true);
    expect(shape.modules.every((m) => m.delay >= 0 && m.delay <= 1)).toBe(true);
  });

  it("starts empty and ends with every shape whole", () => {
    expect(qrRevealPath(shape, 0)).toBe("");
    const done = qrRevealPath(shape, 1).split("Z").filter(Boolean);
    expect(done).toHaveLength(shape.modules.length + 3 * shape.finders.length);
  });
});
