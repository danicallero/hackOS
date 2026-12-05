import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

const mockApiFetch = jest.fn();
const mockCandidates = jest.fn();

jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/app-activity-indicator", () => ({ AppActivityIndicator: () => null }));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/app-sheet", () => ({
  SheetModal: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string, vars?: { name?: string }) => (vars?.name ? `${key}:${vars.name}` : key),
  }),
}));
jest.mock("@/lib/schedule", () => ({
  fetchScheduleOwnerCandidates: (...args: unknown[]) => mockCandidates(...args),
}));

import { companyEntity, EntityPicker, type PickerEntity } from "@/components/entity-picker";
import { CompaniesField, SpeakersField } from "@/components/schedule-links-fields";
import { renderMobile } from "./render";

const ada: PickerEntity = {
  key: "user:7",
  kind: "person",
  name: "Ada L",
  detail: "ada@x.test",
  userId: 7,
};

describe("entity picker (H48, H50, H59)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockApiFetch.mockReset();
    mockCandidates.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  async function search(text: string, label = "searchPlaceholder") {
    await fireEvent.changeText(screen.getByLabelText(label), text);
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
  }

  it("searches as you type and adds the tapped person", async () => {
    const onAdd = jest.fn();
    await renderMobile(
      <EntityPicker
        title="People"
        addLabel="Add person…"
        searchPlaceholder="searchPlaceholder"
        items={[]}
        source={{ type: "search", search: async () => [ada] }}
        onAdd={onAdd}
        onRemove={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByLabelText("Add person…"));
    await search("ada");
    await fireEvent.press(await screen.findByLabelText("Ada L"));
    expect(onAdd).toHaveBeenCalledWith(ada);
  });

  it("adds a typed name that has no account and not an existing one", async () => {
    const onAddText = jest.fn().mockResolvedValue(undefined);
    await renderMobile(
      <EntityPicker
        title="Overseers"
        addLabel="Add overseer…"
        searchPlaceholder="searchPlaceholder"
        items={[]}
        source={{ type: "search", search: async () => [] }}
        onAdd={jest.fn()}
        onAddText={onAddText}
        onRemove={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByLabelText("Add overseer…"));
    await search("Grace H");
    await fireEvent.press(await screen.findByLabelText("pickerAddNamed:Grace H"));
    expect(onAddText).toHaveBeenCalledWith("Grace H");
  });

  it("removes a listed entity and reports a failure in the card", async () => {
    const onRemove = jest.fn().mockRejectedValue(new Error("nope"));
    await renderMobile(
      <EntityPicker
        title="People"
        addLabel="Add person…"
        searchPlaceholder="searchPlaceholder"
        items={[ada]}
        source={{ type: "options", options: [] }}
        onAdd={jest.fn()}
        onRemove={onRemove}
      />,
    );
    await fireEvent.press(screen.getByLabelText("pickerRemove: Ada L"));
    expect(onRemove).toHaveBeenCalledWith(ada);
    await waitFor(() => expect(screen.queryByLabelText("pickerRemove: Ada L")).toBeTruthy());
  });

  it("reorders when the order matters", async () => {
    const onMove = jest.fn();
    const grace = { ...ada, key: "user:8", name: "Grace H", userId: 8 };
    await renderMobile(
      <EntityPicker
        title="Speakers"
        addLabel="Add speaker…"
        searchPlaceholder="searchPlaceholder"
        items={[ada, grace]}
        source={{ type: "options", options: [] }}
        onAdd={jest.fn()}
        onRemove={jest.fn()}
        onMove={onMove}
      />,
    );
    await fireEvent.press(screen.getByLabelText("scheduleMoveUp: Grace H"));
    expect(onMove).toHaveBeenCalledWith(1, 0);
    expect(screen.getByLabelText("scheduleMoveUp: Ada L").props.accessibilityState.disabled).toBe(
      true,
    );
  });

  it("speakers: adds the found person after the existing ones", async () => {
    mockCandidates.mockResolvedValue([{ id: 7, email: "ada@x.test", name: "Ada", surname: "L" }]);
    const onChange = jest.fn();
    await renderMobile(
      <SpeakersField speakers={[{ userId: 1, name: "Grace" }]} onChange={onChange} />,
    );
    await fireEvent.press(screen.getByLabelText("pickerAddSpeaker"));
    await search("ad", "scheduleOwnerSearchPlaceholder");
    await fireEvent.press(await screen.findByLabelText("Ada L"));
    expect(onChange).toHaveBeenCalledWith([
      { userId: 1, name: "Grace" },
      { userId: 7, name: "Ada L" },
    ]);
  });

  it("companies: toggles from the staff list and hides when none load", async () => {
    mockApiFetch.mockResolvedValue({
      enterprises: [
        { id: 1, name: "Acme" },
        { id: 2, name: "Globex" },
      ],
    });
    const onChange = jest.fn();
    await renderMobile(<CompaniesField enterpriseIds={[1]} onChange={onChange} />);
    await waitFor(() => expect(screen.getByText("Acme")).toBeTruthy());
    await fireEvent.press(screen.getByLabelText("pickerAddCompany"));
    await fireEvent.press(await screen.findByLabelText("Globex"));
    expect(onChange).toHaveBeenLastCalledWith([1, 2]);
    expect(companyEntity({ id: 2, name: "Globex" }).key).toBe("company:2");
  });

  it("companies: renders nothing when the list cannot be loaded", async () => {
    mockApiFetch.mockRejectedValue(new Error("offline"));
    await renderMobile(<CompaniesField enterpriseIds={[]} onChange={jest.fn()} />);
    await waitFor(() => expect(screen.queryByText("scheduleCompaniesLabel")).toBeNull());
  });
});
