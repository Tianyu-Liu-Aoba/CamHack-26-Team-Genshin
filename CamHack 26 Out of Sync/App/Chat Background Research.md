# Chat background research

Parlour can give a conversation a sense of place while keeping its message bubbles, composer and colour profile readable. The [Build Brief](<Build Brief.md>) calls for era-inspired art behind the messages. Group members may use different voices, so wallpaper should follow a viewer’s choice for the conversation.

## Options

| Approach | Fit for Parlour |
| --- | --- |
| Theme-matched texture or gradient | A fast, offline-friendly fallback. It can reuse the active colour profile and work when an image is unavailable. |
| Curated historical image | An image shipped with the local server gives every device a consistent result and can carry a source, date and rights label. Start with museum objects marked Public Domain or CC0 on the specific object record. The Art Institute of Chicago provides IIIF images and a public-domain flag, and Smithsonian Open Access identifies assets released as CC0. [Art Institute API](https://api.artic.edu/docs/) · [Smithsonian Open Access FAQ](https://www.si.edu/openaccess/faq) |
| Generated scene | Useful where there is a gap in the catalogue or where a wider, quieter composition would improve readability. Generate once for a curated preset using era, place and art direction, and cache the result on the host. A generation connector would be separate from Parlour’s chat completions connections. An image API can return a web-ready format such as WebP. [Image generation API guide](https://developers.openai.com/api/docs/guides/image-generation) |

## Candidate directions

- **Roman study for Julius Caesar.** Use a muted plaster and architectural crop drawn from the Roman wall painting at Boscoreale, dated about 50–40 BCE. Its object page marks the image Public Domain. [The Met, wall painting from Room F](https://www.metmuseum.org/art/collection/search/247016)
- **Ink and mist for Confucian.** Use a restrained ink landscape as an art direction reference. Mei Qing’s *Strolling in a misty valley* is from 1649, so describe the preset as inspired by Chinese ink painting and date the reference explicitly. Its object page marks the image Public Domain. [The Met, Strolling in a misty valley](https://www.metmuseum.org/art/collection/search/36453)
- **Viennese music room for Beethoven.** A soft window, timber and paper palette could suggest a music room without portraits or readable sheet music behind the conversation. This is a proposed illustration, with the Fifth Symphony’s early-19th-century context as a reference for the preset. [Beethoven-Haus, Symphony No. 5](https://www.beethoven.de/en/work/view/6260401733894144/Symphony%2Bno.%2B5%2B%26%23040%3BC%2Bminor%26%23041%3B%2Bop.%2B67)

## First implementation to try

1. Put a **Background** control in Settings or Conversation details with **Solid** and a short set of preset previews. Store the choice per conversation in the current browser. A group conversation keeps one wallpaper per viewer as the voices in the conversation change.
2. Serve optimized small and wide crops from the LAN host. Use stable asset IDs and keep each image’s source, rights label and focal point alongside the preset. A starting size budget is 150 KB for the phone crop and 350 KB for the wide crop.
3. Place the image behind the message stream. Keep message surfaces opaque and use a light or dark tint for labels and empty states that sit over the image. Check normal text against the 4.5:1 contrast target, including the worst mobile crop and both themes. Keep the background static and supply the solid colour while the image loads. [W3C WCAG contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
4. If generated presets are added, put the generation and approval flow in the admin console. Send only the curated setting and art direction to the image provider. Save the resulting file, prompt and provider metadata with the preset for consistent rendering across devices.

## Shipped presets

Use **Conversation details → Background** to preview and select a wallpaper. **Follow my voice** maps Julius Caesar to Roman study, Confucian or Confucius to Ink and mist, and Beethoven to Viennese watercolour. The other choices are manual. Parlour stores one choice per account and conversation in the current browser. It serves static WebP files from the LAN host, with separate phone, wide and preview crops. Light and dark tints follow the active colour profile.

| Preset | Source |
| --- | --- |
| Roman study | Roman, *Wall painting from Room F of the Villa of P. Fannius Synistor at Boscoreale*, ca. 50–40 BCE, object 03.14.12. [The Met, Public Domain](https://www.metmuseum.org/art/collection/search/247016) |
| Ink and mist | Mei Qing, *Strolling in a misty valley*, 1649. [The Met, Public Domain](https://www.metmuseum.org/art/collection/search/36453) |
| Viennese watercolour | Franz von Hauslab the Younger, *Landscape with a Large Building*, 1818–83, object 53.600.3678. The building is unidentified. [The Met, Public Domain](https://www.metmuseum.org/art/collection/search/335792) |

The presets use cropped open-access collection images. The generation and approval workflow above is a later extension. [The Met Open Access policy](https://www.metmuseum.org/perspectives/open-access-at-the-met)
