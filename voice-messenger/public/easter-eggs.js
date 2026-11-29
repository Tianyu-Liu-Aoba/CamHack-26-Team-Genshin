let motifAudio;
const reducedEggMotion = matchMedia("(prefers-reduced-motion: reduce)");

function eggMotion(host, prop) {
  const glyphs = prop === "🎹" ? ["♪", "♫", "♬", prop, "✧"] : [prop, "✦", "✧", "✶", "✷", "·"];
  let particles;
  let lastPointer;

  const enabled = () => !reducedEggMotion.matches && !document.documentElement.classList.contains("reduce-motion");

  function addParticle(className, x, y) {
    if (!particles) {
      particles = document.createElement("div");
      particles.className = "egg-particles";
      particles.setAttribute("aria-hidden", "true");
      host.prepend(particles);
    }
    if (particles.childElementCount >= 36) particles.firstElementChild.remove();
    const particle = document.createElement("span");
    particle.className = className;
    particle.style.left = x;
    particle.style.top = y;
    particle.addEventListener("animationend", () => particle.remove(), { once: true });
    particle.addEventListener("animationcancel", () => particle.remove(), { once: true });
    particles.append(particle);
    return particle;
  }

  function glyph(x, y, dx, dy, index, trailing) {
    const particle = addParticle(trailing ? "egg-spark egg-trail" : "egg-spark", x, y);
    particle.textContent = glyphs[index % glyphs.length];
    particle.style.setProperty("--spark-x", `${dx}px`);
    particle.style.setProperty("--spark-y", `${dy}px`);
    particle.style.setProperty("--spark-spin", `${index % 2 ? -55 : 65}deg`);
    particle.style.setProperty("--spark-size", `${.78 + index % 4 * .32}rem`);
  }

  function burst(count, x = "50%", y = "50%") {
    if (!enabled()) return;
    addParticle("egg-shockwave", x, y);
    for (let index = 0; index < count; index++) {
      const angle = index / count * 2 * Math.PI;
      const radius = 55 + index % 5 * 22;
      glyph(x, y, Math.cos(angle) * radius, Math.sin(angle) * radius, index, false);
    }
  }

  host.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || !enabled()) return;
    const now = performance.now();
    if (lastPointer && now - lastPointer.time < 36) return;
    const rect = host.getBoundingClientRect();
    const { clientX, clientY } = event;
    const dx = lastPointer ? Math.max(-26, Math.min(26, lastPointer.x - clientX)) : 0;
    const dy = -18 + (lastPointer ? Math.max(-18, Math.min(18, lastPointer.y - clientY)) : 0);
    const index = (lastPointer?.index ?? -1) + 1;
    glyph(`${clientX - rect.left}px`, `${clientY - rect.top}px`, dx, dy, index, true);
    lastPointer = { x: clientX, y: clientY, time: now, index };
  }, { passive: true });
  host.addEventListener("pointerleave", () => { lastPointer = undefined; });
  return burst;
}

async function playMotif() {
  try {
    motifAudio ??= new Audio("/audio/beethoven-fifth.wav");
    await playCutsceneMedia(motifAudio);
  } catch {
    showToast("Could not play the motif.");
  }
}

function showBridgeScene() {
  const dialog = document.createElement("dialog");
  dialog.className = "bridge-cutscene";
  dialog.setAttribute("aria-labelledby", "bridge-quote");
  dialog.innerHTML = `
    <div class="bridge-stage" aria-hidden="true">
      <img class="bridge-scenery" src="/scenes/gandalf-bridge.webp" alt="" />
      <img class="bridge-wizard" src="/scenes/gandalf-wizard.webp" alt="" />
      <img class="bridge-shadow" src="/scenes/gandalf-shadow.webp" alt="" />
      <div class="bridge-ward"></div>
      <div class="bridge-wave"></div>
    </div>
    <h2 class="bridge-quote" id="bridge-quote">You shall not pass!</h2>
    <button class="bridge-skip" type="button" data-skip-scene autofocus>Skip scene</button>`;
  const keepOpen = mountCutscene(dialog, 5500);
  if (!keepOpen) return;
  Promise.allSettled([...dialog.querySelectorAll("img")].map((image) => image.decode())).then(() => {
    if (!dialog.open) return;
    dialog.dataset.playing = "";
    keepOpen(4200);
  });
  return dialog;
}

function openEasterEgg(egg) {
  if (egg.id === "wizard-barrier") return showBridgeScene();
  return showSignatureScene(egg);
}

function maybeOpenWordCatchGame(rewritten) {
  const words = rewritten.match(/\S+/gu) ?? [];
  if (words.length < 6 || words.length > 7 || document.querySelector("dialog[open]")) return false;
  if (Math.random() >= .05) return false;
  return showWordCatchGame(words);
}

function showWordCatchGame(words) {
  const dialog = document.createElement("dialog");
  dialog.className = "word-catch-game";
  dialog.setAttribute("aria-labelledby", "word-catch-title");
  const view = document.createElement("section");
  view.className = "word-catch-view";
  const heading = document.createElement("h2");
  heading.id = "word-catch-title";
  heading.textContent = "Catch the runaway words";
  const instructions = document.createElement("p");
  instructions.className = "word-catch-instructions";
  instructions.textContent = "Tap a word or drag it into the line. Catch them all before they escape.";
  const status = document.createElement("p");
  status.className = "word-catch-status";
  status.setAttribute("aria-live", "polite");
  const field = document.createElement("div");
  field.className = "word-catch-field";
  field.setAttribute("role", "group");
  field.setAttribute("aria-label", "Runaway words");
  const lineLabel = document.createElement("strong");
  lineLabel.className = "word-catch-line-label";
  lineLabel.textContent = "Catch line";
  const line = document.createElement("div");
  line.className = "word-catch-line";
  line.setAttribute("aria-label", "Caught words");
  const reveal = document.createElement("section");
  reveal.className = "word-catch-reveal";
  reveal.hidden = true;
  const revealTitle = document.createElement("h3");
  revealTitle.textContent = "Every word, back in a line!";
  const revealText = document.createElement("p");
  revealText.textContent = words.join(" ");
  reveal.append(revealTitle, revealText);
  const actions = document.createElement("div");
  actions.className = "word-catch-actions";
  const retry = document.createElement("button");
  retry.className = "word-catch-action";
  retry.type = "button";
  retry.textContent = "Try again";
  retry.hidden = true;
  const done = document.createElement("button");
  done.className = "word-catch-action";
  done.type = "button";
  done.textContent = "Done";
  done.hidden = true;
  const skip = document.createElement("button");
  skip.className = "word-catch-action";
  skip.type = "button";
  skip.textContent = "Skip game";
  skip.setAttribute("data-skip-scene", "");
  actions.append(retry, done, skip);
  view.append(heading, instructions, status, field, lineLabel, line, reveal, actions);
  dialog.append(view);

  const previousFocus = document.activeElement;
  const tokens = words.map((word, index) => {
    const token = document.createElement("button");
    token.className = "word-catch-token";
    token.type = "button";
    token.textContent = word;
    token.setAttribute("aria-label", `Catch word ${index + 1}: ${word}`);
    field.append(token);
    return token;
  });
  let caughtCount = 0;
  let remaining = 30;
  let gameTimer;
  let driftTimer;
  let lastDodge = 0;

  function clearRoundTimers() {
    clearInterval(gameTimer);
    clearInterval(driftTimer);
  }

  function updateStatus() {
    status.textContent = `${caughtCount} of ${words.length} caught · 0:${String(remaining).padStart(2, "0")} left`;
  }

  function finishRound(success) {
    clearRoundTimers();
    for (const token of tokens) token.disabled = true;
    if (success) {
      status.textContent = "Caught them all!";
      reveal.hidden = false;
      done.hidden = false;
    } else {
      status.textContent = "The words escaped. Give it another try?";
      retry.hidden = false;
    }
  }

  function placeToken(token, avoidPoint, scatter = false) {
    const width = Math.max(0, field.clientWidth - token.offsetWidth);
    const height = Math.max(0, field.clientHeight - token.offsetHeight);
    const currentLeft = Number.parseFloat(token.style.left || "0");
    const currentTop = Number.parseFloat(token.style.top || "0");
    const currentX = currentLeft + token.offsetWidth / 2;
    const currentY = currentTop + token.offsetHeight / 2;
    const awayAngle = avoidPoint
      ? Math.atan2(currentY - avoidPoint.y, currentX - avoidPoint.x)
      : 0;
    let left = 0;
    let top = 0;
    for (let attempt = 0; attempt < 8; attempt++) {
      if (scatter || !token.style.left) {
        left = Math.random() * width;
        top = Math.random() * height;
      } else {
        const angle = avoidPoint
          ? awayAngle + (Math.random() - .5) * .8
          : Math.random() * Math.PI * 2;
        const distance = avoidPoint ? 58 + Math.random() * 22 : 26 + Math.random() * 32;
        left = Math.max(0, Math.min(width, currentLeft + Math.cos(angle) * distance));
        top = Math.max(0, Math.min(height, currentTop + Math.sin(angle) * distance));
      }
      const collides = tokens.some((other) => {
        if (other === token || other.hidden || other.dataset.caught) return false;
        const otherLeft = Number.parseFloat(other.style.left || "0");
        const otherTop = Number.parseFloat(other.style.top || "0");
        const xGap = Math.abs(left + token.offsetWidth / 2 - otherLeft - other.offsetWidth / 2);
        const yGap = Math.abs(top + token.offsetHeight / 2 - otherTop - other.offsetHeight / 2);
        return xGap < (token.offsetWidth + other.offsetWidth) / 2 &&
          yGap < (token.offsetHeight + other.offsetHeight) / 2;
      });
      if (!collides) break;
    }
    token.style.left = `${left}px`;
    token.style.top = `${top}px`;
  }

  function catchToken(token) {
    if (token.dataset.caught || token.disabled) return;
    token.dataset.caught = "";
    token.hidden = true;
    const caughtWord = document.createElement("span");
    caughtWord.className = "word-catch-caught";
    caughtWord.textContent = token.textContent;
    line.append(caughtWord);
    caughtCount++;
    updateStatus();
    if (caughtCount === words.length) finishRound(true);
  }

  for (const token of tokens) {
    let dragging = false;
    let moved = false;
    let offsetX = 0;
    let offsetY = 0;
    let startX = 0;
    let startY = 0;
    token.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || token.disabled) return;
      event.preventDefault();
      const bounds = token.getBoundingClientRect();
      const fieldBounds = field.getBoundingClientRect();
      dragging = true;
      moved = false;
      startX = event.clientX;
      startY = event.clientY;
      offsetX = event.clientX - bounds.left;
      offsetY = event.clientY - bounds.top;
      token.dataset.dragging = "";
      token.setPointerCapture(event.pointerId);
      token.style.left = `${bounds.left - fieldBounds.left}px`;
      token.style.top = `${bounds.top - fieldBounds.top}px`;
    });
    token.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      if (Math.hypot(event.clientX - startX, event.clientY - startY) > 8) moved = true;
      const bounds = field.getBoundingClientRect();
      token.style.left = `${Math.max(0, Math.min(field.clientWidth - token.offsetWidth, event.clientX - bounds.left - offsetX))}px`;
      token.style.top = `${Math.max(0, Math.min(field.clientHeight - token.offsetHeight, event.clientY - bounds.top - offsetY))}px`;
    });
    token.addEventListener("pointerup", (event) => {
      if (!dragging) return;
      dragging = false;
      delete token.dataset.dragging;
      const lineBounds = line.getBoundingClientRect();
      const overLine = event.clientX >= lineBounds.left && event.clientX <= lineBounds.right &&
        event.clientY >= lineBounds.top && event.clientY <= lineBounds.bottom;
      if (!moved || overLine) catchToken(token);
      else placeToken(token);
    });
    token.addEventListener("pointercancel", () => {
      if (!dragging) return;
      dragging = false;
      delete token.dataset.dragging;
      placeToken(token);
    });
    token.addEventListener("click", (event) => {
      if (event.detail === 0) catchToken(token);
    });
  }

  field.addEventListener("pointermove", (event) => {
    if (reducedCutsceneMotion() || event.pointerType === "touch" ||
        event.target.closest(".word-catch-token[data-dragging]")) return;
    const now = performance.now();
    if (now - lastDodge < 700) return;
    const bounds = field.getBoundingClientRect();
    const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    const nearby = tokens.find((token) => {
      if (token.hidden || token.disabled || token.dataset.caught) return false;
      const tokenBounds = token.getBoundingClientRect();
      return Math.hypot(
        event.clientX - (tokenBounds.left + tokenBounds.width / 2),
        event.clientY - (tokenBounds.top + tokenBounds.height / 2),
      ) < 55;
    });
    if (nearby) {
      lastDodge = now;
      placeToken(nearby, point);
    }
  });

  function startRound() {
    clearRoundTimers();
    caughtCount = 0;
    remaining = 30;
    lastDodge = 0;
    line.replaceChildren();
    reveal.hidden = true;
    retry.hidden = true;
    done.hidden = true;
    for (const token of tokens) {
      token.hidden = false;
      token.disabled = false;
      delete token.dataset.caught;
      delete token.dataset.dragging;
    }
    updateStatus();
    requestAnimationFrame(() => tokens.forEach((token) => placeToken(token, undefined, true)));
    if (!reducedCutsceneMotion()) {
      driftTimer = setInterval(() => tokens.forEach((token) => {
        if (!token.hidden && !token.disabled && !token.dataset.dragging) placeToken(token);
      }), 2600);
    }
    gameTimer = setInterval(() => {
      remaining--;
      updateStatus();
      if (remaining <= 0) finishRound(false);
    }, 1000);
  }

  retry.addEventListener("click", startRound);
  done.addEventListener("click", () => dialog.close());
  skip.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    clearRoundTimers();
    dialog.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  startRound();
  return true;
}

function renderEasterEgg(egg, isNew) {
  const element = document.createElement("div");
  element.className = "message-egg";
  element.dataset.effect = egg.effect;
  element.toggleAttribute("data-new", isNew);
  const prop = document.createElement("span");
  prop.className = "egg-inline-prop";
  prop.setAttribute("aria-hidden", "true");
  prop.textContent = egg.scene.prop;
  const copy = document.createElement("span");
  copy.className = "egg-inline-copy";
  const caption = document.createElement("span");
  caption.className = "egg-inline-caption";
  caption.textContent = egg.caption;
  const punchline = document.createElement("span");
  punchline.className = "egg-inline-punchline";
  punchline.textContent = egg.joke ?? egg.scene.punchline;
  copy.append(caption, punchline);
  const play = document.createElement("button");
  play.type = "button";
  play.className = "outline-button";
  play.textContent = "Replay";
  play.setAttribute("aria-label", "Replay Easter egg");
  play.addEventListener("click", () => openEasterEgg(egg));
  element.append(prop, copy, play);
  const burst = eggMotion(element, egg.scene.prop);
  if (isNew) burst(19, "24%");
  if (egg.sound === "beethoven-fifth") {
    const motif = document.createElement("button");
    motif.type = "button";
    motif.className = "outline-button";
    motif.textContent = "Play motif";
    motif.setAttribute("aria-label", "Play the opening motif of Beethoven’s Fifth");
    motif.addEventListener("click", playMotif);
    element.append(motif);
  }
  return element;
}
