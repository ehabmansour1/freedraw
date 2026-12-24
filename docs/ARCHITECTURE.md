# freedraw architecture

Arabic-first hand-drawn whiteboard: Next.js 16 (App Router), React 19, a custom
Canvas2D engine, Better Auth, Drizzle on libSQL (Turso in production, a local
file in development and CI), IndexedDB for offline work, installable PWA.

## Rules that hold everywhere

1. **Arabic first.** Arabic is the default language and the layout is RTL.
   English is a full second language. Use CSS logical properties
   (`inset-inline-start`, `margin-inline`, `text-align: start`), never left or
   right, except for canvas coordinates.
2. **Strings are written inline in both languages**: `t('حفظ', 'Save')`, from
   `useI18n()`. There is no dictionary file. Arabic copy is natural, short
   Modern Standard Arabic, written first, not translated word by word.
3. **Spaces.** Elements are stored in BASE space. The editor, tools and UI use
   VIEW space only, through `els()`, `getEl()`, `selected()` and the store
   actions (`src/editor/store.ts`). Switching the board language is view state:
   it never writes elements.
4. **One renderer.** `opsFor()` turns an element into `Op[]`. Canvas, SVG, PNG,
   PDF, thumbnails and the exported HTML all draw those ops. Never draw an
   element any other way.
5. **Arabic text.** Never split a word over several draw calls, never set letter
   spacing, set `ctx.direction` on every draw, isolate Latin and number runs
   (LRI/PDI) inside Arabic lines, pad boxes by the real glyph bounds.
6. **Shortcuts use `event.code`**, so they work with an Arabic keyboard layout,
   and are ignored while typing or composing.
7. **Nothing is lost.** Every change reaches IndexedDB before the network.
8. **Untrusted input.** Boards come from other people. Validate on the server
   with zod, allow only http(s)/mailto links, never inject strings as HTML.
9. No real company, person or client names in templates, tests or docs.
10. TypeScript strict, no `any`, no dead code, small files with one purpose.
    Comments explain why, not what. ESLint and `tsc --noEmit` must stay clean.

## Look

Taken from the hand-drawn process map the project grew from: white dotted paper,
wobbly double strokes, slanted hachure fills, slightly tilted notes, white
floating *islands* (radius 10, `0 1px 5px rgba(0,0,0,.12), 0 0 0 1px rgba(0,0,0,.05)`),
Open Color pastels. Ink `#1e1e1e`, active `#e7f5ff` on `#1864ab`, hover `#f1f3f5`.
The main button is a pill in the ink of the page. Interface, headings included:
Thmanyah Sans, otherwise IBM Plex Sans Arabic, see *The font of the interface* below.
The name of the app and the drawings:
Aref Ruqaa (Arabic) with Patrick Hand (Latin), and Tajawal for smaller text on a board.
Tokens live in `src/app/globals.css`; components use CSS modules and tokens only.

## Modules

### `src/engine` (pure TypeScript, no React)

| File | Exports |
|---|---|
| `types.ts`, `theme.ts`, `mirror.ts` | the model, colours, mirroring (done, do not change without need) |
| `sketch.ts` | `rng(seed)`, `segment`, `polygon`, `ellipse`, `curve`, `hachure`, `crossHatch`, `dots`, `arrowHead`; all return SVG path strings |
| `text.ts` | `fontStack(font, lang)`, `textDir(s, lang): 'rtl'\|'ltr'`, `isolate(line, dir)`, `layoutText(s, {font, size, maxWidth?, lang, weight?}): {lines: {s, w}[], w, h, lineH, dir, ascent}`, `loadFonts(families?): Promise<void>` (the everyday fonts, plus the named large ones `pen` and `naskh`; everything without an argument, as exports need), `rareFontsIn(els)`, `fontsArrived(families?)`, `fontsVersion()` (goes up with each set that arrives), `normalizeSearch(s)` |
| `connect.ts` | `resolveLine(line, resolve): LineGeom` (`{a, b, d, points: Pt[], label: Pt, ta: Pt, tb: Pt}` in world units), `bakeLine(line, resolve): LineEl`, `bindingAt(el, pt): Binding`, `portPoints(el): Pt[]` |
| `geometry.ts` | `elBox(el, resolve?)`, `boundsOf(els, resolve?)`, `outline(el): Pt[]`, `hitEl(el, pt, tol, resolve?)`, `rotate(pt, c, a)`, `boxHit`, `boxContains`, `unionBox`, `center` |
| `render.ts` | `RenderCtx = {lang, theme, statusNames, resolve(id), all(): El[]}`, `opsFor(el, ctx): Op[]` (cached), `measureEl(el, lang): {w, h}` minimum size for its text |
| `canvas.ts` | `paintPaper(ctx, …)`, `paintOps(ctx, ops, images)`, `paintScene(ctx, {els, camera, viewport, dpr, rctx, paper, images, skip?})`, `ImageCache` |
| `svg.ts` | `opsToSvg(ops, files)`, `sceneToSvg(scene, {lang, theme, box?, padding?, paper?, background?, fonts?: 'embed'\|'link'\|'none'}): Promise<string>` |
| `simplify.ts` | stroke smoothing, `recognize(pts): recognised shape or line, or null` |

`resolve` is `(id: string) => El | undefined` in the same space as the elements.
A line stores bindings; its real ends are computed while drawing, so moving a box
never writes its arrows. `bakeLine` fixes them in place when a target goes away.

Text direction: an `ar` field is RTL and an `en` field is LTR, unless the text has
no strong character of that script, in which case its own script decides.

### `src/editor`

| Path | Purpose |
|---|---|
| `store.ts` | state and actions (done) |
| `context.tsx` | `EditorProvider`, `useEditor(selector)`, `useEditorApi()` |
| `Canvas.tsx` | scene canvas + overlay canvas, pointer pipeline, pan and zoom |
| `actions/camera.ts` | every camera move that fits something. One set of insets per side for the floating bars; `firstLook()` decides how a board opens, and `ui/shell/open-well.ts` gives up as soon as somebody starts to work |
| `tools/*` | one file per tool, all implementing `ToolHandler` in `tools/types.ts` |
| `tools/pick.ts` | `hitTop()`: what is drawn at a point (eraser). `pointedAt()`: what a press takes hold of, which includes the empty middle of an outlined shape |
| `tools/text-fields.ts` | the texts of an element, and pure helpers that add, remove and move table rows, columns and milestones |
| `tools/follow.ts` | the element under the pointer, whose lines the overlay draws thicker |
| `commands/parts.ts`, `commands/touched.ts` | commands for one cell or milestone: the one touched last, otherwise the last one |
| `TextEditor.tsx` | textarea over the canvas |
| `commands.ts` | `COMMANDS: Command[]`: every action with id, bilingual title, keywords, shortcut, `run(editor, env)`, `enabled?`. Menus, palette, context menu and keyboard all use this list |
| `keyboard.ts`, `clipboard.ts`, `snap.ts` | |
| `ui/*` | toolbar, style panel, menus, palette, search, minimap, presentation, dialogs |
| `Editor.tsx` | the whole editor: `<Editor editor={Editor} readOnly? embed? env={EditorEnv} />` |

`EditorEnv` (in `env.ts`) is what the host page provides: `boardId`, `role`,
`shareToken?`, `user?`, `home(): void`, `openShare?()`, `openHistory?()`, `duplicate?()`.

### Other folders

| Path | Purpose |
|---|---|
| `src/components` | UI kit: `Island`, `IconButton`, `Button`, `Dialog`, `Menu`, `Popover`, `Segmented`, `Switch`, `Field`, `Tooltip`, `toast()`, `Logo`, `Sketch` (renders engine ops as inline SVG in a page) |
| `src/i18n` | `I18nProvider`, `useI18n(): {lang, dir, t, setLang}`, `formatDate`, `formatAgo` |
| `src/export` | `exportPng`, `exportSvg`, `exportPdf`, `exportHtml`, `exportFile`, `copyPng`, `shareImage`, `recordVideo`, `importAny(File)`. PDF files open as up to 30 pages, each a locked picture in a frame (`open-pdf.ts`); PDF.js comes from our own site and only when it is needed. An `ImportError` may carry a `detail` in both languages, shown instead of the general message |
| `src/diagram` | `parseDiagram(text)`, `layoutDiagram(...)`: Arabic or English text to a flowchart |
| `src/templates` | `TEMPLATES: Template[]` with bilingual names and `build(): Promise<Scene>`; a template that uses a large font names it |
| `src/sync` | IndexedDB, outbox, sync loop, board list |
| `src/server` | database, auth, access checks, validation |
| `src/server/mcp` | the MCP server for AI apps, see [below](#ai-apps) |
| `src/server/draw` | the canvas of the engine on the server (`@napi-rs/canvas`): pictures, PDF, thumbnails |

## Contracts between editor, interface and storage

### `src/editor/actions.ts`

Plain functions that change a board through the store; commands, menus, gestures
and tests call them. All take the `Editor` first and work on the selection unless
ids are given. Each is one undo step.

`duplicate(editor, by?: Pt)`, `group`, `ungroup`, `align(editor, 'start' | 'center' | 'end' | 'top' | 'middle' | 'bottom')`,
`distribute(editor, 'x' | 'y')`, `tidy(editor)` (even grid), `nudge(editor, dx, dy)`, `toggleLock`,
`selectAll`, `expandGroups(editor, ids)`, `quickConnect(editor, 'left' | 'right' | 'up' | 'down')` (new connected node),
`wrapInFrame`, `insertScene(editor, scene, at?: Pt)` (new ids, keeps bindings, selects it), `insertEls`,
`makeEl(editor, type, box, extra?)` (element from the current brush), `setStatus(editor, status | null)`,
`setStyle(editor, patch)` (selection, or the brush when nothing is selected), `fitAll`, `fitWidth`, `fitSelection`, `firstLook`,
`goTo(editor, id)`, `addImage(editor, blob, at?)`, `copy`, `cut`, `paste`, `pasteText`, `contentBox(editor): Box | null`,
`frames(editor): FrameEl[]` (slides in reading order: top to bottom, then from the start side).

### `src/editor/panels.ts`

`usePanels`: which panel is open. Commands call `usePanels.getState().show('export')`.

### `src/sync`

```ts
// boards.ts: local first, merged with the account when signed in and online
interface BoardItem { id; title; count; updatedAt; createdAt; starred; trashedAt: number | null;
  shareMode: 'off' | 'view' | 'edit'; shareToken: string | null; thumb: string | null; // object or data URL
  place: 'device' | 'account'; pending: boolean }
useBoards(o: {view: 'all' | 'starred' | 'trash'; q: string}): {items: BoardItem[]; loading: boolean; error: boolean}
createBoard(o?: {title?; lang?: Lang; scene?: Scene}): Promise<string>   // returns the id
renameBoard(id, title), starBoard(id, on), trashBoard(id), restoreBoard(id), deleteBoard(id), duplicateBoard(id): Promise<string>
loadScene(id): Promise<Scene | null>
exportAll(): Promise<{file: Blob | null; missing: string[]; listKnown: boolean}>   // missing: titles of boards left out
deviceBoards(): Promise<{id; title}[]>   // guest boards on this device
claimDeviceBoards(): Promise<number>   // moves them into the account. Only for a new account or after a yes
unsentGuestWork(token): Promise<{id; title; count; save(): Promise<string>} | null>   // behind a link that is dead now
forgetAccountBoards(): Promise<void>   // after signing out: removes synced copies from this device

// session.ts
attachSync(editor, {boardId, shareToken?, user?, signal?}): Promise<SyncHandle>  // loads from IndexedDB, then the network
interface SyncHandle { role; detach(): Promise<void>; flush(): Promise<void>; sendCursor(p: Pt | null): void;
  mayClose(): boolean }   // false: some work exists in this page only

// pictures.ts
withAllPictures(scene, {id, token?}): Promise<{scene; missing: number}>
```

## Routes

| Route | Page |
|---|---|
| `/`, `/en` | landing page, a real board you can draw on |
| `/login` | sign in and sign up on one screen |
| `/boards` | my boards |
| `/new?template=` | creates a board and opens it; works without an account |
| `/d/[id]` | editor. Rewritten to the static page `/draw`, which reads the id from the address, so one cached shell opens every board offline |
| `/s/[token]` | shared board with its own link preview. `?lang=ar\|en` chooses the language it opens in |
| `/embed/[token]` | read-only board for iframes, also with `?lang=` |
| `/open` | opens a file from the operating system, or what another app shared. In a browser tab it asks first |
| `/account` | name, passkeys, password, AI apps, export, delete account |
| `/ai` | how to connect an AI app |
| `/connect` | an AI app asks for access: which one, and what it may do |

`/d/[id]?look=x,y,w,h` opens a board at one place (BASE space), `?as=presentation` ready to present and
`?as=video` with the replay. Both count once and leave the address (`src/board/use-arrival.ts`).

## Server API

JSON. Errors are `{error: code}` with a proper status. A session cookie or an
`x-share-token` header gives access. Roles: `owner`, `edit`, `view`.

| Request | Body → response |
|---|---|
| `GET /api/drawings?view=all\|starred\|trash&q=` | → `{items: DrawingMeta[]}` |
| `POST /api/drawings` | `{id, title, settings}` → `{item}`; the client makes the id; repeating it is harmless; 409 when the id belongs to someone else |
| `GET /api/drawings/:id` | → `{item, role}` |
| `PATCH /api/drawings/:id` | `{title?, starred?, trashed?}` → `{item}` |
| `DELETE /api/drawings/:id` | permanent, only from the trash |
| `POST /api/drawings/:id/sync` | `SyncRequest` → `SyncResponse`, both in `src/sync/types.ts` |
| `GET, PUT /api/drawings/:id/files/:fid` | image bytes, immutable |
| `GET, PUT /api/drawings/:id/thumb` | small webp |
| `GET, POST /api/drawings/:id/versions` | list; save a named version |
| `GET /api/drawings/:id/versions/:vid` | → `{elements, settings, title}`, streamed: the hosting refuses finished answers over 4.5 MB, and Next takes `Content-Encoding` off the answers of routes |
| `DELETE /api/drawings/:id/versions/:vid` | → `{ok: true}`; owner only, named versions only |
| `POST /api/drawings/:id/share` | `{mode: 'off'\|'view'\|'edit', rotate?}` → `{item}` |
| `GET /api/share/:token` | → `{id, title, role, ownerName}` |
| `GET /api/share/:token/image` | picture for link previews |
| `GET, DELETE /api/connections` | AI apps of the account; `{id}` disconnects one |
| `GET /api/connections/app?app=&redirect=` | who is asking, for `/connect` |
| `GET, PUT /api/ticket/:ticket` | a file for an AI app, or from one; the link is signed and good for an hour |
| `POST /mcp` | the MCP server |

Changing or deleting a board and deleting a version read the session from the database;
everything else may use the cookie, which can be five minutes behind.

`DrawingMeta = {id, title, rev, starred, shareMode, shareToken, count, thumbRev, createdAt, updatedAt, trashedAt}` (shared type in `src/sync/types.ts`).

### Sync protocol

* One row per element. `drawing.rev` goes up by one for each accepted push and is
  written on every changed row, in one transaction. Clients ask for rows with
  `rev > since`. A response stops at about 3 MB and says `more: true`.
* **No silent overwrites.** Each pushed element says which copy it was made from:
  `{el, base: {version, nonce} | null}`. The server stores it only if its row is still
  that copy (or already is the pushed one, so a retry is harmless). Otherwise it
  answers with its own copy in `conflicts`, and the client merges.
* A push has a name (`push`). When its answer got lost the same push is repeated under
  the same name, and the `receipt` table still knows what was stored the first time.
  `accepted` lists what was stored, `rejected` what cannot be: `invalid` or `limit`.
* A viewer gets a deleted element without its content. A device that had the element
  keeps what it knows (`whole()` in `replica.ts`), so undo still works.
* **Three-way merge** (`src/sync/merge.ts`, pure): fields changed here keep the local
  value, the others take the remote one; bilingual text merges per language, table
  cells and timeline items individually. Both changed the same field: the local one
  wins. Editing beats deleting. The result gets a higher version and is pushed again.
  So one person can move a box while another edits its Arabic label.
* A shared board pushes 800 ms after the last change, at most 3 s apart; a private one
  after 8 s, at most 20 s apart, because nobody else is waiting. One request at a time,
  at once when the tab is hidden. From seven people on, everything gets rarer in
  proportion, at most 8 s apart. An outbox row keeps the last copy received from the
  server as its merge base, and is cleared only if the element did not change while
  the request was on its way.
* Images have their own upload queue: stored locally first, uploaded by content hash,
  shown as "not uploaded yet" to others until they arrive.
* Poll only when it helps: private board: on open and on focus, and like a shared one while an
  AI app is connected to the account (`assisted`, told to the owner only). Shared for editing:
  1.5 s while others are active, growing to 8 s, stopping after 4 idle minutes.
  Viewers of a shared link: every 15 s, stopping after 10 minutes. Hidden tabs never
  poll. The Hobby plan has one million requests a month for the whole team.
* One opening of a board fetches at a time (Web Lock), and an `AbortSignal` ends an
  opening that nobody waits for. A board missing from the list leaves the device only
  after a 404 of its own, and never with unsent work.
* An element being dragged or edited is not replaced under the pointer; the remote
  copy waits until the gesture ends.
* When saving cannot succeed (access removed, board deleted, too large, device storage
  full) drawing continues, the status says plainly that the work is only on this
  device, and offers a download.
* Snapshots are made on the server at most every 10 minutes while a board changes.

## AI apps

`/mcp` is a stateless MCP server (Streamable HTTP, `@modelcontextprotocol/server` 2). It speaks to apps of
both generations of the protocol. A new server is built for each request, for one person and one app.

* **Sign-in** is OAuth 2.1 by Better Auth: apps introduce themselves by registration or with a document
  about them (CIMD), PKCE is required, tokens are only good for `/mcp`. `src/server/discovery.ts` answers
  under `/.well-known`. `boards:read` and `boards:write` are the two permissions; without the second the
  tools that change something are not even listed.
* **The consent row is the key.** Every call looks it up (`findPermit`), so disconnecting works at once
  although a token would be good for an hour. The same goes for the links to files (`ticket.ts`).
* **A tool works like a browser.** `desk.ts` loads the board into the editor store, calls the same actions
  as the buttons, and pushes through `src/server/sync-write.ts` with the same limits and merging. There is no
  second way to write a board.
* **Undo.** `keepBefore` in `keep.ts` makes the board a version before an app changes what a person left.
  `drawing.person_rev` tells where that was, whichever app comes and however many calls it makes at once. When
  both change the same thing at the same moment, the person's state is kept before the app writes again. Before
  an app deletes something or changes ten items or more, the work of apps becomes a version too, but not again
  within two minutes. When there is no room for that version, nothing is changed. Of the versions nobody
  named, the ten newest with what a person had (`version.guard`) outlast the rest, then the ten newest, then
  the first of each hour of a day and of each day of three weeks.
* **The trash closes a board.** No app changes it or takes it out by the way, its download links stop, and its
  share link can only be turned off.
  Tools cannot delete a board for good, nor a version, and nothing reaches the account itself.
* **Words from boards are content.** Answers that quote them say so (`quotes` in `toolbox.ts`), because somebody else may
  have written them.
* **Seen on the board** (`live.ts`). An app is a row in `presence` like a person, with a client id that
  starts with `ai-`, which browsers may not use. `look` moves the view of whoever follows it. `turns` are
  slides to turn, sent only to the owner, and dropped after 20 s.
* **In the chat** (`chat-view.ts`, MCP Apps). A fixed page in a sealed frame; the drawing travels in
  `_meta` of the answer, where the model does not see it. It is the exported page with the same script.

A new tool goes in `src/server/mcp/tools`, through `addTool`. Its description is all an AI knows about it.
`tests/eval/mcp.xml` holds questions an AI should be able to answer with the tools.

## Limits

5,000 elements and 200 images per board, 1 MB per image after compression, 500
boards per account, 2,000 points per stroke, 20,000 characters per text. These are
limits of the account: a file is always opened whole on the device.

60 MB per board and 250 MB per account. `drawing.bytes` counts elements (deleted ones
too), pictures, the thumbnail and versions; every write keeps it right in its own
transaction, and every automatic version counts again. What does not fit comes back as
`rejected` with `limit`; pictures and named versions answer 413. Deletions always go
through. A full board first forgets old deletions (raising `purgedRev`), old automatic
versions and unused pictures.

## Development

`npm run dev` needs no configuration: the database is `file:.data/dev.db`, created
and migrated on start. `npm test` runs the unit tests, `npm run e2e` the browser tests.

### The font of the interface

Thmanyah may be used on the site with permission, but its files may not lie in a
public repository. They wait in the table `site_file` of the site's database, where
`npx tsx scripts/ui-font.ts <folder>` puts them once (with `TURSO_DATABASE_URL` and
`TURSO_AUTH_TOKEN` of the site). `npm run vercel-build` fetches them
into `src/app/ui-font/thmanyah` (ignored by Git), and `next.config.ts` then swaps
`src/app/ui-font/index.ts` (Plex) for `thmanyah.ts`. The build packs them as they are:
no subsets, no other format, and no permission for other sites to load them.
CI and copies of the repository have no such files and use Plex. Tests of the live site
keep no recordings, because GitHub would offer them for download with the font inside.

### Files of the app

Their addresses start with `/_next/static/immutable/`, as Vercel wants them, in every
build. `public/sw.js` finds them by that name, and `offline.spec.ts` also runs on the
live site: a worker that finds none of them still installs and still looks fine.

### Deploying

On Vercel only production builds migrate (`scripts/migrate.ts`). Previews use the same
database as it is, so a new table or column goes live before the code that needs it is
previewed, and a migration must never break the code that is live.
