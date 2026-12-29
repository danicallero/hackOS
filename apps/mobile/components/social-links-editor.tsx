import {
  type AccountLinkKind,
  handleOf,
  SOCIAL_HANDLE_PREFIX,
  urlForHandle,
} from "@hackos/shared/social-links";
import { useRef } from "react";
import { Linking, Text, View } from "react-native";
import { type AppMenuAction, MenuView } from "@/components/app-menu";
import { useInk } from "@/components/form-ink";
import { InkTextInput } from "@/components/ink-text-input";
import { Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { PROFILE_ROW_INSET, VisibilityToggle } from "@/components/profile-parts";
import {
  SOCIAL_TILE_SIZE,
  SocialGlyph,
  SocialTile,
  socialGlyphAsset,
} from "@/components/social-glyph";
import { SymbolView } from "@/components/symbol";
import { SOCIAL_NAMES, type SocialKind, socialLabel } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { type NetworkingDraft, SOCIALS_MAX } from "@/lib/networking-profile";
import type { LinkedAccount } from "@/lib/use-linked-accounts";
import { CHEVRON_SIZE, colors, MIN_TARGET, space, type } from "@/theme";

const KINDS = ["linkedin", "x", "instagram", "website", "other"] as const;
type Kind = (typeof KINDS)[number];
type Link = NetworkingDraft["socials"][number];
const KIND_WIDTH = 104;
const REMOVE = "remove";

/** Matches web. */
function nextKind(links: Link[]): Kind {
  const used = new Set(links.map((link) => link.kind));
  return KINDS.find((kind) => !used.has(kind)) ?? "other";
}

function retype(link: Link, kind: Kind): Link {
  const from = SOCIAL_HANDLE_PREFIX[link.kind];
  const to = SOCIAL_HANDLE_PREFIX[kind];
  const handle = from ? handleOf(link.url, from) : link.url;
  return { ...link, kind, url: to ? urlForHandle(handle, to) : from ? "" : link.url };
}

function typedHandle(text: string): string {
  return text.trimStart().replace(/^@+/, "");
}

/** #934, #935 */
function KindMenu({
  link,
  index,
  label,
  onKind,
  accounts,
  onLinkAccount,
  onRemove,
}: {
  link: Link;
  index: number;
  label: (kind: SocialKind) => string;
  onKind: (kind: Kind) => void;
  /** The ones to link, which are not typed addresses. */
  accounts: readonly LinkedAccount[];
  onLinkAccount: (account: LinkedAccount) => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const ink = useInk();
  return (
    <MenuView
      accessibilityLabel={`${t("networkingLinkType")} ${index + 1}, ${label(link.kind)}`}
      shouldOpenOnLongPress={false}
      actions={[
        {
          // An inline section, so Remove sits apart like in system menus.
          id: "kinds",
          title: "",
          displayInline: true,
          subactions: [
            ...KINDS.map(
              (kind): AppMenuAction => ({
                id: kind,
                title: label(kind),
                assetImage: socialGlyphAsset(kind),
                glyph: <SocialGlyph kind={kind} size={20} color={ink.label as string} />,
                state: kind === link.kind ? "on" : "off",
              }),
            ),
            ...accounts.map(
              ({ kind }): AppMenuAction => ({
                id: kind,
                title: label(kind),
                assetImage: socialGlyphAsset(kind),
                glyph: <SocialGlyph kind={kind} size={20} color={ink.label as string} />,
              }),
            ),
          ],
        },
        {
          id: REMOVE,
          title: t("remove"),
          image: "trash",
          attributes: { destructive: true },
        },
      ]}
      onPressAction={({ nativeEvent }) => {
        if (nativeEvent.event === REMOVE) return onRemove();
        const account = accounts.find((one) => one.kind === nativeEvent.event);
        if (account) return onLinkAccount(account);
        const kind = KINDS.find((value) => value === nativeEvent.event);
        if (kind) onKind(kind);
      }}
    >
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${t("networkingLinkType")} ${index + 1}`}
        style={{ alignItems: "center", flexDirection: "row", gap: space.md, minHeight: MIN_TARGET }}
      >
        <SocialTile kind={link.kind} />
        <KindLabel text={label(link.kind)} />
      </View>
    </MenuView>
  );
}

function KindLabel({ text }: { text: string }) {
  const ink = useInk();
  return (
    <View
      style={{ alignItems: "center", flexDirection: "row", gap: space.hair, width: KIND_WIDTH }}
    >
      <Text numberOfLines={1} style={{ ...type.body, color: ink.label, flexShrink: 1 }}>
        {text}
      </Text>
      <SymbolView
        accessible={false}
        name="chevron.up.chevron.down"
        size={CHEVRON_SIZE}
        tintColor={ink.tertiaryLabel}
        weight="semibold"
      />
    </View>
  );
}

const OPEN = "open";
const RELINK = "relink";
const UNLINK = "unlink";
const VISIBILITY = "visibility";

const SHOWN = { github: "showGithub", discord: "showDiscord" } as const;
type ShownAccounts = Pick<NetworkingDraft, (typeof SHOWN)[AccountLinkKind]>;

/** #934, #935 */
function AccountRow({
  account: { kind, linked, busy, onLink, onUnlink },
  shown,
  onShown,
  rowStyle,
}: {
  account: LinkedAccount;
  /** `showGithub` or `showDiscord`, part of the pending change. */
  shown: boolean;
  onShown: (shown: boolean) => void;
  rowStyle: object;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const network = SOCIAL_NAMES[kind];
  if (!linked) {
    return (
      <PressableFeedback
        accessibilityRole="button"
        disabled={busy}
        onPress={() => onLink(false)}
        style={rowStyle}
      >
        <SocialTile kind={kind} />
        <Text style={{ ...type.body, color: ink.action }}>
          {t("networkingAccountLink", { network })}
        </Text>
      </PressableFeedback>
    );
  }
  return (
    <View style={rowStyle}>
      <MenuView
        accessibilityLabel={`${network}, ${linked.name}`}
        shouldOpenOnLongPress={false}
        actions={[
          {
            id: OPEN,
            title: t("networkingAccountOpen", { network }),
            image: "arrow.up.right",
            attributes: { disabled: busy },
          },
          {
            id: VISIBILITY,
            title: t(shown ? "networkingAccountHide" : "networkingAccountShow"),
            image: shown ? "eye.slash" : "eye",
            attributes: { disabled: busy },
          },
          {
            id: RELINK,
            title: t("githubLinkAnother"),
            image: "arrow.triangle.2.circlepath",
            attributes: { disabled: busy },
          },
          {
            id: UNLINK,
            title: t("networkingAccountUnlink", { network }),
            image: "trash",
            attributes: { destructive: true, disabled: busy },
          },
        ]}
        onPressAction={({ nativeEvent }) => {
          if (busy) return;
          if (nativeEvent.event === OPEN) void Linking.openURL(linked.url);
          else if (nativeEvent.event === VISIBILITY) onShown(!shown);
          else if (nativeEvent.event === RELINK) onLink(true);
          else if (nativeEvent.event === UNLINK) onUnlink();
        }}
      >
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${network}, ${linked.name}`}
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: space.md,
            minHeight: MIN_TARGET,
          }}
        >
          <SocialTile kind={kind} />
          <KindLabel text={network} />
        </View>
      </MenuView>
      <Text
        numberOfLines={1}
        style={{
          ...type.body,
          color: ink.label,
          flex: 1,
          opacity: shown ? 1 : 0.4,
        }}
      >
        {linked.name}
      </Text>
      <VisibilityToggle visible={shown} label={network} onChange={onShown} />
    </View>
  );
}

/** #934, #935 */
export function SocialLinksEditor({
  links,
  invalid,
  accounts = [],
  shown,
  onShown,
  maximum = SOCIALS_MAX,
  onChange,
}: {
  links: NetworkingDraft["socials"];
  /** Rows whose address cannot be saved as it is. */
  invalid: string[];
  accounts?: readonly LinkedAccount[];
  shown: ShownAccounts;
  onShown: (change: Partial<ShownAccounts>) => void;
  /** Stops offering another link; the ones already there stay. */
  maximum?: number;
  onChange: (links: NetworkingDraft["socials"]) => void;
}) {
  const { t } = useLocale();
  const ink = useInk();
  // Only a row the person just added takes focus, never rows loaded from the profile.
  const addedRef = useRef(false);
  const label = (kind: SocialKind) =>
    kind === "other" ? t("networkingLinkOther") : socialLabel({ kind, url: "" }, t);
  const rowStyle = {
    alignItems: "center" as const,
    flexDirection: "row" as const,
    gap: space.md,
    minHeight: MIN_TARGET + space.xs,
    paddingHorizontal: space.lg,
  };
  return (
    <Section title={t("directoryLinks")}>
      {links.map((link, index) => {
        const prefix = SOCIAL_HANDLE_PREFIX[link.kind];
        return (
          <View key={link.id}>
            {index > 0 ? <Separator inset={PROFILE_ROW_INSET} /> : null}
            <View style={rowStyle}>
              <KindMenu
                link={link}
                index={index}
                label={label}
                onKind={(kind) =>
                  onChange(links.map((row, i) => (i === index ? retype(row, kind) : row)))
                }
                accounts={accounts.filter(({ linked, busy }) => !linked && !busy)}
                onLinkAccount={(account) => {
                  // The row was only a way in: the account is linked, not typed.
                  if (!link.url.trim()) onChange(links.filter((_, i) => i !== index));
                  account.onLink(false);
                }}
                onRemove={() => onChange(links.filter((_, i) => i !== index))}
              />
              <InkTextInput
                accessibilityLabel={`${t("networkingLinkUrl")} ${index + 1}`}
                value={prefix ? handleOf(link.url, prefix) : link.url}
                onChangeText={(text) =>
                  onChange(
                    links.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            url: prefix ? urlForHandle(typedHandle(text), prefix) : text,
                          }
                        : row,
                    ),
                  )
                }
                autoFocus={link.url === "" && index === links.length - 1 && addedRef.current}
                maxLength={prefix ? 150 : 200}
                keyboardType={prefix ? "default" : "url"}
                autoCapitalize="none"
                autoCorrect={false}
                numberOfLines={1}
                placeholder={prefix ? t("networkingLinkHandle") : "https://"}
                style={{
                  ...type.body,
                  color: ink.label,
                  flex: 1,
                  minHeight: MIN_TARGET,
                  padding: 0,
                }}
              />
            </View>
            {invalid.includes(link.id) ? (
              <Text
                accessibilityLiveRegion="polite"
                style={{
                  ...type.footnote,
                  color: ink.destructive,
                  paddingBottom: space.md,
                  paddingLeft: PROFILE_ROW_INSET,
                  paddingRight: space.lg,
                }}
              >
                {t("networkingLinkInvalid")}
              </Text>
            ) : null}
          </View>
        );
      })}
      {accounts.map((account, index) => (
        <View key={account.kind}>
          {links.length + index > 0 ? <Separator inset={PROFILE_ROW_INSET} /> : null}
          <AccountRow
            account={account}
            shown={shown[SHOWN[account.kind]]}
            onShown={(value) => onShown({ [SHOWN[account.kind]]: value })}
            rowStyle={rowStyle}
          />
        </View>
      ))}
      {links.length < maximum ? (
        <>
          {links.length + accounts.length > 0 ? <Separator inset={PROFILE_ROW_INSET} /> : null}
          <PressableFeedback
            accessibilityRole="button"
            onPress={() => {
              addedRef.current = true;
              onChange([...links, { id: createIdempotencyKey(), kind: nextKind(links), url: "" }]);
            }}
            style={rowStyle}
          >
            <View style={{ alignItems: "center", width: SOCIAL_TILE_SIZE }}>
              <SymbolView
                name="plus.circle.fill"
                size={24}
                tintColor={ink.scheme === "dark" ? ink.label : colors.success}
              />
            </View>
            <Text style={{ ...type.body, color: ink.label }}>{t("networkingLinkAdd")}</Text>
          </PressableFeedback>
        </>
      ) : null}
    </Section>
  );
}
