import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { View as MockView } from "react-native";

const mockApiFetch = jest.fn();
const mockCandidates = jest.fn();

jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/app-activity-indicator", () => ({ AppActivityIndicator: () => null }));
jest.mock("@/components/native-ui", () => ({
  Section: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
  Separator: () => null,
}));
jest.mock("@/components/form-modal-sections", () => ({
  FormModalPeoplePicker: ({
    candidates,
    children,
    onChangeQuery,
    onSearch,
    renderCandidateAction,
  }: {
    candidates: { id: number; email: string }[];
    children: ReactNode;
    onChangeQuery: (value: string) => void;
    onSearch: () => void;
    renderCandidateAction: (candidate: { id: number; email: string }) => ReactNode;
  }) => {
    const { Pressable } = require("react-native");
    return (
      <MockView>
        <Pressable accessibilityLabel="type" onPress={() => onChangeQuery("ada")} />
        <Pressable accessibilityLabel="search" onPress={onSearch} />
        {candidates.map((candidate) => (
          <MockView key={candidate.id}>{renderCandidateAction(candidate)}</MockView>
        ))}
        {children}
      </MockView>
    );
  },
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
jest.mock("@/lib/schedule", () => ({
  fetchScheduleOwnerCandidates: (...args: unknown[]) => mockCandidates(...args),
}));

import { CompaniesField, SpeakersField } from "@/components/schedule-links-fields";
import { renderMobile } from "./render";

describe("schedule speakers and companies (H48, H59)", () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    mockCandidates.mockReset();
  });

  it("adds a found person as the last speaker", async () => {
    mockCandidates.mockResolvedValue([{ id: 7, email: "ada@x.test", name: "Ada", surname: "L" }]);
    const onChange = jest.fn();
    await renderMobile(
      <SpeakersField speakers={[{ userId: 1, name: "Grace" }]} onChange={onChange} />,
    );

    await fireEvent.press(screen.getByLabelText("type"));
    await fireEvent.press(screen.getByLabelText("search"));
    await fireEvent.press(await screen.findByLabelText("add: Ada L"));

    expect(onChange).toHaveBeenCalledWith([
      { userId: 1, name: "Grace" },
      { userId: 7, name: "Ada L" },
    ]);
  });

  it("reorders and removes speakers; the ends cannot move past the list", async () => {
    const onChange = jest.fn();
    await renderMobile(
      <SpeakersField
        speakers={[
          { userId: 1, name: "Grace" },
          { userId: 2, name: "Linus" },
        ]}
        onChange={onChange}
      />,
    );

    await fireEvent.press(screen.getByLabelText("scheduleMoveUp: Linus"));
    expect(onChange).toHaveBeenLastCalledWith([
      { userId: 2, name: "Linus" },
      { userId: 1, name: "Grace" },
    ]);
    expect(screen.getByLabelText("scheduleMoveUp: Grace").props.accessibilityState.disabled).toBe(
      true,
    );
    await fireEvent.press(screen.getByLabelText("scheduleSpeakerRemove: Grace"));
    expect(onChange).toHaveBeenLastCalledWith([{ userId: 2, name: "Linus" }]);
  });

  it("toggles companies from the staff list", async () => {
    mockApiFetch.mockResolvedValue({
      enterprises: [
        { id: 1, name: "Acme" },
        { id: 2, name: "Globex" },
      ],
    });
    const onChange = jest.fn();
    await renderMobile(<CompaniesField enterpriseIds={[1]} onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Globex")).toBeTruthy());
    await fireEvent.press(screen.getByText("Globex"));
    expect(onChange).toHaveBeenLastCalledWith([1, 2]);
    await fireEvent.press(screen.getByText("Acme"));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("hides the companies section when none can be loaded", async () => {
    mockApiFetch.mockRejectedValue(new Error("offline"));
    await renderMobile(<CompaniesField enterpriseIds={[]} onChange={jest.fn()} />);
    await waitFor(() => expect(screen.queryByText("scheduleCompaniesLabel")).toBeNull());
  });
});
