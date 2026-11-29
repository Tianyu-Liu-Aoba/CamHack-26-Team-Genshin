function maybeOpenWordCatchGame(rewritten) {
  const words = rewritten.match(/\S+/gu) ?? [];
  if (words.length < 6 || words.length > 7 || Math.random() >= .05) return false;
  return showWordCatchGame(rewritten, words);
}

function showWordCatchGame(rewritten, words) {
  const dialog = document.createElement("dialog");
  dialog.className = "word-catch-game";
  dialog.setAttribute("aria-labelledby", "word-catch-title");
  dialog.innerHTML = `
    <div class="word-catch-view">
      <h2 id="word-catch-title" tabindex="-1" autofocus>Catch the runaway words</h2>
      <p>Tap a word or drag it into the catch line before time runs out.</p>
      <div class="word-catch-score">
        <span role="status"></span>
        <span role="timer" aria-label="Time left"></span>
      </div>
      <div class="word-catch-field" role="group" aria-label="Runaway words"></div>
      <div class="word-catch-line" role="group" aria-label="Catch line"></div>
      <section class="word-catch-reveal" hidden>
        <h3>Rewritten message</h3>
        <p></p>
      </section>
      <div class="word-catch-actions">
        <button type="button" class="outline-button" data-retry hidden>Try again</button>
        <button type="button" class="outline-button" data-done hidden>Done</button>
        <button type="button" class="outline-button" data-skip-scene>Skip game</button>
      </div>
    </div>`;

  const field = dialog.querySelector(".word-catch-field");
  const line = dialog.querySelector(".word-catch-line");
  const status = dialog.querySelector("[role=status]");
  const timer = dialog.querySelector("[role=timer]");
  const reveal = dialog.querySelector(".word-catch-reveal");
  const retry = dialog.querySelector("[data-retry]");
  const done = dialog.querySelector("[data-done]");
  reveal.querySelector("p").textContent = rewritten;

  const slots = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const positions = new Map();
  const tokens = words.map((word) => {
    const token = document.createElement("button");
    token.className = "word-catch-token";
    token.type = "button";
    token.textContent = word;
    token.title = word;
    field.append(token);
    return token;
  });
  let drag;
  let deadline;
  let clock;
  let drift;
  let nextDodge;

  function motionEnabled() {
    return !reducedEggMotion.matches && !document.documentElement.classList.contains("reduce-motion");
  }

  function placeToken(token, slot) {
    positions.set(token, slot);
    token.style.left = `${((slot % 3) + .5) * 100 / 3}%`;
    token.style.top = `${(Math.floor(slot / 3) + .5) * 100 / 3}%`;
  }

  function moveToken(token) {
    const taken = new Set(positions.values());
    const available = slots.filter((slot) => !taken.has(slot));
    placeToken(token, available[Math.floor(Math.random() * available.length)]);
  }

  function driftToken(token) {
    token.dataset.drifting = "";
    moveToken(token);
  }

  function endDrag() {
    if (!drag) return;
    const { token, pointerId } = drag;
    drag = null;
    delete token.dataset.dragging;
    placeToken(token, positions.get(token));
    if (token.hasPointerCapture(pointerId)) token.releasePointerCapture(pointerId);
  }

  function stopRound() {
    clearInterval(clock);
    clearInterval(drift);
    endDrag();
  }

  function finishRound(success) {
    stopRound();
    for (const token of tokens) token.disabled = true;
    status.textContent = success ? "Caught them all!" : "The words escaped.";
    timer.hidden = true;
    reveal.hidden = !success;
    done.hidden = !success;
    retry.hidden = success;
    (success ? done : retry).focus({ preventScroll: true });
  }

  function tick() {
    const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    const label = `0:${String(left).padStart(2, "0")} left`;
    if (timer.textContent !== label) timer.textContent = label;
    if (!left) finishRound(false);
  }

  function catchToken(token) {
    if (token.hidden || token.disabled) return;
    if (performance.now() >= deadline) {
      finishRound(false);
      return;
    }
    if (drag?.token === token) endDrag();
    const wasFocused = document.activeElement === token;
    token.hidden = true;
    positions.delete(token);
    const caught = document.createElement("span");
    caught.textContent = token.textContent;
    line.append(caught);
    status.textContent = `${line.childElementCount} of ${words.length} caught`;
    if (!positions.size) finishRound(true);
    else if (wasFocused) {
      const next = tokens.slice(tokens.indexOf(token) + 1).find((word) => !word.hidden);
      (next ?? tokens.find((word) => !word.hidden)).focus({ preventScroll: true });
    }
  }

  for (const token of tokens) {
    token.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || drag || token.disabled) return;
      event.preventDefault();
      const bounds = token.getBoundingClientRect();
      drag = {
        token, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
        offsetX: bounds.left + bounds.width / 2 - event.clientX,
        offsetY: bounds.top + bounds.height / 2 - event.clientY,
      };
      token.setPointerCapture(event.pointerId);
      token.dataset.dragging = "";
      moveDrag(event);
    });
    token.addEventListener("pointermove", (event) => {
      if (drag?.pointerId === event.pointerId) moveDrag(event);
    });
    token.addEventListener("pointerup", (event) => {
      if (drag?.pointerId !== event.pointerId) return;
      const bounds = line.getBoundingClientRect();
      const overLine = event.clientX >= bounds.left && event.clientX <= bounds.right &&
        event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      const tapped = Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <= 8;
      endDrag();
      if (tapped || overLine) catchToken(token);
    });
    token.addEventListener("lostpointercapture", (event) => {
      if (drag?.pointerId === event.pointerId) endDrag();
    });
    token.addEventListener("click", (event) => {
      if (event.detail === 0) catchToken(token);
    });
  }

  function moveDrag(event) {
    const bounds = field.getBoundingClientRect();
    drag.token.style.left = `${event.clientX - bounds.left - field.clientLeft + drag.offsetX}px`;
    drag.token.style.top = `${event.clientY - bounds.top - field.clientTop + drag.offsetY}px`;
  }

  field.addEventListener("pointermove", (event) => {
    const now = performance.now();
    if (drag || event.pointerType === "touch" || now < nextDodge || !motionEnabled()) return;
    const nearby = tokens.find((token) => {
      if (token.hidden || token.disabled) return false;
      const bounds = token.getBoundingClientRect();
      return Math.hypot(event.clientX - bounds.left - bounds.width / 2,
        event.clientY - bounds.top - bounds.height / 2) < 55;
    });
    if (nearby) {
      driftToken(nearby);
      nextDodge = now + 700;
    }
  });

  function startRound() {
    positions.clear();
    nextDodge = 0;
    line.replaceChildren();
    status.textContent = `0 of ${words.length} caught`;
    timer.hidden = false;
    reveal.hidden = true;
    retry.hidden = true;
    done.hidden = true;
    for (const token of tokens) {
      token.hidden = false;
      token.disabled = false;
      delete token.dataset.drifting;
      moveToken(token);
    }
    deadline = performance.now() + 30_000;
    tick();
    clock = setInterval(tick, 250);
    drift = setInterval(() => {
      if (!motionEnabled()) return;
      for (const token of positions.keys()) {
        if (token !== drag?.token) driftToken(token);
      }
    }, 2600);
  }

  retry.addEventListener("click", () => {
    startRound();
    tokens[0].focus({ preventScroll: true });
  });
  done.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", stopRound, { once: true });
  if (!mountCutscene(dialog)) return false;
  startRound();
  return true;
}
