# Parlour Prototype 1.0

Parlour is a local-network web messenger with persona-based rewrites. See the [repository README](../README.md) for the quick start and the [Prototype 1.0 implementation record](<../CamHack 26 Out of Sync/App/Prototype 1.0.md>) for the delivered features and verification.

## Run locally

On Windows, install Rust and use Visual Studio Installer to add **Desktop development with C++** with **MSVC Build Tools for x64/x86** and a **Windows SDK**. If Cargo reports that `link.exe` is missing, open the **x64 Native Tools Command Prompt for Visual Studio** and run Cargo there. If the linker reports that `kernel32.lib` is missing, check that a Windows SDK is selected under **Individual components** in Visual Studio Installer. [Microsoft C++ command line setup](https://learn.microsoft.com/en-us/cpp/build/building-on-the-command-line)

From this directory, run:

```powershell
cargo run
```

Open `http://localhost:3000` on the host machine. Other devices can open `http://<host-lan-address>:3000` while connected to the same local network. Set `VOICE_MESSENGER_PORT` to change the port.

Run one Parlour server at a time. If port 3000 is already in use, open the running instance or press **Ctrl+C** in its terminal before running `cargo run` again.

## First run and administration

1. Open `http://localhost:3000` on the server computer. A fresh database takes you to `/setup`.
2. Create the administrator account. Parlour opens the standalone console at `/admin`. Add a provider there when you are ready to enable AI rewrites.
3. Open **Chats** to use the messaging app. Other users can create regular accounts once the administrator exists.

Initial setup is only available on the server computer. If your database already has an administrator, use that account at `/admin/sign-in`. The server checks the admin role before serving the console or handling an admin request. Normal sign-up creates regular accounts.

To add another administrator, open **Accounts → Create admin account** in the admin console and set their username and password. The new administrator can sign in at `/admin/sign-in`, and the administrator who created the account stays signed in.

## Chat layout

**Chats** in the navigation rail toggles the conversation list. The info button in the top right toggles **Conversation details**. Desktop sidebar preferences are saved in the browser. On smaller screens, press Escape or tap outside a chat drawer to close it. Click a rewritten message to expand its original text immediately below it.

Chats, Settings, the marketplace, and the admin console slide in and fade into view. Drawers, the voice picker, dialogs, and the composer use shorter transitions. **Reduce motion** in Settings or the operating system turns them off.

The input grows as you type, and the rounded composer border indicates text focus. **Expand composer** gives you more room for longer drafts. Use the slider in the voice picker to choose Light, Medium, or Heavy intensity for the current conversation. Parlour uses IBM Plex Sans for the interface and modern voices. Rewrites in classical voices use EB Garamond, with local serif fallbacks for characters outside its coverage.

## Settings and personas

- **Settings** (`/settings`) controls theme, colour profile, chat text size, motion, the send key, and navigation shortcuts. Choose a built-in colour profile or create one with your own accent and light and dark backgrounds. Record a shortcut with **Alt + Shift + a letter** or clear it. Settings are saved per account in this browser.
- **Account** in Settings has **Sign out**. Administrators also have an **Admin console** link there.
- The admin console uses the administrator's theme and colour profile from Settings. The **Shared personas** list refreshes while the console is visible, including after someone uploads a shared batch from another device.
- **Persona marketplace** (`/marketplace`) offers three starter voices and shared uploads under **Explore**. **My personas** shows your own uploads. Choose a persona for the current conversation from the composer or the marketplace.
- **Upload personas** is in the marketplace. Use **Choose files** to pick up to 20 Markdown or text files containing voice notes, each up to 128 KB. Choose private or shared visibility for the batch. Parlour saves the batch only if every file passes validation. It derives each name from the filename or a clear introduction, summarises the voice, infers an era when the notes give a clear cue, and chooses classical or modern typography. Optional Markdown front matter can still supply `name`, `era`, and `description`. Older full prompts still import.

## Current scope

The Rust server uses SQLite for accounts, sessions, personas, conversations, messages, provider connections, and usage events. The browser UI supports persona uploads, one-to-one and group chats, per-conversation voice and intensity, sending, and recall. The admin console manages provider setup, usage, accounts, and shared personas.

Provider connections currently use an OpenAI-compatible chat completions endpoint. Add the provider base URL, model name, key, and optional per-million-token prices in the admin console. Keys are encrypted in the database with the generated local key at `data/master.key`; keep that file alongside the database when moving the server data.

Use **Remove** in **AI providers** to remove a model connection and its saved key. Historical usage remains available. When the default is removed, the most recently added remaining connection becomes the default.

Everyday apologies can use the selected voice with gentle phrasing. Messages involving emergencies, bereavement, self-harm, or comparably serious situations keep their original wording. If the provider reports that it cut off its response, Parlour leaves the draft in the composer and sends nothing.

The server combines each persona's voice notes with the shared rewriting rules, glossary, and output format in [prompts/persona-template.md](prompts/persona-template.md). The Obsidian vault has a [voice notes example](<../CamHack 26 Out of Sync/Personas/trump.md>) and the [Build Brief](<../CamHack 26 Out of Sync/App/Build Brief.md>).

The icon font is a locally hosted [Google Material Symbols](https://developers.google.com/fonts/docs/material_symbols) subset. Its license is in [public/material-symbols.LICENSE.txt](public/material-symbols.LICENSE.txt).
The Latin and Latin Extended subsets of IBM Plex Sans and EB Garamond are also hosted locally. Their Open Font Licenses are in [public/fonts](public/fonts).
