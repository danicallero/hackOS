import { handleOf, SOCIAL_HANDLE_PREFIX, urlForHandle } from "@hackos/shared/social-links";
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
import { type SocialKind, socialLabel } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { type NetworkingDraft, SOCIALS_MAX } from "@/lib/networking-profile";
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
  onLinkGithub,
  onRemove,
}: {
  link: Link;
  index: number;
  label: (kind: SocialKind) => string;
  onKind: (kind: Kind) => void;
  /** GitHub is an account link, not a typed address. */
  onLinkGithub?: () => void;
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
            ...(onLinkGithub
              ? [
                  {
                    id: LINK_GITHUB,
                    title: "GitHub",
                    assetImage: socialGlyphAsset("github"),
                    glyph: <SocialGlyph kind="github" size={20} color={ink.label as string} />,
                  },
                ]
              : []),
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
        if (nativeEvent.event === LINK_GITHUB) return onLinkGithub?.();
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
const VISIBILITY = "visibility";
const LINK_GITHUB = "github";

export interface GithubProps {
  configured: boolean;
  login: string | null;
  /** `showGithub`, part of the pending change. */
  shown: boolean;
  onShown: (shown: boolean) => void;
  /** `selectAccount` lets them pick another account. */
  onLink: (selectAccount: boolean) => void;
  linking: boolean;
}

/** #934, #935 */
function GithubRow({ github, rowStyle }: { github: GithubProps; rowStyle: object }) {
  const { t } = useLocale();
  const ink = useInk();
  const { login } = github;
  if (!login) {
    return (
      <PressableFeedback
        accessibilityRole="button"
        disabled={github.linking}
        onPress={() => github.onLink(false)}
        style={rowStyle}
      >
        <SocialTile kind="github" />
        <Text style={{ ...type.body, color: ink.action }}>{t("networkingGithubLink")}</Text>
      </PressableFeedback>
    );
  }
  return (
    <View style={rowStyle}>
      <MenuView
        accessibilityLabel={`GitHub, ${login}`}
        shouldOpenOnLongPress={false}
        actions={[
          {
            id: OPEN,
            title: t("networkingGithubOpen"),
            image: "arrow.up.right",
            attributes: { disabled: github.linking },
          },
          {
            id: VISIBILITY,
            title: t(github.shown ? "networkingGithubHide" : "networkingGithubShow"),
            image: github.shown ? "eye.slash" : "eye",
            attributes: { disabled: github.linking },
          },
          {
            id: RELINK,
            title: t("githubLinkAnother"),
            image: "arrow.triangle.2.circlepath",
            attributes: { disabled: github.linking },
          },
        ]}
        onPressAction={({ nativeEvent }) => {
          if (github.linking) return;
          if (nativeEvent.event === OPEN) void Linking.openURL(`https://github.com/${login}`);
          else if (nativeEvent.event === VISIBILITY) github.onShown(!github.shown);
          else if (nativeEvent.event === RELINK) github.onLink(true);
        }}
      >
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`GitHub, ${login}`}
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: space.md,
            minHeight: MIN_TARGET,
          }}
        >
          <SocialTile kind="github" />
          <KindLabel text="GitHub" />
        </View>
      </MenuView>
      <Text
        numberOfLines={1}
        style={{
          ...type.body,
          color: ink.label,
          flex: 1,
          opacity: github.shown ? 1 : 0.4,
        }}
      >
        {login}
      </Text>
      <VisibilityToggle
        visible={github.shown}
        label={t("networkingShowGithub")}
        onChange={github.onShown}
      />
    </View>
  );
}

/** #934, #935 */
export function SocialLinksEditor({
  links,
  invalid,
  github,
  maximum = SOCIALS_MAX,
  onChange,
}: {
  links: NetworkingDraft["socials"];
  /** Rows whose address cannot be saved as it is. */
  invalid: string[];
  github?: GithubProps;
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
                onLinkGithub={
                  github?.configured && !github.login && !github.linking
                    ? () => {
                        // The row was only a way in: GitHub is the account link, not a typed address.
                        if (!link.url.trim()) onChange(links.filter((_, i) => i !== index));
                        github.onLink(false);
                      }
                    : undefined
                }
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
      {github?.login || github?.configured ? (
        <>
          {links.length > 0 ? <Separator inset={PROFILE_ROW_INSET} /> : null}
          <GithubRow github={github} rowStyle={rowStyle} />
        </>
      ) : null}
      {links.length < maximum ? (
        <>
          {links.length > 0 || github?.login || github?.configured ? (
            <Separator inset={PROFILE_ROW_INSET} />
          ) : null}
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
