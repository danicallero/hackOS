import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { requireAuth } from "../../lib/capabilities.js";
import { sendProfileObject } from "../../lib/profile-files.js";
import { personReader } from "../directory/person-access.js";
import { PDF_CACHE } from "../directory/routes.js";
import { userParams } from "../directory/schemas.js";
import { getDirectoryCv, getHelperCv, getRequesterCv } from "../directory/service.js";
import { mayOpenHelper, mayOpenRequester } from "./helpers.js";

export function registerDirectoryCvRoute(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    "/api/directory/:userId/cv",
    {
      config: personReader,
      preHandler: requireAuth,
      schema: {
        params: userParams,
        summary: "Download a shared CV",
        description:
          "Streams the CV of an opted-in person who shares it: their application CV when there is one, otherwise their upload. A hidden profile, an unshared CV and a missing CV all answer 404. Readable only by attendees who saved this person (a speaker or company representative opened without a scan answers 404; the access check runs on every request and the reader must also have event access, #935), and by help desk readers (`helpdesk:request`, `helpdesk:offer` or `helpdesk:coverage`) when the person has a published helper profile and shares their CV, without a badge scan (H61, H63), and by the requester and team members of a request that helper claimed (H64, H66), and by the helpers a help request reached or claimed, and by `helpdesk:manage` for people with a help request this edition, for the requester's CV while their public profile and CV are shared (H64, H66).",
      },
    },
    async (req, reply) => {
      const { userId } = req.params;
      // H61, H63: help desk readers may open a published helper's shared CV. H64, H66: helpers a
      // request reached may open the requester's.
      const cv = (await mayOpenHelper(req, pool, userId))
        ? await getHelperCv(userId)
        : (await mayOpenRequester(req, pool, userId))
          ? await getRequesterCv(userId)
          : await getDirectoryCv(req.userId as number, userId);
      return sendProfileObject(reply, cv.key, {
        contentType: "application/pdf",
        cacheControl: PDF_CACHE,
        filename: cv.filename,
      });
    },
  );
}
