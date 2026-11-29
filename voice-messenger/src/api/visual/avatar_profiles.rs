use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, StatusCode, header},
    response::Response,
    routing::{get, patch, post},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use super::{
    MAX_PORTRAIT_BYTES, SilverAvatar, image_response, portrait_table, validate_portrait_png,
};
use crate::{
    AppState,
    api::{ApiError, ensure_member, signed_in_user},
};

pub(super) fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/scene/profiles",
            post(create).layer(DefaultBodyLimit::max(6 * 1024 * 1024)),
        )
        .route("/scene/profiles/{profile_id}", patch(rename))
        .route("/scene/profiles/{profile_id}/reference", get(reference))
        .route(
            "/scene/profiles/{profile_id}/portraits/{outfit}/{expression}",
            axum::routing::put(save_variant)
                .delete(remove_variant)
                .layer(DefaultBodyLimit::max(3 * 1024 * 1024)),
        )
        .route(
            "/conversations/{id}/scene/profiles/{user_id}/{profile_id}/{outfit}/{expression}",
            get(portrait),
        )
}

#[derive(FromRow, Serialize)]
pub(super) struct AvatarProfile {
    pub(super) id: String,
    name: String,
}

pub(super) async fn import_silver(
    db: &sqlx::SqlitePool,
    avatar: &SilverAvatar,
) -> sqlx::Result<()> {
    let owner = avatar.owner_id.to_string();
    let id = avatar.profile_id();
    let mut tx = db.begin().await?;
    let inserted = sqlx::query(
        "INSERT OR IGNORE INTO visual_avatar_profiles(id,user_id,name,reference_png)
         SELECT ?,id,'Silver',? FROM users WHERE id=?",
    )
    .bind(&id)
    .bind(avatar.neutral.as_ref())
    .bind(&owner)
    .execute(&mut *tx)
    .await?;
    if inserted.rows_affected() > 0 {
        for (index, (expression, head)) in [("neutral", &avatar.neutral), ("smile", &avatar.smile)]
            .into_iter()
            .enumerate()
        {
            sqlx::query("INSERT INTO visual_profile_portraits(profile_id,outfit,expression,revision,framed,png) VALUES(?,'base',?,'silver-head-v1',0,?)")
                .bind(&id).bind(expression).bind(head.as_ref()).execute(&mut *tx).await?;
            if let Some(cape) = &avatar.cape {
                sqlx::query("INSERT INTO visual_profile_portraits(profile_id,outfit,expression,revision,framed,png) VALUES(?,'costume-wizard-0',?,'silver-cape-v1',0,?)")
                    .bind(&id).bind(expression).bind(cape[index].as_ref()).execute(&mut *tx).await?;
            }
        }
    }
    sqlx::query(
        "INSERT INTO visual_avatar_choices(user_id,character)
         SELECT ap.user_id,'profile:'||ap.id FROM visual_avatar_profiles ap
         JOIN visual_selected_characters vc ON vc.user_id=ap.user_id AND vc.character='silver'
         WHERE ap.id=? AND ap.user_id=?
         ON CONFLICT(user_id) DO UPDATE SET character=excluded.character",
    )
    .bind(&id)
    .bind(&owner)
    .execute(&mut *tx)
    .await?;
    tx.commit().await
}

#[derive(FromRow, Serialize)]
pub(super) struct ProfilePortrait {
    profile_id: String,
    outfit: String,
    expression: String,
    revision: String,
    framed: bool,
}

pub(super) async fn own_profiles(
    state: &AppState,
    owner: &str,
) -> Result<Vec<AvatarProfile>, ApiError> {
    sqlx::query_as("SELECT id,name FROM visual_avatar_profiles WHERE user_id=? ORDER BY name COLLATE NOCASE,id")
        .bind(owner).fetch_all(&state.db).await.map_err(ApiError::internal)
}

pub(super) async fn cast_portraits(
    state: &AppState,
    room: &str,
) -> Result<Vec<ProfilePortrait>, ApiError> {
    sqlx::query_as(
        "SELECT vp.profile_id,vp.outfit,vp.expression,vp.revision,vp.framed FROM visual_profile_portraits vp
         JOIN visual_avatar_profiles ap ON ap.id=vp.profile_id
         JOIN conversation_members m ON m.user_id=ap.user_id JOIN users u ON u.id=m.user_id
         JOIN visual_selected_characters vc ON vc.user_id=ap.user_id AND vc.character='profile:'||ap.id
         WHERE m.conversation_id=? AND u.disabled=0 ORDER BY vp.outfit,vp.expression",
    ).bind(room).fetch_all(&state.db).await.map_err(ApiError::internal)
}

pub(super) async fn owns(state: &AppState, user_id: &str, id: &str) -> Result<bool, ApiError> {
    sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM visual_avatar_profiles WHERE id=? AND user_id=?)",
    )
    .bind(id)
    .bind(user_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)
}

#[derive(Deserialize)]
struct ProfileName {
    name: String,
}

#[derive(Deserialize)]
struct PortraitImage {
    png: String,
    framed: bool,
}

#[derive(Deserialize)]
struct NewProfile {
    name: String,
    reference: String,
    outfit: String,
    expression: String,
    portrait: PortraitImage,
}

fn valid_name(name: &str) -> Result<&str, ApiError> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 48 || name.chars().any(char::is_control) {
        return Err(ApiError::bad("Enter an avatar name up to 48 characters."));
    }
    Ok(name)
}

fn decode_png(encoded: &str) -> Result<Vec<u8>, ApiError> {
    let image = STANDARD
        .decode(encoded)
        .map_err(|_| ApiError::bad("Could not read the portrait image."))?;
    if image.len() > MAX_PORTRAIT_BYTES {
        return Err(ApiError::bad(
            "The portrait is too large. Choose a smaller image.",
        ));
    }
    validate_portrait_png(&image)?;
    Ok(image)
}

fn validate_slot(outfit: &str, expression: &str) -> Result<(), ApiError> {
    if outfit == "artwork" && matches!(expression, "neutral" | "smile") {
        return Ok(());
    }
    portrait_table(outfit, expression).map(|_| ())
}

async fn create(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<NewProfile>,
) -> Result<(StatusCode, Json<AvatarProfile>), ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let name = valid_name(&input.name)?;
    validate_slot(&input.outfit, &input.expression)?;
    let reference = decode_png(&input.reference)?;
    let portrait = decode_png(&input.portrait.png)?;
    let id = Uuid::new_v4().to_string();
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    sqlx::query(
        "INSERT INTO visual_avatar_profiles(id,user_id,name,reference_png) VALUES(?,?,?,?)",
    )
    .bind(&id)
    .bind(&user.id)
    .bind(name)
    .bind(reference)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?;
    sqlx::query("INSERT INTO visual_profile_portraits(profile_id,outfit,expression,revision,framed,png) VALUES(?,?,?,?,?,?)")
        .bind(&id).bind(input.outfit).bind(input.expression).bind(Uuid::new_v4().to_string())
        .bind(input.portrait.framed).bind(portrait)
        .execute(&mut *tx).await.map_err(ApiError::internal)?;
    sqlx::query("INSERT INTO visual_avatar_choices(user_id,character) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET character=excluded.character")
        .bind(&user.id).bind(format!("profile:{id}"))
        .execute(&mut *tx).await.map_err(ApiError::internal)?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok((
        StatusCode::CREATED,
        Json(AvatarProfile {
            id,
            name: name.to_owned(),
        }),
    ))
}

async fn rename(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(input): Json<ProfileName>,
) -> Result<StatusCode, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let changed = sqlx::query("UPDATE visual_avatar_profiles SET name=? WHERE id=? AND user_id=?")
        .bind(valid_name(&input.name)?)
        .bind(id)
        .bind(&user.id)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    if changed.rows_affected() == 0 {
        return Err(ApiError::not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn reference(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let png: Vec<u8> = sqlx::query_scalar(
        "SELECT reference_png FROM visual_avatar_profiles WHERE id=? AND user_id=?",
    )
    .bind(id)
    .bind(&user.id)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(ApiError::not_found)?;
    Ok(stored_image(png))
}

async fn save_variant(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((id, outfit, expression)): Path<(String, String, String)>,
    Json(input): Json<PortraitImage>,
) -> Result<StatusCode, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    validate_slot(&outfit, &expression)?;
    let insert_only = headers
        .get(header::IF_NONE_MATCH)
        .is_some_and(|value| value == "*");
    let result = sqlx::query(
        "INSERT INTO visual_profile_portraits(profile_id,outfit,expression,revision,framed,png)
         SELECT id,?,?,?,?,? FROM visual_avatar_profiles WHERE id=? AND user_id=?
         ON CONFLICT(profile_id,outfit,expression) DO UPDATE SET revision=excluded.revision,framed=excluded.framed,png=excluded.png WHERE NOT ?",
    ).bind(outfit).bind(expression).bind(Uuid::new_v4().to_string()).bind(input.framed).bind(decode_png(&input.png)?)
        .bind(&id).bind(&user.id).bind(insert_only).execute(&state.db).await.map_err(ApiError::internal)?;
    if result.rows_affected() == 0 {
        if insert_only && owns(&state, &user.id, &id).await? {
            return Ok(StatusCode::PRECONDITION_FAILED);
        }
        return Err(ApiError::not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn remove_variant(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((id, outfit, expression)): Path<(String, String, String)>,
) -> Result<StatusCode, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    validate_slot(&outfit, &expression)?;
    // Keep a marker for removed redraws so switching away and back respects the removal.
    let operation = if expression == "neutral" && super::costume_slot(&outfit).is_some() {
        "UPDATE visual_profile_portraits SET revision='removed',framed=0,png=X''"
    } else {
        "DELETE FROM visual_profile_portraits"
    };
    let changed = sqlx::query(&format!(
        "{operation} WHERE profile_id=? AND outfit=? AND expression=? AND revision<>'removed'
         AND EXISTS(SELECT 1 FROM visual_avatar_profiles ap WHERE ap.id=profile_id AND ap.user_id=?)",
    )).bind(id).bind(outfit).bind(expression).bind(&user.id).execute(&state.db).await.map_err(ApiError::internal)?;
    if changed.rows_affected() == 0 {
        return Err(ApiError::not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn portrait(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((room, user_id, id, outfit, expression)): Path<(String, String, String, String, String)>,
) -> Result<Response, ApiError> {
    let viewer = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &room, &viewer.id).await?;
    validate_slot(&outfit, &expression)?;
    let png: Vec<u8> = sqlx::query_scalar(
        "SELECT vp.png FROM visual_profile_portraits vp JOIN visual_avatar_profiles ap ON ap.id=vp.profile_id
         JOIN conversation_members m ON m.user_id=ap.user_id JOIN users u ON u.id=m.user_id
         WHERE m.conversation_id=? AND u.disabled=0 AND ap.user_id=? AND vp.profile_id=? AND vp.outfit=? AND vp.expression=? AND vp.revision<>'removed'
           AND (ap.user_id=? OR EXISTS(SELECT 1 FROM visual_selected_characters vc WHERE vc.user_id=ap.user_id AND vc.character='profile:'||ap.id))",
    ).bind(room).bind(user_id).bind(id).bind(outfit).bind(expression).bind(&viewer.id)
        .fetch_optional(&state.db).await.map_err(ApiError::internal)?.ok_or_else(ApiError::not_found)?;
    Ok(stored_image(png))
}

fn stored_image(image: Vec<u8>) -> Response {
    let media = if image.starts_with(b"RIFF") && image.get(8..12) == Some(b"WEBP") {
        "image/webp"
    } else {
        "image/png"
    };
    image_response(media, image.into())
}
