import { act } from "@testing-library/react-native";
import type { HeaderAction, HeaderFilter } from "@/components/header-actions";

let shown: HeaderFilter["filter"] | undefined;

/** Stands in for the native toolbar, which jest cannot render: it keeps the filter it was given. */
export const mockHeaderActions = {
  ...jest.requireActual("@/components/header-actions"),
  HeaderActions: ({ right = [] }: { right?: HeaderAction[] }) => {
    for (const item of right) {
      if (item && typeof item === "object" && "filter" in item) shown = item.filter;
    }
    return null;
  },
};

export function headerFilter(): HeaderFilter["filter"] {
  if (!shown) throw new Error("the header has no filter");
  return shown;
}

export async function selectFilter(id: string) {
  await act(async () => headerFilter().onSelect(id));
}
