# Parlour

Parlour is the first web interface pass for the local-network historical voice messaging app. The Rust server serves the interface to other devices on the host machine's network.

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

## Chat layout

**Menu** expands or folds the navigation sidebar. **Chats** opens the conversation list, and the info button in the top right opens **Conversation details**. Desktop sidebar preferences are saved in the browser. On smaller screens, press Escape or tap outside a chat drawer to close it. Click a rewritten message to expand its original text immediately below it.

## Settings and personas

- **Settings** (`/settings`) controls theme, chat text size, motion, the send key, and navigation shortcuts. Record a shortcut with **Alt + Shift + a letter** or clear it. Settings are saved per account in this browser.
- **Persona marketplace** (`/marketplace`) offers three starter voices and shared uploads under **Explore**. **My personas** shows your own uploads. Choose a persona for the current conversation from the composer or the marketplace.
- **Upload persona** is in the marketplace. A persona file contains just the voice notes, such as sentence rhythm, vocabulary, and tone. The import dialog suggests a name from the filename. You can edit the name and set the era, description, and visibility there. Optional Markdown front matter can supply `name`, `era`, and `description`. Parlour extracts the voice notes from older files that include the full prompt.

## Current scope

The Rust server uses SQLite for accounts, sessions, personas, conversations, messages, provider connections, and usage events. The browser UI supports persona uploads, one-to-one and group chats, per-conversation voice and intensity, sending, and recall. The admin console manages provider setup, usage, accounts, and shared personas.

Provider connections currently use an OpenAI-compatible chat completions endpoint. Add the provider base URL, model name, key, and optional per-million-token prices in the admin console. Keys are encrypted in the database with the generated local key at `data/master.key`; keep that file alongside the database when moving the server data.

Use **Remove** in **AI providers** to remove a model connection and its saved key. Historical usage remains available. When the default is removed, the most recently added remaining connection becomes the default.

Everyday apologies can use the selected voice with gentle phrasing. Messages involving emergencies, bereavement, self-harm, or comparably serious situations keep their original wording. If the provider reports that it cut off its response, Parlour leaves the draft in the composer and sends nothing.

Persona Easter eggs appear when messages meet specific triggers:

- Julius Caesar adds “veni, vidi, vici” when the original contains “I came, I saw, I conquered” or “veni vidi vici”.
- Sherlock Holmes adds a deduction for “watched”, “missing”, or “can’t explain”; “221B”, “elementary”, or “Watson” reveals a case-file clue.
- Gandalf gets a grand entrance after an hour without messages in that conversation.
- Jane Austen reacts to “dating”, “proposal”, or “marriage”; Machiavelli to help requests or direct praise.
- Dracula gets a midnight sign-off from 00:00 to 00:59 UTC.
- Abraham Lincoln opens with “It has been many a long moment…” when the original says “long time”.
- Shakespeare adds a farewell for “goodbye”, “farewell”, or “leave”; Churchill adds “we shall proceed” to unnegated persistence messages.
- Confucian adds a courtesy note to “thank you”; Donald Trump adds a superlative to positive or negative descriptions.
- Dmitri adds an unresolved ending when the message contains an explicit pair of conflicting claims.

These are applied only to rewritten, non-serious messages. Serious messages remain unchanged.

The server combines each persona's voice notes with the shared rewriting rules, glossary, and output format in [prompts/persona-template.md](prompts/persona-template.md). The Obsidian vault has a [voice notes example](<../CamHack 26 Out of Sync/Personas/trump.md>) and the [Build Brief](<../CamHack 26 Out of Sync/App/Build Brief.md>).

The icon font is a locally hosted [Google Material Symbols](https://developers.google.com/fonts/docs/material_symbols) subset. Its license is in [public/material-symbols.LICENSE.txt](public/material-symbols.LICENSE.txt).
