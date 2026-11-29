use std::{fs, io, path::Path as FilePath, sync::LazyLock};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, header},
    response::{IntoResponse, Response},
    routing::{get, put},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use uuid::Uuid;

use super::{ApiError, AppState, ensure_member, personas, signed_in_user};

mod avatar_profiles;
mod codex_portrait;
mod image_provider;

const MAX_PORTRAIT_BYTES: usize = 2 * 1024 * 1024;

#[derive(Clone)]
pub(crate) struct SilverAvatar {
    owner_id: Uuid,
    neutral: Bytes,
    smile: Bytes,
    cape: Option<[Bytes; 2]>,
}

impl SilverAvatar {
    pub(crate) fn load(directory: &FilePath) -> io::Result<Option<Self>> {
        let owner = match fs::read_to_string(directory.join("owner-id")) {
            Ok(owner) => owner,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        Ok(Some(Self {
            owner_id: owner.trim().parse().map_err(io::Error::other)?,
            neutral: fs::read(directory.join("silver-head-neutral.webp"))?.into(),
            smile: fs::read(directory.join("silver-head-smile.webp"))?.into(),
            cape: fs::read(directory.join("silver-cape-neutral.webp"))
                .and_then(|neutral| {
                    fs::read(directory.join("silver-cape-smile.webp"))
                        .map(|smile| [neutral.into(), smile.into()])
                })
                .ok(),
        }))
    }

    fn belongs_to(&self, user_id: &str) -> bool {
        user_id.parse::<Uuid>().is_ok_and(|id| id == self.owner_id)
    }

    fn profile_id(&self) -> String {
        format!("silver-{}", self.owner_id)
    }

    pub(crate) async fn import_profile(&self, db: &sqlx::SqlitePool) -> sqlx::Result<()> {
        avatar_profiles::import_silver(db, self).await
    }
}

#[derive(Deserialize)]
struct LibraryEntry {
    id: String,
}

static CHARACTER_LIBRARY: LazyLock<Vec<LibraryEntry>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../public/visual/characters/index.json"))
        .expect("The visual character catalogue must be valid JSON")
});

fn selectable_character(id: &str) -> bool {
    matches!(id, "generated" | "auburn" | "custom")
        || CHARACTER_LIBRARY.iter().any(|entry| entry.id == id)
}

pub(super) fn routes() -> Router<AppState> {
    Router::new()
        .merge(avatar_profiles::routes())
        .merge(image_provider::routes())
        .route("/conversations/{id}/scene", get(cast))
        .route("/conversations/{id}/scene/backdrop", put(set_backdrop))
        .route("/conversations/{id}/scene/expression", put(set_expression))
        .route(
            "/conversations/{id}/scene/portraits/{user_id}/{outfit}/{expression}",
            get(portrait),
        )
        .route("/scene/character", put(choose_character))
        .route(
            "/scene/portraits/{outfit}/{expression}",
            put(upload_portrait)
                .delete(remove_portrait)
                .layer(DefaultBodyLimit::max(MAX_PORTRAIT_BYTES)),
        )
}

#[derive(FromRow)]
struct CastMember {
    id: String,
    username: String,
    character: Option<String>,
    expression: String,
    persona_id: Option<String>,
    persona: Option<String>,
    typography: Option<String>,
    profile_id: Option<String>,
}

#[derive(FromRow, Serialize)]
struct PortraitSlot {
    user_id: String,
    outfit: String,
    expression: String,
    revision: String,
}

#[derive(Serialize)]
struct Costume {
    cut: &'static str,
    hue: u16,
    badge: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    artwork: Option<&'static str>,
}

fn costume(member: &CastMember, name: &str, outfit: &str) -> Costume {
    let (cut, hue, badge, artwork) = match name {
        "confucian" | "confucius" => ("scholar", 0, "❋", None),
        "whale" => ("scholar", 0, "✦", Some("ocean-scholar")),
        "jane austen" => ("regency", 0, "✿", None),
        "regency wit" => ("regency", 0, "❧", Some("regency-wit")),
        "william shakespeare" => ("doublet", 0, "✦", None),
        "renaissance player" => ("doublet", 0, "◆", Some("renaissance-player")),
        "julius caesar" => ("toga", 0, "✶", None),
        "socrates" => ("toga", 0, "◇", Some("socrates")),
        "sherlock holmes" => ("detective", 0, "◈", None),
        "winston churchill" => ("detective", 0, "✪", Some("churchill")),
        "donald trump" | "trump" => ("suit", 0, "◆", None),
        "abraham lincoln" => ("suit", 0, "✪", Some("lincoln")),
        "gandalf" => ("wizard", 0, "✧", None),
        "yoda" => ("wizard", 0, "✹", Some("yoda")),
        "dracula" => ("gothic", 0, "♦", None),
        "dmitri fyodorovich karamazov" | "dmitri karamazov" => {
            ("gothic", 0, "✴", Some("karamazov"))
        }
        "beethoven" | "ludwig van beethoven" => ("concert", 0, "♪", None),
        "machiavelli" => ("regency", 0, "♜", Some("machiavelli")),
        "oscar wilde" => ("concert", 0, "❁", Some("wilde")),
        _ => {
            let cuts: &[&str] = match outfit {
                "period" => &["scholar", "regency", "doublet", "concert", "toga"],
                "fantasy" => &["wizard", "gothic"],
                _ => &["suit", "detective"],
            };
            let marks = ["✦", "✿", "✶", "◇", "❋", "✴", "◈", "✧"];
            let seed = Sha256::digest(
                member
                    .persona_id
                    .as_deref()
                    .unwrap_or(&member.id)
                    .as_bytes(),
            );
            let hue = u16::from_be_bytes([seed[1], seed[2]]) % 360;
            (
                cuts[usize::from(seed[0]) % cuts.len()],
                hue,
                marks[usize::from(seed[3]) % marks.len()],
                None,
            )
        }
    };
    Costume {
        cut,
        hue,
        badge,
        artwork,
    }
}

async fn cast(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(conversation_id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let viewer = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &conversation_id, &viewer.id).await?;
    let backdrop = sqlx::query_scalar::<_, String>(
        "SELECT backdrop FROM visual_scene_backdrops WHERE conversation_id=?",
    )
    .bind(&conversation_id)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let members = sqlx::query_as::<_, CastMember>(
        "SELECT u.id, u.username, vc.character, p.id AS persona_id, p.name AS persona, p.typography, ap.id AS profile_id,
                COALESCE(ve.expression, 'auto') AS expression
         FROM conversation_members m JOIN users u ON u.id=m.user_id
         JOIN conversations c ON c.id=m.conversation_id
         LEFT JOIN visual_selected_characters vc ON vc.user_id=u.id
         LEFT JOIN visual_avatar_profiles ap ON ap.user_id=u.id AND vc.character='profile:'||ap.id
         LEFT JOIN visual_expressions ve ON ve.conversation_id=m.conversation_id AND ve.user_id=m.user_id
         LEFT JOIN personas p ON p.id=m.persona_id
         WHERE m.conversation_id=? AND u.disabled=0
         ORDER BY (u.id=c.created_by) DESC, u.username COLLATE NOCASE",
    )
    .bind(&conversation_id)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let portraits = sqlx::query_as::<_, PortraitSlot>(
        "SELECT vp.user_id, vp.outfit, vp.expression, vp.revision
         FROM visual_all_portraits vp JOIN conversation_members m ON m.user_id=vp.user_id
         JOIN users u ON u.id=m.user_id
         WHERE m.conversation_id=? AND u.disabled=0 AND
             (vp.user_id=? OR EXISTS (SELECT 1 FROM visual_selected_characters vc
                 WHERE vc.user_id=vp.user_id AND vc.character='custom'))
         ORDER BY vp.user_id, vp.outfit, vp.expression",
    )
    .bind(&conversation_id)
    .bind(&viewer.id)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let profiles = avatar_profiles::own_profiles(&state, &viewer.id).await?;
    let profile_portraits = avatar_profiles::cast_portraits(&state, &conversation_id).await?;
    let cast = members
        .into_iter()
        .map(|member| {
            let appearance = personas::appearance(
                member.persona.as_deref().unwrap_or_default(),
                member.typography.as_deref().unwrap_or_default(),
            );
            let name = personas::normalize_words(member.persona.as_deref().unwrap_or_default());
            let outfit = match (appearance, name.as_str()) {
                ("arcane" | "nocturne", _) | (_, "yoda") => "fantasy",
                ("roman" | "ink" | "music" | "classical", _) | (_, "whale") => "period",
                _ => "modern",
            };
            let character = member.character.as_deref().filter(|id| {
                selectable_character(id) || member.profile_id.is_some() || (*id == "silver" && state.silver.as_ref().is_some_and(|avatar| avatar.belongs_to(&member.id)))
            }).unwrap_or("generated");
            let costume = costume(&member, &name, outfit);
            let silver_cape = character == "silver" && state.silver.as_ref().is_some_and(|avatar| avatar.cape.is_some());
            let seed = Sha256::digest(member.id.as_bytes());
            json!({"id":member.id,"username":member.username,"outfit":outfit,"character":character,"expression":member.expression,
            "costume":costume, "silver_cape":silver_cape, "profile_id":member.profile_id, "avatar":{
                "sprite": seed[0] % 4, "hair_hue": u16::from_be_bytes([seed[1],seed[2]]) % 360,
                "accent_hue": u16::from_be_bytes([seed[3],seed[4]]) % 360, "clip": seed[5] % 4
            }})
        })
        .collect::<Vec<_>>();
    let private_silver = state.silver.as_ref().is_some_and(|avatar| {
        avatar.belongs_to(&viewer.id)
            && !profiles
                .iter()
                .any(|profile| profile.id == avatar.profile_id())
    });
    let image_provider = image_provider::configured(&state).await?;
    Ok(Json(
        json!({"cast":cast,"backdrop":backdrop.as_deref().unwrap_or("observatory"),"portraits":portraits,"private_silver":private_silver,"image_provider":image_provider,"costume_portraits":true,"profiles":profiles,"profile_portraits":profile_portraits}),
    ))
}

#[derive(Deserialize)]
struct CharacterChoice {
    character: String,
}

#[derive(Deserialize)]
struct ExpressionChoice {
    expression: String,
}

#[derive(Deserialize)]
struct BackdropChoice {
    backdrop: String,
}

async fn set_backdrop(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(conversation_id): Path<String>,
    Json(choice): Json<BackdropChoice>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &conversation_id, &user.id).await?;
    if !matches!(
        choice.backdrop.as_str(),
        "observatory" | "glasshouse" | "harbour" | "courtyard" | "mountain-village"
    ) {
        return Err(ApiError::bad("Choose an available scene backdrop."));
    }
    sqlx::query(
        "INSERT INTO visual_scene_backdrops(conversation_id,backdrop) VALUES(?,?)
         ON CONFLICT(conversation_id) DO UPDATE SET backdrop=excluded.backdrop",
    )
    .bind(&conversation_id)
    .bind(&choice.backdrop)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(json!({"backdrop":choice.backdrop})))
}

async fn set_expression(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(conversation_id): Path<String>,
    Json(choice): Json<ExpressionChoice>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &conversation_id, &user.id).await?;
    if !matches!(choice.expression.as_str(), "auto" | "neutral" | "smile") {
        return Err(ApiError::bad(
            "Choose Auto, Neutral, or Smile for your expression.",
        ));
    }
    sqlx::query(
        "INSERT INTO visual_expressions(conversation_id,user_id,expression) VALUES(?,?,?)
         ON CONFLICT(conversation_id,user_id) DO UPDATE SET expression=excluded.expression",
    )
    .bind(conversation_id)
    .bind(&user.id)
    .bind(choice.expression)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(json!({"ok":true})))
}

async fn choose_character(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(choice): Json<CharacterChoice>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let mut character = choice.character;
    if character == "silver" {
        if let Some(avatar) = state
            .silver
            .as_ref()
            .filter(|avatar| avatar.belongs_to(&user.id))
        {
            character = format!("profile:{}", avatar.profile_id());
        }
    }
    let profile = if let Some(id) = character.strip_prefix("profile:") {
        avatar_profiles::owns(&state, &user.id, id).await?
    } else {
        false
    };
    if !profile && !selectable_character(&character) {
        return Err(ApiError::bad("Choose one of the available characters."));
    }
    let result = sqlx::query(
        "INSERT INTO visual_avatar_choices(user_id,character)
         SELECT ?,? WHERE ? <> 'custom' OR EXISTS (SELECT 1 FROM visual_all_portraits WHERE user_id=?)
         ON CONFLICT(user_id) DO UPDATE SET character=excluded.character",
    )
    .bind(&user.id)
    .bind(&character)
    .bind(&character)
    .bind(&user.id)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    if result.rows_affected() == 0 {
        return Err(ApiError::bad(
            "Upload a portrait to use a custom character.",
        ));
    }
    Ok(Json(json!({"ok":true})))
}

fn costume_slot(outfit: &str) -> Option<(&str, u16)> {
    let (art, hue) = outfit.strip_prefix("costume-")?.rsplit_once('-')?;
    let value = hue.parse::<u16>().ok().filter(|value| *value < 360)?;
    if hue != value.to_string()
        || !matches!(
            art,
            "scholar"
                | "regency"
                | "doublet"
                | "toga"
                | "detective"
                | "suit"
                | "wizard"
                | "gothic"
                | "concert"
                | "ocean-scholar"
                | "regency-wit"
                | "renaissance-player"
                | "socrates"
                | "churchill"
                | "lincoln"
                | "yoda"
                | "karamazov"
                | "machiavelli"
                | "wilde"
        )
    {
        return None;
    }
    Some((art, value))
}

fn portrait_table(outfit: &str, expression: &str) -> Result<&'static str, ApiError> {
    let table = match (outfit, expression) {
        ("base", "neutral" | "smile") => "visual_avatar_heads",
        ("modern" | "period" | "fantasy", "neutral" | "smile") => "visual_portraits",
        (costume, "neutral" | "smile") if costume_slot(costume).is_some() => {
            "visual_costume_portraits"
        }
        _ => {
            return Err(ApiError::bad(
                "Choose a wardrobe and expression for the portrait.",
            ));
        }
    };
    Ok(table)
}

async fn upload_portrait(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((outfit, expression)): Path<(String, String)>,
    png: Bytes,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let table = portrait_table(&outfit, &expression)?;
    validate_portrait_png(&png)?;
    let revision = Uuid::new_v4().simple();
    let revision = if headers
        .get("x-parlour-prepared-portrait")
        .is_some_and(|value| value == "1")
    {
        format!("prepared-{revision}")
    } else {
        revision.to_string()
    };
    sqlx::query(&format!(
        "INSERT INTO {table} (user_id,outfit,expression,revision,png) VALUES (?,?,?,?,?)
         ON CONFLICT(user_id,outfit,expression) DO UPDATE SET revision=excluded.revision,png=excluded.png",
    ))
    .bind(&user.id)
    .bind(outfit)
    .bind(expression)
    .bind(revision)
    .bind(png.as_ref())
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(json!({"ok":true})))
}

fn validate_portrait_png(png: &[u8]) -> Result<(), ApiError> {
    if png.len() >= 45
        && png.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR")
        && png.ends_with(b"\0\0\0\0IEND\xaeB\x60\x82")
        && png[16..24]
            .chunks_exact(4)
            .all(|dimension| (1..=640).contains(&u32::from_be_bytes(dimension.try_into().unwrap())))
    {
        Ok(())
    } else {
        Err(ApiError::bad(
            "Upload a PNG portrait up to 640 pixels on each side.",
        ))
    }
}

async fn remove_portrait(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((outfit, expression)): Path<(String, String)>,
) -> Result<Json<Value>, ApiError> {
    let user = signed_in_user(&state, &headers).await?;
    let table = portrait_table(&outfit, &expression)?;
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    sqlx::query(&format!(
        "DELETE FROM {table} WHERE user_id=? AND outfit=? AND expression=?"
    ))
    .bind(&user.id)
    .bind(outfit)
    .bind(expression)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?;
    sqlx::query(
        "INSERT INTO visual_avatar_choices(user_id,character)
         SELECT user_id,'generated' FROM visual_selected_characters WHERE user_id=? AND character='custom'
         AND NOT EXISTS (SELECT 1 FROM visual_all_portraits WHERE user_id=?)
         ON CONFLICT(user_id) DO UPDATE SET character=excluded.character",
    )
    .bind(&user.id)
    .bind(&user.id)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(Json(json!({"ok":true})))
}

async fn portrait(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((conversation_id, user_id, outfit, expression)): Path<(String, String, String, String)>,
) -> Result<Response, ApiError> {
    let viewer = signed_in_user(&state, &headers).await?;
    ensure_member(&state, &conversation_id, &viewer.id).await?;
    if matches!(outfit.as_str(), "silver" | "silver-cape") {
        let avatar = state
            .silver
            .as_ref()
            .filter(|avatar| avatar.belongs_to(&user_id))
            .ok_or_else(ApiError::not_found)?;
        if viewer.id != user_id
            && !sqlx::query_scalar::<_, bool>(
                "SELECT EXISTS(SELECT 1 FROM conversation_members m JOIN users u ON u.id=m.user_id
              JOIN visual_selected_characters vc ON vc.user_id=u.id AND vc.character IN ('silver',?)
              WHERE m.conversation_id=? AND u.id=? AND u.disabled=0)",
            )
            .bind(format!("profile:{}", avatar.profile_id()))
            .bind(&conversation_id)
            .bind(&user_id)
            .fetch_one(&state.db)
            .await
            .map_err(ApiError::internal)?
        {
            return Err(ApiError::not_found());
        }
        let bytes = match (outfit.as_str(), expression.as_str()) {
            ("silver", "neutral") => avatar.neutral.clone(),
            ("silver", "smile") => avatar.smile.clone(),
            ("silver-cape", "neutral" | "smile") => {
                avatar.cape.as_ref().ok_or_else(ApiError::not_found)?
                    [usize::from(expression == "smile")]
                .clone()
            }
            _ => return Err(ApiError::not_found()),
        };
        return Ok(image_response("image/webp", bytes));
    }
    portrait_table(&outfit, &expression)?;
    let png = sqlx::query_scalar::<_, Vec<u8>>(
        "SELECT vp.png FROM visual_all_portraits vp
         JOIN conversation_members m ON m.user_id=vp.user_id JOIN users u ON u.id=m.user_id
         WHERE m.conversation_id=? AND u.disabled=0 AND vp.user_id=? AND vp.outfit=? AND vp.expression=?
           AND (vp.user_id=? OR EXISTS (SELECT 1 FROM visual_selected_characters vc
               WHERE vc.user_id=vp.user_id AND vc.character='custom'))",
    )
    .bind(conversation_id).bind(user_id).bind(outfit).bind(expression).bind(viewer.id)
    .fetch_optional(&state.db).await.map_err(ApiError::internal)?.ok_or_else(ApiError::not_found)?;
    Ok(image_response("image/png", png.into()))
}

fn image_response(content_type: &'static str, bytes: Bytes) -> Response {
    (
        [
            (header::CONTENT_TYPE, content_type),
            (header::CACHE_CONTROL, "private, no-store"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        bytes,
    )
        .into_response()
}
