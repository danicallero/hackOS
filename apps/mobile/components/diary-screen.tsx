import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type ScrollView, Text, View } from "react-native";
import { useAccountWallet, WalletReveal } from "@/components/account-wallet";
import {
  BadgeLinkActions,
  CONTACT_SCAN_LABELS,
  SCAN_OPTIONS_SIZE,
} from "@/components/badge-link-actions";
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
import { DiaryPersonRow } from "@/components/diary-person-row";
import { FavouriteStar } from "@/components/favourite-star";
import { GlassIconButton } from "@/components/glass-icon-button";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EmptyState, Section, Separator } from "@/components/native-ui";
import { NfcReader } from "@/components/nfc-reader";
import { NoResultsState } from "@/components/no-results-state";
import { PERSON_TEXT_INSET } from "@/components/profile-rows";
import { QrCamera } from "@/components/QrCamera";
import { QrCameraModal } from "@/components/qr-camera-modal";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScannerCodeEntry } from "@/components/scanner-code-entry";
import { SEGMENTED_HEIGHT, SegmentedControl } from "@/components/segmented-control";
import { TitledPage } from "@/components/titled-page";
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
import { filterCompanies, type SponsorCollection } from "@/lib/diary-sponsors";
import { filterDiaryEntries } from "@/lib/directory";
import { formatEventTime } from "@/lib/event-time";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { jsonBody } from "@/lib/json-body";
import { useMeContext } from "@/lib/me-context";
import { seedPeople } from "@/lib/profile-seed";
import { scannerFetch } from "@/lib/scanner-request";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { useFirstVisitTutorial } from "@/lib/use-first-visit-tutorial";
import { useHeldList } from "@/lib/use-held-list";
import { useNavigationOnce } from "@/lib/use-navigation-once";
import { useRetryOnReconnect } from "@/lib/use-retry-on-reconnect";
import { colors, space, type } from "@/theme";

type ScanInput = "nfc" | "qr" | "manual";
type DiarySection = "people" | "companies";

const SECTIONS: DiarySection[] = ["people", "companies"];
const personHref = (userId: number) => `/people/${userId}` as const;

type NoteTarget = { kind: "person"; entry: DiaryEntry };

/**
 * #935, R008. A person gets in only by a badge scan. Cards are never cached on the device, so a
 * profile hidden later disappears here.
 */
export function DiaryScreen() {
  const { t, language } = useLocale();
  const router = useRouter();
  const glassAvailable = isRealLiquidGlassAvailable();
  const wallet = useAccountWallet(t("tabWallet"));
  const scrollRef = useRef<ScrollView>(null);
  const scrollToTop = () => scrollRef.current?.scrollTo({ y: 0 });

  // Deep links may open a segment directly: `/diary?view=companies`.
  const { view } = useLocalSearchParams<{ view?: string }>();
  const [section, setSection] = useState<DiarySection>(
    view === "companies" ? "companies" : "people",
  );
  useEffect(() => {
    if (view === "companies" || view === "people") setSection(view);
  }, [view]);
  const [query, setQuery] = useState("");
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [collection, setCollection] = useState<SponsorCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [collectionError, setCollectionError] = useState<Error | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [input, setInput] = useState<ScanInput | null>(null);
  const [scanning, setScanning] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [celebration, setCelebration] = useState<ConnectionCelebrationTarget | null>(null);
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
      setLoadError(toError(error));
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
      setCollectionError(toError(error));
    }
  }, []);

  // Badges scanned without a connection become contacts once the server answers.
  const flushing = useRef(false);
  const flushPending = useCallback(async () => {
    if (userId === null || flushing.current) return;
    flushing.current = true;
    try {
      const { sent, refused, remaining } = await flushPendingScans(userId, (code) =>
        scannerFetch<DiaryEntry>("/api/me/diary/scan", {
          method: "POST",
          ...jsonBody({ code }),
        }),
      );
      setPendingCount(remaining.length);
      if (sent > 0) {
        void haptic("success");
        await Promise.all([load(), loadCollection()]);
      }
      if (refused.length > 0) {
        // The code names nobody, so the time of the scan is what tells which badge it was.
        const lines = refused.map(({ scannedAt, error }) => {
          const time = formatEventTime(scannedAt, language, { timeStyle: "short" });
          return `${time}: ${t(diaryScanErrorKey(error))}`;
        });
        alert(t("diaryPendingRefused"), lines.join("\n"));
      }
    } finally {
      flushing.current = false;
    }
  }, [userId, load, loadCollection, language, t]);

  useEffect(() => {
    if (userId === null) return;
    void readPendingScans(userId).then((queue) => {
      setPendingCount(queue.length);
    });
  }, [userId]);
  useRetryOnReconnect(pendingCount > 0, () => void flushPending());

  // Also refreshes after returning from a profile, where the entry may change.
  useFocusEffect(
    useCallback(() => {
      void load();
      void loadCollection();
      void flushPending();
    }, [load, loadCollection, flushPending]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void load();
      void loadCollection();
      void flushPending();
    });
    return () => subscription.remove();
  }, [load, loadCollection, flushPending]);

  /** A mutation's response wins over any list read that started before it. */
  const applyEntry = useCallback((entry: DiaryEntry) => {
    requestId.current += 1;
    setLoading(false);
    setEntries((current) => upsertDiaryEntry(current ?? [], entry));
  }, []);

  const refresh = useCallback(
    () => Promise.all([load(), loadCollection()]),
    [load, loadCollection],
  );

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
        ...jsonBody({ code: value }),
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
      ...jsonBody(patch),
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
  const searching = query.trim() !== "" || favouritesOnly;
  const matching = useMemo(
    () => filterDiaryEntries(entries ?? [], { query, favouritesOnly }),
    [entries, query, favouritesOnly],
  );
  // H55: unstarring under "favourites" keeps the person until the filter changes.
  const { items: visible } = useHeldList(matching, (entry) => entry.id, {
    scope: JSON.stringify([query, favouritesOnly]),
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

  const matchingCompanies = useMemo(
    () => filterCompanies(collection?.items ?? [], { query, favouritesOnly }),
    [collection, query, favouritesOnly],
  );
  const { items: companies } = useHeldList(matchingCompanies, (item) => item.enterpriseId, {
    scope: JSON.stringify([query, favouritesOnly]),
    source: collection?.items ?? [],
  });
  const showEveryone = () => setFavouritesOnly(false);
  const nothingFound =
    favouritesOnly && !query.trim() ? (
      <EmptyState
        icon="star"
        art="favourite"
        title={t("diaryNoFavourites")}
        action={{ label: t("scheduleFilterClear"), onPress: showEveryone }}
      />
    ) : (
      <NoResultsState onClear={favouritesOnly ? showEveryone : undefined} />
    );
  const anyoneSaved =
    section === "people"
      ? Boolean(entries?.length)
      : Boolean(collection?.items.some((item) => item.entry));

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

  const rows = (
    <>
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
      <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <SegmentedControl
            label={t("diaryViews")}
            values={SECTIONS.map((key) => sectionLabels[key])}
            selectedIndex={Math.max(0, SECTIONS.indexOf(section))}
            onChange={(index) => setSection(SECTIONS[index] ?? "people")}
          />
        </View>
        <GlassIconButton
          flat
          testID="diary-favourites"
          accessibilityLabel={t("diaryShowFavourites")}
          accessibilityState={{ selected: favouritesOnly }}
          disabled={!favouritesOnly && !anyoneSaved}
          onPress={() => setFavouritesOnly((value) => !value)}
          size={SEGMENTED_HEIGHT}
          // As wide as the circle above it, so the two columns share their edges.
          style={{ width: SCAN_OPTIONS_SIZE }}
        >
          <FavouriteStar
            on={favouritesOnly}
            tintColor={favouritesOnly ? colors.accent : colors.label}
          />
        </GlassIconButton>
      </View>
      {section === "companies" && collection && collectionError ? (
        <RequestFeedback error={collectionError} onRetry={() => void loadCollection()} />
      ) : null}
      {section === "companies" ? (
        collection ? (
          collection.items.length > 0 && companies.length === 0 ? (
            nothingFound
          ) : (
            <CompanyAlbum
              collection={{ ...collection, items: companies }}
              highlightId={highlightId}
            />
          )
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
              art="contacts"
              title={t("diaryEmptyTitle")}
              description={t("diaryEmptyDescription")}
            />
          ) : visible.length === 0 && !loadError ? (
            nothingFound
          ) : (
            <>
              {pinned ? <Section title={t("diarySaved")}>{savedRow(pinned)}</Section> : null}
              {rest.length > 0 ? (
                <Section>
                  {rest.map((entry, index) => (
                    <View key={entry.id}>
                      {index > 0 ? <Separator inset={PERSON_TEXT_INSET} /> : null}
                      {savedRow(entry)}
                    </View>
                  ))}
                </Section>
              ) : null}
            </>
          )}
        </>
      )}
    </>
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
        // Help and search sit between the wallet item and the edge.
        toolbar={glassAvailable ? { edge: "right", trailing: 112 } : undefined}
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

  return (
    <>
      <TitledPage
        title={t("tabDiary")}
        testID="diary-scroll"
        scrollRef={scrollRef}
        scrollProps={{
          accessibilityElementsHidden: inputOpen,
          importantForAccessibility: inputOpen ? "no-hide-descendants" : "auto",
        }}
        onRefresh={refresh}
        actions={[
          {
            icon: "wallet.pass",
            label: t("tabWallet"),
            separate: true,
            anchor: wallet.anchor,
            onPress: wallet.show,
          },
          {
            icon: "questionmark",
            label: t("diaryHowItWorks"),
            separate: true,
            onPress: tutorial.show,
          },
        ]}
        search={{
          label: t("scheduleSearch"),
          placeholder: t("diarySearchPlaceholder"),
          query,
          onChange: setQuery,
        }}
      >
        {rows}
      </TitledPage>
      {overlays}
    </>
  );
}

/** #935. */
