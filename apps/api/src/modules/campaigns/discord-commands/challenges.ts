import type { Language } from "@hackos/shared/locale";
import { listPublicChallenges } from "../../projects/service.js";
import { cut, fitLines, plain, shown, textIn } from "./messages.js";

/** https://docs.discord.com/developers/interactions/application-commands#application-command-object-application-command-option-choice-structure */
const CHOICES = 25;
const CHOICE_LENGTH = 100;
const DESCRIPTION_LENGTH = 1_000;

type Texts = Record<string, string>;

const inLanguage = (texts: Texts, language: Language): string =>
  texts[language] ?? texts.es ?? texts.gl ?? texts.en ?? Object.values(texts)[0] ?? "";

const simple = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** H45: with what anybody can see without an account. */
async function readChallenges(language: Language) {
  return (await listPublicChallenges()).map((challenge) => {
    const title = inLanguage(challenge.title, language);
    return { ...challenge, title, name: `${title} (${challenge.enterprise.name})` };
  });
}

/** What Discord offers while the person writes. */
export async function challengeChoices(written: string, language: Language) {
  return (await readChallenges(language))
    .filter(({ name }) => simple(name).includes(simple(written)))
    .slice(0, CHOICES)
    .map(({ id, name }) => ({ name: cut(name, CHOICE_LENGTH), value: String(id) }));
}

const prizeOf = ({ name, link }: { name: string; link?: string | null }) =>
  link ? `[${plain(name)}](${link})` : plain(name);

/** Null when there is no such challenge. Discord also sends what was written without choosing. */
export async function challengeAnswer(asked: string, language: Language) {
  const say = textIn(language);
  const challenges = await readChallenges(language);
  const wanted = simple(asked);
  const found =
    challenges.find(({ id }) => String(id) === asked) ??
    challenges.find(({ title }) => simple(title) === wanted) ??
    (wanted ? challenges.find(({ name }) => simple(name).includes(wanted)) : undefined);
  if (!found) return null;
  const prizes = (Array.isArray(found.prizes) ? found.prizes : []) as Parameters<
    typeof prizeOf
  >[0][];
  return shown({
    title: found.title,
    description: cut(inLanguage(found.description, language), DESCRIPTION_LENGTH),
    fields: [
      { name: say("challengeCompany"), value: fitLines([plain(found.enterprise.name)]) },
      { name: say("challengePrizes"), value: fitLines(prizes.map(prizeOf)) },
    ].filter(({ value }) => value),
    link: { label: say("openChallenge"), path: `/challenge/${found.id}` },
  });
}
