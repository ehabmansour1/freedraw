<div align="center">

# رسم حُر · freedraw — the Arabic-first hand-drawn whiteboard

**Draw process maps, lessons and ideas by hand, from right to left, then flip the whole board into English with one key.**
Free, open source, works offline, no account needed.

[![Live](https://img.shields.io/badge/live-freedraws.vercel.app-1971C2)](https://freedraws.vercel.app)
[![CI](https://img.shields.io/github/actions/workflow/status/ehabmansour1/freedraw/ci.yml?label=tests)](https://github.com/ehabmansour1/freedraw/actions/workflows/ci.yml)
[![Live site](https://img.shields.io/github/actions/workflow/status/ehabmansour1/freedraw/live.yml?label=live%20site)](https://github.com/ehabmansour1/freedraw/actions/workflows/live.yml)
[![PWA](https://img.shields.io/badge/PWA-installable-2F9E44)](#install-it-as-an-app)
[![MCP](https://img.shields.io/badge/MCP-Claude%20%C2%B7%20ChatGPT%20%C2%B7%20Cursor-6741D9)](#connect-an-ai-app)
[![License: MIT](https://img.shields.io/github/license/ehabmansour1/freedraw)](LICENSE)

![A hand-drawn workflow map in Arabic on freedraw: lanes, statuses, returns and a legend](docs/board.webp)

**[✏️ Start drawing](https://freedraws.vercel.app/new)** · **[✨ Connect your AI assistant](https://freedraws.vercel.app/ai)** · **[اقرأها بالعربية](README.ar.md)**

</div>

## Why freedraw

Most whiteboards treat Arabic as an afterthought: text jumps around, arrows point the wrong way, and the handwriting font has no Arabic letters. freedraw starts from the right:

- **Arabic by hand** — calligraphic headings, real joined letters, numbers and English inside a sentence stay in order.
- **One board, two languages** — write each text in Arabic and English. One click mirrors the *whole drawing*: boxes, arrows and reading direction.
- **Draw, then hold** — hold the pen still for half a second and a shaky circle, box or arrow straightens itself.
- **Statuses with meaning** — done, ready, in progress, waiting: each has its own colour, you can rename them in both languages, and returns, resubmits and syncs have their own arrows.
- **Open it and draw** — no sign-up. An account takes one minute and brings your boards along.
- **Works without internet** — install it like an app; changes are sent when the connection is back.
- **Say it, and your AI assistant draws it** — [connect Claude, ChatGPT, Cursor and others](#connect-an-ai-app) to your boards and watch them work.
- **Your files are yours** — PNG, SVG, PDF, video, a self-contained interactive page, or an open `.freedraw` file.

<p align="center">
  <img src="docs/demo.gif" alt="A shaky circle straightens itself, a box gets a title and a status, an arrow joins them, and the board turns into its mirror image" width="800">
</p>

## One board in two languages

Press <kbd>Shift</kbd>+<kbd>L</kbd>. Nothing is drawn twice: the English view is the same board, mirrored. The menus speak Arabic or English too, whatever the board is in.

![The same workflow map in English, mirrored from left to right](docs/board-en.webp)

## What you can draw with

| | |
|---|---|
| **Pens** | Pen with pressure · highlighter · reed pen for Arabic calligraphy · fading laser pointer · eraser |
| **Shapes** | 13 hand-drawn shapes, hatched, dotted, cross-hatched or solid · notes · frames, also inside frames, and lanes · tables and timelines that grow where you point · legend · pictures |
| **Connectors** | Arrows that follow their boxes, curved, straight or with corners, with labels · the + beside a box, or <kbd>Ctrl</kbd>+arrow key, adds the next connected box |
| **Text** | Five fonts for Arabic and Latin · every text in two languages · search and replace that ignores hamza and tashkeel · a web link on any element, which works in the PDF too |
| **Order** | Smart guides · align, distribute, tidy into a grid · groups, layers, locks · minimap |
| **Paper** | Dots, squares, lines, calligraphy lines or plain · light, dark and chalkboard |
| **Ready-made** | 16 templates · Arabic stamps · dates in Hijri and Gregorian · tables pasted from Excel, lists pasted as notes |

![The same mind map on white paper, on dark paper and on a chalkboard](docs/themes.webp)

### Write it, and it draws itself

Type steps with arrows in between, in Arabic or English, an indented list, or a simple Mermaid flowchart.

```text
# Leave request
Send the request -> Manager reviews -> Enough days left?
Enough days left? -> Approve [done] : yes
Enough days left? -> Change the dates : no
Manager reviews <~ Change the dates
Approve -> Tell the employee
```

A question becomes a diamond, `<~` is a dashed way back, `[done]` a status, `: yes` the words on the arrow, and `Team:` opens a lane. With `عربي | English` a line has both languages.

<p align="center"><img src="docs/diagram.webp" alt="Text on one side, the diagram it turns into on the other" width="820"></p>

### Present it

Every frame is a slide. While presenting you have a laser, a pen whose ink fades, a spotlight, a curtain, a timer, and the language switch. Drag the slides in **Board contents** to change their order. You can also replay the drawing stroke by stroke.

<p align="center"><img src="docs/present.webp" alt="A frame of the board as a slide with the presentation bar below" width="820"></p>

## Share and download

- **A link** to watch or to draw together, with live cursors and names. Guests need no account, a link can open in Arabic or in English, and a new link switches the old one off. On a tablet or computer, press somebody's initials and your view follows them.
- **QR code** for a classroom screen, and an **embed code** for a website.
- **A copy for the reader** — whoever may watch a board can copy it to their own boards and go on there.
- **Version history** — in an account, versions are saved by themselves while you draw, and you can save one under a name at any time. Preview a version, restore it, or open it as a new board.

<p align="center"><img src="docs/export.webp" alt="Export dialog with format, language, theme and resolution" width="820"></p>

| Format | Good for |
|---|---|
| PNG | Slides and chats; can also be opened again as a board |
| SVG | Design tools, any size, fonts included |
| PDF | Printing; one page, or a page for every frame |
| Interactive page | One HTML file that pans, zooms, prints and switches the language without internet |
| Video | The drawing as it comes into being |
| `.freedraw` | Backup, or moving a board; plain JSON |

Export the whole board, the selection or one frame. A PNG can be up to four times the size, and PNG and SVG can leave the paper out. <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> copies a picture straight away.

PNG, SVG, interactive page and `.freedraw` can all be opened again and edited. So can Excalidraw files, and **PDF files**: up to 30 pages become frames to write on.

## Connect an AI app

Tell your AI assistant what you need, and it draws on your board while you watch.

<p align="center">
  <img src="docs/ai.gif" alt="Somebody asks for the steps of a leave request, for what happens when it is refused, and for the dates. The assistant draws each answer on the open board, with its name beside its pointer. Then the board is read in English" width="800">
</p>

freedraw is a remote [MCP](https://modelcontextprotocol.io) server. Add this address to your AI app, sign in with your free account, and press **Allow**. There is no key to copy.

```
https://freedraws.vercel.app/mcp
```

| App | Where it goes |
|---|---|
| **Claude** | [One button](https://freedraws.vercel.app/ai) fills everything in. By hand: **Customize**, **Connectors**, **Add custom connector**. Then press **Add** and **Connect**. In company accounts an owner has to add it first |
| **ChatGPT** | On its website: **Plugins**, the plus sign, **Add custom MCP server**. Then type `@` in a chat and choose freedraw. Not every plan may offer this |
| **VS Code** | [One button](https://freedraws.vercel.app/ai), or the command **MCP: Add Server**, then **HTTP** |
| **Cursor** | `~/.cursor/mcp.json`: `{ "mcpServers": { "freedraw": { "url": "https://freedraws.vercel.app/mcp" } } }`, then **Connect** in its MCP settings |
| **Others** | Any app that takes a remote MCP server (HTTP) with OAuth sign-in |

```bash
# Claude Code. Then type /mcp in it, choose freedraw and sign in.
claude mcp add --transport http --scope user freedraw https://freedraws.vercel.app/mcp

# Codex
codex mcp add freedraw --url https://freedraws.vercel.app/mcp
codex mcp login freedraw
```

The steps are also [on the site](https://freedraws.vercel.app/ai), and in the menu of your boards under **Connect an AI app…**

### Things to say

> Draw how a leave request moves: who files it, who approves it, and when it is refused.

> Turn the notes of this meeting into a mind map on a new board.

> Open my launch plan board, mark what is done and tell me what is left.

> Add the Arabic translation to every text on this board.

> Prepare a presentation from this board, and turn the slides while I talk.

### What it can do

| | |
|---|---|
| **Boards** | List, search, create, rename, star, copy, move to the trash and back · change the paper and the names of the statuses · start from a template, or add one, or parts of another board, to a board you have · open `.freedraw` and Excalidraw files |
| **Read** | Every text, status and connection, so you can ask about a board · look at a picture of it, of one part, or of an older version |
| **Draw** | Shapes, notes, texts, arrows, frames, tables, timelines, pen strokes, legends · PNG, JPEG and WebP pictures up to 4 MB, if the app can send files · a whole flowchart or mind map from text |
| **Edit** | Texts in both languages, colours, statuses, badges, links · move, align, tidy, group, lock, layers · copy and delete · rows, columns, milestones |
| **Share** | View or edit link, a new link in place of the old one, or sharing off · QR code, embed code |
| **Download** | PNG, SVG, PDF, interactive page, `.freedraw`, each as a link that works for an hour for whoever has it |
| **Go back** | Save a version under a name, look at older ones, restore one, or open it as a new board |

### While it works

- **It is on the board like a person**, with its name and a pointer. What it does arrives within about eight seconds. On a tablet or computer, press its initials at the top and your view follows it.
- **It presents with you.** Ask for a link that opens at one place, ready to present, or ready to save the drawing as a video. You start it with one click, and the assistant turns the slides while you talk.
- **The board appears inside the chat**, in apps that can show interactive views.

<p align="center"><img src="docs/ai-phone.webp" alt="Three phone screens: allowing an assistant to work on the boards, a board inside a chat, and the account page where the assistant is disconnected" width="820"></p>

### You stay in charge

- **You allow each app yourself.** It reaches the boards in your account with their earlier versions, not boards others shared with you, and never your e-mail or password. To let it look only, turn off **Let it make changes, too** before you press Allow.
- **You can go back.** Before it changes what you drew, and before it changes a lot at once, the board as it was is kept in the version history.
- **It cannot delete a board or a saved version for good.** What it moves to the trash you can restore for 30 days.
- **You disconnect it on your account page**, and it stops at once. What it drew stays.
- **What it reads goes to the company that runs the app.** freedraw itself sends your boards to no AI.

## On the phone

Two fingers move and zoom, a tap with two undoes, a tap with three redoes. With a stylus the palm is ignored.

<p align="center"><img src="docs/phone.webp" alt="freedraw on a phone: home page, a board, and the list of boards" width="820"></p>

### Install it as an app

- **Computer, Android:** open [the site](https://freedraws.vercel.app) in Chrome or Edge and choose **Install** in the address bar or menu.
- **iPhone, iPad:** open it in Safari → **Share** → **Add to Home Screen**. Sign in first: the installed app does not see boards that are only in Safari.

Installed, it opens `.freedraw` files, and takes pictures, PDF files, text and links from the share menu of other apps where the system supports it.

## Boards and account

Sign up with e-mail and a password, or add a passkey and use your fingerprint. Boards drawn before signing up move into the account. When you sign in to one you already have, freedraw asks first, because the boards on a shared computer may be somebody else's.

The list searches the text inside your boards, keeps favourites, and lets you pick several boards at once. Drop a file on it to open it. The trash keeps a board for 30 days. On the account page you download all boards as one ZIP file.

<p align="center"><img src="docs/boards.webp" alt="The list of boards with thumbnails, search and templates" width="820"></p>

## Shortcuts

They work on an Arabic keyboard layout as well. Press <kbd>?</kbd> for all of them.

| Key | Does | Key | Does |
|---|---|---|---|
| <kbd>V</kbd> <kbd>H</kbd> | Select, move the paper | <kbd>Ctrl</kbd>+<kbd>K</kbd> | Every command by name |
| <kbd>R</kbd> <kbd>O</kbd> <kbd>D</kbd> | Box, ellipse, diamond | <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> | Whole board, full width, selection |
| <kbd>A</kbd> <kbd>L</kbd> | Arrow, line | <kbd>Shift</kbd>+<kbd>L</kbd> | The other language |
| <kbd>P</kbd> <kbd>M</kbd> <kbd>Q</kbd> | Pen, highlighter, reed pen | <kbd>Shift</kbd>+<kbd>P</kbd> | Present |
| <kbd>T</kbd> <kbd>N</kbd> <kbd>F</kbd> | Text, note, frame | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> | Export |

## FAQ

**Do I need an account?**
No. Without one your boards stay in this browser. An account keeps them safe, puts them on your other devices, and lets you share links and connect an AI app.

**What happens when I lose the connection?**
You keep drawing. Everything is stored on the device first and sent later. When two people changed the same board meanwhile, their changes are merged element by element.

**I forgot my password.**
Make a recovery code on the account page while you are signed in, and keep it somewhere safe. It lets you choose a new password.

**How large can a board be?**
5,000 elements, 200 pictures and 60 MB; an account holds 500 boards and 250 MB. Large pictures are scaled down when you add them.

**What does an AI app see?**
All boards of your account, with their text and earlier versions, and only after you allow it. What it reads goes to the company that runs the app.

**Can I run my own copy?**
Yes, see below. It needs a Node host and a SQLite or [Turso](https://turso.tech) database.

## Build from source

Needs Node.js 22 or newer. Nothing else: the database is a local file.

```bash
git clone https://github.com/ehabmansour1/freedraw
cd freedraw
npm install
npm run dev        # http://localhost:3100
```

```bash
npm test           # unit tests, with a simulation of people editing at the same time
npm run typecheck && npm run lint
npm run e2e        # browser tests with the installed Chrome
```

**Your own on Vercel:** import the repository, add the Turso integration, set `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), and deploy again: the first build stops because these are still missing. Google sign-in and reset mails switch on with their own variables, see [.env.example](.env.example).

**Your own on another server:** the database can be a file.

```bash
export TURSO_DATABASE_URL=file:.data/freedraw.db
export BETTER_AUTH_SECRET=…                        # openssl rand -base64 32
export BETTER_AUTH_URL=https://draw.example.com    # the public address, also needed for the build
npm run build && npm run db:migrate && npm start   # port 3100
```

After an update run `npm install` and the last line again, with the same three settings. On Vercel the production build brings the database up to date. AI apps connect to your copy at its own address, `https://draw.example.com/mcp`.

The pictures on this page are made by [scripts/pictures.mjs](scripts/pictures.mjs) from the running app.

It is built with Next.js, React, a canvas engine of its own, Better Auth, Drizzle, SQLite and the MCP SDK. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together.

## Privacy

No ads, no trackers, no analytics. Without an account, drawings never leave the device. With one, they are stored to show them to you and to whoever you give a link. An AI app reaches your boards only if you connect it, until you disconnect it, and freedraw itself sends them to no AI. Deleting the account deletes its boards and links. More on the [privacy page](https://freedraws.vercel.app/privacy).

## License

[MIT](LICENSE) © Ehab Mansour. The interface is written in Thmanyah Sans, © thmanyah Publishing and Distribution, used with permission. Its files are not in this repository, and a copy without them uses IBM Plex Sans Arabic. IBM Plex Sans Arabic and the fonts of the drawings (Aref Ruqaa, Tajawal, Amiri, Playpen Sans Arabic, Patrick Hand) come under the [SIL Open Font License](public/fonts/OFL.txt). The fonts that only the server draws with have their [licences beside them](src/server/draw/fonts/LICENSES.txt).
