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
    motifAudio.currentTime = 0;
    await motifAudio.play();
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

function renderEasterEgg(egg) {
  const element = document.createElement("div");
  element.className = "message-egg";
  element.dataset.effect = egg.effect;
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
  if (egg.sound === "beethoven-fifth") {
    const motif = document.createElement("button");
    motif.type = "button";
    motif.className = "outline-button";
    motif.textContent = "Play motif";
    motif.setAttribute("aria-label", "Play the opening motif of Beethoven’s Fifth");
    motif.addEventListener("click", playMotif);
    element.append(motif);
  }
  return {
    element,
    animateReveal() {
      element.dataset.revealed = "";
      burst(19, "24%");
    },
  };
}
