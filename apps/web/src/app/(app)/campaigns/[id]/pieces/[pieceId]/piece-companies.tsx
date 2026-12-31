"use client";

import type {
  CampaignTemplateCompanies,
  CampaignTemplateSpec,
} from "@hackos/shared/campaign-templates";
import type {
  CampaignCompany,
  CampaignPieceVariant,
  CampaignRenderProblem,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useId, useRef, useState } from "react";
import { CompanyMark } from "@/components/common/company-mark";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyLine } from "@/components/common/empty-state";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { apiErrorText } from "@/lib/api-error-text";
import { problemText } from "@/lib/campaign-template-copy";
import { type Translate, useLocale } from "@/lib/i18n";
import { Choices } from "../../choices";
import { usePieceCompanies } from "./use-piece-companies";
import { pieceInputId } from "./use-piece-draft";

type Logos = Pick<CampaignPieceVariant, "images" | "companies">;
type ChooseOne = (company: CampaignCompany, known: readonly CampaignCompany[]) => void;
type Source = "companies" | "uploads";

const legendOf = ({ kinds }: CampaignTemplateCompanies, t: Translate) =>
  kinds.length > 1
    ? t("enterpriseLabel")
    : t(kinds[0] === "sponsor" ? "sponsors" : "collaborators");

/** Null while nothing tells them apart: a piece that takes no company and has no logo uploaded. */
function sourceOf(
  { images, byDefault }: CampaignTemplateCompanies,
  { images: uploaded, companies }: Logos,
): Source | null {
  if (images.some((name) => uploaded[name] !== undefined)) return "uploads";
  if (companies ? companies.length > 0 : byDefault === "all") return "companies";
  return null;
}

/** #2207: the logos of a piece, from Empresas or, where its template lets, from the campaign. */
export function PieceCompanies({
  template,
  place,
  language,
  variant,
  problem,
  readOnly,
  uploads,
  onChange,
  onChooseOne,
}: {
  template: CampaignTemplateSpec;
  place: CampaignTemplateCompanies;
  language: Language;
  variant: CampaignPieceVariant;
  problem?: CampaignRenderProblem;
  readOnly: boolean;
  /** Null when the template only takes them from Empresas. */
  uploads: React.ReactNode;
  onChange: (logos: Logos) => void;
  onChooseOne: ChooseOne;
}) {
  const { t } = useLocale();
  const known = sourceOf(place, variant);
  const [wanted, setWanted] = useState<Source>(
    known ?? (uploads && variant.companies ? "uploads" : "companies"),
  );
  const source = uploads ? (known ?? wanted) : "companies";
  /** What each source had, so that going back brings it. */
  const left = useRef<Partial<Record<Source, Logos>>>({});

  function change(next: Source) {
    const { images, companies } = variant;
    const own = Object.entries(images).filter(([name]) => place.images.includes(name));
    left.current[source] = { images: Object.fromEntries(own), companies };
    setWanted(next);
    // Without uploads, a template that takes all of them by default would still draw them.
    const none = next === "uploads" && place.byDefault === "all" ? [] : undefined;
    onChange(left.current[next] ?? { images: {}, companies: none });
  }

  return (
    <div className="grid min-w-0 items-start gap-4 sm:col-span-2 sm:grid-cols-2">
      {source === "uploads" ? (
        uploads
      ) : (
        <div className="min-w-0 sm:col-span-2">
          <CompanyChoice
            id={pieceInputId({
              language,
              part: "image",
              name: problem?.name ?? (place.images[0] as string),
            })}
            template={template}
            place={place}
            chosen={variant.companies}
            problem={problem}
            readOnly={readOnly}
            onChange={(companies) => onChange({ images: {}, companies })}
            onChooseOne={onChooseOne}
          />
        </div>
      )}
      {uploads && !readOnly && (
        <Button
          type="button"
          variant="link"
          className="justify-self-start sm:col-span-2"
          onClick={() => change(source === "uploads" ? "companies" : "uploads")}
        >
          {t(source === "uploads" ? "campaignLogosFromCompanies" : "campaignLogosUploaded")}
        </Button>
      )}
    </div>
  );
}

function CompanyChoice({
  id,
  template,
  place,
  chosen,
  problem,
  readOnly,
  onChange,
  onChooseOne,
}: {
  id: string;
  template: CampaignTemplateSpec;
  place: CampaignTemplateCompanies;
  chosen: number[] | undefined;
  problem?: CampaignRenderProblem;
  readOnly: boolean;
  onChange: (companies: number[] | undefined) => void;
  onChooseOne: ChooseOne;
}) {
  const { t } = useLocale();
  const { companies, error, reload } = usePieceCompanies(template);
  if (!companies) {
    return error === null ? (
      <SkeletonRegion>
        <SkeletonRows compact />
      </SkeletonRegion>
    ) : (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadEnterprises"))}
        error={error}
        onRetry={() => void reload()}
        // A retry goes back to the skeleton.
        retrying={false}
      />
    );
  }
  const least = place.images.filter((name) => template.requiredImages?.includes(name)).length;
  const field = {
    id,
    legend: legendOf(place, t),
    companies,
    required: least > 0,
    problem: problem && companyProblemText(problem, least, t),
    readOnly,
  };
  const gone = (chosen ?? []).filter(
    (company) => !companies.some(({ enterpriseId }) => enterpriseId === company),
  );
  return (
    <div className="grid gap-2">
      {companies.length === 0 ? (
        <div id={id} tabIndex={-1} className="grid gap-2">
          <p className="type-label">{field.legend}</p>
          <EmptyLine className="p-0 text-left">{t("campaignNoCompanies")}</EmptyLine>
          {problem && <FieldError>{problemText(problem, t)}</FieldError>}
        </div>
      ) : place.images.length === 1 ? (
        <OneCompany
          {...field}
          chosen={chosen?.[0]}
          onChange={(company) => onChooseOne(company, companies)}
        />
      ) : (
        <SomeCompanies
          {...field}
          chosen={chosen}
          // Nobody has taken it out: its kind can change back.
          onChange={(next) => onChange(next && [...next, ...gone])}
        />
      )}
      {gone.length > 0 && (
        <p className="type-meta">{t("campaignCompaniesGone", { count: gone.length })}</p>
      )}
    </div>
  );
}

const companyProblemText = (problem: CampaignRenderProblem, least: number, t: Translate) => {
  if (problem.reason !== "missing") return problemText(problem, t);
  return least > 1 ? t("campaignCompaniesLeast", { least }) : t("companyRequired");
};

interface CompanyFieldProps {
  id: string;
  legend: string;
  companies: CampaignCompany[];
  required: boolean;
  problem: string | undefined;
  readOnly: boolean;
}

function OneCompany({
  id,
  legend,
  companies,
  required,
  problem,
  readOnly,
  chosen,
  onChange,
}: CompanyFieldProps & {
  chosen: number | undefined;
  onChange: (company: CampaignCompany) => void;
}) {
  const { t } = useLocale();
  const labelId = useId();
  return (
    <div className="grid gap-2">
      <Label id={labelId} htmlFor={id} required={required}>
        {legend}
      </Label>
      <EntityCombobox
        id={id}
        aria-labelledby={`${labelId} ${id}`}
        aria-describedby={problem ? `${id}-error` : undefined}
        aria-invalid={Boolean(problem)}
        aria-required={required}
        options={companies}
        value={chosen === undefined ? "" : String(chosen)}
        onChange={(id) => {
          const company = companies.find(({ enterpriseId }) => String(enterpriseId) === id);
          if (company) onChange(company);
        }}
        getId={({ enterpriseId }) => enterpriseId}
        getLabel={({ name, isPublic }) =>
          isPublic ? name : t("campaignCompanyHiddenName", { name })
        }
        disabled={readOnly}
      />
      {problem && <FieldError id={`${id}-error`}>{problem}</FieldError>}
    </div>
  );
}

/** Exactly the visible ones is no choice at all, so that one revealed later comes in by itself. */
function SomeCompanies({
  id,
  legend,
  companies,
  required,
  problem,
  readOnly,
  chosen,
  onChange,
}: CompanyFieldProps & {
  chosen: number[] | undefined;
  onChange: (companies: number[] | undefined) => void;
}) {
  const { t } = useLocale();
  const byId = new Map(companies.map((company) => [String(company.enterpriseId), company]));
  const options = [...byId.keys()];
  const visible = options.filter((option) => byId.get(option)?.isPublic);
  const detail = (option: string) => {
    const { logoUrl, isPublic } = byId.get(option) as CampaignCompany;
    return [!isPublic && t("campaignCompanyHidden"), !logoUrl && t("campaignCompanyNoLogo")]
      .filter(Boolean)
      .join(", ");
  };
  return (
    <Choices
      id={id}
      legend={legend}
      required={required}
      options={options}
      chosen={chosen?.map(String) ?? visible}
      disabled={readOnly}
      label={(option) => {
        const company = byId.get(option) as CampaignCompany;
        return (
          <span className="flex min-w-0 items-center gap-2">
            <CompanyMark {...company} compact />
            <span className="min-w-0 wrap-anywhere">{company.name}</span>
          </span>
        );
      }}
      detail={detail}
      error={problem}
      onChange={(next) => onChange(next.join() === visible.join() ? undefined : next.map(Number))}
    />
  );
}
