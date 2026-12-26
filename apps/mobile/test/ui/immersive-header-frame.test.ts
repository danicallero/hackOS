import { immersiveHeaderFrame } from "@/components/form-modal-sections";

describe("immersiveHeaderFrame", () => {
  it("keeps the grabber and the title on the area the side column leaves", () => {
    expect(immersiveHeaderFrame({ left: 0, right: 64 })).toEqual({
      band: { left: 0, right: 64 },
      title: { left: 72, right: 72 },
    });
    expect(immersiveHeaderFrame({ left: 64, right: 0 }).band).toEqual({ left: 64, right: 0 });
  });

  it("frees the same room at both ends for a wide control, so the title stays centred", () => {
    expect(immersiveHeaderFrame({ left: 0, right: 0 }, 96).title).toEqual({ left: 96, right: 96 });
  });
});
