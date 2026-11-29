use std::{fs, time::Duration};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use tokio::{sync::Semaphore, time::timeout};

use super::{
    MAX_PORTRAIT_BYTES, codex_portrait, costume_slot, image_response, portrait_table,
    validate_portrait_png,
};
use crate::{
    AppState,
    api::{ApiError, admin_user, signed_in_user},
};

const PORTRAIT_PROMPT: &str = include_str!("../../../prompts/portrait-template.md");
static DRAWING: Semaphore = Semaphore::const_new(1);

pub(super) fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/admin/image-provider",
            get(settings).put(enable).delete(disable),
        )
        .route(
            "/scene/portraits/{outfit}/{expression}/draw",
            post(draw).layer(DefaultBodyLimit::max(MAX_PORTRAIT_BYTES)),
        )
}

pub(super) async fn configured(state: &AppState) -> Result<bool, ApiError> {
    sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM visual_codex_drawing WHERE id=1)")
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)
}

async fn settings(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    admin_user(&state, &headers).await?;
    Ok(Json(
        json!({"configured":configured(&state).await?,"provider":"Codex"}),
    ))
}

async fn enable(State(state): State<AppState>, headers: HeaderMap) -> Result<StatusCode, ApiError> {
    admin_user(&state, &headers).await?;
    timeout(Duration::from_secs(20), codex_portrait::check())
        .await
        .map_err(|_| codex_unavailable())?
        .map_err(|_| codex_unavailable())?;
    sqlx::query("INSERT OR IGNORE INTO visual_codex_drawing(id) VALUES(1)")
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn disable(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<StatusCode, ApiError> {
    admin_user(&state, &headers).await?;
    sqlx::query("DELETE FROM visual_codex_drawing WHERE id=1")
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn draw(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((outfit, expression)): Path<(String, String)>,
    png: Bytes,
) -> Result<Response, ApiError> {
    signed_in_user(&state, &headers).await?;
    portrait_table(&outfit, &expression)?;
    validate_portrait_png(&png)?;
    if !configured(&state).await? {
        return Err(ApiError::bad("Codex avatar drawing is disabled."));
    }
    let _drawing = DRAWING.try_acquire().map_err(|_| {
        ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "Codex is drawing another avatar. Try again when it finishes.".into(),
        )
    })?;
    let pose = if expression == "smile" {
        "a warm, natural smile"
    } else {
        "a calm, neutral expression"
    };
    let mut images = vec![
        json!({"type":"image","url":format!("data:image/png;base64,{}",STANDARD.encode(&png))}),
    ];
    let prompt = if let Some((art, hue)) = costume_slot(&outfit) {
        if expression == "smile"
            && headers
                .get("x-parlour-expression-edit")
                .is_some_and(|value| value == "1")
        {
            "Edit this approved neutral bust to give the character a warm, natural smile. Keep their identity, colours, neck, hair, position, shoulders, clothes, lighting, framing and alpha silhouette identical. Change only the facial expression. Return the same single transparent bust.".to_string()
        } else {
            let garment = fs::read(format!("public/visual/costume-{art}.webp"))
                .map_err(ApiError::internal)?;
            images.push(
                json!({"type":"image","url":format!("data:image/webp;base64,{}",STANDARD.encode(garment))}),
            );
            let palette = if hue == 0 {
                "Keep the outfit colours from the second reference.".to_string()
            } else {
                format!(
                    "Shift the colours of the outfit only by {hue} degrees around the colour wheel compared with the second reference."
                )
            };
            format!(
                "{PORTRAIT_PROMPT}\nThe first image defines the character. The second shows the selected costume. Use its collar shape, shoulder silhouette, and fabric details. Draw them together as a single front-facing upper-body portrait. Fit the collar around a naturally shaded neck. Let hair fall naturally over or behind the shoulder fabric. Use the same line weight and lighting on the face and clothes. {palette} Use {pose}."
            )
        }
    } else {
        let framing = match outfit.as_str() {
            "base" => {
                "Draw only the head and a short bare neck. End the neck above the shoulders so costumes can fit behind it."
            }
            "modern" => {
                "Draw a waist-up portrait in a modern outfit. Preserve the reference clothing if it suits a modern scene."
            }
            "period" => {
                "Draw a waist-up portrait in a tailored historical outfit. Preserve the reference clothing if it suits a period scene."
            }
            "fantasy" => {
                "Draw a waist-up portrait in a fantasy outfit. Preserve the reference clothing if it suits a fantasy scene."
            }
            _ => unreachable!("portrait slot was validated"),
        };
        format!("{PORTRAIT_PROMPT}\n{framing}\nUse {pose}.")
    };

    let bytes = timeout(
        Duration::from_secs(240),
        codex_portrait::draw(prompt, images),
    )
    .await
    .map_err(|_| codex_unavailable())?
    .map_err(|error| {
        tracing::warn!(kind = ?error.kind(), "Codex portrait drawing failed");
        codex_unavailable()
    })?;
    Ok(image_response("image/png", bytes.into()))
}

fn codex_unavailable() -> ApiError {
    ApiError(StatusCode::BAD_GATEWAY, "Codex could not draw this portrait. Check that the host's Codex CLI is signed in with ChatGPT, or use your uploaded image.".into())
}
