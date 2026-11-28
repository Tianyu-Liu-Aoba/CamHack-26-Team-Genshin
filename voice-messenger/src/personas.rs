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

/// Older uploads stored the entire template as the persona's style.
pub fn style_instructions(prompt: &str) -> &str {
    let trimmed = prompt.trim();
    if !trimmed.starts_with("# ROLE") {
        return trimmed;
    }
    for heading in ["# Additional Instructions", "# Characteristics"] {
        if let Some((_, style)) = trimmed.split_once(heading) {
            return style
                .trim_start()
                .split("\n# ")
                .next()
                .unwrap_or_default()
                .split("The message to rewrite")
                .next()
                .unwrap_or_default()
                .trim();
        }
    }
    trimmed
}
