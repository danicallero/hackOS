/** H22-H27 */

export interface ScanLogEntry {
  id: number;
  source: "accreditation" | "door" | "activity";
  occurredAt: string;
  detail: string | null;
  subjectUserId: number;
  subjectName: string;
  subjectSurname: string;
  /** Accreditation scans only. */
  badgeId: string | null;
  method: "manual" | "qr" | "nfc" | null;
  activityId: number | null;
  activityName: string | null;
  activityCategory: string | null;
  doorKind: "in" | "out" | null;
  doorLocation: string | null;
  notes: string | null;
}

export interface ScanLogPage {
  items: ScanLogEntry[];
  total: number;
}
