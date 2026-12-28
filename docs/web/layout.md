# Page layout, navigation and shell

How pages, headers, views and tab titles are wired. Templates and sizes are in
[`ui-standard.md`](../design/ui-standard.md); the shell's look, sticky headers and landmarks in
[`design/web.md`](../design/web.md).

## Page canvas and headers

| `PageLayout` | Width | For |
| --- | --- | --- |
| `content` | 1280 px | Records, settings |
| `reading` | 896 px, on the same left edge | Forms, long text, small catalogs |
| `workspace` | The whole page | Tables, inboxes and lists of rows, however short |

One `PageHeader`, then `ListToolbar`, then the content.

- `primaryAction` is the page's create action, never in the toolbar. `secondaryActions` shows two at most and
  puts the rest in `⋯`.
- `context` holds a record's `BackLink`, `nav` the sibling views and `state` and `meta` its status and facts.

## Shared route headers

Views that share a header (Home, the company portal) keep it in their route's `layout.tsx`. To put a view's
buttons in that title row, wrap them in `HeaderActions`. A `PageHeader` inside such a layout does it for its
own actions and drops its `state` and `meta`.

## View switching

| Switch | With |
| --- | --- |
| Between views of a page (`?tab=`, `?view=`) or sibling routes | `UnderlineNav` |
| Between representations of the same data, 2 to 4 | `SegmentedControl` |

- `useUrlTab` changes the address through the browser's History API, without asking the server for the page
  again. `UnderlineNav` links to a view of the same route (`navItem`, `hrefFor`) do the same with `replace`,
  so the title and the record stay mounted. Another route navigates normally.
- `RadioGroup` is the single-answer choice, in its plain, inline and card forms. No raw radios.

## Settings pages

`SettingsLayout` shows the index and one section, made of `AnnotatedSection`s with `RowGroup` rows. The form
saves through `ContextualSaveBar`, shown only with changes. Give the bar a `label` when what is pending is not
unsaved changes, as in the plan of the judging queues. Other forms: [forms and
saving](../design/web.md#forms-and-saving).

## App shell

- `RouteFocus` moves the focus after a change of path and keeps the scroll of Back and Forward. A change of
  only the query never moves it.
- `SkipLink` targets the only `main#main-content` (`MAIN_CONTENT_ID`). Public content inside the app shell is
  a `div`.
- There is no bar over the workspace: each page writes its name in its `h1`.

## Browser tab titles

`PageHeader` writes the title of the tab: its heading and ` | hackOS`, also when the record loads or the
language changes.

- `tabTitle` is for sibling pages with the same heading. Screens without a `PageHeader`, such as sign-in, use
  `PageTitle`. An embedded header (`headingLevel={2}`) sets nothing.
- `PageTitle` keeps the title while it is mounted, because Next.js can write the route's metadata after
  hydration. With several mounted, the last one wins.
- Repeated spaces are collapsed before writing. The browser collapses them when reading, so comparing the raw
  text would make the observer that restores the title loop and freeze the tab.
- Never write `document.title` by hand.
