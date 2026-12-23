"use client";

import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { type ReactNode, useState } from "react";
import { AvatarStack } from "@/components/common/avatar-stack";
import { CompanyMark } from "@/components/common/company-mark";
import { CountChip } from "@/components/common/count-chip";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { FieldAction } from "@/components/common/field-action";
import { LanguageSelect } from "@/components/common/language-select";
import { ConnectionIndicator } from "@/components/common/live-bar";
import { Meter } from "@/components/common/meter";
import { MultiSelect } from "@/components/common/multi-select";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { PasswordInput } from "@/components/common/password-input";
import { PersonCell } from "@/components/common/person-cell";
import { SaveStatus } from "@/components/common/save-status";
import { ScaleButtons } from "@/components/common/scale-buttons";
import { SearchField } from "@/components/common/search-field";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { StatusBadge } from "@/components/common/status-badge";
import { TimezonePicker } from "@/components/common/timezone-picker";
import { UserAvatar } from "@/components/common/user-avatar";
import { UserPicker } from "@/components/common/user-picker";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";
import { BUTTON_GLANCES } from "./docs-button-family";
import { COMPANY_LOGO } from "./sample-images";
import { SAMPLE_PEOPLE } from "./samples";

const [ADA] = SAMPLE_PEOPLE;
const PEOPLE = SAMPLE_PEOPLE.slice(0, 6).map(({ id, name }) => ({
  key: id,
  userId: id,
  name,
  image: null,
}));

function InputGlance() {
  return <Input aria-label="Input" defaultValue="Ada" />;
}

function TextareaGlance() {
  return <Textarea aria-label="Textarea" rows={2} defaultValue="Ada" />;
}

function SearchGlance() {
  const { t } = useLocale();
  const [value, setValue] = useState("");
  return <SearchField label={t("search")} value={value} onValueChange={setValue} />;
}

function SelectGlance() {
  const [value, setValue] = useState("s");
  return (
    <Select value={value} onValueChange={setValue}>
      <SelectTrigger aria-label="Select" className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="s">S</SelectItem>
        <SelectItem value="m">M</SelectItem>
      </SelectContent>
    </Select>
  );
}

function MultiSelectGlance() {
  const [value, setValue] = useState(["ts"]);
  return (
    <MultiSelect
      aria-label="MultiSelect"
      className="w-full"
      options={[
        { value: "ts", label: "TypeScript" },
        { value: "go", label: "Go" },
      ]}
      value={value}
      onChange={setValue}
    />
  );
}

function DateGlance() {
  const [value, setValue] = useState("2027-02-26");
  return <DateTimeInput aria-label="DateTimeInput" type="date" value={value} onChange={setValue} />;
}

function ZoneGlance() {
  const [value, setValue] = useState("Europe/Madrid");
  return <TimezonePicker value={value} onChange={setValue} />;
}

function ScaleGlance() {
  const [value, setValue] = useState<number | null>(2);
  return <ScaleButtons min={1} max={3} value={value} onChange={setValue} clearSize="xs" />;
}

function StatusGlance() {
  const { t } = useLocale();
  return <StatusBadge tone="success">{t("confirmed")}</StatusBadge>;
}

function StackGlance() {
  const { t } = useLocale();
  return <AvatarStack label={t("scheduleSpeakersLabel")} people={PEOPLE} />;
}

function MultilingualGlance() {
  const [value, setValue] = useState({ en: "Workshop", es: "Taller", gl: "Obradoiro" });
  return (
    <MultilingualInput label="MultilingualInput" hideLabel value={value} onChange={setValue} />
  );
}

function WritingGlance() {
  const [writing, setWriting] = useState<Language>("es");
  return (
    <WritingLanguageMenu writing={writing} onWriting={setWriting} filled={new Set(["es", "en"])} />
  );
}

function PhoneGlance() {
  const [value, setValue] = useState("+34600000000");
  return <PhoneInput aria-label="PhoneInput" value={value} onChange={setValue} />;
}

function FieldActionGlance() {
  const { t } = useLocale();
  const [value, setValue] = useState("Ada");
  return (
    <span className="relative w-full">
      <Input
        aria-label="FieldAction"
        className="pr-10"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      {value && (
        <FieldAction label={t("clearSearch")} onClick={() => setValue("")}>
          <XIcon aria-hidden="true" />
        </FieldAction>
      )}
    </span>
  );
}

function EntityGlance() {
  const [value, setValue] = useState("udc");
  return (
    <EntityCombobox
      className="w-full"
      options={[
        { id: "udc", name: "Universidade da Coruña" },
        { id: "usc", name: "Universidade de Santiago" },
      ]}
      getId={(option) => option.id}
      getLabel={(option) => option.name}
      value={value}
      onChange={setValue}
    />
  );
}

function UserGlance() {
  const [value, setValue] = useState("");
  return (
    <UserPicker
      className="w-full"
      value={value}
      onChange={setValue}
      search={async () =>
        SAMPLE_PEOPLE.map(({ id, name, email }) => ({ id: Number(id), name, surname: null, email }))
      }
    />
  );
}

/** One per component small enough to compare at a glance. */
export const GLANCES: Record<string, ReactNode> = {
  ...BUTTON_GLANCES,
  input: <InputGlance />,
  textarea: <TextareaGlance />,
  "multilingual-input": <MultilingualGlance />,
  "writing-language-menu": <WritingGlance />,
  "phone-input": <PhoneGlance />,
  "field-action": <FieldActionGlance />,
  "password-input": <PasswordInput aria-label="PasswordInput" defaultValue="hackudc" />,
  "search-field": <SearchGlance />,
  select: <SelectGlance />,
  "multi-select": <MultiSelectGlance />,
  "entity-combobox": <EntityGlance />,
  "user-picker": <UserGlance />,
  "language-select": <LanguageSelect />,
  "datetime-input": <DateGlance />,
  "timezone-picker": <ZoneGlance />,
  "scale-buttons": <ScaleGlance />,
  "status-badge": <StatusGlance />,
  "count-chip": <CountChip>12</CountChip>,
  "save-status": <SaveStatus state="unsaved" />,
  "connection-indicator": <ConnectionIndicator connected />,
  spinner: <Spinner className="size-5" />,
  skeleton: <Skeleton className="h-4 w-32" />,
  progress: <Progress value={60} aria-label="Progress" className="w-32" />,
  meter: <Meter share={0.6} label="60 %" className="w-32" />,
  avatar: (
    <Avatar>
      <AvatarFallback>HK</AvatarFallback>
    </Avatar>
  ),
  "user-avatar": <UserAvatar name={ADA.name} userId={ADA.id} image={null} className="size-8" />,
  "avatar-stack": <StackGlance />,
  "person-cell": <PersonCell userId={ADA.id} name={ADA.name} image={null} />,
  "company-mark": <CompanyMark name="Acme Labs" logoUrl={COMPANY_LOGO} />,
  "sponsor-logo": (
    <SponsorLogo logoUrl={COMPANY_LOGO} alt="Acme Labs" className="h-8 w-24 object-contain" />
  ),
};
