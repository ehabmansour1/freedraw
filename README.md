<div align="center">

# رسم حُر · freedraw — the Arabic-first hand-drawn whiteboard

**Draw process maps, lessons and ideas by hand, from right to left, then flip the whole board into English with one key.**
Free, open source, works offline, no account needed.

[![Live](https://img.shields.io/badge/live-freedraws.vercel.app-1971C2)](https://freedraws.vercel.app)
[![CI](https://img.shields.io/github/actions/workflow/status/ehabmansour1/freedraw/ci.yml?label=tests)](https://github.com/ehabmansour1/freedraw/actions/workflows/ci.yml)
[![Live site](https://img.shields.io/github/actions/workflow/status/ehabmansour1/freedraw/live.yml?label=live%20site)](https://github.com/ehabmansour1/freedraw/actions/workflows/live.yml)
[![PWA](https://img.shields.io/badge/PWA-installable-2F9E44)](#install-it-as-an-app)
[![License: MIT](https://img.shields.io/github/license/ehabmansour1/freedraw)](LICENSE)

![A hand-drawn workflow map in Arabic on freedraw: lanes, statuses, returns and a legend](docs/board.webp)

**[✏️ Start drawing](https://freedraws.vercel.app/new)** · **[اقرأها بالعربية](README.ar.md)**

</div>

## Why freedraw

Most whiteboards treat Arabic as an afterthought: text jumps around, arrows point the wrong way, and the handwriting font has no Arabic letters. freedraw starts from the right:

- **Arabic by hand** — calligraphic headings, real joined letters, numbers and English inside a sentence stay in order.
- **One board, two languages** — write each text in Arabic and English. One click mirrors the *whole drawing*: boxes, arrows and reading direction.
- **Draw, then hold** — hold the pen still for half a second and a shaky circle, box or arrow straightens itself.
- **Statuses with meaning** — done, ready, in progress, waiting: each has its own hatching, and returns, resubmits and syncs have their own arrows.
- **Open it and draw** — no sign-up. An account takes one minute and brings your boards along.
- **Works without internet** — install it like an app; changes are sent when the connection is back.
- **Say it, and your AI assistant draws it** — connect Claude, ChatGPT, Cursor or any other MCP app to your boards and watch it work.
- **Your files are yours** — PNG, SVG, PDF, video, a self-contained interactive page, or an open `.freedraw` file.

<p align="center">
  <img src="docs/demo.gif" alt="A shaky circle straightens itself, a box gets a title and a status, an arrow joins them, and the board turns into its mirror image" width="800">
</p>

## One board in two languages

Press <kbd>Shift</kbd>+<kbd>L</kbd>. Nothing is drawn twice: the English view is the same board, mirrored.

![The same workflow map in English, mirrored from left to right](docs/board-en.webp)

## What you can draw with

| | |
|---|---|
| **Pens** | Pen with pressure · highlighter · reed pen for Arabic calligraphy · fading laser pointer · eraser |
| **Shapes** | 13 hand-drawn shapes, hatched, dotted, cross-hatched or solid · notes · frames and lanes · tables and timelines that grow where you point · legend · pictures |
| **Connectors** | Arrows that follow their boxes, curved, straight or with corners, with labels · <kbd>Ctrl</kbd>+arrow key adds the next connected box |
| **Text** | Five fonts for Arabic and Latin · every text in two languages · search and replace that ignores hamza and tashkeel |
| **Order** | Smart guides · align, distribute, tidy into a grid · groups, layers, locks · minimap |
| **Paper** | Dots, squares, lines, calligraphy lines or plain · light, dark and chalkboard |
| **Ready-made** | 16 templates · Arabic stamps · dates in Hijri and Gregorian · tables pasted from Excel |

![The same mind map on white paper, on dark paper and on a chalkboard](docs/themes.webp)

### Write it, and it draws itself

Type steps with arrows in between, in Arabic or English, an indented list, or a simple Mermaid flowchart.

<p align="center"><img src="docs/diagram.webp" alt="Text on one side, the diagram it turns into on the other" width="820"></p>

### Present it

Every frame is a slide. While presenting you have a laser, a pen whose ink fades, a spotlight, a curtain, a timer, and the language switch. You can also replay the drawing stroke by stroke.

<p align="center"><img src="docs/present.webp" alt="A frame of the board as a slide with the presentation bar below" width="820"></p>

## Share and download

- **A link** to watch or to draw together, with live cursors and names. Guests need no account, a link can open in Arabic or in English, and a new link switches the old one off.
- **QR code** for a classroom screen, and an **embed code** for a website.
- **Version history** — name a version, preview it, restore it, delete it.

<p align="center"><img src="docs/export.webp" alt="Export dialog with format, language, theme and resolution" width="820"></p>

| Format | Good for |
|---|---|
| PNG | Slides and chats; can also be opened again as a board |
| SVG | Design tools, any size, fonts included |
| PDF | Printing; one page, or a page for every frame |
| Interactive page | One HTML file that pans, zooms, prints and switches the language without internet |
| Video | The drawing as it comes into being |
| `.freedraw` | Backup, or moving a board; plain JSON |

Excalidraw files can be opened too, and **PDF files**: up to 30 pages become frames to write on.

## Connect an AI app

freedraw is also a remote [MCP](https://modelcontextprotocol.io) server, so an AI assistant can work on your boards. The address:

```
https://freedraws.vercel.app/mcp
```

Add it to the app, sign in, press **Allow**. No key to copy. [Every app step by step](https://freedraws.vercel.app/ai); in Claude Code it is one line:

```bash
claude mcp add --transport http --scope user freedraw https://freedraws.vercel.app/mcp
```

| It can | |
|---|---|
| **Boards** | List, search, create, rename, star, copy, move to the trash and back · start from a template, or add one, or parts of another board, to a board you have · open `.freedraw` and Excalidraw files |
| **Draw** | Shapes, notes, texts, arrows, frames, tables, timelines, pen strokes, pictures, legends · a whole flowchart or mind map from text |
| **Edit** | Texts in both languages, colours, statuses, badges, links · move, align, tidy, group, lock, layers · rows, columns, milestones |
| **Share and save** | View or edit link, QR code, embed code · versions · PNG, SVG, PDF, interactive page, `.freedraw` |
| **With you** | Appears on the open board by name, and you can follow it · links that open at one place, ready to present or to save as a video · turns the slides while you talk · shows the board inside the chat, in apps that support it |

You decide for each app whether it may change things or only look, and disconnect it on your account page at any time. Before it changes what you drew, and before it changes a lot at once, the board as it was is kept in the version history. It cannot delete a board for good, and never sees your password.

## On the phone

Two fingers move and zoom, a tap with two undoes, a tap with three redoes. With a stylus the palm is ignored.

<p align="center"><img src="docs/phone.webp" alt="freedraw on a phone: home page, a board, and the list of boards" width="820"></p>

### Install it as an app

- **Computer, Android:** open [the site](https://freedraws.vercel.app) in Chrome or Edge and choose **Install** in the address bar or menu.
- **iPhone, iPad:** open it in Safari → **Share** → **Add to Home Screen**.

Installed, it opens `.freedraw` files and takes pictures from the share menu of other apps where the system supports it.

## Boards and account

Sign up with e-mail and a password, or add a passkey and use your fingerprint. Boards drawn before signing up move into the account. When you sign in to one you already have, freedraw asks first, because the boards on a shared computer may be somebody else's.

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
No. Without one your boards stay in this browser. An account keeps them safe, puts them on your other devices, and lets you share links.

**What happens when I lose the connection?**
You keep drawing. Everything is stored on the device first and sent later. When two people changed the same board meanwhile, their changes are merged element by element.

**I forgot my password.**
Make a recovery code on the account page while you are signed in, and keep it somewhere safe. It lets you choose a new password.

**How large can a board be?**
5,000 elements, 200 pictures and 60 MB; an account holds 500 boards and 250 MB. Large pictures are scaled down when you add them.

**What does an AI app see?**
Only your own boards, and only after you allow it. What it reads goes to the company that runs the app.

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

**Your own on Vercel:** import the repository, add the Turso integration, and set `BETTER_AUTH_SECRET` (`openssl rand -base64 32`). Google sign-in and reset mails switch on with their own variables, see [.env.example](.env.example).

It is built with Next.js, React, a canvas engine of its own, Better Auth, Drizzle, SQLite and the MCP SDK. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together.

## Privacy

No ads, no trackers, no analytics. Without an account, drawings never leave the device. With one, they are stored to show them to you and to whoever you give a link. An AI app reaches your boards only if you connect it, until you disconnect it. Deleting the account deletes its boards and links. More on the [privacy page](https://freedraws.vercel.app/privacy).

## License

[MIT](LICENSE) © Ehab Mansour. The fonts (IBM Plex Sans Arabic, Aref Ruqaa, Tajawal, Amiri, Playpen Sans Arabic, Patrick Hand) come under the [SIL Open Font License](public/fonts/OFL.txt).
