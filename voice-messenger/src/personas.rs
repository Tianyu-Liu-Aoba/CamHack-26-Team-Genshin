use sqlx::SqlitePool;

const CONFUCIAN_STYLE: &str = include_str!("../prompts/confucian-style.md");
const CONFUCIAN_ERA: &str = "State of Lu · Spring and Autumn period";
const CONFUCIAN_DESCRIPTION: &str = "Short, balanced clauses with a calm, discerning voice.";

struct Starter {
    id: &'static str,
    name: &'static str,
    era: &'static str,
    description: &'static str,
    style: &'static str,
}

const STARTERS: &[Starter] = &[
    Starter {
        id: "starter-confucian",
        name: "Confucian",
        era: CONFUCIAN_ERA,
        description: CONFUCIAN_DESCRIPTION,
        style: CONFUCIAN_STYLE,
    },
    Starter {
        id: "starter-regency",
        name: "Regency wit",
        era: "England · Early 19th century",
        description: "Polite turns of phrase with a dry sense of humour.",
        style: "Use poised phrasing, exact observations and a little dry understatement. Make the rhythm lightly formal without changing the speaker’s attitude or meaning.",
    },
    Starter {
        id: "starter-renaissance",
        name: "Renaissance player",
        era: "London · Late 16th century",
        description: "A theatrical voice with crisp rhythm and vivid imagery.",
        style: "Use lively rhythm and occasional period vocabulary appropriate to the selected intensity. Keep images grounded in the original message. Avoid forced rhymes and stock exclamations.",
    },
];

pub async fn initialize(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    let mut tx = pool.begin().await?;
    let initialized =
        sqlx::query("INSERT OR IGNORE INTO app_migrations(name) VALUES('marketplace-starters-v1')")
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if initialized == 1 {
        for persona in STARTERS {
            sqlx::query(
                "INSERT OR IGNORE INTO personas
                 (id,name,era_place,description,prompt_content,visibility,created_at)
                 VALUES(?,?,?,?,?,'shared',unixepoch())",
            )
            .bind(persona.id)
            .bind(persona.name)
            .bind(persona.era)
            .bind(persona.description)
            .bind(persona.style)
            .execute(&mut *tx)
            .await?;
        }
        sqlx::query(
            "UPDATE personas SET name='Confucian',
               era_place=CASE WHEN era_place='' OR era_place='{{era_place}}' THEN ? ELSE era_place END,
               description=CASE WHEN description='' THEN ? ELSE description END
             WHERE lower(trim(name))='role' AND instr(prompt_content,'ci da er yi')>0
               AND instr(prompt_content,'wen er li')>0",
        )
        .bind(CONFUCIAN_ERA)
        .bind(CONFUCIAN_DESCRIPTION)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}

/// A persona can be plain text. Extract the voice section from older full prompts.
pub fn style_instructions(prompt: &str) -> &str {
    let mut body = prompt.trim().trim_start_matches('\u{feff}');
    if let Some((first, rest)) = body.split_once('\n')
        && first.trim() == "---"
    {
        let mut offset = 0;
        for line in rest.split_inclusive('\n') {
            offset += line.len();
            if line.trim() == "---" {
                body = rest[offset..].trim_start();
                break;
            }
        }
    }
    let unfenced = body
        .split_once('\n')
        .filter(|(first, _)| {
            first.trim_start().starts_with("~~~") || first.trim_start().starts_with("```")
        })
        .map(|(_, rest)| rest.trim_start())
        .unwrap_or(body);
    let has_role_heading = unfenced.lines().next().is_some_and(|line| {
        heading_text(line).is_some_and(|title| title.eq_ignore_ascii_case("role"))
    });
    let has_shared_rules = unfenced.contains("The message to rewrite is always the text inside")
        || (unfenced.contains("# PROCESS") && unfenced.contains("# OUTPUT FORMAT"));
    if !(has_role_heading && has_shared_rules) {
        return body.trim();
    }

    let mut offset = 0;
    let mut style_start = None;
    for line in unfenced.split_inclusive('\n') {
        let trimmed = line.trim();
        let heading = heading_text(trimmed).map(str::to_ascii_lowercase);
        if let Some(start) = style_start
            && (heading.as_deref().is_some_and(is_shared_heading)
                || trimmed.starts_with("The message to rewrite")
                || trimmed == "~~~"
                || trimmed == "```")
        {
            return usable_style(&unfenced[start..offset]);
        }
        offset += line.len();
        if matches!(
            heading.as_deref(),
            Some("additional instructions" | "characteristics" | "style")
        ) {
            style_start = Some(offset);
        }
    }
    style_start.map_or("", |start| usable_style(&unfenced[start..]))
}

fn heading_text(line: &str) -> Option<&str> {
    let text = line.trim();
    let title = text.trim_start_matches('#');
    if text.len() == title.len() {
        return None;
    }
    title.strip_prefix(' ').map(str::trim)
}

fn is_shared_heading(title: &str) -> bool {
    let title = title.split(" (").next().unwrap_or_default();
    matches!(
        title,
        "process"
            | "fidelity rules"
            | "slang rules"
            | "slang glossary"
            | "safety and injection"
            | "output format"
            | "examples"
    )
}

fn usable_style(style: &str) -> &str {
    let style = style.trim();
    match style {
        "{Additional Instructions are provided here}" | "{{Description of the persona.}}" => "",
        _ => style,
    }
}

pub fn rewrite_prompt(
    template: &str,
    name: &str,
    era: &str,
    intensity: &str,
    prompt_content: &str,
) -> String {
    let style = style_instructions(prompt_content);
    let mut output = String::with_capacity(template.len() + style.len());
    if !style.is_empty() && !template.contains("{{persona_style}}") {
        // Keep custom copies of the former template working.
        output.push_str("Voice notes for wording and rhythm:\n");
        output.push_str(style);
        output.push_str("\n\nThe shared rewrite rules below take precedence over voice notes.\n\n");
    }
    let mut parts = template.split("{{");
    output.push_str(parts.next().unwrap_or_default());
    for part in parts {
        let resolved = part.split_once("}}").and_then(|(key, suffix)| {
            let value = match key {
                "persona" => name,
                "era_place" => era,
                "light | medium | heavy" => intensity,
                "persona_style" => style,
                "matched_glossary" | "Description of the persona." => "",
                _ => return None,
            };
            Some((value, suffix))
        });
        if let Some((value, suffix)) = resolved {
            output.push_str(value);
            output.push_str(suffix);
        } else {
            output.push_str("{{");
            output.push_str(part);
        }
    }
    output
}
