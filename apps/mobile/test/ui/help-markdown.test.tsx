import { render, screen } from "@testing-library/react-native";
import { AvatarStack } from "@/components/help-desk/avatar-stack";
import { MarkdownText } from "@/components/help-desk/markdown-text";

jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/theme", () => ({
  colors: new Proxy({}, { get: () => "#000" }),
  space: new Proxy({}, { get: () => 8 }),
  type: new Proxy({}, { get: () => ({}) }),
}));

it("renders bullets and drops markdown markers from the text (H64)", async () => {
  await render(<MarkdownText text={"## Need\n**Stuck** on build\n- first\n* second"} />);
  expect(screen.getByText(/Need/)).toBeTruthy();
  expect(screen.getByText(/first/)).toBeTruthy();
  expect(screen.queryByText(/\*\*/)).toBeNull();
  expect(screen.queryByText(/##/)).toBeNull();
});

it("stacks several people with the overflow count (H63)", async () => {
  const people = [1, 2, 3, 4, 5, 6].map((userId) => ({
    userId,
    name: `P${userId}`,
    photoUrl: null,
  }));
  await render(<AvatarStack people={people} />);
  expect(screen.getByText("+2")).toBeTruthy();
});

it("shows nothing for a single person (H63)", async () => {
  await render(<AvatarStack people={[{ userId: 1, name: "A", photoUrl: null }]} />);
  expect(screen.queryByText(/\+/)).toBeNull();
});
