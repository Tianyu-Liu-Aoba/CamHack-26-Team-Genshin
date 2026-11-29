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

The chat app checks your session before showing sign-in. If the check fails, choose **Retry** to check again.

To add another administrator, open **Accounts → Create admin account** in the admin console and set their username and password. The new administrator can sign in at `/admin/sign-in`, and the administrator who created the account stays signed in.

## Chat layout

**Chats** in the navigation rail toggles the conversation list. The info button in the top right toggles **Conversation details**. Desktop sidebar preferences are saved in the browser. On smaller screens, press Escape or tap outside a chat drawer to close it. Click a rewritten message to show its original immediately below it, with the persona used for that message beside **Original**. Messages keep the saved persona name if that persona is later removed.

Right-click a conversation or use its **⋯** button to pin it, mark it unread, archive it, or open its details. Shift+F10 also opens the menu from a focused chat row. Pins, unread marks and archives apply to the current account in this browser. **Archived chats** opens the archive, where **Move to inbox** restores a chat.

In **Conversation details → Background**, choose a solid surface, **Follow my voice**, or one of three historical wallpapers. The choice is saved for that conversation and account in the current browser. **Follow my voice** uses Roman study for Julius Caesar, Ink and mist for Confucian or Confucius, and Viennese watercolour for Beethoven. Other voices use the solid surface. See the [artwork credits](<../CamHack 26 Out of Sync/App/Chat Background Research.md#shipped-presets>).

Chats, Settings, the marketplace, and the admin console slide in and fade into view. Drawers, the voice picker, dialogs, and the composer use shorter transitions. **Reduce motion** in Settings or the operating system turns them off.

The input grows as you type, and the rounded composer border indicates text focus. **Expand composer** gives you more room for longer drafts. Use the slider in the voice picker to choose Light, Medium, Heavy, or Ultra for the current conversation. Parlour uses IBM Plex Sans for the interface and modern voices. Rewrites in classical voices use EB Garamond, with local serif fallbacks for characters outside its coverage.

**Ultra** uses Heavy styling and sends up to 12 recent posted messages from the current conversation to the configured AI provider, with up to 700 characters of displayed text per message and the speaker names. It also sends the voice name and era label of each other participant, so the rewrite can address the room in a fitting register without changing what the message says. This helps the rewrite pick up references and tone while preserving what the sender means to say. Light, Medium, and Heavy send the current draft without chat history.

## Visual novel prototype

Press **+** at the bottom left of the composer to open the current chat as a scene. The scene shows the cast and the latest line. **History** or **↑** opens the full-screen backlog. Select an entry to jump to that line, or press **Esc** to return to the scene or draft. Use **←** and **→** to browse in the scene and **Reply** or **/** to write. The reply composer shares the standard chat’s draft, send key, and rewrite flow.

Each account gets a consistent generated avatar. Under **Character**, choose **Auto avatar**, **Auburn**, one of the nine **Assistant avatars**, or your own artwork. Any avatar can use any persona costume. **Live expression** shares your choice of Auto, Neutral, or Smile with the conversation.

In **Character**, choose **Upload avatar**, pick an image, and enter a name. Parlour saves and selects the avatar immediately. **Rename avatar** changes the name later. With **Admin → Avatar drawing** enabled, Codex draws a complete bust the first time you use each costume with a custom profile. The scene shows progress while the previous portrait remains visible. Finished costume portraits are saved for reuse. Codex runs on the host with its existing ChatGPT sign-in. Set `VOICE_MESSENGER_CODEX_PATH` if `codex` is outside the server’s PATH. [Portrait prompt](prompts/portrait-template.md)

On startup, Parlour imports Silver as a private, renameable custom profile for the account listed in `data/private-avatars/silver/owner-id`. It uses `silver-head-neutral.webp` and `silver-head-smile.webp` and imports the matching cape portraits when available. Conversation partners see the selected portrait while the profile is active.

**Portrait variants** gives optional control over wardrobe and expression for a saved avatar. **Use profile reference** reuses the original upload, and a saved neutral portrait can be used to draw a matching smile. References stay in the owner's account. Conversation partners can see the portrait from the profile currently selected.

The Visual Novel backdrop picker offers the Observatory, Glasshouse, and Harbour in the evening, and the Courtyard and Mountain village in daylight. Any participant can change the saved backdrop for everyone in the conversation. Chat wallpaper is a separate setting. [Prototype notes and artwork prompts](<../CamHack 26 Out of Sync/App/Visual Novel Prototype.md>)

## Settings and personas

- **Settings** (`/settings`) controls theme, colour profile, chat text size, motion, the send key, and navigation shortcuts. Choose a built-in colour profile or create one with your own accent and light and dark backgrounds. Record a shortcut with **Alt + Shift + a letter** or clear it. Settings are saved per account in this browser.
- **Account** in Settings has **Sign out**. Administrators also have an **Admin console** link there.
- The admin console uses the administrator's theme and colour profile from Settings. The **Shared personas** list refreshes while the console is visible, including after someone uploads a shared batch from another device.
- **Persona marketplace** (`/marketplace`) offers four starter voices and shared uploads under **Explore**, including Beethoven. **My personas** shows your own uploads. Choose a persona for the current conversation from the composer or the marketplace.
- **Upload personas** is in the marketplace. Use **Choose files** to pick up to 20 Markdown or text files containing voice notes, each up to 128 KB. Choose private or shared visibility for the batch. Parlour saves the batch only if every file passes validation. It derives each name from the filename or a clear introduction, summarises the voice, infers an era when the notes give a clear cue, and chooses classical or modern typography. Optional Markdown front matter can still supply `name`, `era`, and `description`. Older full prompts still import.

## Current scope

The Rust server uses SQLite for accounts, sessions, personas, conversations, messages, provider connections, and usage events. The browser UI supports persona uploads, one-to-one and group chats, per-conversation voice and intensity, sending, and recall. The admin console manages provider setup, usage, accounts, and shared personas.

Provider connections currently use an OpenAI-compatible chat completions endpoint. Add the provider base URL, model name, key, and optional per-million-token prices in the admin console. Keys are encrypted in the database with the generated local key at `data/master.key`; keep that file alongside the database when moving the server data.

Use **Remove** in **AI providers** to remove a model connection and its saved key. Historical usage remains available. When the default is removed, the most recently added remaining connection becomes the default.

Everyday apologies can use the selected voice with gentle phrasing. Messages involving emergencies, bereavement, self-harm, or comparably serious situations keep their original wording. If the provider reports that it cut off its response, Parlour leaves the draft in the composer and sends nothing.

## Persona Easter eggs

The [team’s trigger list](<../CamHack 26 Out of Sync/Easter eggs.md>) runs against the original message and the sender’s selected voice. Recognised names also work when a persona is uploaded. Select **Beethoven** and send a casual message containing “music”, “symphony”, “concert”, or “piano” to reveal **Play motif** at the end. The clip is a local synthesis of the four-note opening of the Fifth Symphony. [Beethoven-Haus, Symphony No. 5](https://www.beethoven.de/en/work/view/6260401733894144/Symphony%2Bno.%2B5%2B%26%23040%3BC%2Bminor%26%23041%3B%2Bop.%2B67)

Every Marketplace persona has a **Play Easter egg** preview, including uploaded voices. A new non-serious rewrite plays its full-window scene when it matches a persona-specific trigger or contains the shared phrase **plot twist**. Scenes use individual typography, stage effects and props. Click the message to reveal its Easter egg ribbon and **Replay** button. Move the pointer over the ribbon to trail persona glyphs. Reduce motion shows a still scene.

New non-serious rewrites of six or seven words have a 5% chance to open **Catch the runaway words** in the active chat. Tap or drag the words into the catch line within 30 seconds to reveal the rewrite. Persona cutscenes take priority, and Reduce motion keeps the words still.

Send **You shall not pass** with Gandalf selected to play a short full-window scene on the bridge. **Skip scene** or Escape closes it, and the **Replay** button opens it again. Gandalf’s Marketplace card also previews it. Reduce motion shows the same illustrated scene as a still.

When a trigger matches, the server asks the configured rewrite model for an optional punchline in the same response. Each scene has a built-in joke if the field is absent or invalid. The server records the scene and punchline alongside the message so conversation members see the same result. A model response must explicitly mark the message as non-serious for a scene to appear, and music plays on request. Opening an existing conversation shows its stored punchlines.

Ordinary rewrites also use accents from the sender’s selected persona. These carry through to its entry in the voice picker and marketplace. Gandalf uses a soft violet glow, Dracula a wine tint, and Beethoven slightly larger type. Send **“You shall not pass”** with Gandalf selected to reveal the barrier flourish.

The catalogue in [src/easter_eggs.rs](src/easter_eggs.rs) ties each effect to its trigger and display details. Chat background options and candidate artwork are documented in [Chat Background Research](<../CamHack 26 Out of Sync/App/Chat Background Research.md>).

## Prompt and assets

The server combines each persona's voice notes with the shared rewriting rules, glossary, and output format in [prompts/persona-template.md](prompts/persona-template.md). The Obsidian vault has a [voice notes example](<../CamHack 26 Out of Sync/Personas/trump.md>) and the [Build Brief](<../CamHack 26 Out of Sync/App/Build Brief.md>).

The icon font is a locally hosted [Google Material Symbols](https://developers.google.com/fonts/docs/material_symbols) subset. Its license is in [public/material-symbols.LICENSE.txt](public/material-symbols.LICENSE.txt).
The Latin and Latin Extended subsets of IBM Plex Sans and EB Garamond are also hosted locally. Their Open Font Licenses are in [public/fonts](public/fonts).
