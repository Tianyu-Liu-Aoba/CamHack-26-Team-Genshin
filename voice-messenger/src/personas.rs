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

struct BundledPersona {
    id: &'static str,
    name: &'static str,
    notes: &'static str,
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

const BUNDLED_PERSONAS: &[BundledPersona] = &[
    BundledPersona {
        id: "builtin-abraham-lincoln",
        name: "Abraham Lincoln",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Abraham Lincoln.md"),
    },
    BundledPersona {
        id: "builtin-dmitri-karamazov",
        name: "Dmitri Fyodorovich Karamazov",
        notes: include_str!(
            "../../CamHack 26 Out of Sync/Personas/Dmitri Fyodorovich Karamazov.md"
        ),
    },
    BundledPersona {
        id: "builtin-dracula",
        name: "Dracula",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Dracula.md"),
    },
    BundledPersona {
        id: "builtin-gandalf",
        name: "Gandalf",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Gandalf.md"),
    },
    BundledPersona {
        id: "builtin-jane-austen",
        name: "Jane Austen",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Jane Austen.md"),
    },
    BundledPersona {
        id: "builtin-julius-caesar",
        name: "Julius Caesar",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Julius Caesar.md"),
    },
    BundledPersona {
        id: "builtin-machiavelli",
        name: "Machiavelli",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Machiavelli.md"),
    },
    BundledPersona {
        id: "builtin-oscar-wilde",
        name: "Oscar Wilde",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Oscar Wilde.md"),
    },
    BundledPersona {
        id: "builtin-sherlock-holmes",
        name: "Sherlock Holmes",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Sherlock Holmes.md"),
    },
    BundledPersona {
        id: "builtin-socrates",
        name: "Socrates",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Socrates.md"),
    },
    BundledPersona {
        id: "builtin-william-shakespeare",
        name: "William Shakespeare",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/William Shakespeare.md"),
    },
    BundledPersona {
        id: "builtin-winston-churchill",
        name: "Winston Churchill",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Winston Churchill.md"),
    },
    BundledPersona {
        id: "builtin-yoda",
        name: "Yoda",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/Yoda.md"),
    },
    BundledPersona {
        id: "builtin-donald-trump",
        name: "Donald Trump",
        notes: include_str!("../../CamHack 26 Out of Sync/Personas/trump.md"),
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
    let migrate =
        sqlx::query("INSERT OR IGNORE INTO app_migrations(name) VALUES('voice-typography-v1')")
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if migrate == 1 {
        sqlx::query("ALTER TABLE personas ADD COLUMN typography TEXT NOT NULL DEFAULT 'modern'")
            .execute(&mut *tx)
            .await?;
        sqlx::query("ALTER TABLE messages ADD COLUMN typography TEXT NOT NULL DEFAULT 'modern'")
            .execute(&mut *tx)
            .await?;
        let personas = sqlx::query_as::<_, (String, String, String, String, String)>(
            "SELECT id,name,era_place,description,prompt_content FROM personas",
        )
        .fetch_all(&mut *tx)
        .await?;
        for (id, name, era, description, notes) in personas {
            let profile = voice_profile(&name, &era, &description, style_instructions(&notes));
            sqlx::query("UPDATE personas SET era_place=?,description=?,typography=? WHERE id=?")
                .bind(profile.era)
                .bind(profile.description)
                .bind(profile.typography)
                .bind(id)
                .execute(&mut *tx)
                .await?;
        }
        sqlx::query(
            "UPDATE messages SET typography=COALESCE(
                 (SELECT typography FROM personas WHERE personas.id=messages.persona_id), 'modern'
             )",
        )
        .execute(&mut *tx)
        .await?;
    }
    let migrate =
        sqlx::query("INSERT OR IGNORE INTO app_migrations(name) VALUES('message-easter-eggs-v1')")
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if migrate == 1 {
        sqlx::query("ALTER TABLE messages ADD COLUMN easter_egg TEXT")
            .execute(&mut *tx)
            .await?;
        sqlx::query(
            "INSERT OR IGNORE INTO personas
             (id,name,era_place,description,prompt_content,visibility,created_at,typography)
             VALUES('starter-beethoven','Beethoven','Vienna · Early 19th century',
               'Direct, spirited phrasing with a strong sense of rhythm.',?,'shared',unixepoch(),'classical')",
        )
        .bind(include_str!("../prompts/beethoven-style.md"))
        .execute(&mut *tx)
        .await?;
    }
    let migrate =
        sqlx::query("INSERT OR IGNORE INTO app_migrations(name) VALUES('persona-appearance-v1')")
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if migrate == 1 {
        sqlx::query("ALTER TABLE messages ADD COLUMN persona_appearance TEXT")
            .execute(&mut *tx)
            .await?;
        let personas = sqlx::query_as::<_, (String, String, String)>(
            "SELECT id,name,typography FROM personas",
        )
        .fetch_all(&mut *tx)
        .await?;
        for (id, name, typography) in personas {
            sqlx::query("UPDATE messages SET persona_appearance=? WHERE persona_id=? AND original_text<>rewritten_text")
                .bind(appearance(&name, &typography))
                .bind(id)
                .execute(&mut *tx)
                .await?;
        }
    }
    let migrate =
        sqlx::query("INSERT OR IGNORE INTO app_migrations(name) VALUES('easter-egg-joke-v1')")
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if migrate == 1 {
        sqlx::query("ALTER TABLE messages ADD COLUMN easter_egg_joke TEXT")
            .execute(&mut *tx)
            .await?;
    }
    let migrate =
        sqlx::query("INSERT OR IGNORE INTO app_migrations(name) VALUES('message-persona-name-v1')")
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if migrate == 1 {
        sqlx::query("ALTER TABLE messages ADD COLUMN persona_name TEXT")
            .execute(&mut *tx)
            .await?;
        sqlx::query(
            "UPDATE messages SET persona_name=(SELECT name FROM personas WHERE id=messages.persona_id)
             WHERE persona_id IS NOT NULL",
        )
        .execute(&mut *tx)
        .await?;
    }
    let migrate =
        sqlx::query("INSERT OR IGNORE INTO app_migrations(name) VALUES('bundled-personas-v1')")
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if migrate == 1 {
        for persona in BUNDLED_PERSONAS {
            let style = style_instructions(persona.notes);
            if style.is_empty() {
                return Err(sqlx::Error::Protocol(format!(
                    "Bundled persona {} has no style instructions",
                    persona.name
                )));
            }
            let profile = voice_profile(persona.name, "", "", style);
            sqlx::query(
                "INSERT INTO personas
                 (id,name,era_place,description,prompt_content,visibility,created_at,typography)
                 SELECT ?,?,?,?,?, 'shared',unixepoch(),?
                 WHERE NOT EXISTS (
                     SELECT 1 FROM personas
                     WHERE lower(trim(name))=lower(trim(?)) AND visibility='shared'
                 )",
            )
            .bind(persona.id)
            .bind(persona.name)
            .bind(profile.era)
            .bind(profile.description)
            .bind(style)
            .bind(profile.typography)
            .bind(persona.name)
            .execute(&mut *tx)
            .await?;
        }
    }
    tx.commit().await
}

pub fn normalize_words(text: &str) -> String {
    text.to_ascii_lowercase()
        .split(|character: char| !character.is_ascii_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn appearance(name: &str, typography: &str) -> &'static str {
    match normalize_words(name).as_str() {
        "julius caesar" => "roman",
        "confucian" | "confucius" => "ink",
        "beethoven" | "ludwig van beethoven" => "music",
        "gandalf" => "arcane",
        "dracula" => "nocturne",
        "donald trump" | "trump" | "winston churchill" => "emphasis",
        _ if typography == "classical" => "classical",
        _ => "modern",
    }
}

pub fn suggested_name(filename: &str, notes: &str) -> String {
    let mut stem = filename.rsplit(['\\', '/']).next().unwrap_or("");
    while let Some((name, extension)) = stem.rsplit_once('.')
        && ["md", "txt"]
            .iter()
            .any(|kind| extension.eq_ignore_ascii_case(kind))
    {
        stem = name;
    }
    let stem = stem.replace(['_', '-'], " ");
    let stem = stem.trim();
    if stem.eq_ignore_ascii_case("confusian") {
        return "Confucian".into();
    }
    if !stem.eq_ignore_ascii_case("persona") {
        let mut chars = stem.chars();
        if let Some(first) = chars.next() {
            return first.to_uppercase().chain(chars).take(80).collect();
        }
    }
    let first_line = notes
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty() && heading_text(line).is_none())
        .unwrap_or_default();
    let lowered = first_line.to_ascii_lowercase();
    for prefix in [
        "you speak like ",
        "write like ",
        "in the voice of ",
        "voice: ",
    ] {
        if lowered.starts_with(prefix) {
            let candidate = first_line[prefix.len()..]
                .split([':', '.', ';', '—'])
                .next()
                .unwrap_or_default()
                .trim();
            if !candidate.is_empty() && candidate.split_whitespace().count() <= 5 {
                return candidate.chars().take(80).collect();
            }
        }
    }
    "Untitled voice".into()
}

pub struct VoiceProfile {
    pub era: String,
    pub description: String,
    pub typography: &'static str,
}

pub fn voice_profile(name: &str, era: &str, description: &str, style: &str) -> VoiceProfile {
    let cues = format!("{name}\n{era}\n{style}").to_lowercase();
    let has = |words: &[&str]| words.iter().any(|word| cues.contains(word));
    let eras: &[(&[&str], &str)] = &[
        (
            &["confucian", "confusian", "spring and autumn period"],
            CONFUCIAN_ERA,
        ),
        (&["regency", "jane austen"], "England · Regency period"),
        (
            &["elizabethan", "shakespeare"],
            "England · Elizabethan period",
        ),
        (&["renaissance", "machiavelli"], "Renaissance"),
        (
            &["victorian", "sherlock holmes", "oscar wilde", "dracula"],
            "Victorian era",
        ),
        (&["medieval", "middle ages"], "Middle Ages"),
        (&["julius caesar", "roman republic"], "Roman Republic"),
        (&["socrates", "ancient greece"], "Classical Greece"),
    ];
    let known_era = eras
        .iter()
        .find(|(words, _)| has(words))
        .map(|(_, label)| *label);
    let classical = known_era.is_some()
        || has(&[
            "classical",
            "archaic",
            "antique phrasing",
            "period vocabulary",
            "old-fashioned",
            "19th century",
            "19th-century",
            "gandalf",
            "karamazov",
            "abraham lincoln",
            "古典",
            "文言",
            "古風",
            "古风",
        ]);
    let typography = if classical { "classical" } else { "modern" };
    let era = era.trim();
    let era = if era.is_empty() || era.starts_with("{{") {
        known_era
            .or_else(|| {
                has(&[
                    "contemporary",
                    "present-day",
                    "21st century",
                    "21st-century",
                    "donald trump",
                ])
                .then_some("Contemporary")
            })
            .unwrap_or("")
            .to_owned()
    } else {
        era.to_owned()
    };
    let description = if description.trim().is_empty() {
        let traits = [
            (
                "short sentences",
                has(&[
                    "short sentences",
                    "short, simple",
                    "short, plain",
                    "short, balanced",
                    "brief sentences",
                ]),
            ),
            (
                "colloquial phrasing",
                has(&["colloquial", "conversational", "slang", "plainspoken"]),
            ),
            ("repetition", has(&["repetition", "repeated", "repeat "])),
            (
                "balanced rhythm",
                has(&["parallel", "rhythmic", "balanced"]),
            ),
            (
                "formal phrasing",
                has(&["formal", "ceremonial", "courtly", "poised"]),
            ),
            (
                "dry wit",
                has(&["dry wit", "dry understatement", "dry sense of humour"]),
            ),
            ("emphasis", has(&["emphatic", "superlatives", "exaggerat"])),
        ];
        let traits: Vec<_> = traits
            .into_iter()
            .filter_map(|(label, found)| found.then_some(label))
            .take(3)
            .collect();
        if traits.is_empty() {
            if classical {
                "Classical phrasing.".into()
            } else {
                "Voice based on the supplied notes.".into()
            }
        } else {
            format!("Uses {}.", traits.join(", "))
        }
    } else {
        description.trim().to_owned()
    };
    VoiceProfile {
        era,
        description,
        typography,
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;

    #[tokio::test]
    async fn initialize_seeds_bundled_personas_once_as_shared() {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::query("CREATE TABLE app_migrations (name TEXT PRIMARY KEY)")
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query(
            "CREATE TABLE personas (
                id TEXT PRIMARY KEY,
                owner_id TEXT,
                name TEXT NOT NULL,
                era_place TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                prompt_content TEXT NOT NULL DEFAULT '',
                visibility TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )",
        )
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query(
            "CREATE TABLE messages (
                id TEXT PRIMARY KEY,
                persona_id TEXT,
                original_text TEXT NOT NULL,
                rewritten_text TEXT NOT NULL
            )",
        )
        .execute(&pool)
        .await
        .unwrap();

        initialize(&pool).await.unwrap();
        initialize(&pool).await.unwrap();

        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM personas")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(total as usize, STARTERS.len() + 1 + BUNDLED_PERSONAS.len());
        let invalid_bundled: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM personas
             WHERE id LIKE 'builtin-%'
               AND (owner_id IS NOT NULL OR visibility!='shared' OR prompt_content='')",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(invalid_bundled, 0);
    }
}
