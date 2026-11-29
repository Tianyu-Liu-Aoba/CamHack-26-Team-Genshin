const cutsceneArt = {
  caesar: { title: ["VENI.", "VIDI.", "VICI."], objects: ["✦", "V", "I", "✦"], layout: "poster" },
  holmes: {
    title: ["CASE CLOSED"],
    objects: ["+", "⟡", "+", "⌗"],
    layout: "terminal",
    lines: ["> OPEN CASE 221B", "> EXAMINING THE CLUE…", "✓ EVIDENCE FOUND"],
  },
  wizard: { title: ["A WIZARD", "ARRIVES"], objects: ["✧", "✦", "◇", "✧"], layout: "poster" },
  austen: { title: ["A SOCIETY", "SCANDAL"], objects: ["❧", "✿", "❦", "✧"], layout: "letter" },
  machiavelli: { title: ["A PRUDENT", "MOVE"], objects: ["♟", "♚", "♜", "♞"], layout: "chess" },
  dracula: { title: ["AFTER", "MIDNIGHT"], objects: ["·", "⋆", "·", "✦"], layout: "eclipse" },
  lincoln: { title: ["FOUR SCORE", "DRAFTS LATER"], objects: ["✶", "❧", "✶", "❧"], layout: "letter" },
  shakespeare: { title: ["EXIT, PURSUED", "BY A TOMATO"], objects: ["✧", "🍅", "✧", "✦"], layout: "stage" },
  churchill: {
    title: ["WE SHALL", "PROCEED"],
    objects: ["+", "◈", "+", "·"],
    layout: "terminal",
    lines: ["> INCOMING DISPATCH", "> MORALE: INTACT", "✓ PAPERWORK RETREATING"],
  },
  confucian: { title: ["禮", "誠"], objects: ["·", "◌", "·", "○"], layout: "ink", lang: "zh-Hant" },
  trump: { title: ["TREMENDOUS", "SQUEAK"], objects: ["✷", "★", "★", "✷"], layout: "marquee" },
  dmitri: { title: ["I LOVE IT.", "I HATE IT."], objects: ["+", "−", "−", "+"], layout: "split" },
  beethoven: { title: ["DA DA DA", "DAAAM"], objects: ["♪", "♪", "♪", "♫"], layout: "score" },
  socrates: { title: ["WHAT IF…"], objects: ["?", "?", "?", "?"], layout: "balloon" },
  wilde: { title: ["THE HAT.", "THE SCANDAL."], objects: ["◇", "◆", "◆", "◇"], layout: "deco" },
  yoda: { title: ["PATIENCE", "YOU MUST HAVE"], objects: ["·", "✧", "⋆", "◌"], layout: "orbit" },
  regency: { title: ["TEA FIRST.", "SCANDAL LATER."], objects: ["✿", "❧", "❧", "✿"], layout: "porcelain" },
  renaissance: { title: ["ENTER", "THE CURTAIN"], objects: ["❧", "✤", "✤", "❧"], layout: "playbill" },
  props: { title: ["PLOT", "TWIST!"], objects: ["✷", "◆", "✦", "◆"], layout: "comic" },
};

function mountCutscene(dialog, duration) {
  if (document.querySelector("dialog[open]:not(#visual-novel)")) return;
  const previousFocus = document.activeElement;
  let closeTimer;
  const keepOpen = (time = duration) => {
    clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => dialog.close(), time);
  };
  dialog.querySelector("[data-skip-scene]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    clearTimeout(closeTimer);
    dialog.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  if (duration !== undefined) keepOpen();
  return keepOpen;
}

function showSignatureScene(egg) {
  const art = cutsceneArt[egg.scene.key] ?? cutsceneArt.props;
  const dialog = document.createElement("dialog");
  dialog.className = "signature-cutscene";
  dialog.dataset.scene = egg.scene.key;
  dialog.dataset.layout = art.layout;
  dialog.setAttribute("aria-labelledby", "signature-title");

  const view = document.createElement("div");
  view.className = "signature-view";
  const decor = document.createElement("div");
  decor.className = "signature-decor";
  decor.setAttribute("aria-hidden", "true");
  for (const shape of art.objects) {
    const ornament = document.createElement("span");
    ornament.textContent = shape;
    decor.append(ornament);
  }

  const content = document.createElement("div");
  content.className = "signature-content";
  const emblem = document.createElement("span");
  emblem.className = "signature-emblem";
  emblem.textContent = egg.scene.prop;
  emblem.setAttribute("aria-hidden", "true");
  content.append(emblem);

  if (art.lines) {
    const terminal = document.createElement("div");
    terminal.className = "signature-terminal";
    for (const [index, line] of art.lines.entries()) {
      const output = document.createElement("samp");
      output.style.setProperty("--line-index", index);
      output.style.setProperty("--line-steps", [...line].length);
      output.textContent = line;
      terminal.append(output);
    }
    content.append(terminal);
  }

  const title = document.createElement("h2");
  title.id = "signature-title";
  title.className = "signature-title";
  if (art.lang) title.lang = art.lang;
  title.setAttribute("aria-label", art.title.join(" "));
  for (const [index, line] of art.title.entries()) {
    const word = document.createElement("span");
    word.setAttribute("aria-hidden", "true");
    word.style.setProperty("--line-index", index);
    word.textContent = line;
    title.append(word);
  }
  const punchline = document.createElement("p");
  punchline.className = "signature-punchline";
  punchline.setAttribute("role", "status");
  const joke = egg.joke ?? egg.scene.punchline;
  punchline.textContent = joke;

  const action = document.createElement("button");
  action.className = "signature-action";
  action.type = "button";
  action.textContent = egg.sound ? "Play motif" : egg.scene.action;
  content.append(title, punchline, action);

  const skip = document.createElement("button");
  skip.className = "signature-skip";
  skip.type = "button";
  skip.setAttribute("data-skip-scene", "");
  skip.autofocus = true;
  skip.textContent = "Skip scene";
  view.append(decor, content);
  dialog.append(view, skip);

  const keepOpen = mountCutscene(dialog, 5100);
  if (!keepOpen) return;
  const burst = eggMotion(content, egg.scene.prop);
  let windingUp = false;
  action.addEventListener("click", () => {
    keepOpen();
    if (egg.sound === "beethoven-fifth") {
      for (const note of decor.getAnimations({ subtree: true })) {
        note.currentTime = 0;
        note.play();
      }
      playMotif();
    } else {
      windingUp = !windingUp;
      punchline.textContent = windingUp ? egg.scene.windup : joke;
      action.textContent = windingUp ? "One more hit" : egg.scene.action;
      content.classList.toggle("signature-hit", windingUp);
    }
    burst(22, "50%", "40%");
  });
  return dialog;
}
