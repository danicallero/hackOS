import type { CAMPAIGN_TEMPLATES, CampaignTemplateId } from "./campaign-templates.js";
import type { Language } from "./locale.js";

type Required<Id extends CampaignTemplateId> =
  (typeof CAMPAIGN_TEMPLATES)[Id]["requiredFields"][number];
type Example<Id extends CampaignTemplateId> = Record<Language, Record<Required<Id>, string>>;

/** #1420: what a preview shows in place of a required text nobody has written yet. */
const EXAMPLES: { [Id in CampaignTemplateId]: Example<Id> } = {
  announcement: {
    es: { headline: "¡Inscripciones abiertas!" },
    gl: { headline: "Inscricións abertas!" },
    en: { headline: "Applications are open!" },
  },
  "brand-sheet": { es: {}, gl: {}, en: {} },
  notice: {
    es: { headline: "El taller cambia de aula", level: "change" },
    gl: { headline: "O obradoiro cambia de aula", level: "change" },
    en: { headline: "The workshop has moved", level: "change" },
  },
  design: { es: {}, gl: {}, en: {} },
  sample: { es: { title: "Título" }, gl: { title: "Título" }, en: { title: "Title" } },
  sponsor: {
    es: { headline: "¡Nuevo patrocinador!", sponsor: "Empresa" },
    gl: { headline: "Novo patrocinador!", sponsor: "Empresa" },
    en: { headline: "New sponsor!", sponsor: "Company" },
  },
  sponsors: {
    es: { headline: "Lo hacen posible" },
    gl: { headline: "Fano posible" },
    en: { headline: "They make it possible" },
  },
  winners: {
    es: { prize: "Premio del público", project: "Nombre del proyecto" },
    gl: { prize: "Premio do público", project: "Nome do proxecto" },
    en: { prize: "Audience award", project: "Project name" },
  },
  activity: {
    es: { title: "Nombre de la actividad", day: "Sábado", time: "17:30", place: "Aula 1" },
    gl: { title: "Nome da actividade", day: "Sábado", time: "17:30", place: "Aula 1" },
    en: { title: "Activity name", day: "Saturday", time: "17:30", place: "Room 1" },
  },
  meal: {
    es: { headline: "¡A comer!", day: "Sábado", time: "14:00", dish1: "Hamburguesa" },
    gl: { headline: "A xantar!", day: "Sábado", time: "14:00", dish1: "Hamburguesa" },
    en: { headline: "Lunch time!", day: "Saturday", time: "14:00", dish1: "Burger" },
  },
  countdown: {
    es: { number: "30", after: "días" },
    gl: { number: "30", after: "días" },
    en: { number: "30", after: "days" },
  },
  information: {
    es: { headline: "Lo que tienes que saber", item1: "Primer punto", item2: "Segundo punto" },
    gl: { headline: "O que tes que saber", item1: "Primeiro punto", item2: "Segundo punto" },
    en: { headline: "What you need to know", item1: "First point", item2: "Second point" },
  },
  "places-left": { es: { count: "80" }, gl: { count: "80" }, en: { count: "80" } },
  call: {
    es: { headline: "Buscamos mentores" },
    gl: { headline: "Buscamos mentores" },
    en: { headline: "We need mentors" },
  },
  greeting: {
    es: { headline: "¡Felices fiestas!" },
    gl: { headline: "Boas festas!" },
    en: { headline: "Happy holidays!" },
  },
  photo: {
    es: { headline: "Así fue el sábado" },
    gl: { headline: "Así foi o sábado" },
    en: { headline: "This was Saturday" },
  },
  schedule: {
    es: {
      ...{ day: "Sábado", activity1: "Primera actividad", activity1Time: "09:00" },
      ...{ activity2: "Segunda actividad", activity2Time: "10:30" },
    },
    gl: {
      ...{ day: "Sábado", activity1: "Primeira actividade", activity1Time: "09:00" },
      ...{ activity2: "Segunda actividade", activity2Time: "10:30" },
    },
    en: {
      ...{ day: "Saturday", activity1: "First activity", activity1Time: "09:00" },
      ...{ activity2: "Second activity", activity2Time: "10:30" },
    },
  },
  mosaic: { es: {}, gl: {}, en: {} },
  statistics: {
    es: {
      ...{ headline: "De dónde venimos", bar1: "Primera barra", bar1Value: "60" },
      ...{ bar2: "Segunda barra", bar2Value: "40" },
    },
    gl: {
      ...{ headline: "De onde vimos", bar1: "Primeira barra", bar1Value: "60" },
      ...{ bar2: "Segunda barra", bar2Value: "40" },
    },
    en: {
      ...{ headline: "Where we come from", bar1: "First bar", bar1Value: "60" },
      ...{ bar2: "Second bar", bar2Value: "40" },
    },
  },
};

/** Its example of each required text; none for a template this version does not know. */
export const campaignTemplateExample = (
  id: string,
  language: Language,
): Readonly<Record<string, string>> =>
  Object.hasOwn(EXAMPLES, id) ? EXAMPLES[id as CampaignTemplateId][language] : {};
