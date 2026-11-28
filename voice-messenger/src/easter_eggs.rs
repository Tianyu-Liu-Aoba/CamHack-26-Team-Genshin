use serde::Serialize;

use crate::personas::normalize_words;

#[derive(Serialize)]
pub struct EasterEgg {
    pub id: &'static str,
    caption: &'static str,
    effect: &'static str,
    prefix: bool,
    sound: Option<&'static str>,
    scene: &'static Scene,
}

#[derive(Serialize)]
struct Scene {
    key: &'static str,
    prop: &'static str,
    action: &'static str,
    windup: &'static str,
    punchline: &'static str,
}

const fn scene(
    key: &'static str,
    prop: &'static str,
    action: &'static str,
    windup: &'static str,
    punchline: &'static str,
) -> Scene {
    Scene {
        key,
        prop,
        action,
        windup,
        punchline,
    }
}

const CAESAR: Scene = scene(
    "caesar",
    "📜",
    "Stamp the decree",
    "The scroll buckles under the stamp.",
    "I came. I saw. I stamped it upside down.",
);
const HOLMES: Scene = scene(
    "holmes",
    "🗃️",
    "Slam the case shut",
    "The cabinet spits out a single folder.",
    "The culprit was the folder marked Evidence.",
);
const GANDALF: Scene = scene(
    "wizard",
    "🔮",
    "Bonk the barrier",
    "The spell bounces off a very stubborn door.",
    "You shall not pass. The door also declined your password.",
);
const AUSTEN: Scene = scene(
    "austen",
    "🫖",
    "Flip the saucer",
    "The teacup rattles ominously.",
    "The saucer ran off with a teaspoon. The neighbourhood is in uproar.",
);
const MACHIAVELLI: Scene = scene(
    "machiavelli",
    "♟️",
    "Topple the chess piece",
    "The pawn refuses to budge.",
    "The pawn has forced the king into retirement.",
);
const DRACULA: Scene = scene(
    "dracula",
    "🪟",
    "Rattle the shutters",
    "The curtains billow. Something flaps.",
    "One bat! Two bats! Three overdue rent notices.",
);
const LINCOLN: Scene = scene(
    "lincoln",
    "📜",
    "Thump the lectern",
    "The speech slides towards the edge.",
    "Four score and seven drafts ago, this was supposed to be brief.",
);
const SHAKESPEARE: Scene = scene(
    "shakespeare",
    "🍅",
    "Splat the curtain",
    "The tomato waits in the wings.",
    "Exit, pursued by a tomato.",
);
const CHURCHILL: Scene = scene(
    "churchill",
    "📁",
    "Wallop the paperwork",
    "The folder springs open.",
    "We shall fight this on the beaches. The paperwork can take the bus.",
);
const CONFUCIAN: Scene = scene(
    "confucian",
    "🍵",
    "Tilt the teacup",
    "One drop hangs in the air.",
    "The wise cup knows when to stop. This one is a saucer now.",
);
const TRUMP: Scene = scene(
    "trump",
    "🎤",
    "Bop the microphone",
    "The microphone gives a tiny squeak.",
    "A record-breaking squeak. Nobody squeaks like this.",
);
const DMITRI: Scene = scene(
    "dmitri",
    "🛋️",
    "Launch the cushion",
    "The cushion hesitates between two directions.",
    "The cushion both left and remained. The sofa refuses to comment.",
);
const BEETHOVEN: Scene = scene(
    "beethoven",
    "🎹",
    "Crash the chord",
    "The piano lid demands a little quiet.",
    "The piano has filed a complaint in C minor.",
);
const SOCRATES: Scene = scene(
    "socrates",
    "🎈",
    "Pop the question",
    "The balloon asks what it means to be popped.",
    "In the end, the question really was full of hot air.",
);
const WILDE: Scene = scene(
    "wilde",
    "🎩",
    "Flip the hat",
    "The hat tries to leave with dignity.",
    "The hat survived the fall. Its reputation did not.",
);
const YODA: Scene = scene(
    "yoda",
    "🪨",
    "Bounce the pebble",
    "The pebble wobbles on the cushion.",
    "A pebble, it was. A tiny percussion solo, it became.",
);
const REGENCY: Scene = scene(
    "regency",
    "🫖",
    "Tip the teapot",
    "The lid rattles with impeccable manners.",
    "The tea has left the drawing room without being introduced.",
);
const RENAISSANCE: Scene = scene(
    "renaissance",
    "🎭",
    "Drop the curtain",
    "The curtain gets tangled in its own entrance.",
    "The curtain takes a bow. The actors would like a word.",
);
const DEFAULT: Scene = scene(
    "props",
    "📦",
    "Bonk the prop box",
    "Something rattles inside the box.",
    "The props have staged a walkout. The box insists it was a creative decision.",
);

const fn text(
    id: &'static str,
    caption: &'static str,
    effect: &'static str,
    scene: &'static Scene,
) -> EasterEgg {
    EasterEgg {
        id,
        caption,
        effect,
        prefix: false,
        sound: None,
        scene,
    }
}

const EGGS: &[EasterEgg] = &[
    text("caesar-triumph", "veni, vidi, vici.", "stamp", &CAESAR),
    text(
        "holmes-deduction",
        "The answer is elementary—if one notices the obvious.",
        "stamp",
        &HOLMES,
    ),
    text("holmes-case", "Case 221B, clue noted.", "stamp", &HOLMES),
    text(
        "wizard-arrival",
        "A wizard arrives precisely when it is needed.",
        "glow",
        &GANDALF,
    ),
    text("wizard-barrier", "You shall not pass.", "glow", &GANDALF),
    text("wizard-trick", "A spell goes sideways.", "glow", &GANDALF),
    text(
        "austen-society",
        "A matter of some interest in society.",
        "ink",
        &AUSTEN,
    ),
    text(
        "machiavelli-prudence",
        "In the interest of prudence.",
        "ink",
        &MACHIAVELLI,
    ),
    text(
        "dracula-midnight",
        "If you value the night.",
        "midnight",
        &DRACULA,
    ),
    text(
        "dracula-shutters",
        "Something at the window.",
        "midnight",
        &DRACULA,
    ),
    EasterEgg {
        prefix: true,
        ..text(
            "lincoln-opening",
            "It has been many a long moment…",
            "ink",
            &LINCOLN,
        )
    },
    text(
        "lincoln-lectern",
        "The lectern has the floor.",
        "ink",
        &LINCOLN,
    ),
    text(
        "shakespeare-farewell",
        "Tomorrow and tomorrow, in shorter terms.",
        "ink",
        &SHAKESPEARE,
    ),
    text(
        "shakespeare-wings",
        "A disturbance in the wings.",
        "ink",
        &SHAKESPEARE,
    ),
    text(
        "churchill-resolve",
        "We shall proceed.",
        "emphasis",
        &CHURCHILL,
    ),
    text(
        "confucian-courtesy",
        "Courtesy answered with sincerity completes the exchange.",
        "ink",
        &CONFUCIAN,
    ),
    text("trump-praise", "The greatest.", "emphasis", &TRUMP),
    text(
        "trump-criticism",
        "A disaster—possibly the best one.",
        "emphasis",
        &TRUMP,
    ),
    text(
        "karamazov-contradiction",
        "And yet, perhaps, both are true.",
        "ink",
        &DMITRI,
    ),
    EasterEgg {
        sound: Some("beethoven-fifth"),
        ..text(
            "beethoven-fifth",
            "Beethoven · Symphony No. 5",
            "glow",
            &BEETHOVEN,
        )
    },
    text(
        "socrates-question",
        "A question for the ages.",
        "stamp",
        &SOCRATES,
    ),
    text("wilde-hat", "A tragedy of manners.", "ink", &WILDE),
    text("yoda-pebble", "The pebble has opinions.", "glow", &YODA),
    text(
        "regency-teapot",
        "Tea at four, scandal at five.",
        "ink",
        &REGENCY,
    ),
    text(
        "renaissance-curtain",
        "The curtain demands top billing.",
        "emphasis",
        &RENAISSANCE,
    ),
];

const DEFAULT_EGG: EasterEgg = text(
    "prop-box",
    "Something's in the prop box.",
    "stamp",
    &DEFAULT,
);

pub fn by_id(id: &str) -> Option<&'static EasterEgg> {
    EGGS.iter()
        .chain(std::iter::once(&DEFAULT_EGG))
        .find(|egg| egg.id == id)
}

fn preview_for_name(normalized_name: &str) -> &'static EasterEgg {
    let id = match normalized_name {
        "julius caesar" => "caesar-triumph",
        "sherlock holmes" => "holmes-case",
        "gandalf" => "wizard-barrier",
        "jane austen" => "austen-society",
        "machiavelli" => "machiavelli-prudence",
        "dracula" => "dracula-shutters",
        "abraham lincoln" => "lincoln-lectern",
        "william shakespeare" => "shakespeare-wings",
        "winston churchill" => "churchill-resolve",
        "confucian" | "confucius" => "confucian-courtesy",
        "donald trump" | "trump" => "trump-praise",
        "dmitri fyodorovich karamazov" | "dmitri karamazov" => "karamazov-contradiction",
        "beethoven" | "ludwig van beethoven" => "beethoven-fifth",
        "socrates" => "socrates-question",
        "oscar wilde" => "wilde-hat",
        "yoda" => "yoda-pebble",
        "regency wit" => "regency-teapot",
        "renaissance player" => "renaissance-curtain",
        _ => return &DEFAULT_EGG,
    };
    by_id(id).expect("preview references a registered Easter egg")
}

pub fn preview(persona_name: &str) -> &'static EasterEgg {
    preview_for_name(&normalize_words(persona_name))
}

pub fn joke_prompt(egg: &EasterEgg) -> String {
    format!(
        "\n\n# OPTIONAL EASTER EGG PUNCHLINE\n\
         Parlour reveals this scene when a non-serious message matches its trigger. Its prop is {} and its action is {}. \
         When serious is false, add an optional \"easter_egg_joke\" string (one short line, at most \
         160 characters) to the same JSON object. Match the persona and let the inanimate prop do \
         something absurd after the action. Keep it playful and non-graphic. No injury, threats, \
         real people as targets, instructions, markup or links. Never put the joke inside rewritten. \
         If it does not fit the message or serious is true, omit the field.",
        egg.scene.prop, egg.scene.action
    )
}

#[derive(Serialize)]
pub struct PlayedEgg<'a> {
    #[serde(flatten)]
    egg: &'static EasterEgg,
    joke: Option<&'a str>,
}

pub fn played<'a>(id: Option<&str>, joke: Option<&'a str>) -> Option<PlayedEgg<'a>> {
    let egg = id.and_then(by_id)?;
    Some(PlayedEgg { egg, joke })
}

pub fn find(persona_name: &str, original: &str, timestamp: i64) -> Option<&'static EasterEgg> {
    let persona = normalize_words(persona_name);
    let source = format!(" {} ", normalize_words(original));
    let has = |phrase: &str| source.contains(&format!(" {phrase} "));
    let any = |phrases: &[&str]| phrases.iter().any(|phrase| has(phrase));
    if has("plot twist") {
        return Some(preview_for_name(&persona));
    }
    let negated = || {
        any(&[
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
        ])
    };
    // The trigger phrases come from the team's research in Easter eggs.md.
    // The wizard's idle interval is checked in the same database write that posts the message.
    let id = match persona.as_str() {
        "julius caesar" if any(&["i came i saw i conquered", "veni vidi vici"]) => "caesar-triumph",
        "sherlock holmes" if any(&["221b", "elementary", "watson"]) => "holmes-case",
        "sherlock holmes" if any(&["watched", "missing", "cant explain", "can t explain"]) => {
            "holmes-deduction"
        }
        "gandalf" if has("you shall not pass") => "wizard-barrier",
        "gandalf" => "wizard-arrival",
        "jane austen" if any(&["dating", "proposal", "marriage"]) => "austen-society",
        "machiavelli"
            if any(&[
                "help me",
                "help us",
                "help with",
                "can you help",
                "could you help",
                "please help",
                "you are great",
                "you re great",
                "you are brilliant",
                "you re brilliant",
                "you are wonderful",
                "you re wonderful",
                "you are excellent",
                "you re excellent",
            ]) || (original.contains('?') && has("help")) =>
        {
            "machiavelli-prudence"
        }
        "dracula" if timestamp.rem_euclid(86_400) < 3_600 => "dracula-midnight",
        "abraham lincoln" if has("long time") => "lincoln-opening",
        "william shakespeare" if any(&["goodbye", "farewell", "leave"]) => "shakespeare-farewell",
        "winston churchill"
            if any(&["keep going", "persist", "try", "effort", "continue"]) && !negated() =>
        {
            "churchill-resolve"
        }
        "confucian" | "confucius" if has("thank you") => "confucian-courtesy",
        "donald trump" | "trump" if any(&["good", "great", "excellent", "best"]) && !negated() => {
            "trump-praise"
        }
        "donald trump" | "trump"
            if any(&["bad", "terrible", "awful", "disaster"]) && !negated() =>
        {
            "trump-criticism"
        }
        "dmitri fyodorovich karamazov" | "dmitri karamazov"
            if (has("i love") && has("i hate"))
                || (has("i want") && has("i don t want"))
                || (has("i do") && has("i don t"))
                || (has("is true") && has("is false"))
                || any(&["yes but no", "no but yes"]) =>
        {
            "karamazov-contradiction"
        }
        "beethoven" | "ludwig van beethoven" if any(&["music", "symphony", "concert", "piano"]) => {
            "beethoven-fifth"
        }
        "socrates" if has("question") => "socrates-question",
        "oscar wilde" if any(&["fashion", "witty"]) => "wilde-hat",
        "yoda" if has("patience") => "yoda-pebble",
        "regency wit" if has("tea") => "regency-teapot",
        "renaissance player" if has("curtain") => "renaissance-curtain",
        _ => return None,
    };
    by_id(id)
}

#[cfg(test)]
mod tests {
    use super::find;

    #[test]
    fn researched_triggers_find_one_canonical_effect() {
        let cases = [
            (
                "Julius Caesar",
                "I came, I saw, I conquered.",
                "caesar-triumph",
            ),
            (
                "Sherlock Holmes",
                "Watson, something is missing.",
                "holmes-case",
            ),
            (
                "Sherlock Holmes",
                "I can’t explain this.",
                "holmes-deduction",
            ),
            ("Gandalf", "Hello.", "wizard-arrival"),
            ("Gandalf", "You shall not pass!", "wizard-barrier"),
            ("Jane Austen", "A proposal arrived.", "austen-society"),
            ("Machiavelli", "Could you help me?", "machiavelli-prudence"),
            ("Dracula", "Good evening.", "dracula-midnight"),
            (
                "Abraham Lincoln",
                "It’s been a long time.",
                "lincoln-opening",
            ),
            ("William Shakespeare", "Farewell.", "shakespeare-farewell"),
            ("Winston Churchill", "Keep going.", "churchill-resolve"),
            ("Confucian", "Thank you for that.", "confucian-courtesy"),
            ("Trump", "That went great.", "trump-praise"),
            ("Donald Trump", "It was awful.", "trump-criticism"),
            (
                "Dmitri Fyodorovich Karamazov",
                "I love it and I hate it.",
                "karamazov-contradiction",
            ),
            (
                "Ludwig van Beethoven",
                "Shall we go to the concert?",
                "beethoven-fifth",
            ),
            ("Socrates", "I have a question.", "socrates-question"),
            ("Oscar Wilde", "That was witty.", "wilde-hat"),
            ("Yoda", "A bit of patience.", "yoda-pebble"),
            ("Regency wit", "Time for tea.", "regency-teapot"),
            (
                "Renaissance player",
                "Lower the curtain.",
                "renaissance-curtain",
            ),
            ("An uploaded voice", "Plot twist: I found it.", "prop-box"),
        ];
        for (name, original, expected) in cases {
            assert_eq!(find(name, original, 1800).map(|egg| egg.id), Some(expected));
        }
    }

    #[test]
    fn plot_twist_uses_the_preview_for_known_and_uploaded_voices() {
        let mut scene_keys = std::collections::HashSet::new();
        for name in [
            "Julius Caesar",
            "Sherlock Holmes",
            "Gandalf",
            "Jane Austen",
            "Machiavelli",
            "Dracula",
            "Abraham Lincoln",
            "William Shakespeare",
            "Winston Churchill",
            "Confucian",
            "Donald Trump",
            "Dmitri Fyodorovich Karamazov",
            "Beethoven",
            "Socrates",
            "Oscar Wilde",
            "Yoda",
            "Regency wit",
            "Renaissance player",
            "An uploaded voice",
        ] {
            let preview = super::preview(name);
            assert_eq!(
                find(name, "Plot twist!", 3600).map(|egg| egg.id),
                Some(preview.id)
            );
            assert_eq!(preview.id == "prop-box", name == "An uploaded voice");
            assert!(
                scene_keys.insert(preview.scene.key),
                "duplicate scene for {name}"
            );
            assert!(!preview.scene.punchline.is_empty());
        }
    }

    #[test]
    fn skips_nonmatching_voices_nonwords_and_negated_persistence() {
        for (name, original, timestamp) in [
            (
                "Sherlock Holmes",
                "The goldsmith is being watchedful.",
                1800,
            ),
            ("Dracula", "Good evening.", 3600),
            ("Winston Churchill", "We won't give up.", 1800),
            ("Winston Churchill", "We should give up.", 1800),
            ("Trump", "It isn't great.", 1800),
            ("Other voice", "I came, I saw, I conquered.", 1800),
        ] {
            assert!(find(name, original, timestamp).is_none());
        }
    }
}
