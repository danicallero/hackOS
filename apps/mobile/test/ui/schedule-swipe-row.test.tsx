import { fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { Text } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";

import { ScheduleSwipeRow } from "@/components/schedule-swipe-row";

describe("schedule swipe row (#626)", () => {
  it("allows the row pan to coexist with the vertical schedule list gesture", async () => {
    const scrollGesture = {} as NativeGesture;
    const { result } = await renderHook(() =>
      ScheduleSwipeRow({
        children: null,
        deleteLabel: "Delete",
        enabled: true,
        onDelete: () => {},
        scrollGesture,
      }),
    );
    const row = result.current as ReactElement<{ simultaneousWith?: unknown }>;

    expect(row.props.simultaneousWith).toBe(scrollGesture);
  });

  it("edits and deletes from a screen reader (H55)", async () => {
    const edit = jest.fn();
    await render(
      <ScheduleSwipeRow
        enabled
        editLabel="Edit"
        deleteLabel="Delete"
        onEdit={edit}
        onDelete={jest.fn()}
      >
        <Text>Notice</Text>
      </ScheduleSwipeRow>,
    );
    const row = screen.getByText("Notice").parent;
    expect(row?.props.accessible).toBe(true);
    expect(row?.props.accessibilityActions).toEqual([
      { name: "Edit", label: "Edit" },
      { name: "Delete", label: "Delete" },
    ]);
    if (row) await fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "Edit" } });
    expect(edit).toHaveBeenCalledTimes(1);
  });
});
