# Web usability audit: open items

From a walkthrough of the web app by actor on 2026-12-14, checked against the
code on 2026-12-21; fixed items are gone. Item numbers are the original ones.
Design rules live in [`design/README.md`](./README.md), navigation in
[`navigation.md`](./navigation.md). Effort: **S** under a day, **M** one to three.

<a id="p7"></a>

## 7. Judging has several names (S; H29, H36, H40, H46)

The menu group "Evaluación" holds "Colas" and "Evaluación", but those pages are
titled "Gestión de colas" and "Mesa de evaluación"; permissions group the same
work under "Evaluación en vivo", and a challenge's tab says "Evaluaciones" while
Projects says "Resultados".

Proposal: "Mi sala", "Colas" and "Resultados", identical in menu and page title.
The names need a product decision.

<a id="p10"></a>

## 10. One thing, several names (M; H22, H28, H61-H67)

- The wallet says "Badge no disponible" and "Todavía no tienes badge" while the
  rest of the app says "acreditación".
- Helpers are "equipo de apoyo", "mentor" ("Aparecer como mentor") and "perfil
  de apoyo".
- "Solicitud" means asking for a place, asking for help and the organizers' form.
- "RSVP" is used as a tab name.

Proposal: one word per concept in all three languages, recorded in `design/README.md`
§10: acreditación, punto de ayuda, asistencia; "solicitud" only for a place,
"petición" for help. Undecided: "mentor" if only mentors help, otherwise "equipo
de apoyo" everywhere.

<a id="p13"></a>

## 13. Projects can be a dead end (S; H18)

`/gallery` shows the opening date when one is set. Without it, it only says the
gallery is not open. Nothing says that creating a project needs a confirmed
place, and applicants still get the menu entry.

Proposal: without a date, hide the destination from people who have no place.

## Decisions taken, keep them

- An incomplete or not-started evaluation is confirmed, not blocked: a team may
  not show up and the turn still has to be closed. New criteria are required by
  default.
- A new announcement notifies by default and cannot be saved without a
  destination.
- Rooms start paused, and the judging desk and queue console say so.
- Home leads with what the person has to do, most urgent first.

## Patterns that work, reuse them

- Applying for a place: five-step progress, and a message after sending that says
  what happens next and which address will write. The model for other flows.
- The programme marks "now" and "next".
- Withdrawing a project submission warns of the consequence first.
- TV control shows what is on air next to the modes.
- Selecting rows reveals actions labelled with text, not only icons.

## Limits of the audit

Blind tests were agents reading static screenshots, not people, and could not see
hover text: they rule out imagined problems but do not measure how many people
stumble. Show the redesigned Home to two or three real participants. Not covered:
sponsor slots and talks (#1657), sponsor logistics (#1662), the editable
programme, the mobile app and TV screens.
