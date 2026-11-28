# Parlour

Parlour is the first web interface pass for the local-network historical voice messaging app. The Rust server serves the interface to other devices on the host machine's network.

## Run locally

On Windows, install Rust and use Visual Studio Installer to add **Desktop development with C++** with **MSVC Build Tools for x64/x86** and a **Windows SDK**. If Cargo reports that `link.exe` is missing, open the **x64 Native Tools Command Prompt for Visual Studio** and run Cargo there. If the linker reports that `kernel32.lib` is missing, check that a Windows SDK is selected under **Individual components** in Visual Studio Installer. [Microsoft C++ command line setup](https://learn.microsoft.com/en-us/cpp/build/building-on-the-command-line)

From this directory, run:

```powershell
cargo run
```

Open `http://localhost:3000` on the host machine. Other devices can open `http://<host-lan-address>:3000` while connected to the same local network. Set `VOICE_MESSENGER_PORT` to change the port.

## First run and administration

1. Open `http://localhost:3000` on the server computer. A fresh database takes you to `/setup`.
2. Create the administrator account. Parlour opens the standalone console at `/admin`. Add a provider there when you are ready to enable AI rewrites.
3. Open **Chats** to use the messaging app. Other users can create regular accounts once the administrator exists.

Initial setup is only available on the server computer. If your database already has an administrator, use that account at `/admin/sign-in`. The server checks the admin role before serving the console or handling an admin request. Normal sign-up creates regular accounts.

## Chat layout

Use **Menu**, **Chats**, and **Details** in the chat header to fold or reopen each sidebar. Desktop preferences are saved in the browser. On smaller screens the sidebars open one at a time. Press Escape or tap outside a sidebar to close it. The chat screen now uses live data and keeps the empty states, errors, and actions needed to navigate it.

## Current scope

The Rust server uses SQLite for accounts, sessions, personas, conversations, messages, provider connections, and usage events. The browser UI supports persona uploads, one-to-one and group chats, per-conversation voice and intensity, sending, and recall. The admin console manages provider setup, usage, accounts, and shared personas.

Provider connections currently use an OpenAI-compatible chat completions endpoint. Add the provider base URL, model name, key, and optional per-million-token prices in the admin console. Keys are encrypted in the database with the generated local key at `data/master.key`; keep that file alongside the database when moving the server data.

The app uses the glossary embedded in `prompts/persona-template.md` and leaves the template's `{{matched_glossary}}` placeholder empty. The original persona prompt and product decisions are in the Obsidian vault. [Example persona](<../CamHack 26 Out of Sync/Personas/00 Example persona.md.md>) · [Build Brief](<../CamHack 26 Out of Sync/App/Build Brief.md>)
