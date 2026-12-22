import { plainText } from "@hackos/shared/markdown-edit";

/** H45. */
export function calendarFile(event: {
  id: number;
  title: string;
  startsAt: string;
  endsAt: string;
  location?: string | null;
  description?: string | null;
}): string {
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const text = (value: string) =>
    value
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/([,;])/g, "\\$1");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//hackOS//schedule//EN",
    "BEGIN:VEVENT",
    `UID:activity-${event.id}@hackos`,
    `DTSTAMP:${stamp(event.startsAt)}`,
    `DTSTART:${stamp(event.startsAt)}`,
    `DTEND:${stamp(event.endsAt)}`,
    `SUMMARY:${text(event.title)}`,
    ...(event.location ? [`LOCATION:${text(event.location)}`] : []),
    ...(event.description ? [`DESCRIPTION:${text(plainText(event.description))}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
