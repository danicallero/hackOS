import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { screen } from "@testing-library/react-native";

jest.mock("@/lib/auth-client", () => ({
  getSessionCookie: jest.fn(),
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));

import { RequestFeedback } from "@/components/RequestFeedback";
import { ApiError } from "@/lib/api";
import { renderMobile } from "./render";

const refused = new ApiError("English server copy", 403);
const transient: [string, Error, string][] = [
  ["500", new ApiError("", 500), "retry"],
  ["429", new ApiError("", 429), "retry"],
  ["timeout", new RequestTimeoutError(), "retry"],
  ["network", new TypeError("Network request failed"), "offlineReconnect"],
];

describe("RequestFeedback Retry (R038)", () => {
  it("states a refusal and offers no Retry", async () => {
    await renderMobile(<RequestFeedback error={refused} onRetry={jest.fn()} />);
    expect(screen.getByText("apiErrorForbidden")).toBeTruthy();
    expect(screen.queryByText("English server copy")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says what is missing on a 404 when the screen knows it, and never hides another reason", async () => {
    const view = await renderMobile(
      <RequestFeedback error={new ApiError("", 404)} message="attendance" />,
    );
    expect(screen.getByText("attendance")).toBeTruthy();
    await view.rerender(<RequestFeedback error={refused} message="attendance" />);
    expect(screen.getByText("apiErrorForbidden")).toBeTruthy();
  });

  it.each(transient)("offers Retry after a %s failure", async (_kind, error, label) => {
    await renderMobile(<RequestFeedback error={error} onRetry={jest.fn()} />);
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  });
});
