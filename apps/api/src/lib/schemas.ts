import { z } from "zod";

export const positiveInt = z.coerce.number().int().positive();

export const idParams = z.object({ id: positiveInt });

export function idParam<K extends string>(name: K) {
  return z.object({ [name]: positiveInt } as Record<K, typeof positiveInt>);
}
