import { z } from "zod";

/** H1, H7: a space at either end shows as a gap wherever the name and surname are joined. */
export const personNameSchema = z.string().trim().min(1).max(200);

export function trimmedNames(user: Record<string, unknown>): { name?: string; surname?: string } {
  return {
    ...(typeof user.name === "string" && { name: user.name.trim() }),
    ...(typeof user.surname === "string" && { surname: user.surname.trim() }),
  };
}
