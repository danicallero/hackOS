/**
 * What a project won and what else it entered (H18, H60). Both keep the order of the project's
 * challenges, because the order must not tell the places either.
 */
export function projectPrizes<
  Winner extends { challengeId: number },
  Challenge extends { id: number },
>(project: {
  winners?: readonly Winner[];
  challenges: readonly Challenge[];
}): { won: Winner[]; others: Challenge[] } {
  const order = project.challenges.map((challenge) => challenge.id);
  // A prize may come from another challenge of the same queue group, which the project never entered.
  const at = (id: number) => (order.includes(id) ? order.indexOf(id) : order.length);
  const won = [...(project.winners ?? [])].sort((a, b) => at(a.challengeId) - at(b.challengeId));
  const prized = new Set(won.map((win) => win.challengeId));
  return { won, others: project.challenges.filter((challenge) => !prized.has(challenge.id)) };
}
