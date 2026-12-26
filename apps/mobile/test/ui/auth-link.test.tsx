import { screen } from "@testing-library/react-native";
import { AuthLink } from "@/components/auth-ui";
import { renderMobile } from "./render";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

it("stays centred when large text breaks it into two lines (#1948)", async () => {
  await renderMobile(<AuthLink role="button" label="Recordármelo luego" onPress={jest.fn()} />);
  expect(screen.getByText("Recordármelo luego")).toHaveStyle({ textAlign: "center" });
});
