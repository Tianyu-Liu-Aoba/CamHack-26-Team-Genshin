use std::net::SocketAddr;

use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString, rand_core::OsRng},
};
use axum::{
    Json, Router,
    extract::{ConnectInfo, DefaultBodyLimit, Path, Query, State},
    http::{
        HeaderMap, HeaderValue, StatusCode,
        header::{COOKIE, HOST, SET_COOKIE},
        uri::Authority,
    },
    response::{Html, IntoResponse, Redirect, Response},
    routing::{delete, get, patch, post},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, SqliteExecutor};
use uuid::Uuid;

use crate::{AppState, decrypt_secret, easter_eggs, encrypt_secret, personas};

pub(crate) mod visual;

pub fn routes(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/setup", post(setup_admin))
        .route("/register", post(register))
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/session", get(session))
        .route("/users", get(search_users))
        .route("/personas", get(list_personas).post(create_persona))
        .route(
            "/personas/batch",
            post(create_persona_batch).layer(DefaultBodyLimit::max(16 * 1024 * 1024)),
        )
        .route(
            "/conversations",
            get(list_conversations).post(create_conversation),
        )
        .route(
            "/conversations/{id}/messages",
            get(list_messages).post(send_message),
        )
        .route(
            "/conversations/{id}/persona",
            get(current_persona).put(select_persona),
        )
        .route("/messages/{id}", delete(recall_message))
        .route("/admin/login", post(admin_login))
        .route("/admin/providers", get(list_providers).post(add_provider))
        .route("/admin/providers/{id}", delete(remove_provider))
        .route("/admin/providers/{id}/default", post(set_default_provider))
        .route("/admin/usage", get(admin_usage))
        .route("/admin/users", get(admin_users).post(create_admin_user))
        .route("/admin/users/{id}", patch(update_user))
        .route("/admin/personas", get(admin_personas))
        .route("/admin/personas/{id}", delete(delete_shared_persona))
        .merge(visual::routes())
        .with_state(state)
}

pub fn pages(state: AppState) -> Router {
    Router::new()
        .route("/", get(chat_page))
        .route("/settings", get(chat_page))
        .route("/marketplace", get(chat_page))
        .route("/index.html", get(|| async { Redirect::to("/") }))
        .route("/setup", get(setup_page))
        .route("/admin", get(admin_page))
        .route("/admin/", get(|| async { Redirect::to("/admin") }))
        .route("/admin/sign-in", get(admin_sign_in_page))
        .layer(axum::middleware::map_response(
            |mut response: Response| async move {
                response.headers_mut().insert(
                    axum::http::header::CACHE_CONTROL,
                    HeaderValue::from_static("no-store"),
                );
                response
            },
        ))
        .with_state(state)
}

async fn admin_is_configured(state: &AppState) -> Result<bool, ApiError> {
    sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM users WHERE is_admin=1)")
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)
}

async fn chat_page(State(state): State<AppState>) -> Result<Response, ApiError> {
    if !admin_is_configured(&state).await? {
        return Ok(Redirect::to("/setup").into_response());
    }
    Ok(Html(include_str!("../views/chat.html")).into_response())
}

const ADMIN_AUTH_HTML: &str = include_str!("../views/admin-auth.html");
const ADMIN_CONSOLE_HTML: &str = include_str!("../views/admin.html");

fn is_local_setup(peer: SocketAddr, headers: &HeaderMap) -> bool {
    peer.ip().is_loopback()
        && headers
            .get(HOST)
            .and_then(|value| value.to_str().ok())
            .and_then(|host| host.parse::<Authority>().ok())
            .is_some_and(|host| {
                host.host().eq_ignore_ascii_case("localhost") || host.host() == "127.0.0.1"
            })
}

async fn setup_page(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    if admin_is_configured(&state).await? {
        return Ok(Redirect::to("/admin").into_response());
    }
    if !is_local_setup(peer, &headers) {
        return Ok((
            StatusCode::FORBIDDEN,
            Html(include_str!("../views/setup-local.html")),
        )
            .into_response());
    }
    Ok(Html(include_str!("../views/setup.html")).into_response())
}

async fn admin_page(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    if !admin_is_configured(&state).await? {
        return Ok(Redirect::to("/setup").into_response());
    }
    match admin_user(&state, &headers).await {
        Ok(_) => Ok(Html(ADMIN_CONSOLE_HTML).into_response()),
        Err(ApiError(StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN, _)) => {
            Ok(Redirect::to("/admin/sign-in").into_response())
        }
        Err(error) => Err(error),
    }
}

async fn admin_sign_in_page(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    if !admin_is_configured(&state).await? {
        return Ok(Redirect::to("/setup").into_response());
    }
    match admin_user(&state, &headers).await {
        Ok(_) => Ok(Redirect::to("/admin").into_response()),
        Err(ApiError(StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN, _)) => {
            Ok(Html(ADMIN_AUTH_HTML).into_response())
        }
        Err(error) => Err(error),
    }
}

async fn health() -> Json<Value> {
    Json(json!({"status":"ok","service":"voice-messenger"}))
}

#[derive(Debug)]
struct ApiError(StatusCode, String);

impl ApiError {
    fn bad(message: impl Into<String>) -> Self {
        Self(StatusCode::BAD_REQUEST, message.into())
    }
    fn unauthorized() -> Self {
        Self(
            StatusCode::UNAUTHORIZED,
            "Please sign in to continue".into(),
        )
    }
    fn forbidden() -> Self {
        Self(
            StatusCode::FORBIDDEN,
            "You do not have permission to do that".into(),
        )
    }
    fn not_found() -> Self {
        Self(StatusCode::NOT_FOUND, "This item could not be found".into())
    }
    fn internal(error: impl std::fmt::Display) -> Self {
        tracing::error!(%error, "request failed");
        Self(
            StatusCode::INTERNAL_SERVER_ERROR,
            "The server could not complete that request".into(),
        )
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> axum::response::Response {
        (self.0, Json(json!({"error": self.1}))).into_response()
    }
}

#[derive(Clone, Debug, FromRow)]
struct UserRow {
    id: String,
    username: String,
    is_admin: i64,
}

#[derive(Serialize)]
struct PublicUser {
    id: String,
    username: String,
    is_admin: bool,
}

impl From<UserRow> for PublicUser {
    fn from(user: UserRow) -> Self {
        Self {
            id: user.id,
            username: user.username,
            is_admin: user.is_admin != 0,
        }
    }
}

async fn signed_in_user(state: &AppState, headers: &HeaderMap) -> Result<UserRow, ApiError> {
    let token = headers
        .get(COOKIE)
        .and_then(|value| value.to_str().ok())
        .and_then(|cookies| {
            cookies
                .split(';')
                .map(str::trim)
                .find_map(|cookie| cookie.strip_prefix("parlour_session="))
        })
        .ok_or_else(ApiError::unauthorized)?;
    let digest = hex::encode(Sha256::digest(token.as_bytes()));
    sqlx::query_as::<_, UserRow>(
        "SELECT u.id,u.username,u.is_admin FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.disabled=0",
    )
    .bind(digest)
    .bind(now())
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(ApiError::unauthorized)
}

async fn admin_user(state: &AppState, headers: &HeaderMap) -> Result<UserRow, ApiError> {
    let user = signed_in_user(state, headers).await?;
    if user.is_admin == 0 {
        return Err(ApiError::forbidden());
    }
    Ok(user)
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn session_cookie(token: &str) -> Result<HeaderValue, ApiError> {
    HeaderValue::from_str(&format!(
        "parlour_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"
    ))
    .map_err(ApiError::internal)
}

async fn store_session(
    executor: impl sqlx::SqliteExecutor<'_>,
    user_id: &str,
) -> Result<HeaderValue, ApiError> {
    let token = Uuid::new_v4().simple().to_string();
    let digest = hex::encode(Sha256::digest(token.as_bytes()));
    sqlx::query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)")
        .bind(digest)
        .bind(user_id)
        .bind(now() + 30 * 24 * 60 * 60)
        .execute(executor)
        .await
        .map_err(ApiError::internal)?;
    session_cookie(&token)
}

#[derive(Deserialize)]
struct Credentials {
    username: String,
    password: String,
}

enum AccountCreation {
    Registration,
    InitialAdmin,
    AdditionalAdmin,
}

async fn register(
    State(state): State<AppState>,
    Json(input): Json<Credentials>,
) -> Result<Response, ApiError> {
    create_account(&state, input, AccountCreation::Registration).await
}

async fn setup_admin(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(input): Json<Credentials>,
) -> Result<Response, ApiError> {
    if !is_local_setup(peer, &headers) {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "Set up the administrator from localhost on the server.".into(),
        ));
    }
    create_account(&state, input, AccountCreation::InitialAdmin).await
}

async fn create_admin_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<Credentials>,
) -> Result<Response, ApiError> {
    admin_user(&state, &headers).await?;
    create_account(&state, input, AccountCreation::AdditionalAdmin).await
}

async fn create_account(
    state: &AppState,
    input: Credentials,
    creation: AccountCreation,
) -> Result<Response, ApiError> {
    let username = input.username.trim();
    if username.len() < 3
        || username.len() > 32
        || !username
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(ApiError::bad(
            "Choose a username with 3–32 letters, numbers, underscores, or hyphens",
        ));
    }
    if input.password.len() < 10 {
        return Err(ApiError::bad("Use a password with at least 10 characters"));
    }
    if input.password.len() > 128 {
        return Err(ApiError::bad("Password must be 128 characters or fewer"));
    }
    let password_hash = tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default()
            .hash_password(input.password.as_bytes(), &salt)
            .map(|hash| hash.to_string())
            .map_err(ApiError::internal)
    })
    .await
    .map_err(ApiError::internal)??;
    let (is_admin, setup_complete) = match creation {
        AccountCreation::Registration => (false, true),
        AccountCreation::InitialAdmin => (true, false),
        AccountCreation::AdditionalAdmin => (true, true),
    };
    let id = Uuid::new_v4().to_string();
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    // SQLite evaluates the setup condition within the same write as account creation.
    let result = sqlx::query(
        "INSERT INTO users(id,username,password_hash,is_admin,created_at)
         SELECT ?,?,?,?,?
         WHERE EXISTS(SELECT 1 FROM users WHERE is_admin=1) = ?",
    )
    .bind(&id)
    .bind(username)
    .bind(password_hash)
    .bind(is_admin)
    .bind(now())
    .bind(setup_complete)
    .execute(&mut *transaction)
    .await
    .map_err(|error| {
        if error
            .as_database_error()
            .is_some_and(|e| e.is_unique_violation())
        {
            ApiError::bad("That username is already in use")
        } else {
            ApiError::internal(error)
        }
    })?;
    if result.rows_affected() == 0 {
        let message = match creation {
            AccountCreation::Registration => {
                "Set up the administrator before creating a chat account."
            }
            AccountCreation::InitialAdmin => "The administrator has already been set up.",
            AccountCreation::AdditionalAdmin => {
                "Set up the first administrator before adding another."
            }
        };
        return Err(ApiError(StatusCode::CONFLICT, message.into()));
    }
    let user = PublicUser {
        id,
        username: username.to_owned(),
        is_admin,
    };
    if matches!(creation, AccountCreation::AdditionalAdmin) {
        transaction.commit().await.map_err(ApiError::internal)?;
        return Ok((StatusCode::CREATED, Json(json!({"user": user}))).into_response());
    }
    let cookie = store_session(&mut *transaction, &user.id).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(signed_in_response(user, cookie))
}

async fn login(
    State(state): State<AppState>,
    Json(input): Json<Credentials>,
) -> Result<Response, ApiError> {
    authenticate(&state, input, false).await
}

async fn admin_login(
    State(state): State<AppState>,
    Json(input): Json<Credentials>,
) -> Result<Response, ApiError> {
    authenticate(&state, input, true).await
}

async fn authenticate(
    state: &AppState,
    input: Credentials,
    admin_only: bool,
) -> Result<Response, ApiError> {
    let invalid = || {
        let message = if admin_only {
            "Enter a valid administrator username and password."
        } else {
            "Incorrect username or password."
        };
        ApiError(StatusCode::UNAUTHORIZED, message.into())
    };
    let (id, username, password_hash, is_admin) =
        sqlx::query_as::<_, (String, String, String, bool)>(
            "SELECT id,username,password_hash,is_admin
         FROM users WHERE username=? COLLATE NOCASE AND disabled=0 AND (?=0 OR is_admin=1)",
        )
        .bind(input.username.trim())
        .bind(admin_only)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?
        .ok_or_else(invalid)?;
    let verified = tokio::task::spawn_blocking(move || {
        let parsed = PasswordHash::new(&password_hash).map_err(ApiError::internal)?;
        Ok::<_, ApiError>(
            Argon2::default()
                .verify_password(input.password.as_bytes(), &parsed)
                .is_ok(),
        )
    })
    .await
    .map_err(ApiError::internal)??;
    if !verified {
        return Err(invalid());
    }
    let cookie = store_session(&state.db, &id).await?;
    Ok(signed_in_response(
        PublicUser {
            id,
            username,
            is_admin,
        },
        cookie,
    ))
}

fn signed_in_response(user: PublicUser, cookie: HeaderValue) -> Response {
    ([(SET_COOKIE, cookie)], Json(json!({"user": user}))).into_response()
}

async fn session(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    match signed_in_user(&state, &headers).await {
        Ok(user) => Ok(Json(json!({"user": PublicUser::from(user)}))),
        Err(ApiError(StatusCode::UNAUTHORIZED, _)) => Ok(Json(json!({"user": null}))),
        Err(error) => Err(error),
    }
}

async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let token = headers
        .get(COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| {
            s.split(';')
                .map(str::trim)
                .find_map(|c| c.strip_prefix("parlour_session="))
        });
    if let Some(token) = token {
        let digest = hex::encode(Sha256::digest(token.as_bytes()));
        sqlx::query("DELETE FROM sessions WHERE token_hash=?")
            .bind(digest)
            .execute(&state.db)
            .await
            .map_err(ApiError::internal)?;
    }
    let cookie =
        HeaderValue::from_static("parlour_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
    let mut headers = HeaderMap::new();
    headers.insert(SET_COOKIE, cookie);
    Ok((headers, Json(json!({"ok": true}))))
}

#[derive(Deserialize)]
struct SearchQuery {
    q: Option<String>,
}

async fn search_users(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<SearchQuery>,
) -> Result<Json<Value>, ApiError> {
    let current = signed_in_user(&state, &headers).await?;
    let q = query.q.unwrap_or_default();
    if q.trim().len() < 2 {
        return Ok(Json(json!({"users": []})));
    }
    let rows = sqlx::query_as::<_, (String, String)>("SELECT id,username FROM users WHERE disabled=0 AND id<>? AND username LIKE ? COLLATE NOCASE ORDER BY username LIMIT 20")
        .bind(current.id).bind(format!("%{}%", q.trim())).fetch_all(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(
        json!({"users": rows.into_iter().map(|(id,username)| json!({"id":id,"username":username})).collect::<Vec<_>>()}),
    ))
}

#[derive(FromRow)]
struct PersonaRow {
    id: String,
    owner_id: Option<String>,
    name: String,
    era_place: String,
    description: String,
    visibility: String,
    typography: String,
}

#[derive(Deserialize)]
struct PersonaDocument {
    name: Option<String>,
    filename: Option<String>,
    era_place: Option<String>,
    description: Option<String>,
    prompt_content: Option<String>,
}

#[derive(Deserialize)]
struct PersonaInput {
    #[serde(flatten)]
    document: PersonaDocument,
    visibility: String,
}

#[derive(Deserialize)]
struct PersonaBatchInput {
    personas: Vec<PersonaDocument>,
    visibility: String,
}

#[derive(Serialize)]
struct CreatedPersona {
    id: String,
    name: String,
}

struct PreparedPersona<'a> {
    name: String,
    style: &'a str,
    profile: crate::personas::VoiceProfile,
}

async fn list_personas(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let rows = sqlx::query_as::<_, PersonaRow>("SELECT id,owner_id,name,era_place,description,visibility,typography FROM personas WHERE visibility='shared' OR owner_id=? ORDER BY name")
        .bind(user.id).fetch_all(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(json!({"personas": rows.into_iter().map(|p| json!({
            "id":p.id,"owner_id":p.owner_id,"name":p.name,"era_place":p.era_place,
            "description":p.description,"visibility":p.visibility,"typography":p.typography,
            "appearance":personas::appearance(&p.name, &p.typography),
            "easter_egg":easter_eggs::preview(&p.name)
        })).collect::<Vec<_>>()})))
}

async fn create_persona(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<PersonaInput>,
) -> Result<Json<CreatedPersona>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    check_persona_visibility(&input.visibility)?;
    let persona = prepare_persona(&input.document)?;
    let created = insert_persona(&state.db, &user.id, &input.visibility, persona).await?;
    Ok(Json(created))
}

async fn create_persona_batch(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<PersonaBatchInput>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    check_persona_visibility(&input.visibility)?;
    if !(1..=20).contains(&input.personas.len()) {
        return Err(ApiError::bad("Select between 1 and 20 persona files."));
    }
    let mut prepared = Vec::with_capacity(input.personas.len());
    for (index, document) in input.personas.iter().enumerate() {
        let label = document
            .filename
            .as_deref()
            .filter(|name| !name.is_empty())
            .map(|name| name.chars().take(120).collect::<String>())
            .unwrap_or_else(|| format!("Persona {}", index + 1));
        let persona = prepare_persona(document)
            .map_err(|error| ApiError::bad(format!("{label}: {}", error.1)))?;
        if persona.style.is_empty() {
            return Err(ApiError::bad(format!("{label}: Add some voice notes.")));
        }
        prepared.push(persona);
    }

    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let mut created = Vec::with_capacity(prepared.len());
    for persona in prepared {
        created
            .push(insert_persona(&mut *transaction, &user.id, &input.visibility, persona).await?);
    }
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(Json(json!({"personas": created})))
}

fn check_persona_visibility(visibility: &str) -> Result<(), ApiError> {
    if visibility != "private" && visibility != "shared" {
        return Err(ApiError::bad("Choose private or shared visibility"));
    }
    Ok(())
}

fn prepare_persona(input: &PersonaDocument) -> Result<PreparedPersona<'_>, ApiError> {
    let notes = input.prompt_content.as_deref().unwrap_or("");
    if notes.len() > 128 * 1024 {
        return Err(ApiError::bad(
            "Each persona file must be 128 KB or smaller.",
        ));
    }
    let style = crate::personas::style_instructions(notes);
    if input.prompt_content.is_some() && style.is_empty() {
        return Err(ApiError::bad(
            "Add the persona's voice notes to the file before uploading.",
        ));
    }
    let name = input
        .name
        .as_deref()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| {
            crate::personas::suggested_name(input.filename.as_deref().unwrap_or(""), style)
        });
    if name.chars().count() > 80 {
        return Err(ApiError::bad("Persona name must be at most 80 characters"));
    }
    let profile = crate::personas::voice_profile(
        &name,
        input.era_place.as_deref().unwrap_or(""),
        input.description.as_deref().unwrap_or(""),
        style,
    );
    Ok(PreparedPersona {
        name,
        style,
        profile,
    })
}

async fn insert_persona(
    executor: impl SqliteExecutor<'_>,
    owner_id: &str,
    visibility: &str,
    persona: PreparedPersona<'_>,
) -> Result<CreatedPersona, ApiError> {
    let PreparedPersona {
        name,
        style,
        profile,
    } = persona;
    let id = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO personas(id,owner_id,name,era_place,description,prompt_content,visibility,created_at,typography) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(&id).bind(owner_id).bind(&name).bind(profile.era).bind(profile.description).bind(style).bind(visibility).bind(now()).bind(profile.typography)
        .execute(executor).await.map_err(ApiError::internal)?;
    Ok(CreatedPersona { id, name })
}

#[derive(Deserialize)]
struct ConversationInput {
    title: Option<String>,
    usernames: Vec<String>,
}

async fn create_conversation(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ConversationInput>,
) -> Result<Json<Value>, ApiError> {
    let current = signed_in_user(&state, &headers).await?;
    let mut member_ids = vec![current.id.clone()];
    for username in input
        .usernames
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
    {
        let id = sqlx::query_scalar::<_, String>(
            "SELECT id FROM users WHERE username=? COLLATE NOCASE AND disabled=0",
        )
        .bind(username)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?
        .ok_or_else(ApiError::not_found)?;
        if !member_ids.contains(&id) {
            member_ids.push(id);
        }
    }
    if member_ids.len() < 2 {
        return Err(ApiError::bad(
            "Add at least one other account to start a conversation",
        ));
    }
    let id = Uuid::new_v4().to_string();
    let title = input.title.unwrap_or_default().trim().to_owned();
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    sqlx::query("INSERT INTO conversations(id,title,created_by,created_at) VALUES(?,?,?,?)")
        .bind(&id)
        .bind(&title)
        .bind(&current.id)
        .bind(now())
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    for member in &member_ids {
        sqlx::query(
            "INSERT INTO conversation_members(conversation_id,user_id,joined_at) VALUES(?,?,?)",
        )
        .bind(&id)
        .bind(member)
        .bind(now())
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    }
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(Json(
        json!({"id":id,"title":title,"members":member_ids.len()}),
    ))
}

async fn list_conversations(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let rows = sqlx::query_as::<_, (String, String, i64)>("SELECT c.id,c.title,c.created_at FROM conversations c JOIN conversation_members m ON m.conversation_id=c.id WHERE m.user_id=? ORDER BY c.created_at DESC")
        .bind(user.id).fetch_all(&state.db).await.map_err(ApiError::internal)?;
    let mut items = Vec::new();
    for (id, title, created_at) in rows {
        let members: Vec<String> = sqlx::query_scalar("SELECT u.username FROM conversation_members m JOIN users u ON u.id=m.user_id WHERE m.conversation_id=? ORDER BY u.username")
            .bind(&id).fetch_all(&state.db).await.map_err(ApiError::internal)?;
        let display_title = if title.is_empty() {
            members
                .iter()
                .filter(|name| name.as_str() != user.username.as_str())
                .cloned()
                .collect::<Vec<_>>()
                .join(", ")
        } else {
            title
        };
        items
            .push(json!({"id":id,"title":display_title,"members":members,"created_at":created_at}));
    }
    Ok(Json(json!({"conversations":items})))
}

async fn ensure_member(
    state: &AppState,
    conversation_id: &str,
    user_id: &str,
) -> Result<(), ApiError> {
    let exists: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM conversation_members WHERE conversation_id=? AND user_id=?",
    )
    .bind(conversation_id)
    .bind(user_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    if exists == 0 {
        return Err(ApiError::not_found());
    }
    Ok(())
}

async fn list_messages(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &id, &user.id).await?;
    let rows = sqlx::query_as::<_, (String,String,String,String,String,i64,String,Option<String>,Option<String>,Option<String>,Option<String>)>(
        "SELECT m.id,m.sender_id,u.username,m.original_text,m.rewritten_text,m.created_at,m.typography,
            m.easter_egg,m.persona_appearance,m.easter_egg_joke,m.persona_name
         FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=? ORDER BY m.created_at,m.id")
        .bind(id).fetch_all(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(
        json!({"messages":rows.into_iter().map(|(id,sender_id,username,original,rewritten,created_at,typography,egg,appearance,joke,persona_name)| json!({
            "id":id,"sender_id":sender_id,"username":username,"original":original,"rewritten":rewritten,
            "created_at":created_at,"typography":typography,"appearance":appearance,"persona_name":persona_name,
            "easter_egg":easter_eggs::played(egg.as_deref(), joke.as_deref())
        })).collect::<Vec<_>>()}),
    ))
}

#[derive(Deserialize)]
struct SelectPersona {
    persona_id: String,
    intensity: Option<String>,
}

async fn select_persona(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(input): Json<SelectPersona>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &id, &user.id).await?;
    let available: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM personas WHERE id=? AND (visibility='shared' OR owner_id=?)",
    )
    .bind(&input.persona_id)
    .bind(&user.id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    if available == 0 {
        return Err(ApiError::not_found());
    }
    let intensity = input.intensity.unwrap_or_else(|| "medium".into());
    if !["light", "medium", "heavy", "ultra"].contains(&intensity.as_str()) {
        return Err(ApiError::bad(
            "Intensity must be light, medium, heavy, or ultra",
        ));
    }
    sqlx::query("UPDATE conversation_members SET persona_id=?,intensity=? WHERE conversation_id=? AND user_id=?")
        .bind(&input.persona_id).bind(intensity).bind(id).bind(user.id).execute(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(json!({"ok":true})))
}

async fn current_persona(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &id, &user.id).await?;
    let persona = sqlx::query_as::<_, (String,String,String,String,String,String)>("SELECT p.id,p.name,p.era_place,p.description,m.intensity,p.typography FROM conversation_members m JOIN personas p ON p.id=m.persona_id WHERE m.conversation_id=? AND m.user_id=?")
        .bind(id).bind(user.id).fetch_optional(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(match persona {
        Some((id, name, era_place, description, intensity, typography)) => {
            json!({"persona":{"id":id,"name":name,"era_place":era_place,"description":description,
                "intensity":intensity,"appearance":personas::appearance(&name, &typography)}})
        }
        None => json!({"persona":null}),
    }))
}

#[derive(FromRow)]
struct ProviderRow {
    id: String,
    base_url: String,
    model: String,
    encrypted_key: String,
    input_cost_million: f64,
    output_cost_million: f64,
}

#[derive(FromRow)]
struct ActivePersona {
    id: String,
    name: String,
    era_place: String,
    prompt_content: String,
    intensity: String,
    typography: String,
}

#[derive(FromRow, Serialize)]
struct ContextMessage {
    speaker: String,
    from_sender: bool,
    text: String,
}

const ULTRA_CONTEXT_MESSAGES: i64 = 12;
const ULTRA_CONTEXT_CHARS_PER_MESSAGE: i64 = 700;

#[derive(Deserialize)]
struct ProviderInput {
    name: String,
    base_url: String,
    model: String,
    api_key: String,
    input_cost_million: Option<f64>,
    output_cost_million: Option<f64>,
}

async fn send_message(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(conversation_id): Path<String>,
    Json(input): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &conversation_id, &user.id).await?;
    let original = input
        .get("original")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim()
        .to_owned();
    if original.is_empty() || original.chars().count() > 12000 {
        return Err(ApiError::bad(
            "Write a message between 1 and 12,000 characters",
        ));
    }
    let persona = sqlx::query_as::<_, ActivePersona>("SELECT p.id,p.name,p.era_place,p.prompt_content,m.intensity,p.typography FROM conversation_members m JOIN personas p ON p.id=m.persona_id WHERE m.conversation_id=? AND m.user_id=? AND (p.visibility='shared' OR p.owner_id=?)")
        .bind(&conversation_id).bind(&user.id).bind(&user.id).fetch_optional(&state.db).await.map_err(ApiError::internal)?
        .ok_or_else(|| ApiError::bad("Choose a persona for this conversation before sending"))?;
    let request_time = now();
    let mut candidate = easter_eggs::find(&persona.name, &original, request_time);
    if candidate.is_some_and(|egg| egg.id == "wizard-arrival") {
        let last_message = sqlx::query_scalar::<_, Option<i64>>(
            "SELECT MAX(created_at) FROM messages WHERE conversation_id=?",
        )
        .bind(&conversation_id)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
        if !last_message.is_some_and(|last| request_time.saturating_sub(last) >= 3600) {
            candidate = None;
        }
    }
    let provider = sqlx::query_as::<_, ProviderRow>("SELECT id,base_url,model,encrypted_key,input_cost_million,output_cost_million FROM providers WHERE enabled=1 ORDER BY is_default DESC,created_at DESC LIMIT 1")
        .fetch_optional(&state.db).await.map_err(ApiError::internal)?
        .ok_or_else(|| ApiError::bad("No AI provider is configured. Ask an admin to add one."))?;
    let api_key =
        decrypt_secret(&state.secret, &provider.encrypted_key).map_err(ApiError::internal)?;
    let mut system_prompt = crate::personas::rewrite_prompt(
        &state.prompt_template,
        &persona.name,
        &persona.era_place,
        &persona.intensity,
        &persona.prompt_content,
    );
    if let Some(egg) = candidate {
        system_prompt.push_str(&easter_eggs::joke_prompt(egg));
    }
    let mut user_prompt = String::new();
    if persona.intensity == "ultra" {
        let mut recent = sqlx::query_as::<_, ContextMessage>(
            "SELECT u.username AS speaker, m.sender_id = ? AS from_sender,
                    substr(m.rewritten_text, 1, ?) AS text
             FROM messages m JOIN users u ON u.id=m.sender_id
             WHERE m.conversation_id=? ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?",
        )
        .bind(&user.id)
        .bind(ULTRA_CONTEXT_CHARS_PER_MESSAGE)
        .bind(&conversation_id)
        .bind(ULTRA_CONTEXT_MESSAGES)
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
        recent.reverse();
        system_prompt.push_str(personas::ULTRA_CONTEXT_RULES);
        user_prompt.push_str(&personas::ultra_context_data(&json!(recent)));
        let audience = sqlx::query_as::<_, personas::AudienceMember>(
            "SELECT p.name AS voice, p.era_place AS era
             FROM conversation_members m
             JOIN users u ON u.id = m.user_id
             LEFT JOIN personas p ON p.id = m.persona_id
             WHERE m.conversation_id = ? AND m.user_id <> ? AND u.disabled = 0
             ORDER BY u.username COLLATE NOCASE",
        )
        .bind(&conversation_id)
        .bind(&user.id)
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
        if let Some(data) = personas::audience_data(&audience) {
            system_prompt.push_str(personas::AUDIENCE_RULES);
            user_prompt.push_str(&data);
        }
    }
    user_prompt.push_str(&format!(
        "<message>{}</message>",
        personas::escape_prompt_data(&original)
    ));
    let endpoint = if provider.base_url.ends_with("/chat/completions") {
        provider.base_url.clone()
    } else {
        format!(
            "{}/chat/completions",
            provider.base_url.trim_end_matches('/')
        )
    };
    let response = state
        .http
        .post(endpoint)
        .bearer_auth(api_key)
        .json(&json!({
            "model": provider.model,
            "messages": [
                {"role":"system","content":system_prompt},
                {"role":"user","content":user_prompt}
            ],
            "stream": false
        }))
        .send()
        .await;

    let (rewrite, input_tokens, output_tokens) = match response {
        Ok(response) => {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            if !status.is_success() {
                let cause = provider_error_cause(status.as_u16(), &body);
                record_usage(&state, &user.id, &provider.id, 0, 0, 0.0, false, &cause).await?;
                return Err(ApiError(
                    StatusCode::BAD_GATEWAY,
                    format!("{cause}\nOriginal message: {original}"),
                ));
            }
            let payload: Value = serde_json::from_str(&body).map_err(|error| {
                ApiError(
                    StatusCode::BAD_GATEWAY,
                    format!(
                        "The provider returned invalid JSON: {error}\nOriginal message: {original}"
                    ),
                )
            })?;
            let input_tokens = payload
                .pointer("/usage/prompt_tokens")
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let output_tokens = payload
                .pointer("/usage/completion_tokens")
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let rewrite = match parse_rewrite(&payload, &original) {
                Ok(rewrite) => rewrite,
                Err(cause) => {
                    let cost = (input_tokens as f64 * provider.input_cost_million
                        + output_tokens as f64 * provider.output_cost_million)
                        / 1_000_000.0;
                    record_usage(
                        &state,
                        &user.id,
                        &provider.id,
                        input_tokens,
                        output_tokens,
                        cost,
                        false,
                        cause,
                    )
                    .await?;
                    return Err(ApiError(
                        StatusCode::BAD_GATEWAY,
                        format!("{cause}\nOriginal message: {original}"),
                    ));
                }
            };
            (rewrite, input_tokens, output_tokens)
        }
        Err(error) => {
            let cause = format!("AI provider connection failed: {error}");
            record_usage(&state, &user.id, &provider.id, 0, 0, 0.0, false, &cause).await?;
            return Err(ApiError(
                StatusCode::BAD_GATEWAY,
                format!("{cause}\nOriginal message: {original}"),
            ));
        }
    };

    let cost = (input_tokens as f64 * provider.input_cost_million
        + output_tokens as f64 * provider.output_cost_million)
        / 1_000_000.0;
    record_usage(
        &state,
        &user.id,
        &provider.id,
        input_tokens,
        output_tokens,
        cost,
        true,
        "",
    )
    .await?;
    let id = Uuid::new_v4().to_string();
    let timestamp = now();
    let egg = candidate
        .filter(|_| rewrite.allows_decoration)
        .map(|effect| effect.id);
    let appearance = rewrite
        .allows_decoration
        .then(|| personas::appearance(&persona.name, &persona.typography));
    let joke = egg.and(rewrite.joke.as_deref());
    let written_egg = sqlx::query_scalar::<_, Option<String>>(
        "INSERT INTO messages(id,conversation_id,sender_id,persona_id,original_text,rewritten_text,
             created_at,typography,persona_appearance,persona_name,easter_egg,easter_egg_joke)
         SELECT ?,?,?,(SELECT id FROM personas WHERE id=?),?,?,?,?,?,?,effect.id,
             CASE WHEN effect.id IS NOT NULL THEN ? END
         FROM (SELECT CASE WHEN ?='wizard-arrival' AND COALESCE(
             (SELECT MAX(created_at) FROM messages WHERE conversation_id=?), ?) > ?
             THEN NULL ELSE ? END AS id) AS effect
         RETURNING easter_egg",
    )
    .bind(&id)
    .bind(&conversation_id)
    .bind(&user.id)
    .bind(&persona.id)
    .bind(&original)
    .bind(&rewrite.text)
    .bind(timestamp)
    .bind(&persona.typography)
    .bind(appearance)
    .bind(&persona.name)
    .bind(joke)
    .bind(egg)
    .bind(&conversation_id)
    .bind(timestamp)
    .bind(timestamp - 3600)
    .bind(egg)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(json!({"message":{
            "id":id,"sender_id":user.id,"username":user.username,"original":original,"rewritten":rewrite.text,
            "created_at":timestamp,"typography":persona.typography,"appearance":appearance,"persona_name":persona.name,
            "easter_egg":easter_eggs::played(written_egg.as_deref(), joke)
        },"usage":{"input_tokens":input_tokens,"output_tokens":output_tokens,"estimated_cost":cost}})))
}

struct Rewrite {
    text: String,
    allows_decoration: bool,
    joke: Option<String>,
}

fn parse_rewrite(payload: &Value, original: &str) -> Result<Rewrite, &'static str> {
    let choice = payload
        .pointer("/choices/0")
        .ok_or("The provider did not return a rewrite.")?;
    match choice.get("finish_reason").and_then(Value::as_str) {
        Some("length" | "max_tokens") => {
            return Err(
                "The model ran out of output space. Your draft is still here. Try a shorter message or a model with a higher output limit.",
            );
        }
        Some("content_filter") => {
            return Err("The model declined this rewrite. Your draft is still here.");
        }
        _ => {}
    }
    let content = choice
        .pointer("/message/content")
        .and_then(Value::as_str)
        .ok_or("The provider did not return a rewrite.")?
        .trim();
    let content = content
        .strip_prefix("```json")
        .or_else(|| content.strip_prefix("```"))
        .and_then(|body| body.strip_suffix("```"))
        .unwrap_or(content);
    let parsed: Value = serde_json::from_str(content)
        .map_err(|_| "The model did not return a complete rewrite. Your draft is still here.")?;
    let serious = parsed.get("serious").and_then(Value::as_bool);
    if serious == Some(true) {
        return Ok(Rewrite {
            text: original.to_owned(),
            allows_decoration: false,
            joke: None,
        });
    }
    let text = parsed
        .get("rewritten")
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty())
        .map(str::to_owned)
        .ok_or("The model returned an empty rewrite. Your draft is still here.")?;
    let joke = parsed
        .get("easter_egg_joke")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|line| {
            !line.is_empty()
                && line.chars().count() <= 160
                && !line.chars().any(char::is_control)
                && !line.contains(['<', '>'])
                && !line.contains("://")
        })
        .map(str::to_owned);
    Ok(Rewrite {
        text,
        allows_decoration: serious == Some(false),
        joke,
    })
}

fn apply_persona_easter_egg(
    persona_name: &str,
    original: &str,
    rewritten: &str,
    timestamp: i64,
    after_conversation_pause: bool,
) -> String {
    if rewritten.trim() == original.trim() {
        return rewritten.to_owned();
    }

    let persona = normalize_trigger_text(persona_name);
    let source = normalize_trigger_text(original);
    let has = |phrase: &str| contains_trigger(&source, phrase);

    if persona == "julius caesar" && (has("i came i saw i conquered") || has("veni vidi vici")) {
        return append_easter_egg(rewritten, "veni, vidi, vici");
    }

    if persona == "sherlock holmes" {
        if has("221b") || has("elementary") || has("watson") {
            return append_easter_egg(rewritten, "Case 221B, clue noted.");
        }
        if has("watched") || has("missing") || has("cant explain") || has("can t explain") {
            return append_easter_egg(
                rewritten,
                "The answer is elementary—if one notices the obvious.",
            );
        }
    }

    if persona == "gandalf" && after_conversation_pause {
        return append_easter_egg(rewritten, "A wizard arrives precisely when it is needed.");
    }

    if persona == "jane austen" && (has("dating") || has("proposal") || has("marriage")) {
        return append_easter_egg(rewritten, "—a matter of some interest in society.");
    }

    let help_request = has("help me")
        || has("help us")
        || has("help with")
        || has("can you help")
        || has("could you help")
        || has("please help")
        || (original.contains('?') && has("help"));
    if persona == "machiavelli"
        && (help_request
            || has("you are great")
            || has("you re great")
            || has("you are brilliant")
            || has("you re brilliant")
            || has("you are wonderful")
            || has("you re wonderful")
            || has("you are excellent")
            || has("you re excellent"))
    {
        return append_easter_egg(rewritten, "in the interest of prudence.");
    }

    if persona == "dracula" && timestamp.rem_euclid(86_400) < 3_600 {
        return append_easter_egg(rewritten, "if you value the night.");
    }

    if persona == "abraham lincoln" && has("long time") {
        let trimmed = rewritten.trim_start();
        if normalize_trigger_text(trimmed).starts_with("it has been many a long moment") {
            return trimmed.to_owned();
        }
        return format!("It has been many a long moment… {trimmed}");
    }

    if persona == "william shakespeare" && (has("goodbye") || has("farewell") || has("leave")) {
        return append_easter_egg(rewritten, "Tomorrow and tomorrow, in shorter terms.");
    }

    let has_negation = [
        "not",
        "no",
        "never",
        "cannot",
        "can t",
        "don t",
        "dont",
        "isn t",
        "aren t",
        "wasn t",
        "weren t",
        "doesn t",
        "didn t",
        "hasn t",
        "haven t",
        "hadn t",
        "won t",
        "wouldn t",
        "shouldn t",
        "couldn t",
        "mustn t",
        "mightn t",
        "neither",
    ]
    .iter()
    .any(|phrase| has(phrase));

    if persona == "winston churchill"
        && !has_negation
        && (has("keep going")
            || has("persist")
            || has("try")
            || has("effort")
            || has("continue")
            || has("give up"))
    {
        return append_easter_egg(rewritten, "we shall proceed.");
    }

    if persona == "confucian" && has("thank you") {
        return append_easter_egg(
            rewritten,
            "Courtesy answered with sincerity completes the exchange.",
        );
    }

    if (persona == "donald trump" || persona == "trump") && !has_negation {
        if has("good") || has("great") || has("excellent") || has("best") {
            return append_easter_egg(rewritten, "the greatest.");
        }
        if has("bad") || has("terrible") || has("awful") || has("disaster") {
            return append_easter_egg(rewritten, "a disaster—possibly the best one.");
        }
    }

    if persona == "dmitri fyodorovich karamazov" {
        let opposing_claims = (has("i love") && has("i hate"))
            || (has("i want") && has("i don t want"))
            || (has("i do") && has("i don t"))
            || (has("is true") && has("is false"))
            || has("yes but no")
            || has("no but yes");
        if opposing_claims {
            return append_easter_egg(rewritten, "and yet, perhaps, both are true.");
        }
    }

    rewritten.to_owned()
}

fn normalize_trigger_text(text: &str) -> String {
    text.to_ascii_lowercase()
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() {
                character
            } else {
                ' '
            }
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn contains_trigger(normalized_text: &str, phrase: &str) -> bool {
    let phrase = normalize_trigger_text(phrase);
    format!(" {normalized_text} ").contains(&format!(" {phrase} "))
}

fn append_easter_egg(rewritten: &str, suffix: &str) -> String {
    let trimmed = rewritten.trim_end();
    let normalized_rewritten = normalize_trigger_text(trimmed);
    let normalized_suffix = normalize_trigger_text(suffix);
    if normalized_rewritten.ends_with(&normalized_suffix) {
        return trimmed.to_owned();
    }
    format!("{trimmed} — {suffix}")
}

#[cfg(test)]
mod easter_egg_tests {
    use super::apply_persona_easter_egg;

    #[test]
    fn adds_caesar_triumph_once() {
        let result = apply_persona_easter_egg(
            "Julius Caesar",
            "I came, I saw, I conquered",
            "The task is complete.",
            12_000,
            false,
        );
        assert_eq!(result, "The task is complete. — veni, vidi, vici");
        let duplicate = apply_persona_easter_egg(
            "Julius Caesar",
            "veni vidi vici",
            "The report ends: veni, vidi, vici",
            12_000,
            false,
        );
        assert_eq!(duplicate, "The report ends: veni, vidi, vici");
    }

    #[test]
    fn sherlock_has_separate_case_and_deduction_triggers() {
        let case = apply_persona_easter_egg(
            "Sherlock Holmes",
            "221B was mentioned.",
            "The address was mentioned.",
            12_000,
            false,
        );
        assert_eq!(case, "The address was mentioned. — Case 221B, clue noted.");
        let deduction = apply_persona_easter_egg(
            "Sherlock Holmes",
            "Something is missing.",
            "A detail is absent.",
            12_000,
            false,
        );
        assert!(deduction.ends_with("The answer is elementary—if one notices the obvious."));
    }

    #[test]
    fn time_and_conversation_triggers_are_gated() {
        let gandalf =
            apply_persona_easter_egg("Gandalf", "I am here.", "I have arrived.", 12_000, true);
        assert!(gandalf.ends_with("A wizard arrives precisely when it is needed."));
        let no_pause =
            apply_persona_easter_egg("Gandalf", "I am here.", "I have arrived.", 12_000, false);
        assert_eq!(no_pause, "I have arrived.");
        let dracula_midnight =
            apply_persona_easter_egg("Dracula", "Hello.", "Good evening.", 1_800, false);
        assert!(dracula_midnight.ends_with("if you value the night."));
        let dracula_noon =
            apply_persona_easter_egg("Dracula", "Hello.", "Good evening.", 43_200, false);
        assert_eq!(dracula_noon, "Good evening.");
    }

    #[test]
    fn adds_requested_textual_triggers() {
        let cases = [
            (
                "Jane Austen",
                "The proposal was unexpected.",
                "The offer was unexpected.",
                "a matter of some interest in society.",
            ),
            (
                "Machiavelli",
                "Could you help me?",
                "Might you assist me?",
                "in the interest of prudence.",
            ),
            (
                "Abraham Lincoln",
                "It has been a long time.",
                "A great while has passed.",
                "It has been many a long moment…",
            ),
            (
                "William Shakespeare",
                "Goodbye for now.",
                "Farewell for now.",
                "Tomorrow and tomorrow, in shorter terms.",
            ),
            (
                "Winston Churchill",
                "Keep going.",
                "Continue.",
                "we shall proceed.",
            ),
            (
                "Confucian",
                "Thank you.",
                "I am grateful.",
                "Courtesy answered with sincerity completes the exchange.",
            ),
            (
                "Donald Trump",
                "That was good.",
                "That was fine.",
                "the greatest.",
            ),
            (
                "Dmitri Fyodorovich Karamazov",
                "I love it, and I hate it.",
                "I adore it, yet I despise it.",
                "and yet, perhaps, both are true.",
            ),
        ];
        for (persona, original, rewritten, expected) in cases {
            let result = apply_persona_easter_egg(persona, original, rewritten, 12_000, false);
            assert!(
                result.contains(expected),
                "{persona} did not add its Easter egg: {result}"
            );
        }
    }

    #[test]
    fn serious_messages_are_not_modified() {
        let original = "I am afraid and need help.";
        let result = apply_persona_easter_egg("Machiavelli", original, original, 1_800, true);
        assert_eq!(result, original);
    }

    #[test]
    fn skips_unrelated_and_negated_triggers() {
        let unrelated = apply_persona_easter_egg(
            "Machiavelli",
            "Please send the file.",
            "Send the file.",
            12_000,
            false,
        );
        assert_eq!(unrelated, "Send the file.");

        let negated_churchill = apply_persona_easter_egg(
            "Winston Churchill",
            "We won't give up.",
            "We shall not surrender.",
            12_000,
            false,
        );
        assert_eq!(negated_churchill, "We shall not surrender.");

        let negated_trump = apply_persona_easter_egg(
            "Donald Trump",
            "It isn't good.",
            "It is not good.",
            12_000,
            false,
        );
        assert_eq!(negated_trump, "It is not good.");
    }
}

fn provider_error_cause(status: u16, body: &str) -> String {
    let parsed = serde_json::from_str::<Value>(body).ok();
    let detail = parsed
        .as_ref()
        .and_then(|v| v.pointer("/error/message").and_then(Value::as_str))
        .unwrap_or(body)
        .trim();
    let lower = detail.to_ascii_lowercase();
    if status == 402
        || ["insufficient", "credit", "quota", "billing"]
            .iter()
            .any(|term| lower.contains(term))
    {
        return "insufficient AI credits".into();
    }
    let concise: String = detail.chars().take(280).collect();
    if concise.is_empty() {
        format!("AI provider returned HTTP {status}")
    } else {
        format!("AI provider error (HTTP {status}): {concise}")
    }
}

async fn record_usage(
    state: &AppState,
    user_id: &str,
    provider_id: &str,
    input_tokens: i64,
    output_tokens: i64,
    cost: f64,
    succeeded: bool,
    error: &str,
) -> Result<(), ApiError> {
    sqlx::query("INSERT INTO usage_events(id,user_id,provider_id,input_tokens,output_tokens,estimated_cost,succeeded,error,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(Uuid::new_v4().to_string()).bind(user_id).bind(provider_id).bind(input_tokens).bind(output_tokens).bind(cost).bind(if succeeded { 1_i64 } else { 0_i64 }).bind(error).bind(now())
        .execute(&state.db).await.map_err(ApiError::internal)?;
    Ok(())
}

async fn recall_message(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let affected = sqlx::query("DELETE FROM messages WHERE id=? AND sender_id=?")
        .bind(id)
        .bind(user.id)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?
        .rows_affected();
    if affected == 0 {
        return Err(ApiError::not_found());
    }
    Ok(Json(json!({"ok":true})))
}

async fn list_providers(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    let rows = sqlx::query_as::<_, (String,String,String,String,f64,f64,i64,i64)>("SELECT id,name,base_url,model,input_cost_million,output_cost_million,enabled,is_default FROM providers WHERE enabled=1 ORDER BY created_at DESC,id DESC")
        .fetch_all(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(
        json!({"providers":rows.into_iter().map(|(id,name,base_url,model,input_cost,output_cost,enabled,is_default)| json!({"id":id,"name":name,"base_url":base_url,"model":model,"input_cost_million":input_cost,"output_cost_million":output_cost,"enabled":enabled!=0,"is_default":is_default!=0,"key_saved":true})).collect::<Vec<_>>()}),
    ))
}

async fn add_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ProviderInput>,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    if input.name.trim().is_empty()
        || input.model.trim().is_empty()
        || input.api_key.trim().is_empty()
    {
        return Err(ApiError::bad(
            "Provider name, model, and API key are required",
        ));
    }
    let input_cost = input.input_cost_million.unwrap_or(0.0);
    let output_cost = input.output_cost_million.unwrap_or(0.0);
    if !input_cost.is_finite() || !output_cost.is_finite() || input_cost < 0.0 || output_cost < 0.0
    {
        return Err(ApiError::bad("Token prices must be zero or greater"));
    }
    let base_url = input.base_url.trim().trim_end_matches('/');
    if !(base_url.starts_with("https://")
        || base_url.starts_with("http://localhost")
        || base_url.starts_with("http://127.0.0.1"))
    {
        return Err(ApiError::bad(
            "Use an HTTPS provider URL, or localhost for a local model",
        ));
    }
    let encrypted =
        encrypt_secret(&state.secret, input.api_key.trim()).map_err(ApiError::internal)?;
    let id = Uuid::new_v4().to_string();
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    sqlx::query("UPDATE providers SET is_default=0")
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    sqlx::query("INSERT INTO providers(id,name,base_url,model,encrypted_key,input_cost_million,output_cost_million,enabled,is_default,created_at) VALUES(?,?,?,?,?,?,?,1,1,?)")
        .bind(&id).bind(input.name.trim()).bind(base_url).bind(input.model.trim()).bind(encrypted)
        .bind(input_cost).bind(output_cost).bind(now())
        .execute(&mut *tx).await.map_err(ApiError::internal)?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(Json(json!({"id":id,"key_saved":true,"is_default":true})))
}

async fn set_default_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    sqlx::query("UPDATE providers SET is_default=0")
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    let updated = sqlx::query("UPDATE providers SET is_default=1 WHERE id=? AND enabled=1")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?
        .rows_affected();
    if updated == 0 {
        return Err(ApiError::not_found());
    }
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(Json(json!({"ok":true})))
}

async fn remove_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    // Keep the row for past and in-flight usage records, and erase the stored key.
    let removed = sqlx::query(
        "UPDATE providers SET enabled=0,is_default=0,encrypted_key='' WHERE id=? AND enabled=1",
    )
    .bind(id)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?
    .rows_affected();
    if removed == 0 {
        return Err(ApiError::not_found());
    }
    sqlx::query(
        "UPDATE providers SET is_default=1 WHERE id=(
           SELECT id FROM providers WHERE enabled=1 ORDER BY created_at DESC,id DESC LIMIT 1
         ) AND NOT EXISTS(SELECT 1 FROM providers WHERE enabled=1 AND is_default=1)",
    )
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(Json(json!({"ok":true})))
}

async fn admin_usage(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    let totals = sqlx::query_as::<_, (i64,i64,i64,f64,i64,i64)>("SELECT COUNT(*),COALESCE(SUM(input_tokens),0),COALESCE(SUM(output_tokens),0),COALESCE(SUM(estimated_cost),0.0),COALESCE(SUM(CASE WHEN succeeded=0 THEN 1 ELSE 0 END),0),COALESCE(SUM(CASE WHEN succeeded=1 THEN 1 ELSE 0 END),0) FROM usage_events")
        .fetch_one(&state.db).await.map_err(ApiError::internal)?;
    let by_provider = sqlx::query_as::<_, (String,String,i64,i64,i64,f64)>("SELECT COALESCE(p.id,''),COALESCE(p.name,'Removed provider'),COUNT(*),COALESCE(SUM(e.input_tokens),0),COALESCE(SUM(e.output_tokens),0),COALESCE(SUM(e.estimated_cost),0.0) FROM usage_events e LEFT JOIN providers p ON p.id=e.provider_id GROUP BY e.provider_id ORDER BY COUNT(*) DESC")
        .fetch_all(&state.db).await.map_err(ApiError::internal)?;
    let by_user = sqlx::query_as::<_, (String,String,i64,i64,i64,f64)>("SELECT u.id,u.username,COUNT(*),COALESCE(SUM(e.input_tokens),0),COALESCE(SUM(e.output_tokens),0),COALESCE(SUM(e.estimated_cost),0.0) FROM usage_events e JOIN users u ON u.id=e.user_id GROUP BY e.user_id ORDER BY COUNT(*) DESC")
        .fetch_all(&state.db).await.map_err(ApiError::internal)?;
    let recent_errors = sqlx::query_as::<_, (String, String, String, i64)>("SELECT u.username,COALESCE(p.name,'Provider removed'),e.error,e.created_at FROM usage_events e JOIN users u ON u.id=e.user_id LEFT JOIN providers p ON p.id=e.provider_id WHERE e.succeeded=0 ORDER BY e.created_at DESC LIMIT 20")
        .fetch_all(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(
        json!({"totals":{"calls":totals.0,"input_tokens":totals.1,"output_tokens":totals.2,"estimated_cost":totals.3,"failures":totals.4,"successes":totals.5},"by_provider":by_provider.into_iter().map(|(id,name,calls,input,output,cost)| json!({"id":id,"name":name,"calls":calls,"input_tokens":input,"output_tokens":output,"estimated_cost":cost})).collect::<Vec<_>>(),"by_user":by_user.into_iter().map(|(id,username,calls,input,output,cost)| json!({"id":id,"username":username,"calls":calls,"input_tokens":input,"output_tokens":output,"estimated_cost":cost})).collect::<Vec<_>>(),"recent_errors":recent_errors.into_iter().map(|(username,provider,error,created_at)| json!({"username":username,"provider":provider,"error":error,"created_at":created_at})).collect::<Vec<_>>()}),
    ))
}

async fn admin_users(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    let rows = sqlx::query_as::<_, (String, String, i64, i64, i64)>(
        "SELECT id,username,is_admin,disabled,created_at FROM users ORDER BY created_at",
    )
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(
        json!({"users":rows.into_iter().map(|(id,username,is_admin,disabled,created_at)| json!({"id":id,"username":username,"is_admin":is_admin!=0,"disabled":disabled!=0,"created_at":created_at})).collect::<Vec<_>>()}),
    ))
}

#[derive(Deserialize)]
struct UserUpdate {
    disabled: bool,
}

async fn update_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(input): Json<UserUpdate>,
) -> Result<Json<Value>, ApiError> {
    let admin = admin_user(&state, &headers).await?;
    if admin.id == id && input.disabled {
        return Err(ApiError::bad("You cannot disable your own admin account"));
    }
    let affected = sqlx::query("UPDATE users SET disabled=? WHERE id=?")
        .bind(if input.disabled { 1_i64 } else { 0_i64 })
        .bind(&id)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?
        .rows_affected();
    if affected == 0 {
        return Err(ApiError::not_found());
    }
    if input.disabled {
        sqlx::query("DELETE FROM sessions WHERE user_id=?")
            .bind(id)
            .execute(&state.db)
            .await
            .map_err(ApiError::internal)?;
    }
    Ok(Json(json!({"ok":true})))
}

async fn admin_personas(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    let rows = sqlx::query_as::<_, (String,String,String,String,String)>("SELECT p.id,p.name,p.era_place,p.description,COALESCE(u.username,'Parlour') FROM personas p LEFT JOIN users u ON u.id=p.owner_id WHERE p.visibility='shared' ORDER BY p.name")
        .fetch_all(&state.db).await.map_err(ApiError::internal)?;
    Ok(Json(
        json!({"personas":rows.into_iter().map(|(id,name,era_place,description,owner)| json!({"id":id,"name":name,"era_place":era_place,"description":description,"owner":owner})).collect::<Vec<_>>()}),
    ))
}

async fn delete_shared_persona(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    let affected = sqlx::query("DELETE FROM personas WHERE id=? AND visibility='shared'")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?
        .rows_affected();
    if affected == 0 {
        return Err(ApiError::not_found());
    }
    Ok(Json(json!({"ok":true})))
}
