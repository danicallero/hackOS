import { render, screen } from "@testing-library/react-native";
import { AvatarStack } from "@/components/avatar-stack";
import { ExpandableText } from "@/components/expandable-text";

jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/theme", () => ({
  colors: new Proxy({}, { get: () => "#000" }),
  space: new Proxy({}, { get: () => 8 }),
  type: new Proxy({}, { get: () => ({}) }),
  radius: new Proxy({}, { get: () => 8 }),
}));

it("renders bullets and drops markdown markers from the text (H64)", async () => {
  await render(<ExpandableText markdown text={"## Need\n**Stuck** on build\n- first\n* second"} />);
  expect(screen.getAllByText(/Need/)[0]).toBeTruthy();
  expect(screen.getAllByText(/first/)[0]).toBeTruthy();
  expect(screen.queryByText(/\*\*/)).toBeNull();
  expect(screen.queryByText(/##/)).toBeNull();
});

it("stacks several people with the overflow count (H63)", async () => {
  const people = [1, 2, 3, 4, 5, 6].map((userId) => ({
    userId,
    name: `P${userId}`,
    photoUrl: null,
  }));
  await render(<AvatarStack label="team" people={people} />);
  expect(screen.getByText("+2")).toBeTruthy();
});

it("counts nobody when every face fits (H63)", async () => {
  await render(<AvatarStack label="A" people={[{ userId: 1, name: "A", photoUrl: null }]} />);
  expect(screen.queryByText(/\+/)).toBeNull();
});
