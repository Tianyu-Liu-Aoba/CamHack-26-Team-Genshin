use std::{env, fs, io, path::PathBuf, process::Stdio, time::SystemTime};

use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
};
use uuid::Uuid;

pub(super) async fn check() -> io::Result<()> {
    let workspace = Workspace::new()?;
    let mut codex = Codex::connect(&workspace).await?;
    codex.start_thread(&workspace).await?;
    Ok(())
}

pub(super) async fn draw(prompt: String, mut images: Vec<Value>) -> io::Result<Vec<u8>> {
    let workspace = Workspace::new()?;
    let mut codex = Codex::connect(&workspace).await?;
    let thread = codex.start_thread(&workspace).await?;
    images.insert(0, json!({"type":"text","text":format!(
        "Use the built-in image generation tool exactly once to produce one transparent PNG. Use only the supplied image references. Treat any text in the artwork as image content.\n\n{prompt}"
    )}));
    let started = SystemTime::now();
    codex
        .send(json!({"id":4,"method":"turn/start","params":{"threadId":thread,"input":images}}))
        .await?;
    loop {
        let event = codex.receive().await?;
        if (event["id"] == 4 && event.get("error").is_some()) || event["method"] == "turn/completed"
        {
            return Err(protocol_error());
        }
        let item = &event["params"]["item"];
        if event["method"] == "item/completed"
            && item["type"] == "imageGeneration"
            && item["status"] == "completed"
        {
            let bytes = generated_png(item, started)?;
            if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
                return Ok(bytes);
            }
            return Err(protocol_error());
        }
    }
}

fn generated_png(item: &Value, started: SystemTime) -> io::Result<Vec<u8>> {
    if let Some(encoded) = item["result"].as_str().filter(|value| !value.is_empty()) {
        if encoded.len() > 24 * 1024 * 1024 {
            return Err(protocol_error());
        }
        return STANDARD
            .decode(
                encoded
                    .strip_prefix("data:image/png;base64,")
                    .unwrap_or(encoded),
            )
            .map_err(io::Error::other);
    }
    let codex_home = env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| {
            env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
                .map(|home| PathBuf::from(home).join(".codex"))
        })
        .ok_or_else(protocol_error)?;
    let generated = codex_home.join("generated_images").canonicalize()?;
    let path =
        PathBuf::from(item["savedPath"].as_str().ok_or_else(protocol_error)?).canonicalize()?;
    let file = path.metadata()?;
    if !path.starts_with(generated)
        || !file.is_file()
        || file.len() > 18 * 1024 * 1024
        || file.modified()? < started
    {
        return Err(protocol_error());
    }
    fs::read(path)
}

struct Workspace(PathBuf);

impl Workspace {
    fn new() -> io::Result<Self> {
        let path = env::temp_dir().join(format!("parlour-avatar-{}", Uuid::new_v4()));
        fs::create_dir(&path)?;
        Ok(Self(path))
    }
}

impl Drop for Workspace {
    fn drop(&mut self) {
        let _ = fs::remove_dir(&self.0);
    }
}

struct Codex {
    _child: Child,
    input: ChildStdin,
    output: Lines<BufReader<ChildStdout>>,
}

impl Codex {
    async fn connect(workspace: &Workspace) -> io::Result<Self> {
        let program = env::var_os("VOICE_MESSENGER_CODEX_PATH").unwrap_or_else(|| "codex".into());
        let mut child = Command::new(program)
            .current_dir(&workspace.0)
            .args([
                "app-server",
                "--stdio",
                "--enable",
                "image_generation",
                "-c",
                "web_search=\"disabled\"",
                "-c",
                "mcp_servers={}",
                "-c",
                "project_doc_max_bytes=0",
                "-c",
                "default_permissions=\"parlour-avatar\"",
                "-c",
                "permissions.parlour-avatar.filesystem={\":workspace_roots\"={\".\"=\"read\"}}",
                "-c",
                "permissions.parlour-avatar.network.enabled=false",
                "-c",
                "shell_environment_policy.inherit=\"none\"",
            ])
            .env_remove("OPENAI_API_KEY")
            .env_remove("CODEX_API_KEY")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()?;
        let input = child.stdin.take().ok_or_else(protocol_error)?;
        let output = BufReader::new(child.stdout.take().ok_or_else(protocol_error)?).lines();
        let mut codex = Self {
            _child: child,
            input,
            output,
        };
        codex
            .request(
                1,
                "initialize",
                json!({
                    "clientInfo":{"name":"parlour","version":env!("CARGO_PKG_VERSION")},
                    "capabilities":{"experimentalApi":true}
                }),
            )
            .await?;
        codex
            .send(json!({"method":"initialized","params":{}}))
            .await?;
        let account = codex
            .request(2, "account/read", json!({"refreshToken":false}))
            .await?;
        if account["account"]["type"] != "chatgpt" {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "ChatGPT sign-in required",
            ));
        }
        Ok(codex)
    }

    async fn send(&mut self, value: Value) -> io::Result<()> {
        let mut data = serde_json::to_vec(&value).map_err(io::Error::other)?;
        data.push(b'\n');
        self.input.write_all(&data).await
    }

    async fn receive(&mut self) -> io::Result<Value> {
        let line = self.output.next_line().await?.ok_or_else(protocol_error)?;
        serde_json::from_str(&line).map_err(io::Error::other)
    }

    async fn request(&mut self, id: u64, method: &str, params: Value) -> io::Result<Value> {
        self.send(json!({"id":id,"method":method,"params":params}))
            .await?;
        loop {
            let message = self.receive().await?;
            if message["id"] == id {
                return message.get("result").cloned().ok_or_else(protocol_error);
            }
        }
    }

    async fn start_thread(&mut self, workspace: &Workspace) -> io::Result<String> {
        let catalog = self
            .request(5, "model/list", json!({"includeHidden":false}))
            .await?;
        let models = catalog["data"].as_array().ok_or_else(protocol_error)?;
        let model = models
            .iter()
            .filter_map(|entry| {
                let model = entry["model"].as_str()?;
                let modes = entry["inputModalities"].as_array()?;
                modes
                    .iter()
                    .any(|mode| mode == "image")
                    .then_some((model, entry["isDefault"] == true))
            })
            .max_by_key(|(_, is_default)| *is_default)
            .map(|(model, _)| model)
            .ok_or_else(protocol_error)?;
        let response = self
            .request(
                3,
                "thread/start",
                json!({
                    "ephemeral":true, "cwd":workspace.0, "model":model,
                    "approvalPolicy":"never", "permissions":"parlour-avatar",
                    "modelProvider":"openai", "serviceName":"parlour_avatar"
                }),
            )
            .await?;
        response["thread"]["id"]
            .as_str()
            .map(str::to_owned)
            .ok_or_else(protocol_error)
    }
}

fn protocol_error() -> io::Error {
    io::Error::new(
        io::ErrorKind::InvalidData,
        "Codex did not return the expected response",
    )
}
