import { useLocalSearchParams, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import { type ComponentProps, type ReactNode, useContext, useRef, useState } from "react";
import { Alert, type LayoutChangeEvent, Platform, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { washSurface } from "@/components/activity-hero";
import { type MenuAction, MenuView } from "@/components/app-menu";
import { useLargeTitleFade } from "@/components/floating-title";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { ActionButton } from "@/components/native-ui";
import { RowList, SectionTitle } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { confirmDestructive } from "@/lib/alert";
import { ApiError } from "@/lib/api";
import type { DirectoryEntry } from "@/lib/directory";
import {
  type HelpRequest,
  helpMutation,
  type MeetingMode,
  shortMoment,
  toolbarInset,
} from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { seedPeople, seedRequester } from "@/lib/profile-seed";
import { useHelpResource } from "@/lib/use-help-resource";
import { colors, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";
import { MarkdownText } from "./markdown-text";
import { HelpInput, HelpPage } from "./primitives";
import { HELP_STATUS } from "./rows";
import { HelpScrollContext } from "./surface";

type Action = "claim" | "release" | "resolve" | "cancel";

/**
 * H64-H66: one request, laid out like a Calendar event: what was asked and its
 * state, then where and by whom, then the helper who claimed it (their row
 * opens the same profile as the directory) and how they will meet. The one
 * likely action (Claim, Mark resolved) is the prominent trailing bar item;
 * Release and Cancel are rows at the end, Cancel confirmed by an action sheet.
 */
export function HelpRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLocale();
  const router = useRouter();
  const glass = isRealLiquidGlassAvailable();
  const path = `/api/helpdesk/requests/${encodeURIComponent(id)}`;
  const result = useHelpResource<HelpRequest & { requesterProfile?: DirectoryEntry | null }>(path);
  const request = result.data;
  // Android has no text prompt: "Meet elsewhere" opens an inline field instead.
  const [meetDraft, setMeetDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<Error | null>(null);

  // A ref, not just state: two taps in one frame both see the old `busy` (H66 retries).
  const pending = useRef(false);
  async function act(action: Action, mode?: MeetingMode, meetingLocation?: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(action);
    setError(null);
    try {
      result.setData(
        await helpMutation<HelpRequest>(
          `${path}/${action}`,
          action === "claim"
            ? mode === "meet_at"
              ? { mode, meetingLocation: meetingLocation?.trim() }
              : { mode: "on_my_way" }
            : undefined,
        ),
      );
      setMeetDraft(null);
    } catch (cause) {
      const conflict =
        cause instanceof ApiError &&
        (cause.code === "help_request_already_claimed" ||
          (cause.details as { code?: string } | undefined)?.code ===
            "help_request_already_claimed");
      setError(
        conflict
          ? new Error(t("helpClaimConflict"))
          : cause instanceof Error
            ? cause
            : new Error(String(cause)),
      );
      if (cause instanceof ApiError && cause.status === 409) await result.load();
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  function meetElsewhere() {
    if (Platform.OS === "ios") {
      Alert.prompt(
        t("helpMeetingLocation"),
        undefined,
        [
          { text: t("cancel"), style: "cancel" },
          {
            text: t("helpClaimShort"),
            isPreferred: true,
            onPress: (place?: string) => {
              if (place?.trim()) void act("claim", "meet_at", place);
            },
          },
        ],
        "plain-text",
      );
      return;
    }
    setMeetDraft("");
  }

  function resolve() {
    void act("resolve");
  }

  function cancel() {
    confirmDestructive({
      title: t("helpCancelConfirm"),
      confirm: t("helpCancel"),
      cancel: t("helpKeepRequest"),
      onConfirm: () => void act("cancel"),
    });
  }

  const claimActions: MenuAction[] = [
    { id: "on_my_way", title: t("helpOnWay"), image: "figure.walk" },
    { id: "meet_at", title: t("helpMeetElsewhere"), image: "mappin.and.ellipse" },
  ];
  const onClaimChoice = (choice: string) =>
    choice === "meet_at" ? meetElsewhere() : void act("claim", "on_my_way");

  const status = request ? HELP_STATUS[request.status] : null;
  const timeline = request
    ? [
        { label: t("helpAsked"), at: request.createdAt },
        ...(request.claim && request.resolvedAt && request.claim.claimedAt === request.resolvedAt
          ? [{ label: t("helpClaimedResolved"), at: request.resolvedAt }]
          : [
              ...(request.claim ? [{ label: t("helpClaimed"), at: request.claim.claimedAt }] : []),
              ...(request.resolvedAt ? [{ label: t("helpResolved"), at: request.resolvedAt }] : []),
            ]),
        ...(request.cancelledAt ? [{ label: t("helpCancelled"), at: request.cancelledAt }] : []),
      ]
    : [];
  const tiles: TileProps[] = request
    ? [
        ...(request.viewer.canEdit
          ? [
              {
                icon: "pencil" as const,
                label: t("helpEdit"),
                disabled: !!busy,
                onPress: () =>
                  router.push({ pathname: "/help-desk/new-request", params: { edit: request.id } }),
              },
            ]
          : []),
        ...(request.viewer.canRelease
          ? [
              {
                icon: "arrow.uturn.backward" as const,
                label: t("helpRelease"),
                disabled: !!busy,
                onPress: () => void act("release"),
              },
            ]
          : []),
        ...(request.viewer.canCancel
          ? [
              {
                icon: "slash.circle" as const,
                label: t("helpCancel"),
                disabled: !!busy,
                destructive: true,
                onPress: cancel,
              },
            ]
          : []),
      ]
    : [];
  const facts = request
    ? [
        { label: t("helpPlace"), value: request.location },
        ...(request.challenge
          ? [{ label: t("helpChallenge"), value: request.challenge.name }]
          : []),
        ...(request.queuePosition
          ? [{ label: t("helpPosition"), value: `#${request.queuePosition}`, numeric: true }]
          : []),
        ...(request.preferSponsor ? [{ label: t("helpPreferSponsor"), value: t("yesLabel") }] : []),
        ...(request.topics.length
          ? [
              {
                label: t("helpCategories"),
                value: request.topics.map((topic) => topic.name).join(", "),
              },
            ]
          : []),
      ]
    : [];
  const helper = request?.claim?.helper ?? null;
  const prominent = request?.viewer.canClaim || request?.viewer.canResolve;
  const pillTiles = status?.closed ? [] : tiles;
  // The bar's labelled button is native; its text is measured here so the compact title can end
  // before it, whatever the language.
  const [labelWidth, setLabelWidth] = useState(0);
  const prominentLabel = request?.viewer.canClaim ? t("helpClaimShort") : t("helpResolveShort");
  // The photo route answers an error while the person hides theirs, which keeps the mascot.
  const requesterId = request?.requesterProfile?.userId ?? request?.requester?.userId;
  const requesterPhoto =
    request?.requesterProfile?.photoUrl ?? (requesterId ? `/api/users/${requesterId}/photo` : null);
  return (
    <HelpPage
      title={t("helpRequestTitle")}
      inlineTitle
      tinted
      hero={{
        tone:
          request?.status === "resolved"
            ? "resolved"
            : request?.status === "cancelled"
              ? "cancelled"
              : "live",
      }}
      floatingTitle={{
        title: t("helpRequestTitle"),
        subtitle: status ? t(status.label) : undefined,
        // Room for the bar's action pill, so the title ends before it.
        end: glass
          ? toolbarInset({ icons: pillTiles.length, labelWidth: prominent ? labelWidth : 0 })
          : undefined,
      }}
      refresh={() => result.load()}
    >
      {result.loading && !request && !result.error ? <DetailSkeleton /> : null}
      <RequestFeedback error={result.error} onRetry={() => void result.load()} />
      {request && glass && prominent ? (
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onLayout={({ nativeEvent }) => setLabelWidth(Math.ceil(nativeEvent.layout.width))}
          style={{ ...type.body, fontWeight: "600", opacity: 0, position: "absolute" }}
        >
          {prominentLabel}
        </Text>
      ) : null}
      {request && glass ? (
        <RequestToolbar
          tiles={pillTiles}
          canClaim={request.viewer.canClaim}
          canResolve={request.viewer.canResolve}
          busy={!!busy}
          onClaim={onClaimChoice}
          onResolve={resolve}
        />
      ) : null}
      {request && status ? (
        <>
          <HelpHeadFade>
            <HelpTitleText>{t("helpRequestTitle")}</HelpTitleText>
            <View accessible accessibilityLabel={t(status.label)} style={{ gap: space.hair }}>
              <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
                <SymbolView
                  name={status.icon}
                  tintColor={colors.label}
                  size={17}
                  accessible={false}
                />
                <Text style={[noTextShadow, { ...type.headline, color: colors.label }]}>
                  {t(status.label)}
                </Text>
              </View>
            </View>
          </HelpHeadFade>

          {!status.closed && tiles.length ? (
            <View style={{ flexDirection: "row", gap: space.sm }}>
              {tiles.map((tile, index) => (
                <ActionTile key={tile.label} {...tile} primary={index === 0 && !tile.destructive} />
              ))}
            </View>
          ) : null}
          {request.description.trim() ? (
            <DetailSection title={t("helpDescription")}>
              <ExpandableText text={request.description.trim()} />
            </DetailSection>
          ) : null}

          <DetailSection>
            {facts.map((fact) => (
              <FactRow
                key={fact.label}
                label={fact.label}
                value={fact.value}
                numeric={fact.numeric}
              />
            ))}
          </DetailSection>

          <DetailSection title={t("helpRequestedBy")}>
            <PersonLine
              userId={request.requesterProfile?.userId ?? request.requester?.userId}
              name={
                request.requesterProfile?.displayName ??
                request.requester?.displayName ??
                t("helpRequester")
              }
              photoUrl={requesterPhoto}
              subtitle={request.requesterProfile?.headline ?? null}
              onPress={
                request.requesterProfile
                  ? () => {
                      const profile = request.requesterProfile;
                      // The profile opens on what this row shows (#935), from memory only.
                      if (profile) {
                        seedRequester(request.id, {
                          userId: profile.userId,
                          displayName: profile.displayName,
                          photoUrl: profile.photoUrl,
                          headline: profile.headline,
                        });
                      }
                      router.push({
                        pathname: "/help-desk/requester/[id]",
                        params: { id: request.id },
                      });
                    }
                  : undefined
              }
            />
          </DetailSection>

          {timeline.length > 0 ? (
            <DetailSection title={t("helpTimeline")}>
              {timeline.map((event) => (
                <FactRow
                  key={event.label}
                  label={event.label}
                  value={shortMoment(event.at, language)}
                />
              ))}
            </DetailSection>
          ) : null}

          {request.claim ? (
            <DetailSection title={t("helpHelper")}>
              <PersonLine
                userId={helper?.userId}
                name={helper?.displayName ?? t("helpHelper")}
                photoUrl={helper?.photoUrl ?? null}
                subtitle={
                  helper
                    ? [helper.visibleRoleName, helper.affiliation].filter(Boolean).join(", ")
                    : null
                }
                onPress={
                  helper
                    ? () => {
                        seedPeople([
                          {
                            userId: helper.userId,
                            displayName: helper.displayName,
                            photoUrl: helper.photoUrl,
                            roleName: helper.visibleRoleName,
                          },
                        ]);
                        router.push({
                          pathname: "/help-desk/helper/[id]",
                          params: { id: helper.userId },
                        });
                      }
                    : undefined
                }
              />
            </DetailSection>
          ) : null}

          {request.claim ? (
            <DetailSection title={t("helpMeetingPoint")}>
              <View
                style={{
                  alignItems: "center",
                  flexDirection: "row",
                  gap: space.md,
                  minHeight: 50,
                  paddingVertical: space.row,
                }}
              >
                <SymbolView
                  name={request.claim.mode === "on_my_way" ? "figure.walk" : "mappin.and.ellipse"}
                  tintColor={colors.accent}
                  size={20}
                  accessible={false}
                />
                <Text selectable style={{ ...type.body, color: colors.label, flex: 1 }}>
                  {request.claim.mode === "on_my_way"
                    ? t("helpOnWayTo", { place: request.location })
                    : t("helpMeetAtPlace", {
                        place: request.claim.meetingLocation ?? request.location,
                      })}
                </Text>
              </View>
            </DetailSection>
          ) : null}

          {meetDraft !== null ? (
            <DetailSection title={t("helpMeetingLocation")}>
              <HelpInput
                label={t("helpMeetingLocation")}
                value={meetDraft}
                onChange={setMeetDraft}
                maxLength={120}
                autoFocus
                disabled={!!busy}
              />
            </DetailSection>
          ) : null}

          {!glass && (request.viewer.canClaim || request.viewer.canResolve) ? (
            meetDraft !== null ? (
              <ActionButton
                label={t("helpClaim")}
                variant="filled"
                busy={busy === "claim"}
                disabled={!!busy || !meetDraft.trim()}
                onPress={() => void act("claim", "meet_at", meetDraft)}
              />
            ) : request.viewer.canClaim ? (
              <MenuView
                actions={claimActions}
                shouldOpenOnLongPress={false}
                onPressAction={({ nativeEvent }) => onClaimChoice(nativeEvent.event)}
              >
                <ActionButton
                  label={t("helpClaim")}
                  variant="filled"
                  busy={busy === "claim"}
                  disabled={!!busy}
                  onPress={() => {}}
                />
              </MenuView>
            ) : (
              <MenuView
                actions={[{ id: "confirm", title: t("confirm") }]}
                shouldOpenOnLongPress={false}
                onPressAction={resolve}
              >
                <ActionButton
                  label={t("helpResolve")}
                  variant="filled"
                  busy={busy === "resolve"}
                  disabled={!!busy}
                  onPress={() => {}}
                />
              </MenuView>
            )
          ) : null}

          <RequestFeedback error={error} message={error?.message} />
        </>
      ) : null}
    </HelpPage>
  );
}

interface TileProps {
  icon: ComponentProps<typeof SymbolView>["name"];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
  primary?: boolean;
}

/** One of up to three equal actions under the status: the icon over its label, the first one solid. */
function ActionTile({ icon, label, onPress, disabled, destructive, primary }: TileProps) {
  const ink = primary ? colors.background : destructive ? colors.destructive : colors.label;
  return (
    <PressableFeedback
      feedback="scale"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: primary ? colors.label : (washSurface ?? colors.surface),
        borderCurve: "continuous",
        borderRadius: radius.container,
        flex: 1,
        gap: space.xs,
        justifyContent: "center",
        minHeight: 64,
        opacity: disabled ? 0.5 : 1,
        padding: space.md,
      }}
    >
      <SymbolView name={icon} tintColor={ink} size={22} accessible={false} />
      <Text numberOfLines={1} style={{ ...type.footnote, fontWeight: "600", color: ink }}>
        {label}
      </Text>
    </PressableFeedback>
  );
}

/** Placeholder in the detail's geometry: title, status line and the facts block. */
function DetailSkeleton() {
  return (
    <SkeletonGroup>
      <View style={{ gap: space.sm }}>
        <SkeletonBar width="80%" height={type.title2.fontSize} />
        <SkeletonBar width="40%" height={type.headline.fontSize} />
        <SkeletonBar width="30%" />
      </View>
      <View style={{ gap: space.md, marginTop: space.xxl }}>
        {[0, 1, 2].map((row) => (
          <SkeletonBar key={row} width="100%" height={type.body.fontSize} />
        ))}
      </View>
    </SkeletonGroup>
  );
}

/** A titled stretch of the page as on the activity page: heading, hairline-parted rows, no card. */
function DetailSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.xs }}>
      {title ? <SectionTitle color={colors.label}>{title}</SectionTitle> : null}
      <View style={{ borderTopColor: colors.separator, borderTopWidth: StyleSheet.hairlineWidth }}>
        <RowList>{children}</RowList>
      </View>
    </View>
  );
}

/** The one detail row: caption left, value right, stacked only when the value is too long to sit beside it. */
function FactRow({
  label,
  value,
  numeric = false,
}: {
  label: string;
  value: string;
  numeric?: boolean;
}) {
  const stacked = value.length > 32;
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      style={{
        alignItems: stacked ? "stretch" : "center",
        flexDirection: stacked ? "column" : "row",
        gap: stacked ? space.hair : space.md,
        justifyContent: "space-between",
        minHeight: 50,
        paddingVertical: space.row,
      }}
    >
      <Text style={[noTextShadow, type.subhead, { color: colors.label }]}>{label}</Text>
      <Text
        selectable
        style={[
          noTextShadow,
          type.subhead,
          {
            color: colors.label,
            flexShrink: 1,
            fontVariant: numeric ? ["tabular-nums"] : undefined,
            fontWeight: "600",
            textAlign: stacked ? "left" : "right",
          },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

/** The title block: fades out by the same scroll value the bar's title fades in by, never both. */
function HelpHeadFade({ children }: { children: ReactNode }) {
  const { progress } = useContext(HelpScrollContext);
  const fade = useLargeTitleFade(progress);
  return <Animated.View style={[{ gap: space.sm }, fade]}>{children}</Animated.View>;
}

/** The large title's text: the page measures it on screen to time the bar's title. */
function HelpTitleText({ children }: { children: ReactNode }) {
  const { nameRef } = useContext(HelpScrollContext);
  return (
    <Text accessibilityRole="header" ref={nameRef} style={{ ...type.title, color: colors.label }}>
      {children}
    </Text>
  );
}

/** A person in a detail: their avatar and name, opening their profile when there is one to open. */
function PersonLine({
  userId,
  name,
  subtitle,
  photoUrl,
  onPress,
}: {
  userId?: number;
  name: string;
  subtitle?: string | null;
  photoUrl: string | null;
  onPress?: () => void;
}) {
  const body = (
    <>
      <PersonAvatar userId={userId} size={40} name={name} uri={photoUrl} />
      <View style={{ flex: 1, gap: space.hair }}>
        <Text style={{ ...type.body, color: colors.label }}>{name}</Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ ...type.footnote, color: colors.label }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {onPress ? (
        <SymbolView
          name="chevron.right"
          tintColor={colors.tertiaryLabel}
          size={12}
          weight="semibold"
          accessible={false}
        />
      ) : null}
    </>
  );
  const style = {
    alignItems: "center",
    flexDirection: "row",
    gap: space.md,
    minHeight: 64,
    paddingVertical: space.row,
  } as const;
  // Without a profile to open the row is plain content: a disabled button would grey the name.
  return onPress ? (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onPress}
      style={style}
    >
      {body}
    </PressableFeedback>
  ) : (
    <View accessible accessibilityLabel={name} style={style}>
      {body}
    </View>
  );
}

const CLAMPED_LINES = 10;

/** The full request text: long ones start clamped, with More to read all of it. */
function ExpandableText({ text }: { text: string }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [clamped, setClamped] = useState(false);
  return (
    <View style={{ gap: space.xs, paddingVertical: space.md }}>
      <MarkdownText
        text={text}
        numberOfLines={open ? undefined : CLAMPED_LINES}
        onTextLayout={(event) => {
          if (!open) setClamped(event.nativeEvent.lines.length > CLAMPED_LINES);
        }}
      />
      {clamped && !open ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={t("helpMore")}
          onPress={() => setOpen(true)}
        >
          <Text style={{ ...type.subhead, fontWeight: "600", color: colors.accent }}>
            {t("helpMore")}
          </Text>
        </PressableFeedback>
      ) : null}
    </View>
  );
}

/**
 * The bar's right side on iOS 26 glass: once the tile row has scrolled away its actions gather
 * in one grouped pill, beside the page's prominent Claim or Mark resolved.
 */
function RequestToolbar({
  tiles,
  canClaim,
  canResolve,
  busy,
  onClaim,
  onResolve,
}: {
  tiles: TileProps[];
  canClaim: boolean;
  canResolve: boolean;
  busy: boolean;
  onClaim: (choice: string) => void;
  onResolve: () => void;
}) {
  const { t } = useLocale();
  const { titleShown } = useContext(HelpScrollContext);
  const pill = titleShown ? tiles.filter((tile) => !tile.primary || !(canClaim || canResolve)) : [];
  if (!pill.length && !canClaim && !canResolve) return null;
  return (
    <Stack.Toolbar placement="right">
      {pill.map((tile) => (
        <Stack.Toolbar.Button
          key={tile.label}
          icon={tile.icon as ComponentProps<typeof Stack.Toolbar.Button>["icon"]}
          accessibilityLabel={tile.label}
          disabled={tile.disabled}
          onPress={tile.onPress}
        />
      ))}
      {pill.length && (canClaim || canResolve) ? <Stack.Toolbar.Spacer width={8} /> : null}
      {canClaim ? (
        <Stack.Toolbar.Menu
          variant="prominent"
          accessibilityLabel={t("helpClaim")}
          disabled={busy}
          title={t("helpClaim")}
        >
          <Stack.Toolbar.Label>{t("helpClaimShort")}</Stack.Toolbar.Label>
          <Stack.Toolbar.MenuAction icon="figure.walk" onPress={() => onClaim("on_my_way")}>
            {t("helpOnWay")}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="mappin.and.ellipse" onPress={() => onClaim("meet_at")}>
            {t("helpMeetElsewhere")}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      ) : canResolve ? (
        <Stack.Toolbar.Menu
          variant="prominent"
          accessibilityLabel={t("helpResolve")}
          disabled={busy}
          title={t("helpResolve")}
        >
          <Stack.Toolbar.Label>{t("helpResolveShort")}</Stack.Toolbar.Label>
          <Stack.Toolbar.MenuAction onPress={onResolve}>{t("confirm")}</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      ) : null}
    </Stack.Toolbar>
  );
}
