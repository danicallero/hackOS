import "./env.js";
import { describe, expect, it } from "vitest";
import type { CertificateSnapshot } from "../../src/modules/certificates/pdf.js";
import type { CertificateType } from "../../src/modules/certificates/types.js";

/** #1083: the pure rules an issuing transaction applies, pinned apart from the database. */

const { assertIdentification, stampWording } = await import(
  "../../src/modules/certificates/service.js"
);

/** The checks as they were written inline before they were extracted; the extraction must agree on every input. */
function originalIdentification(
  policy: string,
  include: boolean | undefined,
  kind: string | undefined,
  number: string | undefined,
  dni: string | undefined,
): string | null {
  if (policy === "required" && (include === false || !(number?.trim() || dni)))
    return "This certificate type requires identification";
  if (include === true && !(number?.trim() || dni))
    return "Identification was selected but no document number is available";
  if (kind && !number) return "A document type requires an explicit document number";
  if ((policy === "none" || include === false) && number)
    return "This certificate type does not collect identification";
  return null;
}

describe("assertIdentification", () => {
  it("refuses exactly what the original inline checks refused, with the same message", () => {
    let cases = 0;
    for (const policy of ["none", "optional", "required"] as const)
      for (const include of [undefined, true, false])
        for (const kind of [undefined, "dni_nie", "passport"] as const)
          for (const number of [undefined, "", "  ", "X123"])
            for (const dni of [undefined, null, "12345678Z"]) {
              cases += 1;
              const expected = originalIdentification(
                policy,
                include,
                kind,
                number,
                dni ?? undefined,
              );
              const run = () =>
                assertIdentification(
                  { identityPolicy: policy },
                  { includeIdentification: include, documentKind: kind, documentNumber: number },
                  dni,
                );
              if (expected)
                expect(run, JSON.stringify({ policy, include, kind, number, dni })).toThrow(
                  expected,
                );
              else expect(run).not.toThrow();
            }
    expect(cases).toBe(3 * 3 * 3 * 4 * 3);
  });
});

const tr = (value: string) => ({ es: `${value} es`, gl: `${value} gl`, en: `${value} en` });
const type = (patch: Partial<CertificateType> = {}): CertificateType => ({
  id: 1,
  revision: 1,
  legacyVariant: null,
  name: tr("Name"),
  title: tr("Title"),
  body: null,
  enabled: true,
  attendancePolicy: false,
  selfService: false,
  audienceRoleIds: null,
  allowGuests: false,
  identityPolicy: "optional",
  requiresActivity: false,
  requiresEventEnd: false,
  demoRequirement: "none",
  demoChallengeId: null,
  exemptRoleIds: null,
  ...patch,
});
const snapshot = (patch: Partial<CertificateSnapshot> = {}): CertificateSnapshot => ({
  name: "Ada",
  surname: "Lovelace",
  eventName: "HackUDC",
  venue: "FIC",
  timezone: "Europe/Madrid",
  eventStartsAt: "2026-02-27T09:00:00Z",
  eventEndsAt: "2026-03-01T17:00:00Z",
  issuerName: "GPUL",
  hours: 12,
  activities: [],
  ...patch,
});
const opts = (patch = {}) => ({
  locale: "en" as const,
  hours: 0,
  userId: 7 as number | null,
  includeIdentification: undefined as boolean | undefined,
  documentKind: undefined as "dni_nie" | "passport" | undefined,
  ...patch,
});
const facts = (patch = {}) => ({ approved: false, settings: { awardHours: null }, ...patch });

describe("stampWording", () => {
  it("freezes the type's names, policy and default document kind", () => {
    const s = snapshot();
    stampWording(s, type({ attendancePolicy: true }), opts(), "", facts());
    expect(s).toMatchObject({
      attendancePolicy: true,
      typeName: "Name en",
      templateTitle: "Title en",
      identityPolicy: "optional",
      documentKind: "dni_nie",
    });
    expect(s.manuallyCertified).toBeUndefined();
    expect(s.certifiedAward).toBeUndefined();
  });

  it("drops identification from an optional type when the person opts out", () => {
    const s = snapshot();
    stampWording(
      s,
      type(),
      opts({ includeIdentification: false, documentKind: "passport" }),
      "",
      facts(),
    );
    expect(s.identityPolicy).toBe("none");
    expect(s.documentKind).toBe("passport");
    const required = snapshot();
    stampWording(
      required,
      type({ identityPolicy: "required" }),
      opts({ includeIdentification: false }),
      "",
      facts(),
    );
    expect(required.identityPolicy).toBe("required");
  });

  it("marks a document manually certified for an approval or a guest, and awards hours", () => {
    const approved = snapshot();
    stampWording(approved, type({ attendancePolicy: true }), opts(), "", facts({ approved: true }));
    expect(approved.manuallyCertified).toBe(true);
    const guest = snapshot();
    stampWording(guest, type({ attendancePolicy: true }), opts({ userId: null }), "", facts());
    expect(guest.manuallyCertified).toBe(true);
    const awarded = snapshot();
    stampWording(
      awarded,
      type({ attendancePolicy: true }),
      opts(),
      "",
      facts({ settings: { awardHours: 8 } }),
    );
    expect(awarded.certifiedAward).toBe(true);
    const plainHours = snapshot();
    stampWording(plainHours, type(), opts({ hours: 2 }), "", facts());
    expect(plainHours.certifiedAward).toBe(true);
    const noHours = snapshot();
    stampWording(noHours, type(), opts({ hours: 0 }), "", facts());
    expect(noHours.certifiedAward).toBeUndefined();
  });

  it("renders the localized body, leaving unknown placeholders empty", () => {
    const s = snapshot();
    stampWording(
      s,
      type({
        body: tr("{recipient} / {issuer} / {event} / {activity} / {hours} / {venue} / {nope}"),
      }),
      opts({ locale: "es" }),
      "Compilers",
      facts(),
    );
    expect(s.templateBody).toBe("Ada Lovelace / GPUL / HackUDC / Compilers / 12 / FIC /  es");
    const dated = snapshot();
    stampWording(dated, type({ body: tr("{dates}") }), opts({ locale: "en" }), "", facts());
    expect(dated.templateBody).toBe("February 27, 2026 – March 1, 2026 en");
  });

  it("uses the admission letter only for accepted spot in HackUDC 2027", () => {
    const base = { legacyVariant: "accepted_spot" as const, body: tr("body") };
    const letter = snapshot({ eventName: " HackUDC 2027 ", eventStartsAt: "2027-02-26T09:00:00Z" });
    stampWording(letter, type(base), opts(), "", facts());
    expect(letter.admissionLetter).toBe("hackudc-2027");
    expect(letter.documentKind).toBeUndefined();
    expect(letter.templateBody).toBeUndefined();
    const bare = snapshot({ eventName: "HackUDC", eventStartsAt: "2027-02-26T09:00:00Z" });
    stampWording(bare, type(base), opts(), "", facts());
    expect(bare.admissionLetter).toBe("hackudc-2027");
    const wrongYear = snapshot({
      eventName: "HackUDC 2027",
      eventStartsAt: "2026-02-26T09:00:00Z",
    });
    stampWording(wrongYear, type(base), opts(), "", facts());
    expect(wrongYear.admissionLetter).toBeUndefined();
    expect(wrongYear.templateBody).toBe("body en");
    const otherEvent = snapshot({ eventName: "Other 2027", eventStartsAt: "2027-02-26T09:00:00Z" });
    stampWording(otherEvent, type(base), opts(), "", facts());
    expect(otherEvent.admissionLetter).toBeUndefined();
    const notSpot = snapshot({ eventName: "HackUDC 2027", eventStartsAt: "2027-02-26T09:00:00Z" });
    stampWording(notSpot, type({ body: tr("body") }), opts(), "", facts());
    expect(notSpot.admissionLetter).toBeUndefined();
  });
});
