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

The input grows as you type, and the rounded composer border indicates text focus. **Expand composer** gives you more room for longer drafts. Use the slider in the voice picker to choose Light, Medium, or Heavy intensity for the current conversation. Parlour uses IBM Plex Sans for the interface and modern voices. Rewrites in classical voices use EB Garamond, with local serif fallbacks for characters outside its coverage.

## Settings and personas

- **Settings** (`/settings`) controls theme, colour profile, chat text size, motion, the send key, and navigation shortcuts. Choose a built-in colour profile or create one with your own accent and light and dark backgrounds. Record a shortcut with **Alt + Shift + a letter** or clear it. Settings are saved per account in this browser.
- **Account** in Settings has **Sign out**. Administrators also have an **Admin console** link there.
- The admin console uses the administrator's theme and colour profile from Settings. The **Shared personas** list refreshes while the console is visible, including after someone uploads a shared batch from another device.
- **Persona marketplace** (`/marketplace`) offers 18 built-in shared voices, including Beethoven, plus shared uploads under **Explore**. Built-ins are seeded automatically on startup for new and existing databases; no manual upload is needed. **My personas** shows your own uploads. Choose a persona for the current conversation from the composer or the marketplace.
- **Upload personas** is in the marketplace. Use **Choose files** to pick up to 20 Markdown or text files containing voice notes, each up to 128 KB. Choose private or shared visibility for the batch. Parlour saves the batch only if every file passes validation. It derives each name from the filename or a clear introduction, summarises the voice, infers an era when the notes give a clear cue, and chooses classical or modern typography. Optional Markdown front matter can still supply `name`, `era`, and `description`. Older full prompts still import.

## Current scope

The Rust server uses SQLite for accounts, sessions, personas, conversations, messages, provider connections, and usage events. The browser UI supports persona uploads, one-to-one and group chats, per-conversation voice and intensity, sending, and recall. The admin console manages provider setup, usage, accounts, and shared personas.

Provider connections currently use an OpenAI-compatible chat completions endpoint. Add the provider base URL, model name, key, and optional per-million-token prices in the admin console. Keys are encrypted in the database with the generated local key at `data/master.key`; keep that file alongside the database when moving the server data.

Use **Remove** in **AI providers** to remove a model connection and its saved key. Historical usage remains available. When the default is removed, the most recently added remaining connection becomes the default.

Everyday apologies can use the selected voice with gentle phrasing. Messages involving emergencies, bereavement, self-harm, or comparably serious situations keep their original wording. If the provider reports that it cut off its response, Parlour leaves the draft in the composer and sends nothing.

## Persona Easter eggs

The [team’s trigger list](<../CamHack 26 Out of Sync/Easter eggs.md>) runs against the original message and the sender’s selected voice. Recognised names also work when a persona is uploaded. Select **Beethoven** and send a casual message containing “music”, “symphony”, “concert”, or “piano” to reveal **Play motif** at the end. The clip is a local synthesis of the four-note opening of the Fifth Symphony. [Beethoven-Haus, Symphony No. 5](https://www.beethoven.de/en/work/view/6260401733894144/Symphony%2Bno.%2B5%2B%26%23040%3BC%2Bminor%26%23041%3B%2Bop.%2B67)

Every Marketplace persona has a **Play Easter egg** preview, including uploaded voices. A new non-serious rewrite plays its full-window scene when it matches a persona-specific trigger or contains the shared phrase **plot twist**. Scenes use individual typography, stage effects and props. Move the pointer over the saved Easter egg card to trail persona glyphs or press **Replay** to see the scene again. Reduce motion shows a still scene.

New, non-serious rewritten messages with 6–7 words have a 15% chance to open **Catch the runaway words**. Tap words or drag them into the catch line within 30 seconds; catching them all reveals the rewritten message. Existing triggered scenes take priority, and Reduce motion keeps the words still.

Cutscenes use short, locally synthesized sound cues timed to their animations. Clicking a scene’s action button plays its cue again each time; Beethoven’s **Play motif** button restarts the clip. Use **Mute sounds** in a scene or turn **Cutscene sound effects** off in Settings to control the synthesized cues. Adjust **Sound volume** in Settings from 0% to 150%; the default level is boosted above the original mix. Sound preferences are saved per account; muting stops current cues, and unmuting plays only cues that have not passed.

Included persona scenes:

1. **Julius Caesar** — a campaign map and stamped triumph. **Trigger:** “I came, I saw, I conquered” or “veni vidi vici.”
2. **Sherlock Holmes** — a clue board resolves into the case conclusion. **Triggers:** “221B,” “elementary,” or “Watson”; or “watched,” “missing,” or “can’t explain.”
3. **Machiavelli** — a chessboard frames a calculated move. **Trigger:** ask for help or directly praise the persona (for example, “you’re brilliant”).
4. **Dracula** — bats cross a moonlit castle skyline. **Trigger:** send a message between 00:00 and 00:59 UTC.
5. **Abraham Lincoln** — a speech draft appears on ruled parchment. **Trigger:** “long time.”
6. **William Shakespeare** — theatre curtains part for a comic stage exit. **Triggers:** “goodbye,” “farewell,” or “leave.”
7. **Winston Churchill** — a field report marks the next position. **Trigger:** an unnegated encouragement such as “keep going,” “persist,” “try,” “effort,” or “continue.”
8. **Confucius** — an ink-wash tea scene settles into balance. **Trigger:** “thank you.”
9. **Donald Trump** — a gold marquee opens under bright spotlights. **Triggers:** praise using “good,” “great,” “excellent,” or “best”; or criticism using “bad,” “terrible,” “awful,” or “disaster.”
10. **Dmitri Karamazov** — two opposing portraits meet at the divide. **Trigger:** a contradiction such as “I love” and “I hate,” “I want” and “I don’t want,” or “is true” and “is false.”
11. **Beethoven** — notes rise across a moving musical staff. **Triggers:** “music,” “symphony,” “concert,” or “piano.”
12. **Yoda** — a small ship collides with a planet and rebounds in a spark. **Trigger:** “patience.”

Send **“You shall not pass”** with Gandalf selected to play the short full-window bridge scene. After a conversation has been idle for an hour, a new message can trigger Gandalf’s wizard-arrival scene. **Skip scene** or Escape closes a scene, and **Replay** opens it again. Marketplace previews are playable without a text trigger. Reduce motion shows a still scene.

When a trigger matches, the server asks the configured rewrite model for an optional punchline in the same response. Each scene has a built-in joke if the field is absent or invalid. The server records the scene and punchline alongside the message so conversation members see the same result. A model response must explicitly mark the message as non-serious for a scene to appear, and music plays on request. Opening an existing conversation shows its stored punchlines.

Ordinary rewrites also use accents from the sender’s selected persona. These carry through to its entry in the voice picker and marketplace. Gandalf uses a soft violet glow, Dracula a wine tint, and Beethoven slightly larger type. Send **“You shall not pass”** with Gandalf selected to reveal the barrier flourish.

The catalogue in [src/easter_eggs.rs](src/easter_eggs.rs) ties each effect to its trigger and display details. Chat background options and candidate artwork are documented in [Chat Background Research](<../CamHack 26 Out of Sync/App/Chat Background Research.md>).

## Prompt and assets

The server combines each persona's voice notes with the shared rewriting rules, glossary, and output format in [prompts/persona-template.md](prompts/persona-template.md). The Obsidian vault has a [voice notes example](<../CamHack 26 Out of Sync/Personas/trump.md>) and the [Build Brief](<../CamHack 26 Out of Sync/App/Build Brief.md>).

The icon font is a locally hosted [Google Material Symbols](https://developers.google.com/fonts/docs/material_symbols) subset. Its license is in [public/material-symbols.LICENSE.txt](public/material-symbols.LICENSE.txt).
The Latin and Latin Extended subsets of IBM Plex Sans and EB Garamond are also hosted locally. Their Open Font Licenses are in [public/fonts](public/fonts).
