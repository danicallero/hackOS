import { z } from "zod";

export const rsvpMember = z.object({
  userId: z.number(),
  name: z.string().nullable(),
  surname: z.string().nullable(),
  photoUrl: z.string().nullable(),
  items: z.array(
    z.object({
      activityId: z.number(),
      name: z.string(),
      date: z.string(),
      startsAt: z.string(),
      isMeal: z.boolean(),
      answer: z.enum(["yes", "no", "unsure"]).nullable(),
    }),
  ),
});
