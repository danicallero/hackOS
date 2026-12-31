# Campaign templates (H55, #1420)

A template is a campaign with `is_template`. It has the same emails, posts, pieces, files and editors, so
there is nothing else to learn or to keep in step, and it never goes out: approving anything in it answers
409 `campaign_is_template`, and everything that sends or publishes needs an approval first. The list of
campaigns, the calendar and the choices leave templates out.

Copying (`copies.ts`) makes a campaign from a template, a template from a campaign, or one delivery from
another (`copyFrom`). The copy has its own files, so either one can delete theirs. It leaves out:

- canceled deliveries and archived pieces and files;
- rendered files, because the copy would not know which version they tell (H60). The piece is copied, to
  render it again;
- an audience the person could not choose themselves (H54). The email then asks for one before approving.

Objects are copied inside the store during the transaction. If it fails, the ones no row names are deleted.

`starters.ts` has the templates hackOS brings. `new_year` greets everybody with access, in three languages,
and asks whoever has a place through a form to release it if they cannot come (H15). Its texts are
`mail.newYear` and its drawings are in `apps/api/assets/campaigns/`, which is brand art (`BRANDING.md`). For
2027 it is the scene of the `greeting` template in each language (`new-year-2027-<language>.png`, format
`x-landscape`); `new-year.png`, without a year, is for the years that have no scene. To add a year, render the three
and change `SCENE` in `starters.ts`. An edition gets each one once and then changes it freely. Templates belong to their
edition: another edition does not see them.
