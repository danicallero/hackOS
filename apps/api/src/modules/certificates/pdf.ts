import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, type PDFFont, rgb } from "pdf-lib";
import {
  COPY_FOOTER_RESERVE,
  embedDocumentFont,
  printable,
  wrap,
} from "../../lib/pdf-copy-footer.js";
import { ADMISSION_LETTER } from "./admission-letter.js";

/** #1083: what a certificate says, frozen when it was issued. */
export interface CertificateSnapshot {
  admissionLetter?: "hackudc-2027";
  name: string;
  surname: string | null;
  eventName: string;
  venue: string | null;
  timezone: string;
  eventStartsAt: string;
  eventEndsAt: string;
  issuerName: string;
  /** Absent on documents issued before the NIF was printed. */
  issuerTaxId?: string;
  hours: number;
  manuallyCertified?: boolean;
  certifiedAward?: boolean;
  attendancePolicy?: boolean;
  typeName?: string;
  templateTitle?: string;
  templateBody?: string;
  identityPolicy?: "none" | "optional" | "required";
  documentKind?: "dni_nie" | "passport";
  activities: { name: string; at: string }[];
}

export type CertificateVariant = "participation" | "hours" | "activities";
export type CertificateLocale = "es" | "gl" | "en";

interface Copy {
  title: string;
  by: (issuer: string, taxId?: string) => string;
  certifies: string;
  /** The identity document's label: account numbers may be any of the three. */
  document: (passport: boolean) => string;
  person: (dni: string | null, passport?: boolean) => { before: string; after: string };
  took: (event: string, venue: string | null, from: string, to: string) => string;
  participation: string;
  hours: (hours: string) => string;
  activities: string;
  closing: string;
  issued: (date: string) => string;
}

const COPY: Record<CertificateLocale, Copy> = {
  es: {
    title: "CERTIFICADO DE ASISTENCIA",
    by: (issuer, taxId) =>
      `${issuer}${taxId ? `, con NIF ${taxId},` : ""} como entidad organizadora,`,
    certifies: "CERTIFICA:",
    document: (passport) => (passport ? "pasaporte" : "DNI/NIE/pasaporte"),
    person: (dni, passport) => ({
      before: "Que ",
      after: `${dni ? ` con ${COPY.es.document(Boolean(passport))} ${dni}` : ""}, `,
    }),
    took: (event, venue, from, to) =>
      `ha participado activamente en el evento ${event}${venue ? `, celebrado en ${venue},` : ""} durante los días ${from} al ${to}.`,
    participation:
      "Durante el transcurso del evento, el interesado ha colaborado en el desarrollo de proyectos tecnológicos, asistido a talleres especializados y participado en las dinámicas de innovación propuestas por la organización, completando el programa del evento.",
    hours: (hours) => `Se acreditan ${hours} horas de participación en el evento.`,
    activities: "Ha asistido a las siguientes actividades:",
    closing: "Y para que así conste a los efectos oportunos, se expide el presente certificado.",
    issued: (date) => `Emitido el ${date}.`,
  },
  gl: {
    title: "CERTIFICADO DE ASISTENCIA",
    by: (issuer, taxId) =>
      `${issuer}${taxId ? `, con NIF ${taxId},` : ""} como entidade organizadora,`,
    certifies: "CERTIFICA:",
    document: (passport) => (passport ? "pasaporte" : "DNI/NIE/pasaporte"),
    person: (dni, passport) => ({
      before: "Que ",
      after: `${dni ? ` con ${COPY.gl.document(Boolean(passport))} ${dni}` : ""}, `,
    }),
    took: (event, venue, from, to) =>
      `participou activamente no evento ${event}${venue ? `, celebrado en ${venue},` : ""} durante os días ${from} ao ${to}.`,
    participation:
      "Durante o transcurso do evento, o interesado colaborou no desenvolvemento de proxectos tecnolóxicos, asistiu a obradoiros especializados e participou nas dinámicas de innovación propostas pola organización, completando o programa do evento.",
    hours: (hours) => `Acredítanse ${hours} horas de participación no evento.`,
    activities: "Asistiu ás seguintes actividades:",
    closing: "E para que así conste aos efectos oportunos, expídese o presente certificado.",
    issued: (date) => `Emitido o ${date}.`,
  },
  en: {
    title: "CERTIFICATE OF ATTENDANCE",
    by: (issuer, taxId) => `${issuer}${taxId ? `, NIF ${taxId},` : ""} as the organizing body,`,
    certifies: "CERTIFIES:",
    document: (passport) => (passport ? "passport" : "DNI/NIE/passport"),
    person: (dni, passport) => ({
      before: "That ",
      after: `${dni ? `, with ${COPY.en.document(Boolean(passport))} ${dni}` : ""}, `,
    }),
    took: (event, venue, from, to) =>
      `actively took part in the event ${event}${venue ? `, held at ${venue},` : ""} from ${from} to ${to}.`,
    participation:
      "During the event, the participant collaborated in the development of technology projects, attended specialized workshops and took part in the innovation activities proposed by the organization, completing the event program.",
    hours: (hours) => `This certifies ${hours} hours of participation in the event.`,
    activities: "They attended the following activities:",
    closing: "This certificate is issued for all appropriate purposes.",
    issued: (date) => `Issued on ${date}.`,
  },
};

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 64;
/** Bottom margin: the copy footer (lib/pdf-copy-footer.ts) is stamped there on download. */
const BOTTOM = COPY_FOOTER_RESERVE;
const BLACK = rgb(0.07, 0.07, 0.07);

function formatDate(iso: string, locale: CertificateLocale, timezone: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: timezone }).format(
    new Date(iso),
  );
}

/** Hours with at most one decimal, in the reader's number format. */
function formatHours(hours: number, locale: CertificateLocale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(hours);
}

export interface RenderInput {
  snapshot: CertificateSnapshot;
  variant: CertificateVariant;
  locale: CertificateLocale;
  issuedAt: Date;
  /** Read live from the account, never stored with the certificate. */
  dni: string | null;
}

/**
 * Whether the document states certified hours: only the Attendance hours
 * variant among the original three (awarded hours never leak onto the plain
 * Attendance or Activities documents), and custom-wording types that carry an
 * award. Shared with public verification so both say the same thing.
 */
export function statesHours(
  snapshot: Partial<CertificateSnapshot>,
  variant: CertificateVariant,
): boolean {
  if (snapshot.templateBody != null)
    return Boolean(snapshot.manuallyCertified || snapshot.certifiedAward);
  return variant === "hours";
}

type RichPart = { text: string; bold?: boolean };

/** Top-to-bottom writer over a growing A4 document; the cursor and page live here. */
async function createWriter(pdf: PDFDocument) {
  const regular = await embedDocumentFont(pdf, "regular");
  const bold = await embedDocumentFont(pdf, "bold");
  const width = PAGE.width - MARGIN * 2;
  let page = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN;

  const ensure = (needed: number) => {
    if (y - needed >= BOTTOM) return;
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - MARGIN;
  };
  const paragraph = (text: string, font: PDFFont, size: number, gap: number, color = BLACK) => {
    for (const line of wrap(font, printable(font, text), size, width)) {
      ensure(size * 1.5);
      page.drawText(line, { x: MARGIN, y: y - size, size, font, color });
      y -= size * 1.5;
    }
    y -= gap;
  };

  /** A paragraph whose pieces may be bold, wrapped as one flow. */
  const rich = (parts: RichPart[], size: number, gap: number, indent = 0) => {
    const words = parts.flatMap((part) => {
      const font = part.bold ? bold : regular;
      return printable(font, part.text)
        .split(/(?<=\s)/)
        .filter((word) => word.length > 0)
        .map((word) => ({ word, font }));
    });
    let line: typeof words = [];
    let lineWidth = indent;
    const flush = () => {
      ensure(size * 1.5);
      let x = MARGIN + indent;
      for (const { word, font } of line) {
        page.drawText(word, { x, y: y - size, size, font, color: BLACK });
        x += font.widthOfTextAtSize(word, size);
      }
      y -= size * 1.5;
      line = [];
      lineWidth = 0;
      indent = 0;
    };
    for (const item of words) {
      const w = item.font.widthOfTextAtSize(item.word.trimEnd(), size);
      if (line.length > 0 && lineWidth + w > width) flush();
      line.push(item);
      lineWidth += item.font.widthOfTextAtSize(item.word, size);
    }
    if (line.length > 0) flush();
    y -= gap;
  };

  /** The organisation's logo, when its file is present, top right. */
  const logo = async () => {
    const file = await readFile(join(process.cwd(), "assets", "certificate", "logo.png")).catch(
      () => null,
    );
    if (!file) return;
    const image = await pdf.embedPng(file);
    const scaled = image.scale(Math.min(96 / image.width, 96 / image.height));
    page.drawImage(image, {
      x: PAGE.width - MARGIN - scaled.width,
      y: PAGE.height - MARGIN - scaled.height,
      width: scaled.width,
      height: scaled.height,
    });
    y -= scaled.height + 24;
  };

  const skip = (amount: number) => {
    y -= amount;
  };

  return { regular, bold, paragraph, rich, logo, skip };
}

type Writer = Awaited<ReturnType<typeof createWriter>>;

const emphasis = (text: string): RichPart[] =>
  text.split("**").map((part, index) => ({ text: part, bold: index % 2 === 1 }));

const fullNameOf = (snapshot: CertificateSnapshot) =>
  [snapshot.name, snapshot.surname].filter(Boolean).join(" ");

function writeAdmissionLetter(
  w: Writer,
  input: RenderInput,
  admission: (typeof ADMISSION_LETTER)[CertificateLocale],
) {
  const { snapshot, locale, issuedAt, dni } = input;
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, {
    dateStyle: "long",
    timeZone: snapshot.timezone,
  }).format(issuedAt);
  w.paragraph(admission.title, w.bold, 14, 14);
  w.paragraph(`${admission.date}: ${date}`, w.regular, 11, 14);
  w.paragraph(admission.greeting, w.regular, 11.5, 12);
  const [before, after] = admission
    .invitation(snapshot.issuerName, snapshot.issuerTaxId ?? "", "{recipient}")
    .split("{recipient}");
  w.rich(
    [
      { text: before ?? "" },
      { text: fullNameOf(snapshot), bold: true },
      { text: dni != null ? ` (${admission.identification}: ${dni})` : "" },
      ...emphasis(after ?? ""),
    ],
    11.5,
    12,
    12,
  );
  for (const body of [admission.venue, admission.event, admission.provisions, admission.contact]) {
    w.rich(emphasis(body), 11.5, 12, 12);
  }
  w.paragraph(admission.issued(snapshot.issuerName), w.regular, 11, 0);
}

function issuedLine(w: Writer, input: RenderInput) {
  const { snapshot, locale, issuedAt } = input;
  const date = formatDate(issuedAt.toISOString(), locale, snapshot.timezone);
  w.paragraph(COPY[locale].issued(date), w.regular, 12, 22);
}

/** The wording names the person where its author put {recipient}: bold there, with their document beside it. */
function writeCustomBody(w: Writer, input: RenderInput, body: string) {
  const { snapshot, variant, locale, dni } = input;
  const copy = COPY[locale];
  const fullName = fullNameOf(snapshot);
  const identity = dni ? ` (${copy.document(snapshot.documentKind === "passport")} ${dni})` : "";
  const at = fullName ? body.indexOf(fullName) : -1;
  w.rich(
    at < 0
      ? [{ text: fullName, bold: true }, { text: `${identity}. ${body}` }]
      : [
          { text: body.slice(0, at) },
          { text: fullName, bold: true },
          { text: `${identity}${body.slice(at + fullName.length)}` },
        ],
    12,
    14,
  );
  if (statesHours(snapshot, variant))
    w.paragraph(copy.hours(formatHours(snapshot.hours, locale)), w.bold, 12, 14);
  issuedLine(w, input);
}

function writeVariantBody(w: Writer, input: RenderInput) {
  const { snapshot, variant, locale } = input;
  const copy = COPY[locale];
  if (variant === "participation") w.paragraph(copy.participation, w.regular, 12, 14);
  if (variant === "hours")
    w.paragraph(copy.hours(formatHours(snapshot.hours, locale)), w.bold, 12, 14);
  if (variant !== "activities") return;
  w.paragraph(copy.activities, w.bold, 12, 6);
  for (const activity of snapshot.activities) {
    const date = formatDate(activity.at, locale, snapshot.timezone);
    w.paragraph(`- ${activity.name} (${date})`, w.regular, 11, 0);
  }
  w.skip(12);
}

function writeStandardBody(w: Writer, input: RenderInput) {
  const { snapshot, locale, dni } = input;
  const copy = COPY[locale];
  w.paragraph(copy.certifies, w.bold, 12, 14);
  const person = copy.person(dni, snapshot.documentKind === "passport");
  const from = formatDate(snapshot.eventStartsAt, locale, snapshot.timezone);
  const to = formatDate(snapshot.eventEndsAt, locale, snapshot.timezone);
  w.rich(
    [
      { text: person.before },
      { text: fullNameOf(snapshot), bold: true },
      { text: `${person.after}${copy.took(snapshot.eventName, snapshot.venue, from, to)}` },
    ],
    12,
    14,
  );
  writeVariantBody(w, input);
  w.paragraph(copy.closing, w.regular, 12, 8);
  issuedLine(w, input);
}

/**
 * #1083: the certificate PDF. One A4 page (a second only for a long activity
 * list), issued by the organization: no personal signature. The QR and code are
 * stamped once when the copy is generated (`stampCopyFooter`).
 */
export async function renderCertificatePdf(input: RenderInput): Promise<Uint8Array> {
  const { snapshot, locale, issuedAt } = input;
  const copy = COPY[locale];
  const pdf = await PDFDocument.create();
  const admission = snapshot.admissionLetter === "hackudc-2027" ? ADMISSION_LETTER[locale] : null;
  pdf.setTitle(admission?.title ?? snapshot.templateTitle ?? copy.title);
  pdf.setProducer("hackOS");
  pdf.setCreationDate(issuedAt);
  const writer = await createWriter(pdf);
  await writer.logo();

  if (admission) {
    writeAdmissionLetter(writer, input, admission);
    return pdf.save();
  }
  writer.paragraph(snapshot.templateTitle ?? copy.title, writer.bold, 16, 18);
  writer.paragraph(copy.by(snapshot.issuerName, snapshot.issuerTaxId), writer.regular, 12, 18);
  if (snapshot.templateBody != null) writeCustomBody(writer, input, snapshot.templateBody);
  else writeStandardBody(writer, input);
  return pdf.save();
}
