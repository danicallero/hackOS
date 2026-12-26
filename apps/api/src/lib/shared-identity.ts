/**
 * H18, #934: what a person's public profile lets a public surface show. Expects
 * `user_public_profiles` as `p`, left-joined or not: no row shares nothing.
 */
const PROFILE_SHARED = "p.directory_visible AND p.consented_at IS NOT NULL";

export const NAME_SHARED_SQL = `COALESCE(${PROFILE_SHARED}, false)`;
export const SURNAME_SHARED_SQL = `COALESCE(${PROFILE_SHARED} AND p.show_surname, false)`;
export const PHOTO_SHARED_SQL = `COALESCE(${PROFILE_SHARED} AND p.show_photo, false)`;
