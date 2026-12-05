import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { Section, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PersonAvatar } from "@/components/person-avatar";
import { NavRow } from "@/components/project-ui";
import { CheckRow, NO_EXTENT, SearchLead } from "@/components/searchable-picker";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { haptic } from "@/lib/haptics";
import { byRelevance } from "@/lib/search-rank";
import { colors, space, type } from "@/theme";

/**
 * Anything a picker can choose: an account, a company, a name typed by hand, or a plain catalogue
 * entry (topic, challenge) that has no picture.
 */
export interface PickerEntity {
  /** Stable and unique across kinds, e.g. `user:7`, `company:3`, `topic:12`. */
  key: string;
  kind: "person" | "company" | "text" | "plain";
  name: string;
  /** Second line: an email, or "Not in hackOS" for a typed name. */
  detail?: string | null;
  userId?: number;
  photoUrl?: string | null;
  /** A company's artwork for dark grounds. */
  logoNegativeUrl?: string | null;
  /** Heading it is listed under. */
  section?: string;
  /** Chosen for good: it cannot be undone here. */
  locked?: boolean;
}

export const AVATAR = 40;

export function EntityAvatar({ entity }: { entity: PickerEntity }) {
  return (
    <PersonAvatar
      size={AVATAR}
      userId={entity.userId}
      name={entity.name}
      uri={entity.photoUrl ?? null}
      logoNegativeUrl={entity.logoNegativeUrl}
      kind={entity.kind === "company" ? "sponsor" : "person"}
    />
  );
}

const separatorInset = (entity: PickerEntity) =>
  entity.kind === "plain" ? undefined : space.lg + AVATAR + space.md;

/** The answer still on its way, in the shape of the row that will replace it. */
function SkeletonChoice({ pictured }: { pictured: boolean }) {
  const rowHeight = Math.round((pictured ? 60 : 50) * useWindowDimensions().fontScale);
  return (
    <SkeletonGroup>
      <View
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: space.md,
          minHeight: rowHeight,
          paddingHorizontal: space.lg,
        }}
      >
        {pictured ? (
          <View
            style={{
              backgroundColor: colors.hover,
              borderRadius: AVATAR / 2,
              height: AVATAR,
              width: AVATAR,
            }}
          />
        ) : null}
        <View style={{ flex: 1, gap: space.sm }}>
          <SkeletonBar width="58%" />
          {pictured ? <SkeletonBar width="40%" height={type.footnote.fontSize} /> : null}
        </View>
      </View>
    </SkeletonGroup>
  );
}

/**
 * H48, H61, H64, H65, H21: the list inside every picker sheet. A checkmark marks what is chosen and
 * the tapped row spins while its change is applied. Searching groups everything chosen above the
 * other matches (closest names first) and "Add"; chosen entries never drop out of the list.
 */
export function EntityChoices({
  query,
  options,
  selected,
  onToggle,
  serverFiltered = false,
  loading = false,
  failed = false,
  pictured = false,
  disabled = false,
  full = false,
  exclusive,
  add,
  footer,
  empty,
}: {
  query: string;
  /** The catalogue, or the server's answer to `query`. */
  options: PickerEntity[];
  selected: PickerEntity[];
  onToggle: (entity: PickerEntity, chosen: boolean) => unknown;
  /** `options` already answers the query. */
  serverFiltered?: boolean;
  loading?: boolean;
  /** The caller is showing an error, so an empty list means nothing. */
  failed?: boolean;
  /** Rows carry avatars or logos. */
  pictured?: boolean;
  disabled?: boolean;
  /** No more can be chosen. */
  full?: boolean;
  /** A choice that stands apart from the list: "None", "All", "Other". */
  exclusive?: { label: string; selected: boolean; onPress: () => void };
  add?: { title: string; detail?: string; onPress: () => void };
  footer?: string;
  /** Shown instead of the default when there is nothing to list. */
  empty?: ReactNode;
}) {
  const needle = query.trim();
  const chosen = useMemo(() => new Set(selected.map((entity) => entity.key)), [selected]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busy = useRef(false);

  async function press(entity: PickerEntity) {
    if (busy.current) return;
    busy.current = true;
    setBusyKey(entity.key);
    void haptic("selection");
    // The spinner has to paint before a change that re-renders the whole form behind the sheet.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    try {
      await onToggle(entity, chosen.has(entity.key));
    } finally {
      busy.current = false;
      setBusyKey(null);
    }
  }

  const lower = needle.toLocaleLowerCase();
  const matches =
    !needle || serverFiltered
      ? options
      : options.filter((entity) => entity.name.toLocaleLowerCase().includes(lower));
  const outside = (list: PickerEntity[]) => {
    const keys = new Set(list.map((entity) => entity.key));
    return selected.filter((entity) => !keys.has(entity.key));
  };
  const ranked = needle ? byRelevance(matches, needle, (entity) => entity.name) : [];
  const rows = needle
    ? ranked.filter((entity) => !chosen.has(entity.key))
    : [...outside(options), ...options];
  // While searching, everything chosen is one group leading the same list, scrolled out of view;
  // the chosen that match sit last, next to the results.
  const kept = needle ? [...outside(matches), ...ranked.filter((e) => chosen.has(e.key))] : [];
  const [keptHeight, setKeptHeight] = useState(0);
  const [resultsHeight, setResultsHeight] = useState(0);
  const lead = kept.length > 0 && (rows.length > 0 || add || loading) ? keptHeight : 0;
  const results = lead > 0 ? resultsHeight : 0;
  const reportExtent = useContext(SearchLead);
  useEffect(() => {
    reportExtent({ lead, results });
    return () => reportExtent(NO_EXTENT);
  }, [lead, results, reportExtent]);

  // Headings belong to browsing: a search is one list.
  const sections = needle
    ? [{ title: undefined, rows }]
    : [...new Set([...selected, ...options].map((entity) => entity.section))].map((title) => ({
        title,
        rows: rows.filter((entity) => entity.section === title),
      }));
  const shown = sections.filter((section) => section.rows.length > 0);
  if (shown.length === 0 && (add || loading || kept.length > 0)) {
    shown.push({ title: undefined, rows: [] });
  }

  const row = (entity: PickerEntity, index: number) => {
    const isChosen = chosen.has(entity.key);
    return (
      <View key={entity.key}>
        {index > 0 ? <Separator inset={separatorInset(entity)} /> : null}
        <CheckRow
          leading={entity.kind === "plain" ? undefined : <EntityAvatar entity={entity} />}
          label={entity.name}
          detail={entity.detail ?? undefined}
          selected={isChosen}
          locked={entity.locked}
          busy={busyKey === entity.key}
          disabled={disabled || (full && !isChosen)}
          onPress={() => void press(entity)}
        />
      </View>
    );
  };

  return (
    <>
      {exclusive && !needle ? (
        <Section>
          <CheckRow
            label={exclusive.label}
            selected={exclusive.selected}
            disabled={disabled}
            onPress={() => {
              void haptic("selection");
              exclusive.onPress();
            }}
          />
        </Section>
      ) : null}
      {shown.map((section, position) => {
        const last = position === shown.length - 1;
        return (
          <Section
            key={section.title ?? ""}
            title={section.title}
            footer={last && !needle ? footer : undefined}
          >
            {kept.length > 0 ? (
              <View onLayout={({ nativeEvent }) => setKeptHeight(nativeEvent.layout.height)}>
                {kept.map((entity, index) => row(entity, index))}
                {section.rows.length || add || loading ? <Separator /> : null}
              </View>
            ) : null}
            <View onLayout={({ nativeEvent }) => setResultsHeight(nativeEvent.layout.height)}>
              {section.rows.map((entity, index) => row(entity, index))}
              {/* Where the answer will land; earlier results stay while the next ones load. */}
              {loading && rows.length === 0 ? <SkeletonChoice pictured={pictured} /> : null}
              {last && add ? (
                <>
                  {section.rows.length || loading ? <Separator /> : null}
                  <NavRow
                    icon="plus.circle"
                    chevron={false}
                    title={add.title}
                    lines={add.detail ? [add.detail] : undefined}
                    onPress={add.onPress}
                  />
                </>
              ) : null}
            </View>
          </Section>
        );
      })}
      {!loading && !failed && !add && (needle ? matches.length === 0 : rows.length === 0)
        ? (empty ?? (needle ? <NoResultsState /> : null))
        : null}
    </>
  );
}
