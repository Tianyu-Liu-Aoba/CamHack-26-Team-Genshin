1. **Julius Caesar:** “I came, I saw, I conquered” or “veni vidi vici” adds **“veni, vidi, vici.”**
2. **Sherlock Holmes — deduction:** “watched,” “missing,” or “can’t explain” adds **“The answer is elementary—if one notices the obvious.”**
3. **Sherlock Holmes — case file:** “221B,” “elementary,” or “Watson” adds **“Case 221B, clue noted.”**
4. **Gandalf:** “You shall not pass” reveals a glowing barrier caption. After an hour without messages in the conversation, an ordinary message adds **“A wizard arrives precisely when it is needed.”**
5. **Jane Austen:** “dating,” “proposal,” or “marriage” adds **“a matter of some interest in society.”**
6. **Machiavelli:** A help request or direct praise adds **“in the interest of prudence.”**
7. **Dracula:** Messages sent from **00:00 to 00:59 UTC** get **“if you value the night.”**
8. **Abraham Lincoln:** “long time” makes the rewrite begin **“It has been many a long moment…”**
9. **William Shakespeare:** “goodbye,” “farewell,” or “leave” adds **“Tomorrow and tomorrow, in shorter terms.”**
10. **Winston Churchill:** Unnegated persistence-related messages add **“we shall proceed.”**
11. **Confucian:** “thank you” adds **“Courtesy answered with sincerity completes the exchange.”**
12. **Donald Trump:** Positive descriptions get **“the greatest.”** Negative descriptions get **“a disaster—possibly the best one.”**
13. **Dmitri Karamazov:** Certain explicit contradictions—such as “I love” and “I hate,” or “is true” and “is false”—add **“and yet, perhaps, both are true.”**

## Playable scenes

Every voice has a preview in the Marketplace. A non-serious rewrite shows an Easter egg when it matches a persona trigger or contains the deliberate phrase **plot twist**. The common phrase works with any selected voice, including uploaded personas. Marketplace previews can also be played directly, without a text trigger.

The backend asks the rewrite model for an optional short punchline and stores the line with the scene ID. A newly received match in the open conversation plays the scene. **Replay** opens it from chat history. **Skip scene** and Escape dismiss it. Reduce motion shows a still with the punchline and scene controls.

| Persona | Scene | Message trigger |
| --- | --- | --- |
| Abraham Lincoln | A printed broadside unfolds | “long time” |
| Beethoven | Four notes land on a slanted musical staff with an optional motif | “music,” “symphony,” “concert,” or “piano” |
| Confucian | Two characters bloom from an ink wash | “thank you” |
| Dmitri Karamazov | Two opposing lines collide across a split composition | Contradictory claims such as “I love” and “I hate,” or “is true” and “is false” |
| Dracula | A crescent rises into the midnight title | Any message sent 00:00–00:59 UTC |
| Gandalf | An illustrated bridge confrontation, or a ring of runes for the wizard’s arrival | “You shall not pass”; after an hour without messages in a conversation with prior activity, a new message triggers the arrival |
| Jane Austen | An ivory letter unfolds in italic type | “dating,” “proposal,” or “marriage” |
| Julius Caesar | Three Roman words stamp into place | “I came, I saw, I conquered” or “veni vidi vici” |
| Machiavelli | Chess pieces land on a receding board | A help request or direct praise, such as “you’re brilliant” |
| Oscar Wilde | Gilt rays open around a framed Art Deco title | “fashion” or “witty” |
| Regency wit | A rose porcelain saucer turns into view | “tea” |
| Renaissance player | A printed theatre playbill unfolds | “curtain” |
| Sherlock Holmes | A green terminal types the case log | Case: “221B,” “elementary,” or “Watson”; deduction: “watched,” “missing,” or “can’t explain” |
| Socrates | A question balloon rises behind the title | “question” |
| Donald Trump | A lamp-bordered marquee stamps in the headline | Positive: “good,” “great,” “excellent,” or “best”; negative: “bad,” “terrible,” “awful,” or “disaster” |
| William Shakespeare | Velvet curtains open onto a tomato gag | “goodbye,” “farewell,” or “leave” |
| Winston Churchill | An amber dispatch is typed line by line | Unnegated persistence: “keep going,” “persist,” “try,” “effort,” or “continue” |
| Yoda | A pebble orbits a starfield | “patience” |
| Other uploads | A halftone comic-book burst opens the prop box | “plot twist” |

Persona triggers are checked against the original message and only play for a non-serious rewrite. The Dracula time window is UTC; negated Churchill persistence phrases and negated Trump sentiment do not trigger.

The repeated-letter and staggered word treatments draw on kinetic typography experiments. The case file and dispatch use CSS stepped typing. The layouts, scripts, and artwork were built for Parlour. [Codrops Repetitive Typography](https://github.com/codrops/RepetitiveTypography/) · [MDN stepped easing](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/easing-function/steps)

## Gandalf’s bridge scene

A new non-serious Gandalf message containing **You shall not pass** plays the cutscene once in the open chat. **Replay** on the message and **Play Easter egg** on Gandalf’s profile also open it. **Skip scene** and Escape return to the chat. Reduce motion shows the bridge and characters as a still.

The three WebP assets are packaged from two original illustrations made with the built-in ImageGen tool. The cast sheet was split into separately animated sprites for the wizard and the shadow.


### Bridge backdrop

```text
Use case: stylized-concept
Asset type: widescreen environment plate for a short full-viewport cutscene in a web messenger.
Primary request: an original painted dark-fantasy illustration of a narrow ancient stone bridge across a vast underground chasm, the stage for the “You shall not pass” confrontation.
Scene: low side-on view of one horizontal bridge crossing the image around the lower third; broken pillars, depth and cold blue haze on the left, distant warm orange embers on the right. The bridge deck should appear as one continuous solid walkable surface where two sprite characters can stand. Put the strongest detail around centre, so a central crop still shows the bridge.
Style: painterly cinematic concept art, broad readable shapes, slate blue against burnished amber, deep charcoal shadows, clean composition. Landscape 16:9 framing.
Constraints: no figures, no text, no logos, no staged violence, original composition. The upper dark space and bottom darkened chasm should frame UI text.
```

### Character sheet

```text
Use case: stylized-concept
Asset type: a two-character transparent sprite sheet for an original illustrated fantasy bridge cutscene.
Primary request: two wholly separate full-body character sprites that face inwards. On the left, a dignified grey-cloaked elderly wizard with long silver hair and beard raising a plain wooden staff vertically, facing screen right, lit by cool silver blue rim light. On the right, a large stylised horned shadow spirit made of soot and subtle orange ember contours, facing screen left, low wide stance. The shadow spirit is a silhouette of fantastical smoke, with no weapon or physical contact.
Composition: wide landscape sprite sheet. Strictly keep the wizard entirely inside the left 42 percent and the shadow spirit inside the right 42 percent; leave a clear transparent vertical gutter between them. Both entire outlines and feet visible, feet align to the same baseline. Sprites are separate graphic silhouettes so they can animate independently in web CSS.
Style: original painterly dark-fantasy character illustration with strong silhouettes and subtle slate / amber gradients, detailed faces unimportant. No actor likeness. No text, no frame, no platform, no floor, no background scene. The whole area outside the two silhouettes must be genuinely transparent.
```
