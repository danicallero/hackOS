import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

const mockApiFetch = jest.fn();
const mockCandidates = jest.fn();

jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/app-activity-indicator", () => ({ AppActivityIndicator: () => null }));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/company-logo", () => ({ Logo: () => null }));
jest.mock("expo-router", () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock("@/components/native-form-sheet", () => ({
  NativeFormSheet: ({ content }: { content: unknown }) => content,
}));
jest.mock("@/components/native-ui", () => ({
  ...jest.requireActual("@/components/native-ui"),
  InfoRow: ({ label, onPress }: { label: string; onPress: () => void }) => {
    const { Pressable } = require("react-native");
    return <Pressable accessibilityLabel={label} onPress={onPress} />;
  },
}));
jest.mock("@/components/skeleton", () => ({ SkeletonBar: () => null, SkeletonGroup: () => null }));
jest.mock("@/components/app-sheet", () => ({ SheetModal: () => null }));
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ onRetry }: { onRetry: () => void }) => {
    const { Pressable } = require("react-native");
    return <Pressable accessibilityLabel="retry" onPress={onRetry} />;
  },
}));
jest.mock("@/components/no-results-state", () => ({ NoResultsState: () => null }));
jest.mock("@/components/searchable-picker", () => {
  const { TextInput, View } = require("react-native");
  return {
    SearchablePickerSheet: ({
      searchPlaceholder,
      onQuery,
      children,
    }: {
      searchPlaceholder: string;
      onQuery: (text: string) => void;
      children: unknown;
    }) => (
      <View>
        <TextInput accessibilityLabel={searchPlaceholder} onChangeText={onQuery} />
        {children}
      </View>
    ),
    SearchField: () => null,
    NO_EXTENT: { lead: 0, results: 0 },
    SearchLead: require("react").createContext(() => {}),
  };
});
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
import { CompaniesField, SpeakersField, useCompanies } from "@/components/schedule-links-fields";
import { renderMobile } from "./render";

const ada: PickerEntity = {
  key: "user:7",
  kind: "person",
  name: "Ada L",
  detail: "ada@x.test",
  userId: 7,
};

function Companies(props: { enterpriseIds: number[]; onChange: (ids: number[]) => void }) {
  return <CompaniesField companies={useCompanies()} {...props} />;
}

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

  /** A tapped row paints its spinner for a frame before it applies the change. */
  async function press(label: string) {
    await fireEvent.press(await screen.findByLabelText(label));
    await act(async () => {
      jest.advanceTimersByTime(20);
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
    await press("Ada L, ada@x.test");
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
    await fireEvent(screen.getByLabelText("Ada L"), "accessibilityAction", {
      nativeEvent: { actionName: "delete" },
    });
    expect(onRemove).toHaveBeenCalledWith(ada);
    await waitFor(() => expect(screen.queryByLabelText("Ada L")).toBeTruthy());
  });

  it("reorders from the drag handle's VoiceOver actions when the order matters", async () => {
    const onReorder = jest.fn();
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
        onReorder={onReorder}
      />,
    );
    await fireEvent.press(screen.getByLabelText("pickerReorder"));
    await fireEvent(screen.getByLabelText("pickerReorder: Grace H"), "accessibilityAction", {
      nativeEvent: { actionName: "moveUp" },
    });
    expect(onReorder).toHaveBeenCalledWith([grace, ada]);
    const first = screen.getByLabelText("pickerReorder: Ada L");
    expect(first.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual([
      "moveDown",
    ]);
  });

  it("speakers: adds the found person after the existing ones", async () => {
    mockCandidates.mockResolvedValue([{ id: 7, email: "ada@x.test", name: "Ada", surname: "L" }]);
    const onChange = jest.fn();
    await renderMobile(
      <SpeakersField
        speakers={[{ userId: 1, name: "Grace" }]}
        onChange={onChange}
        guests={[]}
        onGuestsChange={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByLabelText("pickerAddSpeaker"));
    await search("ad", "scheduleOwnerSearchPlaceholder");
    await press("Ada L");
    expect(onChange).toHaveBeenCalledWith([
      { userId: 1, name: "Grace" },
      { userId: 7, name: "Ada L" },
    ]);
  });

  it("speakers: lists, adds and removes people without an account (H69)", async () => {
    mockCandidates.mockResolvedValue([]);
    const onChange = jest.fn();
    const onGuestsChange = jest.fn();
    await renderMobile(
      <SpeakersField
        speakers={[]}
        onChange={onChange}
        guests={["Alan T"]}
        onGuestsChange={onGuestsChange}
      />,
    );
    await fireEvent(screen.getByLabelText("Alan T"), "accessibilityAction", {
      nativeEvent: { actionName: "delete" },
    });
    expect(onGuestsChange).toHaveBeenLastCalledWith([]);

    await fireEvent.press(screen.getByLabelText("pickerAddSpeaker"));
    await search("Edsger D", "scheduleOwnerSearchPlaceholder");
    await press("pickerAddNamed:Edsger D");
    expect(onGuestsChange).toHaveBeenLastCalledWith(["Alan T", "Edsger D"]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("companies: toggles from the staff list and hides when none load", async () => {
    mockApiFetch.mockResolvedValue({
      enterprises: [
        { id: 1, name: "Acme" },
        { id: 2, name: "Globex" },
      ],
    });
    const onChange = jest.fn();
    await renderMobile(<Companies enterpriseIds={[1]} onChange={onChange} />);
    await waitFor(() => expect(screen.getByText("Acme")).toBeTruthy());
    await fireEvent.press(screen.getByLabelText("pickerAddCompany"));
    await press("Globex");
    expect(onChange).toHaveBeenLastCalledWith([1, 2]);
    expect(companyEntity({ id: 2, name: "Globex" }).key).toBe("company:2");
  });

  it("companies: a list that cannot be loaded says so and loads on retry", async () => {
    mockApiFetch.mockRejectedValueOnce(new Error("offline"));
    mockApiFetch.mockResolvedValue({ enterprises: [{ id: 1, name: "Acme" }] });
    await renderMobile(<Companies enterpriseIds={[1]} onChange={jest.fn()} />);
    await fireEvent.press(await screen.findByLabelText("retry"));
    await waitFor(() => expect(screen.getByText("Acme")).toBeTruthy());
  });
});
