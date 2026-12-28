import { Text, View } from "react-native";
import { AlbumCount } from "@/components/album-count";
import { BadgeLinkActions, CONTACT_SCAN_LABELS } from "@/components/badge-link-actions";
import { Medallion } from "@/components/company-album";
import { DiaryPersonRow } from "@/components/diary-person-row";
import { PagedTutorial, type TutorialStep } from "@/components/paged-tutorial";
import { sampleLogo } from "@/components/sample-logo";
import type { SponsorCollectionItem } from "@/lib/diary-sponsors";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";

const STICKER_SIZE = 72;

function sampleCompany(
  enterpriseId: number,
  name: string,
  collected: boolean,
): SponsorCollectionItem {
  return {
    enterpriseId,
    name,
    logoUrl: null,
    logoNegativeUrl: null,
    description: null,
    website: null,
    challenges: [],
    entry: collected ? { id: enterpriseId, starred: false, note: null, createdAt: "" } : null,
  };
}

const COMPANIES = [
  sampleCompany(1, "Nova Labs", true),
  sampleCompany(2, "Delta Works", true),
  sampleCompany(3, "Orbit", false),
];

function noop() {}

function ScanExample() {
  return (
    <BadgeLinkActions
      testID="contacts-tutorial-scan"
      labels={CONTACT_SCAN_LABELS}
      disabled={false}
      onNfc={noop}
      onAlternative={noop}
    />
  );
}

function PersonExample() {
  return (
    <DiaryPersonRow
      name="Ada"
      userId={1}
      photoUrl={null}
      headline="Full-stack"
      detail="Rover"
      starred
      busy={false}
      beginNavigation={() => false}
      onToggleStar={noop}
    />
  );
}

function CompaniesExample() {
  return (
    <View style={{ gap: space.lg }}>
      <AlbumCount
        collected={COMPANIES.filter((company) => company.entry).length}
        total={COMPANIES.length}
      />
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ flexDirection: "row", justifyContent: "space-evenly" }}
      >
        {COMPANIES.map((company, index) => (
          <Medallion
            key={company.enterpriseId}
            art={sampleLogo(index, STICKER_SIZE)}
            item={company}
            size={STICKER_SIZE}
            collected={company.entry !== null}
          />
        ))}
      </View>
    </View>
  );
}

function Note({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return <Text style={[type.footnote, { color: colors.onBackdropSecondary }]}>{t(text)}</Text>;
}

/** #935. */
export function ContactsTutorial({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  const steps: TutorialStep[] = [
    {
      key: "scan",
      symbol: "wave.3.right",
      art: "scan",
      title: t("diaryTourScanTitle"),
      body: t("diaryTourScanBody"),
      glass: true,
      example: <ScanExample />,
      after: <Note text="diaryTourScanNote" />,
    },
    {
      key: "profile",
      symbol: "person.2",
      art: "contacts",
      title: t("diaryTourProfileTitle"),
      body: t("diaryTourProfileBody"),
      grounded: true,
      example: <PersonExample />,
      after: <Note text="diaryTourProfileNote" />,
    },
    {
      key: "companies",
      symbol: "building.2",
      art: "stand",
      title: t("diaryTourCompaniesTitle"),
      body: t("diaryTourCompaniesBody"),
      example: <CompaniesExample />,
    },
  ];
  return <PagedTutorial steps={steps} visible={visible} onDismiss={onDismiss} />;
}
