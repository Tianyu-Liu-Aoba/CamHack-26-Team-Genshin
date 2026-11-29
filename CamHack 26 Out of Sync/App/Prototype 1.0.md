# Parlour Prototype 1.0

Prototype 1.0 delivers the web-only local-network demo. The [Build Brief](<Build Brief.md>) records the design decisions and original questions. The [repository README](../../README.md) starts the demo, and the [app README](../../voice-messenger/README.md) covers setup and troubleshooting.

## Delivered features

| Area | What Prototype 1.0 does |
| --- | --- |
| First run and accounts | A fresh database opens setup on the host computer. The first administrator is created there. Regular users can register after setup and find other users by username. The standalone admin console requires an admin account. |
| Direct and group chat | Each participant has their own voice and intensity for each conversation. Changing either applies to future sends. Accounts, memberships, and conversations persist across server restarts. |
| Send, reveal, and recall | A send waits for the rewrite before the message appears. Clicking the rewrite reveals the original below it, the voice used, and the Replay ribbon for messages with an Easter egg. The sender can recall the message for everyone. |
| Rewrite failures | Failed rewrites keep the draft in the composer and show the cause. Provider credit or quota failures that match the app’s credit check show `insufficient AI credits`. A truncated or invalid model response is rejected before a message is posted. |
| Voice marketplace | Explore shows the Confucian, Regency wit, and Renaissance player starter voices alongside shared uploads. My personas lists the user’s uploads. An uploader can choose up to 20 Markdown or text files of up to 128 KB each. One privacy choice applies to the batch. The batch is saved only if all files pass validation. |
| Persona authoring | A file can contain just the additional instructions for a voice. Parlour derives the name, era, description, and typography from the notes and filename where possible. Optional `name`, `era`, and `description` front matter can supply metadata. Older full prompts still import. The legacy Confucian name displayed as “Role” was corrected. |
| Voice picker | The composer opens a searchable voice picker with a slim themed scrollbar. The gradient slider shows the current level above the track and uses a speckled fill for Ultra. The slider previews while dragging and saves the selected intensity when released. Keyboard focus appears around the thumb. Ultra uses recent messages and the other participants' voices to inform the rewrite, without changing what the message says. |
| Navigation and reading | The icon rail opens Chats, Marketplace, and Settings. The info button in the top right opens conversation details. Chats and details fold independently, and small screens use dismissible drawers. The composer grows with the draft and has an explicit expand button. |
| Visual design and accessibility | The Material-inspired UI uses themed in-page dialogs, a custom file picker, and rounded focus outlines for search and the composer. The interface and modern voices use IBM Plex Sans. Classical rewrites use EB Garamond with local serif fallbacks. Page entrances and other transitions respect reduced-motion preferences. |
| Appearance and shortcuts | Settings supports system, light, and dark themes, five built-in colour profiles, and custom accent and background colours. It also covers chat text size, the send key, and configurable navigation shortcuts. Preferences are saved by account in the current browser and used by the admin console. |
| Visual novel prototype | The **+** button opens a scene with the current cast, dialogue, history, and a reply composer. Persona changes select the wardrobe. Members can choose a starter character or upload their own portrait variants. [Visual novel prototype](<Visual Novel Prototype.md>) |
| Provider management | Admins can save multiple OpenAI-compatible model connections, paste a key, set a default, and remove a connection. Removal erases its saved key and preserves usage history. If the default is removed, the newest remaining active model becomes the default. |
| Usage and administration | Admins can view calls, tokens, estimated costs, and failures, with usage grouped by provider and by user. They can create other admins while staying signed in, enable or disable other accounts, and remove shared personas. The shared list refreshes while the console is visible. |

## Rewrite and storage flow

1. The browser sends the draft to the Rust server. The server checks conversation membership and reads the sender’s selected persona and intensity.
2. Parlour inserts the persona’s voice notes into the [shared rewrite template](../../voice-messenger/prompts/persona-template.md). The template asks the model to preserve meaning, language, names, numbers, and intent, and includes an output contract. The original draft is included as the message to rewrite. Ultra also includes the speaker and up to 700 characters of displayed text from each of the last 12 posted messages in the current conversation. It adds the voice and era of every other active participant so the rewrite can address the room in a fitting register, while the fidelity rules keep the meaning, language, names, and numbers unchanged.
3. The server calls the active default model through its OpenAI-compatible chat completions endpoint. When the model flags the message as serious, Parlour uses the original wording. Otherwise it takes the rewrite from the structured response.
4. A successful send writes both the original and displayed version to SQLite. The chat polls for changes, so new and recalled messages are reflected on other clients.

The Ultra audience-aware prompt change, its verification commands and a troubleshooting table are recorded in [Ultra audience-aware rewrite](<Ultra audience-aware rewrite.md>).

The app uses Rust with Axum, SQLite via SQLx, and plain HTML, CSS, and JavaScript. Passwords are hashed with Argon2. The server uses AES-GCM and the local `data/master.key` to encrypt stored provider keys. Chats and the admin UI use the same server and database, with permissions checked on the server. Private personas are available to their owners. Rewriting sends message text to the configured provider even when both chat clients are on the LAN; Ultra also sends the other participants’ voice and era labels so the rewrite can address the room.

## Verification recorded during development

- Built the app on Windows with Cargo and the locked dependencies. Fixed setup guidance for missing MSVC tooling or Windows SDK libraries, and startup feedback when the port was already occupied.
- Used disposable local databases and Chrome to exercise setup, admin access, creation of another admin, duplicate usernames, and the creator’s active session. Checked shared persona refresh, private visibility, and rejection of a batch containing an invalid file.
- Checked desktop and mobile-width navigation, keyboard focus in the voice picker and dialogs, custom appearance in chat and admin, and in-app and system reduced motion. Tested slider changes by keyboard and pointer and confirmed they persisted.

## Deferred from Prototype 1.0

The app uses manual voice selection and static colour profiles. Automatic voice rotation and generated historical chat backgrounds are planned extensions. Native mobile and desktop apps, provider-specific protocols beyond OpenAI-compatible chat completions, and a separate external glossary are also outside this milestone.
