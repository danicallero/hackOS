import { fireEvent, render } from "@testing-library/react-native";
import { Linking } from "react-native";
import { MarkdownText } from "@/components/markdown-text";

jest.mock("@/components/activity-hero", () => ({ washSurface: undefined }));

describe("MarkdownText (H45)", () => {
  it("draws headings, lists and emphasis without their markers", async () => {
    const view = await render(
      <MarkdownText>{"# Headings\n- Testing\n\n1. Listings\n2. **Blurs**"}</MarkdownText>,
    );
    expect(view.getByRole("header", { name: "Headings" })).toBeTruthy();
    expect(view.getByText("Testing")).toBeTruthy();
    expect(view.getByText("2.")).toBeTruthy();
    expect(view.getByText("Blurs")).toBeTruthy();
    expect(view.queryByText(/[#*]/)).toBeNull();
  });

  it("opens web links and leaves other schemes as plain text", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    const view = await render(
      <MarkdownText>{"[site](https://example.org) [bad](javascript:alert)"}</MarkdownText>,
    );
    await fireEvent.press(view.getByRole("link", { name: "site" }));
    expect(open).toHaveBeenCalledWith("https://example.org");
    expect(view.queryByRole("link", { name: "bad" })).toBeNull();
  });
});
