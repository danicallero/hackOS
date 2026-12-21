import {
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from "expo-router";
import Stack from "expo-router/stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Pressable,
  ScrollView,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAccountWallet, WalletReveal } from "@/components/account-wallet";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { BadgeLinkActions, CONTACT_SCAN_LABELS } from "@/components/badge-link-actions";
import { CompanyAlbum } from "@/components/company-album";
import {
  CompanyCelebration,
  type CompanyCelebrationTarget,
} from "@/components/company-celebration";
import {
  ConnectionCelebration,
  type ConnectionCelebrationTarget,
} from "@/components/connection-celebration";
import { ContactsTutorial } from "@/components/contacts-tutorial";
import { DiaryNoteEditor } from "@/components/diary-note-editor";
import { DiaryPersonRow, PERSON_ROW_TEXT_INSET } from "@/components/diary-person-row";
import { FavouriteStar } from "@/components/favourite-star";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EmptyState, LegacyScreenHeader, Section, Separator } from "@/components/native-ui";
import { NfcReader } from "@/components/nfc-reader";
import { PressableFeedback } from "@/components/pressable-feedback";
import { QrCamera } from "@/components/QrCamera";
import { QrCameraModal } from "@/components/qr-camera-modal";
import { RequestFeedback } from "@/components/RequestFeedback";
import { WalletCircle } from "@/components/reveal-overlay";
import { ScannerCodeEntry } from "@/components/scanner-code-entry";
import { SegmentedControl } from "@/components/segmented-control";
import { SymbolView } from "@/components/symbol";
import { alert } from "@/lib/alert";
import { apiFetch } from "@/lib/api";
import {
  type DiaryEntry,
  type DiaryScanResult,
  diaryScanErrorKey,
  upsertDiaryEntry,
} from "@/lib/diary";
import {
  enqueuePendingScan,
  flushPendingScans,
  isOfflineError,
  readPendingScans,
} from "@/lib/diary-pending";
import type { SponsorCollection } from "@/lib/diary-sponsors";
import { filterDiaryEntries } from "@/lib/directory";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { seedPeople } from "@/lib/profile-seed";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { scannerFetch } from "@/lib/scanner-request";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { showFailure } from "@/lib/show-failure";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useFirstVisitTutorial } from "@/lib/use-first-visit-tutorial";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useHeldList } from "@/lib/use-held-list";
import { useNavigationOnce } from "@/lib/use-navigation-once";
import { useRetryOnReconnect } from "@/lib/use-retry-on-reconnect";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { colors, radius, type } from "@/theme";
import { fixedTitle } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { useParticipantLayout } from "@/theme/layout-participant";

/**
 * iOS folds bar items it has no room for into a "…" menu, the wallet included. The four actions
 * take about 270pt, so the longest title ("Contacts") only fits at title size from a 402pt phone
 * up, and only grows with the text setting from a 440pt one.
 */
const FULL_TITLE_MIN_WIDTH = 400;
const GROWING_TITLE_MIN_WIDTH = 440;

type ScanInput = "nfc" | "qr" | "manual";
type DiarySection = "people" | "companies";

const SECTIONS: DiarySection[] = ["people", "companies"];
const personHref = (userId: number) => `/people/${userId}` as const;

type NoteTarget = { kind: "person"; entry: DiaryEntry };

const JSON_HEADERS = () => ({
  "content-type": "application/json",
});

/**
 * Event diary (#935), in two segments:
 * - People: those this attendee scanned, searched locally (cards never carry
 *   an email). There is no directory to browse: a person gets in only by a
 *   badge scan. The star only marks a saved person; only "Remove from diary"
 *   removes one.
 * - Companies: a sticker album of the sponsor stands to collect.
 * The screen uses the platform header, laid out like Activities: on iOS 26
 * the native bar with the title as a leading item, the native search and the
 * favorites filter as a native toolbar button; elsewhere
 * `LegacyScreenHeader`. Search and
 * the filter apply to People only. Scanning is the shared `BadgeLinkActions`
 * pill in the content (R008: NFC direct where supported, QR and manual code
 * in its menu). Cards come live from the API and are never cached on the
 * device, so a profile hidden later disappears here.
 */
export function DiaryScreen() {
  const colorScheme = useColorScheme();
  const { t } = useLocale();
  const readable = useParticipantLayout("list");
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  // iOS 26 gets the native large-title header with its own search bar;
  // Android and earlier iOS keep the shared hand-rolled header.
  const glassAvailable = isRealLiquidGlassAvailable();
  const androidTopInset = useAndroidTopInset();
  const legacyTopInset = process.env.EXPO_OS === "ios" ? insets.top : androidTopInset;
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const wallet = useAccountWallet(t("tabWallet"));
  const scrollRef = useRef<ScrollView>(null);
  // iOS rests at a negative offset under `contentInsetAdjustmentBehavior=
  // "automatic"`, so `y: 0` would leave the first rows under the status bar.
  // Only scroll when the list has moved from its true top.
  const trueTop = useTrueTopScroll(scrollRef);
  const scrollToTop = () => {
    if (trueTop.state.current.offset <= trueTop.state.current.top + 1) return;
    trueTop.scrollToTop();
  };

  // Deep links may open a segment directly: `/diary?view=companies`.
  const { view } = useLocalSearchParams<{ view?: string }>();
  const [section, setSection] = useState<DiarySection>(
    view === "companies" ? "companies" : "people",
  );
  useEffect(() => {
    if (view === "companies" || view === "people") setSection(view);
  }, [view]);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [collection, setCollection] = useState<SponsorCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [collectionError, setCollectionError] = useState<Error | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [input, setInput] = useState<ScanInput | null>(null);
  const [scanning, setScanning] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [celebration, setCelebration] = useState<ConnectionCelebrationTarget | null>(null);
  // The person met, held back from the list until the celebration ends.
  const metEntry = useRef<DiaryEntry | null>(null);
  const celebrations = useRef(0);
  const [companyCelebration, setCompanyCelebration] = useState<CompanyCelebrationTarget | null>(
    null,
  );
  const companyId = useRef<number | null>(null);
  const { me } = useMeContext();
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const [noteTarget, setNoteTarget] = useState<NoteTarget | null>(null);
  const requestId = useRef(0);
  const collectionRequestId = useRef(0);
  const scanInFlight = useRef(false);
  const sectionLabels: Record<DiarySection, string> = {
    people: t("diaryPeopleTab"),
    companies: t("diaryCompaniesTab"),
  };

  const userId = me?.id ?? null;

  const load = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const { items } = await apiFetch<{ items: DiaryEntry[] }>("/api/me/diary");
      if (request !== requestId.current) return;
      setEntries(items.filter((entry) => entry.kind === "person"));
      setLoadError(null);
    } catch (error) {
      if (request !== requestId.current) return;
      setLoadError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  const loadCollection = useCallback(async () => {
    const request = ++collectionRequestId.current;
    try {
      const next = await apiFetch<SponsorCollection>("/api/me/diary/sponsors");
      if (request !== collectionRequestId.current) return;
      setCollection(next);
      setCollectionError(null);
    } catch (error) {
      if (request !== collectionRequestId.current) return;
      setCollectionError(error instanceof Error ? error : new Error(String(error)));
    }
  }, []);

  // Badges scanned without a connection become contacts once the server answers.
  const flushing = useRef(false);
  const flushPending = useCallback(async () => {
    if (userId === null || flushing.current) return;
    flushing.current = true;
    try {
      const { sent, remaining } = await flushPendingScans(userId, (code) =>
        scannerFetch<DiaryEntry>("/api/me/diary/scan", {
          method: "POST",
          headers: JSON_HEADERS(),
          body: JSON.stringify({ code }),
        }),
      );
      setPendingCount(remaining.length);
      if (sent > 0) {
        void haptic("success");
        await Promise.all([load(), loadCollection()]);
      }
    } finally {
      flushing.current = false;
    }
  }, [userId, load, loadCollection]);

  useEffect(() => {
    if (userId === null) return;
    void readPendingScans(userId).then((queue) => {
      setPendingCount(queue.length);
      if (queue.length > 0) void flushPending();
    });
  }, [userId, flushPending]);
  useRetryOnReconnect(pendingCount > 0, () => void flushPending());

  // Also refreshes after returning from a profile, where the entry may change.
  useFocusEffect(
    useCallback(() => {
      void load();
      void loadCollection();
    }, [load, loadCollection]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void load();
      void loadCollection();
    });
    return () => subscription.remove();
  }, [load, loadCollection]);

  /** A mutation's response wins over any list read that started before it. */
  const applyEntry = useCallback((entry: DiaryEntry) => {
    requestId.current += 1;
    setLoading(false);
    setEntries((current) => upsertDiaryEntry(current ?? [], entry));
  }, []);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([load(), loadCollection()]);
    } finally {
      setRefreshing(false);
    }
  }

  // #935 company-tag links (`app/s/[code].tsx`) open the diary with
  // `?collect=<code>`: collect it once, with the same celebration as a scan.
  const { collect } = useLocalSearchParams<{ collect?: string }>();
  const collected = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: submitScan is recreated each render; the code itself is the trigger.
  useEffect(() => {
    if (!collect || collected.current === collect) return;
    collected.current = collect;
    router.setParams({ collect: undefined });
    void submitScan(collect);
  }, [collect]);

  /**
   * `fromQr`: the scanner modal stays up until the result is known, so a new
   * connection celebrates over the camera at once instead of after the modal
   * slides away.
   */
  async function submitScan(code: string, fromQr = false) {
    const value = code.trim();
    // The camera keeps reading under the celebration; ignore it until it ends.
    if (!value || scanInFlight.current || metEntry.current || companyId.current !== null) return;
    scanInFlight.current = true;
    setScanning(true);
    try {
      const entry = await scannerFetch<DiaryScanResult>("/api/me/diary/scan", {
        method: "POST",
        headers: JSON_HEADERS(),
        body: JSON.stringify({ code: value }),
      });
      // #935: a combined tag saves the company without a second animation or
      // switching away from the person. Refresh even while their reveal runs.
      if (entry.relatedEntries?.some((related) => related.kind === "sponsor")) {
        void loadCollection();
      }
      void haptic("success");
      const isNew =
        entry.kind === "person" &&
        entry.person !== null &&
        entries !== null &&
        !entries.some((current) => current.id === entry.id);
      if (isNew && entry.person) {
        // #935: a new connection plays the celebration first; the list and
        // the person's profile follow when it ends (finishCelebration).
        metEntry.current = entry;
        celebrations.current += 1;
        setCelebration({
          userId: entry.person.userId,
          key: celebrations.current,
          name: entry.person.displayName,
          photoUrl: entry.person.photoUrl,
        });
        return;
      }
      if (entry.kind === "sponsor" && entry.sponsor) {
        // A collected stand: its logo celebrates over the screen, and the
        // company page opens underneath (revealCompany) as the overlay fades.
        void loadCollection();
        celebrations.current += 1;
        companyId.current = entry.sponsor.enterpriseId;
        setCompanyCelebration({ key: celebrations.current, sponsor: entry.sponsor });
        return;
      }
      if (fromQr) setInput(null);
      if (entry.kind === "sponsor") {
        setSection("companies");
        setHighlightId(entry.sponsor?.enterpriseId ?? null);
        await loadCollection();
        scrollToTop();
      } else {
        scrollToTop();
        applyEntry(entry);
        setSavedId(entry.id);
        setSection("people");
      }
    } catch (error) {
      if (fromQr) setInput(null);
      if (userId !== null && isOfflineError(error)) {
        const queue = await enqueuePendingScan(userId, value);
        setPendingCount(queue.length);
        void haptic("warning");
        alert(t("tabDiary"), t("diaryScanQueued"));
        return;
      }
      void haptic("error");
      alert(t("tabDiary"), t(diaryScanErrorKey(error)));
    } finally {
      scanInFlight.current = false;
      setScanning(false);
    }
  }

  /**
   * While the celebration covers the screen, the person joins the list and
   * their profile opens underneath, so it is already there when it fades.
   */
  function revealMet() {
    const entry = metEntry.current;
    if (!entry) return;
    scrollToTop();
    applyEntry(entry);
    setSavedId(entry.id);
    setSection("people");
    if (entry.person) openPerson(entry.person.userId);
  }

  function revealCompany() {
    setSection("companies");
    scrollToTop();
    if (companyId.current !== null) router.push(`/companies/${companyId.current}`);
  }

  function finishCompanyCelebration() {
    companyId.current = null;
    setCompanyCelebration(null);
    setInput(null);
  }

  function finishCelebration() {
    metEntry.current = null;
    setCelebration(null);
    setInput(null);
  }

  async function mutate(key: string, action: () => Promise<void>) {
    if (busyKeys.has(key)) return;
    setBusyKeys((current) => new Set(current).add(key));
    try {
      await action();
    } catch (cause) {
      void haptic("error");
      showFailure(cause, t("diaryActionError"), () => void mutate(key, action));
    } finally {
      setBusyKeys((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  function patchEntry(entryId: number, patch: { starred?: boolean; note?: string }) {
    return apiFetch<DiaryEntry>(`/api/me/diary/${entryId}`, {
      method: "PATCH",
      headers: JSON_HEADERS(),
      body: JSON.stringify(patch),
    });
  }

  function updatePerson(entry: DiaryEntry, patch: { starred?: boolean; note?: string }) {
    return mutate(`entry:${entry.id}`, async () => {
      applyEntry(await patchEntry(entry.id, patch));
      void haptic("selection");
    });
  }

  function confirmRemove(onConfirm: () => void) {
    alert(t("diaryRemoveTitle"), t("diaryRemoveBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("remove"), style: "destructive", onPress: onConfirm },
    ]);
  }

  function removePerson(entry: DiaryEntry) {
    confirmRemove(
      () =>
        void mutate(`entry:${entry.id}`, async () => {
          await apiFetch(`/api/me/diary/${entry.id}`, {
            method: "DELETE",
          });
          requestId.current += 1;
          setEntries((current) => (current ?? []).filter((item) => item.id !== entry.id));
          if (savedId === entry.id) setSavedId(null);
        }),
    );
  }

  const beginProfileNavigation = useNavigationOnce();
  const openPerson = useCallback(
    (userId: number) => {
      if (beginProfileNavigation()) router.push(personHref(userId));
    },
    [beginProfileNavigation, router],
  );

  const inputOpen = input !== null;
  const focused = useIsFocused();
  const { width: windowWidth } = useWindowDimensions();
  const engaged =
    inputOpen ||
    scanning ||
    celebration !== null ||
    companyCelebration !== null ||
    noteTarget !== null ||
    wallet.open;
  // A visit that began with a scan or a tag link ends in its own result, so the tutorial waits
  // for the next one.
  const [engagedThisVisit, setEngagedThisVisit] = useState(false);
  useEffect(() => {
    if (!focused) setEngagedThisVisit(false);
    else if (engaged) setEngagedThisVisit(true);
  }, [focused, engaged]);
  const tutorial = useFirstVisitTutorial({
    name: "contacts",
    userId,
    ready: !engagedThisVisit,
    interrupted: !focused || engaged,
  });
  // Search and the favorites filter apply to People only, once there is
  // anyone to search; Companies shows the header without them.
  const searchable = section === "people" && (entries?.length ?? 0) > 0;
  const activeQuery = searchable ? query : "";
  const activeFavourites = searchable && favouritesOnly;
  const searching = activeQuery.trim() !== "" || activeFavourites;
  const matching = useMemo(
    () =>
      filterDiaryEntries(entries ?? [], { query: activeQuery, favouritesOnly: activeFavourites }),
    [entries, activeQuery, activeFavourites],
  );
  // H55: unstarring under "favourites" keeps the person until the filter changes.
  const { items: visible } = useHeldList(matching, (entry) => entry.id, {
    scope: JSON.stringify([activeQuery, activeFavourites]),
    source: entries ?? [],
  });
  // A saved person's page opens on what the card shows (#935), from memory only.
  useEffect(() => {
    seedPeople(
      (entries ?? []).flatMap((entry) =>
        entry.person
          ? [
              {
                userId: entry.person.userId,
                displayName: entry.person.displayName,
                photoUrl: entry.person.photoUrl,
                headline: entry.person.headline,
              },
            ]
          : [],
      ),
    );
  }, [entries]);
  // The just-scanned card is pinned on top only while nothing filters the list.
  const pinned = searching ? null : (visible.find((entry) => entry.id === savedId) ?? null);
  const rest = visible.filter((entry) => entry.id !== pinned?.id);
  function savedRow(entry: DiaryEntry) {
    const person = entry.person;
    return (
      <DiaryPersonRow
        userId={person?.userId}
        testID={`diary-entry-${entry.id}`}
        name={person?.displayName ?? t("diaryUnavailablePerson")}
        available={person !== null}
        photoUrl={person?.photoUrl ?? null}
        headline={person?.headline}
        // #935: the note stays private behind its own sheet, not previewed in the list.
        detail={person?.projects.map((project) => project.name).join(", ") || undefined}
        starred={entry.starred}
        busy={busyKeys.has(`entry:${entry.id}`)}
        href={person ? personHref(person.userId) : undefined}
        beginNavigation={beginProfileNavigation}
        // A hidden profile can no longer be favourited; it keeps only its
        // note and "Remove from diary", so its name is not truncated.
        onToggleStar={
          person ? () => void updatePerson(entry, { starred: !entry.starred }) : undefined
        }
        onEditNote={() => setNoteTarget({ kind: "person", entry })}
        onRemove={() => removePerson(entry)}
      />
    );
  }

  function toggleFavourites() {
    void haptic("selection");
    setFavouritesOnly((value) => !value);
  }

  function selectSection(next: DiarySection) {
    setSection(next);
    // The query belongs to People; leaving it closes the field.
    if (next !== "people") {
      setSearchOpen(false);
      setQuery("");
    }
  }

  useLayoutEffect(() => {
    if (!glassAvailable) {
      navigation.setOptions({ headerShown: false });
      return;
    }
    navigation.setOptions({
      ...fixedScrollHeaderOptions(t("tabDiary")),
      // Removed on Companies: the native bar has no inert state.
      headerSearchBarOptions: searchable
        ? {
            placeholder: t("diarySearchPlaceholder"),
            autoCapitalize: "none",
            hideWhenScrolling: true,
            allowToolbarIntegration: false,
            placement: "integratedButton",
            ...searchBarTextHandlers(setQuery),
          }
        : undefined,
    });
  }, [glassAvailable, navigation, searchable, t]);
  // Adding or removing the native search re-lays the bar, and UIKit leaves the
  // list scrolled under it (#935): switching People/Companies lands at the top.
  const searchableShown = useRef(searchable);
  useEffect(() => {
    if (!glassAvailable || searchableShown.current === searchable) return;
    searchableShown.current = searchable;
    const frame = requestAnimationFrame(() => trueTop.scrollToTop(false));
    return () => cancelAnimationFrame(frame);
  }, [glassAvailable, searchable, trueTop]);

  const noteInitial = noteTarget?.entry.note ?? null;

  const noteEditor = (
    <DiaryNoteEditor
      visible={noteTarget !== null}
      initialNote={noteInitial}
      photoUrl={noteTarget?.entry.person?.photoUrl}
      onClose={() => setNoteTarget(null)}
      onSave={(note) => {
        if (noteTarget) void updatePerson(noteTarget.entry, { note });
      }}
    />
  );

  const list = (
    <ScrollView
      ref={scrollRef}
      {...trueTop.scrollProps}
      testID="diary-scroll"
      accessibilityElementsHidden={inputOpen}
      importantForAccessibility={inputOpen ? "no-hide-descendants" : "auto"}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        gap: 16,
        paddingVertical: 16,
        ...readable.content,
        paddingBottom: Math.max(32, tabBarBottomInset + 16),
        paddingTop: 8,
      }}
      refreshControl={
        <AppRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
      }
    >
      {pendingCount > 0 ? (
        <Text style={{ color: colors.secondaryLabel, fontSize: type.subhead.fontSize }}>
          {t("diaryPendingScans", { count: String(pendingCount) })}
        </Text>
      ) : null}
      <BadgeLinkActions
        testID="diary-scan"
        labels={CONTACT_SCAN_LABELS}
        disabled={scanning || inputOpen}
        onNfc={() => setInput("nfc")}
        onAlternative={setInput}
      />
      <SegmentedControl
        label={t("diaryViews")}
        values={SECTIONS.map((key) => sectionLabels[key])}
        selectedIndex={Math.max(0, SECTIONS.indexOf(section))}
        onChange={(index) => selectSection(SECTIONS[index] ?? "people")}
      />
      {section === "companies" && collection && collectionError ? (
        <RequestFeedback error={collectionError} onRetry={() => void loadCollection()} />
      ) : null}
      {section === "companies" ? (
        collection ? (
          <CompanyAlbum collection={collection} highlightId={highlightId} />
        ) : (
          <RequestFeedback
            loading={!collectionError}
            error={collectionError}
            onRetry={() => void loadCollection()}
          />
        )
      ) : (
        <>
          {loadError ? <RequestFeedback error={loadError} onRetry={() => void load()} /> : null}
          {entries === null ? (
            loadError ? null : (
              <RequestFeedback loading={loading} error={null} onRetry={() => void load()} />
            )
          ) : entries.length === 0 && !loadError ? (
            <EmptyState
              icon="person.2.crop.square.stack"
              title={t("diaryEmptyTitle")}
              description={t("diaryEmptyDescription")}
            />
          ) : visible.length === 0 && !loadError ? (
            activeFavourites && !activeQuery.trim() ? (
              <EmptyState icon="star" title={t("diaryNoFavourites")} />
            ) : (
              <EmptyState icon="magnifyingglass" title={t("scannerNoResults")} />
            )
          ) : (
            <>
              {pinned ? <Section title={t("diarySaved")}>{savedRow(pinned)}</Section> : null}
              {rest.length > 0 ? (
                <Section>
                  {rest.map((entry, index) => (
                    <View key={entry.id}>
                      {index > 0 ? <Separator inset={PERSON_ROW_TEXT_INSET} /> : null}
                      {savedRow(entry)}
                    </View>
                  ))}
                </Section>
              ) : null}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
  const celebrationSelf = {
    userId: me?.id,
    name: [me?.name, me?.surname].filter(Boolean).join(" ") || (me?.email ?? ""),
    image: me?.image ?? null,
  };
  const overlays = (
    <>
      <CompanyCelebration
        target={input === "qr" ? null : companyCelebration}
        onCovered={revealCompany}
        onDone={finishCompanyCelebration}
      />
      <ConnectionCelebration
        target={input === "qr" ? null : celebration}
        self={celebrationSelf}
        onCovered={revealMet}
        onDone={finishCelebration}
      />
      <WalletReveal
        wallet={wallet}
        initialPurpose="badge"
        // The star and search capsule sit between the wallet item and the edge.
        toolbar={glassAvailable ? { edge: "right", trailing: searchable ? 120 : 0 } : undefined}
      />
      <NfcReader
        visible={input === "nfc"}
        onValue={(uid) => void submitScan(uid)}
        onClose={() => setInput(null)}
      />
      <ScannerCodeEntry
        visible={input === "manual"}
        title={t("personEnterBadgeCode")}
        placeholder={null}
        submitLabel={t("save")}
        onValue={(code) => void submitScan(code)}
        onClose={() => setInput(null)}
      />
      <QrCameraModal visible={input === "qr"} onClose={() => setInput(null)}>
        <QrCamera onClose={() => setInput(null)} onValue={(code) => void submitScan(code, true)} />
        <CompanyCelebration
          inline
          target={input === "qr" ? companyCelebration : null}
          onCovered={revealCompany}
          onDone={finishCompanyCelebration}
        />
        <ConnectionCelebration
          inline
          target={input === "qr" ? celebration : null}
          self={celebrationSelf}
          onCovered={revealMet}
          onDone={finishCelebration}
        />
      </QrCameraModal>
      {noteEditor}
      <ContactsTutorial visible={tutorial.visible} onDismiss={tutorial.dismiss} />
    </>
  );

  // iOS 26: the scroll view is the screen's first child, below the native bar.
  if (glassAvailable) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {list}
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.View hidesSharedBackground>
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={
                windowWidth < GROWING_TITLE_MIN_WIDTH ? 1 : CHROME_MAX_FONT_SIZE_MULTIPLIER
              }
              style={{
                // A fixed color, not the dynamic label: iOS 26 flips a bar
                // item's light/dark appearance with what scrolls behind it,
                // which turned the title white over the blue scan pill.
                color: fixedTitle[colorScheme === "dark" ? "dark" : "light"],
                fontSize: (windowWidth < FULL_TITLE_MIN_WIDTH ? type.title2 : type.title).fontSize,
                fontWeight: "700",
              }}
            >
              {t("tabDiary")}
            </Text>
          </Stack.Toolbar.View>
        </Stack.Toolbar>
        {/* Native SF Symbol bar items, so the system draws the same circles as its search button. */}
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="questionmark.circle"
            separateBackground
            accessibilityLabel={t("diaryHowItWorks")}
            onPress={tutorial.show}
          />
          <Stack.Toolbar.Button
            icon="wallet.pass"
            separateBackground
            accessibilityLabel={t("tabWallet")}
            onPress={wallet.show}
          />
          {searchable ? (
            <Stack.Toolbar.Button
              icon={favouritesOnly ? "star.fill" : "star"}
              accessibilityLabel={t("diaryShowFavourites")}
              selected={favouritesOnly}
              tintColor={favouritesOnly ? colors.warning : undefined}
              onPress={toggleFavourites}
            />
          ) : null}
        </Stack.Toolbar>
        {overlays}
      </View>
    );
  }
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <LegacyScreenHeader
        actions={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <WalletCircle
              testID="diary-help"
              symbol="questionmark.circle"
              symbolSize={28}
              label={t("diaryHowItWorks")}
              onPress={tutorial.show}
            />
            <GlassView
              colorScheme="auto"
              glassEffectStyle="regular"
              isInteractive
              style={{ borderRadius: radius.full, height: 44, width: 44 }}
            >
              <View ref={wallet.anchor} collapsable={false}>
                <WalletToggle onToggle={wallet.show} />
              </View>
            </GlassView>
            {searchable ? (
              <GlassView
                colorScheme="auto"
                glassEffectStyle="regular"
                isInteractive
                style={{ borderRadius: radius.full, flexDirection: "row", height: 44 }}
              >
                <FavouritesToggle visible on={favouritesOnly} onToggle={toggleFavourites} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("scheduleSearch")}
                  onPress={() => setSearchOpen(true)}
                  style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                >
                  <SymbolView
                    accessible={false}
                    name="magnifyingglass"
                    size={19}
                    tintColor={colors.label}
                  />
                </Pressable>
              </GlassView>
            ) : null}
          </View>
        }
        showSearchButton={false}
        cancelLabel={t("cancel")}
        onCloseSearch={() => {
          setSearchOpen(false);
          setQuery("");
        }}
        onOpenSearch={() => setSearchOpen(true)}
        onSearchQueryChange={setQuery}
        searchEnabled={searchable}
        searchLabel={t("scheduleSearch")}
        searchOpen={searchOpen}
        searchPlaceholder={t("diarySearchPlaceholder")}
        searchQuery={query}
        title={t("tabDiary")}
        topInset={legacyTopInset}
      />
      {list}
      {overlays}
    </View>
  );
}

/** The favorites filter (#935) in `LegacyScreenHeader`, on People only. */
function FavouritesToggle({
  visible,
  on,
  onToggle,
}: {
  visible: boolean;
  on: boolean;
  onToggle: () => void;
}) {
  const { t } = useLocale();
  if (!visible) return null;
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="togglebutton"
      accessibilityLabel={t("diaryShowFavourites")}
      accessibilityState={{ checked: on }}
      onPress={onToggle}
      style={{ alignItems: "center", height: 44, justifyContent: "center", width: 44 }}
    >
      {/* Material Symbols ship only an outlined star; this one also fills. */}
      <FavouriteStar on={on} />
    </PressableFeedback>
  );
}

/** The wallet (badge QR) button in `LegacyScreenHeader`, beside the favorites star. */
function WalletToggle({ onToggle }: { onToggle: () => void }) {
  const { t } = useLocale();
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={t("tabWallet")}
      onPress={onToggle}
      style={{ alignItems: "center", height: 44, justifyContent: "center", width: 44 }}
    >
      <SymbolView accessible={false} name="wallet.pass" size={19} tintColor={colors.label} />
    </PressableFeedback>
  );
}
