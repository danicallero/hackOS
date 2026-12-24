import { fireEvent, screen } from "@testing-library/react-native";
import { FilterMenu } from "@/components/filter-menu";
import { useScheduleFilterMenu } from "@/components/schedule-filter-menu";
import type { ScheduleListPrefs } from "@/lib/schedule-list-prefs";
import { renderMobile } from "./render";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));
jest.mock("@/components/filter-menu", () => ({
  FilterMenu: ({
    items,
    onSelect,
  }: {
    items: { id: string; label: string; selected: boolean }[];
    onSelect: (id: string) => void;
  }) => {
    const { Pressable, Text, View } = jest.requireActual("react-native");
    return (
      <View>
        {items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityLabel={item.id}
            accessibilityState={{ selected: item.selected }}
            onPress={() => onSelect(item.id)}
          >
            <Text>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  },
}));

function ScheduleFilter(props: Parameters<typeof useScheduleFilterMenu>[0]) {
  return <FilterMenu {...useScheduleFilterMenu(props)} />;
}

const onChange = jest.fn();
const props = {
  kinds: ["meal", "other"],
  prefs: { sort: "time:asc", kinds: ["meal"], scannableOnly: false } satisfies ScheduleListPrefs,
  onChange,
  showScannable: true,
};
beforeEach(() => jest.clearAllMocks());

it("preserves each kind selection and toggles it", async () => {
  await renderMobile(<ScheduleFilter {...props} />);
  expect(screen.getByLabelText("kind:meal").props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText("kind:other").props.accessibilityState.selected).toBe(false);
  await fireEvent.press(screen.getByLabelText("kind:other"));
  expect(onChange).toHaveBeenCalledWith({ kinds: ["meal", "other"] });
  await fireEvent.press(screen.getByLabelText("kind:meal"));
  expect(onChange).toHaveBeenCalledWith({ kinds: [] });
});

it("marks All only while nothing is filtered, and All clears the filters", async () => {
  await renderMobile(<ScheduleFilter {...props} />);
  expect(screen.getByLabelText("all").props.accessibilityState.selected).toBe(false);
  await fireEvent.press(screen.getByLabelText("all"));
  expect(onChange).toHaveBeenCalledWith({ kinds: [], scannableOnly: false });
});

it("toggles the scannable filter", async () => {
  await renderMobile(<ScheduleFilter {...props} />);
  await fireEvent.press(screen.getByLabelText("scannable"));
  expect(onChange).toHaveBeenCalledWith({ scannableOnly: true });
});

it("changes the sort", async () => {
  await renderMobile(<ScheduleFilter {...props} />);
  await fireEvent.press(screen.getByLabelText("sort:title:desc"));
  expect(onChange).toHaveBeenCalledWith({ sort: "title:desc" });
});
