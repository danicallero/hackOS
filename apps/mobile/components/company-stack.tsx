import { Text } from "react-native";
import { Logo, logoCorner } from "@/components/company-logo";
import { useInk } from "@/components/form-ink";
import { coveredBy, OverlapStack } from "@/components/overlap-stack";
import { RowList } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProfileRow, type ProfileRowItem } from "@/components/profile-rows";
import { SymbolView } from "@/components/symbol";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { useLocale } from "@/lib/i18n";
import { useOpenFromSheet } from "@/lib/use-open-from-sheet";
import { CHEVRON_SIZE, MIN_TARGET, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";

const MAX_LOGOS = 4;
const SIZE = 40;
const OVERLAP = space.xxs;

/** H48: the byline of an activity with several companies; it opens the list of them. */
export function CompanyStack({
  items,
  open,
  onOpenChange,
}: {
  items: ProfileRowItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const close = () => onOpenChange(false);
  const openFromSheet = useOpenFromSheet(close);
  // One logo over the limit shows itself: "+1" would take the same room.
  const shown = items.length <= MAX_LOGOS + 1 ? items : items.slice(0, MAX_LOGOS);
  const hidden = items.length - shown.length;
  const title = t("scheduleCompanies");
  return (
    <>
      <PressableFeedback
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${items.map((item) => item.name).join(", ")}`}
        feedback="opacity"
        focusRadius={radius.control}
        onPress={() => onOpenChange(true)}
        style={{
          alignItems: "center",
          alignSelf: "flex-start",
          flexDirection: "row",
          gap: space.sm,
          minHeight: MIN_TARGET,
          paddingBottom: space.sm,
        }}
      >
        <OverlapStack size={SIZE} corner={logoCorner(SIZE)} overlap={OVERLAP}>
          {shown.map((item) => (
            <Logo
              key={item.key}
              profile={{ logoUrl: item.uri }}
              size={SIZE}
              clear={coveredBy(OVERLAP) + 1}
            />
          ))}
        </OverlapStack>
        {hidden > 0 ? (
          <Text style={[noTextShadow, type.subhead, { color: ink.secondaryLabel }]}>
            {`+${hidden}`}
          </Text>
        ) : null}
        <SymbolView
          accessible={false}
          name="chevron.right"
          size={CHEVRON_SIZE}
          tintColor={ink.secondaryLabel}
        />
      </PressableFeedback>
      {open ? (
        <TitledGlassSheet title={title} onClose={close}>
          <RowList>
            {items.map(({ href, ...item }) => (
              <ProfileRow
                key={item.key}
                kind="company"
                item={item}
                onPress={href ? () => openFromSheet(href) : undefined}
              />
            ))}
          </RowList>
        </TitledGlassSheet>
      ) : null}
    </>
  );
}
