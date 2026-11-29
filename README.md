# Parlour

Parlour is a web messenger for a local-network demo. It rewrites each outgoing message in the sender’s chosen voice and keeps the original available in the chat. **Prototype 1.0** includes direct and group chats, a persona marketplace, and a standalone admin console.

## Run Prototype 1.0

1. Install Rust. On Windows, install the MSVC C++ Build Tools and a Windows SDK. [Windows setup and troubleshooting](voice-messenger/README.md#run-locally)
2. From the repository root, run:

   ```powershell
   cd voice-messenger
   cargo run --locked
   ```

3. On the host computer, open [Parlour](http://127.0.0.1:3000/). On first run, create the first admin account when Parlour opens **Setup**.
4. In **Admin console → AI providers**, enter a display name, an OpenAI-compatible API base URL, a model name, and your API key. You can add input and output token prices to track estimated costs.
5. On another device on the same network, open `http://<host-lan-address>:3000` and create a regular account. Start a chat by username, choose a voice, and send a message.

The default port is 3000. Set `VOICE_MESSENGER_PORT` before starting to use another port. If Parlour is already running, open that instance or stop it with **Ctrl+C** before starting another.

## What you can try

- **Chat** with one person or a group. Each participant chooses a voice and sets it to Light, Medium, Heavy, or Ultra for that conversation. Ultra uses recent chat messages and the other participants' voices to guide the rewrite, without changing what the message says. Click a message to reveal its original and any Easter egg replay. Recall removes a sent message for everyone.
- **Marketplace** lets you browse starter and shared voices or upload up to 20 Markdown or text files at once. A file can contain just additional voice instructions. The uploader chooses private or shared visibility for the batch.
- **Settings** covers colour profiles, custom palettes, theme, text size, keyboard shortcuts, and reduced motion. The admin console follows the administrator’s colour profile.
- **Admin console** manages model connections, default model selection, usage and errors, accounts, and shared personas. Admins can create additional admin accounts from **Accounts**.

## Data and documentation

Accounts, chats, and provider settings are stored in `voice-messenger/data/parlour.sqlite`. To back up the demo, stop Parlour and copy the whole `voice-messenger/data/` directory. It includes the generated `master.key` needed to decrypt saved provider keys. For each rewrite, Parlour sends the original message and the assembled voice prompt to the configured provider.

| Document | What it covers |
| --- | --- |
| [App README](voice-messenger/README.md) | Run instructions, troubleshooting, and day-to-day use |
| [Prototype 1.0 implementation record](<CamHack 26 Out of Sync/App/Prototype 1.0.md>) | Delivered features, data flow, verification, and deferred work |
| [Ultra audience-aware rewrite](<CamHack 26 Out of Sync/App/Ultra audience-aware rewrite.md>) | Ultra prompt assembly, verification commands, rollback, and troubleshooting |
| [Build Brief](<CamHack 26 Out of Sync/App/Build Brief.md>) | Product decisions and requirements from the Obsidian vault |
| [Chat background research](<CamHack 26 Out of Sync/App/Chat Background Research.md>) | Background choices, shipped artwork credits, and a generation plan |
| [Voice prompt template](voice-messenger/prompts/persona-template.md) | Shared rewrite rules and the response format |
