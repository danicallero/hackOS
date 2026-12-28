import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { type Ink, InkContext, useInk } from "@/components/form-ink";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { SearchField } from "@/components/search-field";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import { ModalSheet } from "@/components/sheet-scaffold";

interface PickerSheetProps {
  title: string;
  searchPlaceholder: string;
  onClose: () => void;
  children: (query: string, clearQuery: () => void) => ReactNode;
}

/**
 * A searchable list opened from a page or a form. On iOS a native sheet route, so the system search
 * sits above the keyboard: it cannot be drawn over a `ModalSheet`, only over a page or a sheet that
 * is a route itself (`TitledGlassSheet`, `FormModalShell`). Android's editor is a modal, so the
 * picker is one too.
 */
export function PickerSheet(props: PickerSheetProps) {
  // The route is drawn outside this tree, so the form's ink travels with its content.
  const ink: Ink = useInk();
  if (process.env.EXPO_OS === "ios") {
    return (
      <NativeFormSheet
        content={
          <InkContext.Provider value={ink}>
            <PickerRoute {...props} />
          </InkContext.Provider>
        }
        onClose={props.onClose}
        route={ink.sheetTint ? "/glass-sheet" : "/form-sheet"}
      />
    );
  }
  return <PickerModal {...props} />;
}

function PickerRoute({ title, searchPlaceholder, children }: PickerSheetProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  return (
    <SearchablePickerSheet
      title={title}
      searchPlaceholder={searchPlaceholder}
      query={query}
      onQuery={setQuery}
      hideClose
      onConfirm={() => router.back()}
    >
      {children(query, () => setQuery(""))}
    </SearchablePickerSheet>
  );
}

function PickerModal({ title, searchPlaceholder, onClose, children }: PickerSheetProps) {
  const [query, setQuery] = useState("");
  return (
    <ModalSheet title={title} done onClose={onClose} resizable>
      <SearchField placeholder={searchPlaceholder} value={query} onChange={setQuery} />
      {children(query, () => setQuery(""))}
    </ModalSheet>
  );
}
