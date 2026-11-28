# Parlour

Parlour is the first web interface pass for the local-network historical voice messaging app. The Rust server serves the interface to other devices on the host machine's network.

## Run locally

From this directory, run:

```powershell
cargo run
```

Open `http://localhost:3000` on the host machine. Other devices can open `http://<host-lan-address>:3000` while connected to the same local network. Set `VOICE_MESSENGER_PORT` to change the port.

## Current scope

The Rust server uses SQLite for persistent accounts, sessions, personas, conversations, messages, provider connections, and usage events. The first account registered becomes the administrator. The browser UI supports account creation and sign-in, persona uploads, one-to-one and group conversations, per-conversation persona and intensity selection, message send/recall, and an admin console for provider setup, usage, accounts, and shared personas.

Provider connections currently use an OpenAI-compatible chat completions endpoint. Add the provider base URL, model name, key, and optional per-million-token prices in the admin console. Keys are encrypted in the database with the generated local key at `data/master.key`; keep that file alongside the database when moving the server data.

The persona instruction template is in `prompts/persona-template.md`, copied from the vault's `Example Persona.md.md`. The app currently leaves the template's `{{matched_glossary}}` placeholder empty and uses the glossary embedded in that prompt. The authoritative product decisions and question-and-answer record are in the Obsidian vault at `CamHack 26 Out of Sync/Build Brief.md`.
