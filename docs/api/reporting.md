# API: exports

What each download contains and who can ask for it (H54, H56). The files of the
[statistics](../features/statistics-dashboard.md) and the
[certificates](../features/certificates.md#csv-for-universities) are in their own pages. Part of the
[API reference](README.md).

There is no page for exports. Each one opens beside its data: applications, activities, presence, judging
or users.

| Export | Capability |
|---|---|
| Applications, projects, meals, attendance and scans by staff | `exports:run` |
| Door register (`/api/exports/presence-log.csv`) and hours | `logistics:stats` |
| Copy of a person's data | `exports:run`; deleting their data also needs `*` |

Downloads leave out test accounts and removed accounts.

## Applications

`POST /api/exports/applications.zip` returns a CSV with the columns chosen, in their order, and the files
if asked. `GET /api/exports/applications/catalog` lists the columns: profile, response and questions.

- **Old versions of the form count.** A question that was renamed shares its column. One removed without
  being renamed has its own.
- **Column titles are the keys of the questions**, never their text. A repeated one becomes `key (2)`.
- `response_ids` limits it to those responses.
- `exclude_personal_data` refuses the columns with name, email, national ID and notes, and names the files
  by response. **Free text goes out as it was written**, so it can still hold personal data.
- `documents=shared` only includes the files of questions that may be shared with sponsors and whose owner
  agreed.
- A file missing from storage does not stop the download: it is left out, audited, and counted in
  `x-export-file-failures`.

## Activities

`POST /api/exports/activities.csv` has two modes. `people` gives a row for each person and activity, with
how many times and the first and last. `scans` gives every scan, with who made it.

## A person's data (H54)

`data-subject-requests` prepares the copy in the [worker](./background-workers.md#jobs-that-a-request-starts).
Only `exports:run` downloads it, through the API: there is never a public link to the file.
