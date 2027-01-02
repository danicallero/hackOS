/** #1420: what hackOS already knows of the edition, to start a design with it written. */

/** What the design can be about: an activity, a winner, or a post that is written every year. */
export interface CampaignTemplateSubject {
  id: string;
  /** In the language of the design. */
  label: string;
  fields: Record<string, string>;
}

export interface CampaignTemplateStart {
  fields: Record<string, string>;
  /** Empty for a template about the whole edition, or while there is nothing public to choose. */
  subjects: CampaignTemplateSubject[];
}
