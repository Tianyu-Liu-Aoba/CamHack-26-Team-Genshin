mod api;
mod easter_eggs;
mod personas;

use std::{env, fs, io::ErrorKind, net::SocketAddr, path::Path, process};

use aes_gcm::{
    Aes256Gcm, KeyInit,
    aead::{Aead, AeadCore, OsRng},
};
use axum::Router;
use rand::RngCore;
use reqwest::Client;
use sqlx::{
    SqlitePool,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
};
use tokio::net::TcpListener;
use tower_http::{services::ServeDir, trace::TraceLayer};
use tracing_subscriber::EnvFilter;

#[derive(Clone)]
pub struct AppState {
    pub db: SqlitePool,
    pub http: Client,
    pub secret: [u8; 32],
    pub prompt_template: String,
    silver: Option<api::visual::SilverAvatar>,
}

pub fn encrypt_secret(master_key: &[u8; 32], value: &str) -> Result<String, String> {
    let cipher = Aes256Gcm::new_from_slice(master_key).map_err(|e| e.to_string())?;
    let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
    let encrypted = cipher
        .encrypt(&nonce, value.as_bytes())
        .map_err(|_| "Could not protect provider key".to_string())?;
    Ok(format!("{}:{}", hex::encode(nonce), hex::encode(encrypted)))
}

pub fn decrypt_secret(master_key: &[u8; 32], value: &str) -> Result<String, String> {
    let (nonce_hex, encrypted_hex) = value
        .split_once(':')
        .ok_or_else(|| "Stored provider key is malformed".to_string())?;
    let nonce_bytes =
        hex::decode(nonce_hex).map_err(|_| "Stored provider key is malformed".to_string())?;
    let encrypted =
        hex::decode(encrypted_hex).map_err(|_| "Stored provider key is malformed".to_string())?;
    let nonce = aes_gcm::Nonce::from_slice(&nonce_bytes);
    let cipher = Aes256Gcm::new_from_slice(master_key).map_err(|e| e.to_string())?;
    let plaintext = cipher
        .decrypt(nonce, encrypted.as_ref())
        .map_err(|_| "Could not read provider key".to_string())?;
    String::from_utf8(plaintext).map_err(|_| "Stored provider key is not valid UTF-8".to_string())
}

fn load_master_key() -> Result<[u8; 32], Box<dyn std::error::Error>> {
    fs::create_dir_all("data")?;
    let path = Path::new("data/master.key");
    if path.exists() {
        let bytes = fs::read(path)?;
        let key: [u8; 32] = bytes
            .try_into()
            .map_err(|_| "data/master.key must contain exactly 32 bytes")?;
        return Ok(key);
    }

    let mut key = [0_u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut key);
    fs::write(path, key)?;
    Ok(key)
}

async fn initialize_database() -> Result<SqlitePool, Box<dyn std::error::Error>> {
    fs::create_dir_all("data")?;
    let options = SqliteConnectOptions::new()
        .filename("data/parlour.sqlite")
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal);
    let pool = SqlitePoolOptions::new()
        .max_connections(8)
        .connect_with(options)
        .await?;

    let schema = [
        "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS personas (id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, era_place TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', prompt_content TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL CHECK(visibility IN ('private','shared')), created_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS conversation_members (conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, persona_id TEXT REFERENCES personas(id) ON DELETE SET NULL, intensity TEXT NOT NULL DEFAULT 'medium', joined_at INTEGER NOT NULL, PRIMARY KEY(conversation_id,user_id))",
        "CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, sender_id TEXT NOT NULL REFERENCES users(id), persona_id TEXT REFERENCES personas(id) ON DELETE SET NULL, original_text TEXT NOT NULL, rewritten_text TEXT NOT NULL, created_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS providers (id TEXT PRIMARY KEY, name TEXT NOT NULL, base_url TEXT NOT NULL, model TEXT NOT NULL, encrypted_key TEXT NOT NULL, input_cost_million REAL NOT NULL DEFAULT 0, output_cost_million REAL NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, is_default INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS usage_events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), provider_id TEXT REFERENCES providers(id) ON DELETE SET NULL, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, estimated_cost REAL NOT NULL DEFAULT 0, succeeded INTEGER NOT NULL, error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY)",
        "CREATE TABLE IF NOT EXISTS visual_characters (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, character TEXT NOT NULL CHECK(character IN ('silver','auburn','custom')))",
        "CREATE TABLE IF NOT EXISTS visual_portraits (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, outfit TEXT NOT NULL CHECK(outfit IN ('modern','period','fantasy')), expression TEXT NOT NULL CHECK(expression IN ('neutral','smile')), revision TEXT NOT NULL, png BLOB NOT NULL, PRIMARY KEY(user_id,outfit,expression))",
        "CREATE TABLE IF NOT EXISTS visual_avatar_heads (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, outfit TEXT NOT NULL CHECK(outfit='base'), expression TEXT NOT NULL CHECK(expression IN ('neutral','smile')), revision TEXT NOT NULL, png BLOB NOT NULL, PRIMARY KEY(user_id,outfit,expression))",
        "CREATE VIEW IF NOT EXISTS visual_available_portraits AS SELECT user_id,outfit,expression,revision,png FROM visual_portraits UNION ALL SELECT user_id,outfit,expression,revision,png FROM visual_avatar_heads",
        "CREATE TABLE IF NOT EXISTS visual_costume_portraits (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, outfit TEXT NOT NULL, expression TEXT NOT NULL CHECK(expression IN ('neutral','smile')), revision TEXT NOT NULL, png BLOB NOT NULL, PRIMARY KEY(user_id,outfit,expression))",
        "CREATE VIEW IF NOT EXISTS visual_all_portraits AS SELECT user_id,outfit,expression,revision,png FROM visual_available_portraits UNION ALL SELECT user_id,outfit,expression,revision,png FROM visual_costume_portraits",
        "CREATE TABLE IF NOT EXISTS visual_avatar_choices (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, character TEXT NOT NULL)",
        "CREATE VIEW IF NOT EXISTS visual_selected_characters AS SELECT user_id,character FROM visual_avatar_choices UNION ALL SELECT old.user_id,old.character FROM visual_characters old WHERE NOT EXISTS (SELECT 1 FROM visual_avatar_choices choice WHERE choice.user_id=old.user_id)",
        "CREATE TABLE IF NOT EXISTS visual_expressions (conversation_id TEXT NOT NULL, user_id TEXT NOT NULL, expression TEXT NOT NULL CHECK(expression IN ('auto','neutral','smile')), PRIMARY KEY(conversation_id,user_id), FOREIGN KEY(conversation_id,user_id) REFERENCES conversation_members(conversation_id,user_id) ON DELETE CASCADE)",
        "CREATE TABLE IF NOT EXISTS visual_scene_backdrops (conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE, backdrop TEXT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS visual_codex_drawing (id INTEGER PRIMARY KEY CHECK(id=1))",
        "CREATE TABLE IF NOT EXISTS visual_avatar_profiles (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, reference_png BLOB NOT NULL)",
        "CREATE TABLE IF NOT EXISTS visual_profile_portraits (profile_id TEXT NOT NULL REFERENCES visual_avatar_profiles(id) ON DELETE CASCADE, outfit TEXT NOT NULL, expression TEXT NOT NULL CHECK(expression IN ('neutral','smile')), revision TEXT NOT NULL, framed INTEGER NOT NULL, png BLOB NOT NULL, PRIMARY KEY(profile_id,outfit,expression))",
        "CREATE INDEX IF NOT EXISTS visual_avatar_profile_owner ON visual_avatar_profiles(user_id)",
    ];
    for statement in schema {
        sqlx::query(statement).execute(&pool).await?;
    }
    personas::initialize(&pool).await?;
    Ok(pool)
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let port = env::var("VOICE_MESSENGER_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(3000);
    let address = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = match TcpListener::bind(address).await {
        Ok(listener) => listener,
        Err(error) if error.kind() == ErrorKind::AddrInUse => {
            eprintln!(
                "Port {port} is already in use. If Parlour is running, open http://127.0.0.1:{port}. Stop the existing server before starting another copy."
            );
            process::exit(1);
        }
        Err(error) => return Err(error.into()),
    };
    let address = listener.local_addr()?;

    let db = initialize_database().await?;
    let secret = load_master_key()?;
    let prompt_template = fs::read_to_string("prompts/persona-template.md")?;
    let silver = match api::visual::SilverAvatar::load(Path::new("data/private-avatars/silver")) {
        Ok(avatar) => avatar,
        Err(error) => {
            tracing::warn!(%error, "Could not load the private Silver avatar");
            None
        }
    };
    if let Some(avatar) = &silver {
        avatar.import_profile(&db).await?;
    }
    let state = AppState {
        db,
        http: Client::builder()
            .timeout(std::time::Duration::from_secs(60))
            .build()?,
        secret,
        prompt_template,
        silver,
    };

    let app = Router::new()
        .merge(api::pages(state.clone()))
        .nest("/api", api::routes(state))
        .fallback_service(ServeDir::new("public").append_index_html_on_directories(false))
        .layer(TraceLayer::new_for_http());

    tracing::info!("Listening on http://{address}");
    tracing::info!("Other devices on your local network can use this machine's LAN address.");

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await?;
    Ok(())
}
