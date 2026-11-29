const sceneSoundCues = {
  caesar: [{ at: .16, sound: "paper" }, { at: 1.12, sound: "seal" }],
  holmes: [{ at: .28, sound: "pin" }, { at: 1.02, sound: "chime" }],
  machiavelli: [{ at: .58, sound: "chess" }, { at: 1.36, sound: "chess" }],
  dracula: [{ at: .42, sound: "wind" }, { at: 1.3, sound: "bat" }],
  lincoln: [{ at: .18, sound: "quill" }, { at: 1.03, sound: "page" }],
  shakespeare: [{ at: .18, sound: "curtain" }, { at: 1.06, sound: "plop" }],
  churchill: [{ at: .18, sound: "radio" }, { at: 1.12, sound: "ping" }],
  confucian: [{ at: .28, sound: "pour" }, { at: 1.2, sound: "cup" }],
  dmitri: [
    { at: .12, sound: "low" },
    { at: .48, sound: "high" },
    { at: .92, sound: "resolve" },
  ],
  yoda: [{ at: .12, sound: "whoosh" }],
};
const sceneActionCues = {
  caesar: "seal",
  holmes: "chime",
  wizard: "collision",
  austen: "cup",
  machiavelli: "chess",
  dracula: "bat",
  lincoln: "page",
  shakespeare: "plop",
  churchill: "ping",
  confucian: "cup",
  trump: "chime",
  dmitri: "resolve",
  socrates: "chime",
  wilde: "plop",
  yoda: "collision",
  regency: "cup",
  renaissance: "curtain",
  props: "collision",
};
let cutsceneSoundEnabled = true;
let cutsceneAudio;
let cutsceneMasterGain;
let cutsceneSoundVolume = 100;
let activeSoundNodes = new Set();
let activeSoundDialog;
let audioErrorShown = false;
const cutsceneMediaSources = new WeakMap();
const CUTSCENE_SOUND_BOOST = 1.5;

function showCutsceneAudioError(message) {
  if (audioErrorShown) return;
  audioErrorShown = true;
  showToast(message);
}

function createCutsceneAudio() {
  if (cutsceneAudio) return cutsceneAudio;
  if (!window.AudioContext) {
    showCutsceneAudioError("Cutscene sound effects are not supported in this browser.");
    return null;
  }
  let context;
  try {
    context = new window.AudioContext();
    const masterGain = context.createGain();
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.knee.value = 6;
    compressor.ratio.value = 4;
    compressor.attack.value = .003;
    compressor.release.value = .15;
    masterGain.connect(compressor);
    compressor.connect(context.destination);
    cutsceneAudio = context;
    cutsceneMasterGain = masterGain;
    setCutsceneSoundVolume(cutsceneSoundVolume);
  } catch {
    context?.close();
    showCutsceneAudioError("Could not start cutscene sound effects.");
    return null;
  }
  return cutsceneAudio;
}

function setCutsceneSoundVolume(value) {
  const volume = Number(value);
  if (!Number.isFinite(volume)) return;
  cutsceneSoundVolume = Math.min(150, Math.max(0, Math.round(volume)));
  if (cutsceneMasterGain && cutsceneAudio) {
    cutsceneMasterGain.gain.setTargetAtTime(
      CUTSCENE_SOUND_BOOST * cutsceneSoundVolume / 100,
      cutsceneAudio.currentTime,
      .025,
    );
  }
}

async function playCutsceneMedia(audio) {
  if (!window.AudioContext) {
    audio.volume = Math.min(1, cutsceneSoundVolume / 100);
    audio.currentTime = 0;
    await audio.play();
    return;
  }
  const context = createCutsceneAudio();
  if (!context) throw new Error("Cutscene audio is unavailable.");
  let source = cutsceneMediaSources.get(audio);
  if (!source) {
    source = context.createMediaElementSource(audio);
    cutsceneMediaSources.set(audio, source);
    source.connect(cutsceneMasterGain);
  }
  if (context.state === "suspended") await context.resume();
  audio.currentTime = 0;
  await audio.play();
}

function resumeCutsceneAudio() {
  if (!cutsceneSoundEnabled) return false;
  const context = createCutsceneAudio();
  if (!context) return false;
  if (context.state === "suspended") {
    context.resume().catch(() => {
      showCutsceneAudioError("Could not start cutscene sound effects.");
    });
  }
  return true;
}

function stopCutsceneAudio() {
  for (const node of activeSoundNodes) {
    node.stop();
    node.disconnect();
  }
  activeSoundNodes.clear();
}

function setCutsceneSoundEnabled(enabled, userGesture = false) {
  cutsceneSoundEnabled = Boolean(enabled);
  let usable = true;
  if (!cutsceneSoundEnabled) stopCutsceneAudio();
  else if (userGesture && !resumeCutsceneAudio()) {
    cutsceneSoundEnabled = false;
    usable = false;
  }
  for (const button of document.querySelectorAll("[data-sound-toggle]")) {
    button.textContent = cutsceneSoundEnabled ? "Mute sounds" : "Turn sound on";
    button.setAttribute("aria-pressed", String(cutsceneSoundEnabled));
  }
  return usable;
}

function registerSoundNode(node) {
  activeSoundNodes.add(node);
  node.addEventListener("ended", () => {
    activeSoundNodes.delete(node);
    node.disconnect();
  }, { once: true });
  return node;
}

function playTone(frequency, duration, {
  type = "sine",
  volume = .045,
  endFrequency = frequency,
  delay = 0,
} = {}) {
  if (!cutsceneSoundEnabled || !cutsceneAudio || cutsceneAudio.state !== "running") return;
  const now = cutsceneAudio.currentTime + delay;
  const oscillator = registerSoundNode(cutsceneAudio.createOscillator());
  const gain = cutsceneAudio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (endFrequency !== frequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(.012, duration / 3));
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(cutsceneMasterGain);
  oscillator.start(now);
  oscillator.stop(now + duration + .01);
}

function playNoise(duration, volume, filterFrequency, type = "lowpass") {
  if (!cutsceneSoundEnabled || !cutsceneAudio || cutsceneAudio.state !== "running") return;
  const sampleCount = Math.ceil(cutsceneAudio.sampleRate * duration);
  const buffer = cutsceneAudio.createBuffer(1, sampleCount, cutsceneAudio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < sampleCount; index++) samples[index] = Math.random() * 2 - 1;
  const source = registerSoundNode(cutsceneAudio.createBufferSource());
  const filter = cutsceneAudio.createBiquadFilter();
  const gain = cutsceneAudio.createGain();
  source.buffer = buffer;
  filter.type = type;
  filter.frequency.setValueAtTime(filterFrequency, cutsceneAudio.currentTime);
  gain.gain.setValueAtTime(.0001, cutsceneAudio.currentTime);
  gain.gain.exponentialRampToValueAtTime(volume, cutsceneAudio.currentTime + .025);
  gain.gain.exponentialRampToValueAtTime(.0001, cutsceneAudio.currentTime + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(cutsceneMasterGain);
  source.start();
  source.stop(cutsceneAudio.currentTime + duration + .01);
}

function playSceneCue(name) {
  if (!cutsceneAudio || cutsceneAudio.state !== "running") return;
  switch (name) {
    case "paper":
      playNoise(.34, .028, 1600);
      playTone(330, .28, { type: "triangle", volume: .018, endFrequency: 220 });
      break;
    case "seal":
      playTone(135, .16, { type: "triangle", volume: .075, endFrequency: 92 });
      playTone(920, .035, { volume: .028 });
      break;
    case "pin":
      playNoise(.035, .025, 3000);
      playTone(690, .045, { type: "triangle", volume: .025 });
      break;
    case "chime":
      playTone(880, .22, { volume: .035 });
      playTone(1320, .28, { volume: .022, delay: .055 });
      break;
    case "collision":
      playTone(290, .12, { type: "triangle", volume: .055, endFrequency: 130 });
      playTone(980, .2, { volume: .024, delay: .045 });
      break;
    case "chess":
      playTone(235, .09, { type: "triangle", volume: .06, endFrequency: 160 });
      playNoise(.045, .025, 850);
      break;
    case "wind":
      playNoise(.48, .018, 780);
      break;
    case "bat":
      playNoise(.2, .025, 1800, "highpass");
      playTone(510, .12, { volume: .018, endFrequency: 780 });
      break;
    case "quill":
      playNoise(.52, .015, 2100, "highpass");
      break;
    case "page":
      playNoise(.28, .03, 1050);
      break;
    case "curtain":
      playNoise(.55, .028, 1250);
      break;
    case "plop":
      playTone(270, .16, { type: "triangle", volume: .06, endFrequency: 95 });
      break;
    case "radio":
      playNoise(.28, .018, 1250);
      playTone(185, .08, { type: "triangle", volume: .025 });
      break;
    case "ping":
      playTone(760, .2, { volume: .032 });
      playTone(1040, .24, { volume: .022, delay: .065 });
      break;
    case "pour":
      playNoise(.52, .022, 900);
      playTone(440, .42, { volume: .012, endFrequency: 300 });
      break;
    case "cup":
      playTone(570, .11, { type: "triangle", volume: .04 });
      playTone(760, .17, { volume: .025, delay: .055 });
      break;
    case "low":
      playTone(330, .16, { type: "triangle", volume: .035 });
      break;
    case "high":
      playTone(494, .16, { type: "triangle", volume: .035 });
      break;
    case "resolve":
      playTone(659, .24, { volume: .035 });
      break;
    case "whoosh":
      playNoise(.62, .022, 1400);
      playTone(240, .45, { volume: .012, endFrequency: 520 });
      break;
  }
}

function playSceneSoundTrack(sceneKey, dialog) {
  const cues = sceneSoundCues[sceneKey];
  if (!cues || (sceneKey === "yoda" && reducedCutsceneMotion())) return;
  activeSoundDialog = dialog;
  let startedAt;
  let nextCue = 0;
  const advance = (time) => {
    if (!dialog.open || activeSoundDialog !== dialog) return;
    startedAt ??= time;
    while (nextCue < cues.length && time - startedAt >= cues[nextCue].at * 1000) {
      if (cutsceneSoundEnabled) playSceneCue(cues[nextCue].sound);
      nextCue++;
    }
    if (nextCue < cues.length) requestAnimationFrame(advance);
  };
  requestAnimationFrame(advance);
}

function playSceneActionCue(sceneKey, dialog) {
  const cue = sceneActionCues[sceneKey];
  if (!cue || !cutsceneSoundEnabled) return;
  const context = createCutsceneAudio();
  if (!context) return;
  activeSoundDialog = dialog;
  const play = () => {
    if (dialog.open && activeSoundDialog === dialog && cutsceneSoundEnabled) {
      playSceneCue(cue);
    }
  };
  if (context.state === "running") play();
  else {
    context.resume().then(play).catch(() => {
      showCutsceneAudioError("Could not start cutscene sound effects.");
    });
  }
}

function circlesOverlap(first, firstRadius, second, secondRadius) {
  const dx = first.x - second.x;
  const dy = first.y - second.y;
  const radius = firstRadius + secondRadius;
  return dx * dx + dy * dy <= radius * radius;
}

function reducedCutsceneMotion() {
  return document.documentElement.classList.contains("reduce-motion") ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function animateYodaCollision(dialog, orbitScene) {
  if (reducedCutsceneMotion()) return;

  const planet = orbitScene.querySelector(".signature-orbit-planet");
  const ship = orbitScene.querySelector(".signature-orbit-ship");
  const impactFlash = orbitScene.querySelector(".signature-orbit-impact");
  const width = orbitScene.clientWidth;
  const height = orbitScene.clientHeight;
  if (!width || !height || !planet.offsetWidth || !ship.offsetWidth) return;

  const planetCenter = { x: width * .78, y: height * .43 };
  const planetRadius = planet.offsetWidth / 2;
  const shipRadius = ship.offsetWidth / 2;
  const start = { x: width * .14, y: height * .72 };
  const finish = { x: width * .95, y: height * .35 };
  const direction = { x: finish.x - start.x, y: finish.y - start.y };
  const directionLength = Math.hypot(direction.x, direction.y);
  let startedAt;
  let collisionAt;
  let impactPoint;
  let bounceDirection;

  const positionShip = (point, heading) => {
    ship.style.left = `${point.x / width * 100}%`;
    ship.style.top = `${point.y / height * 100}%`;
    ship.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(heading.y, heading.x) + Math.PI / 2}rad)`;
  };

  const frame = (time) => {
    if (!dialog.open || !orbitScene.isConnected || reducedCutsceneMotion()) return;
    startedAt ??= time;
    let point;
    let heading;
    if (collisionAt === undefined) {
      const progress = Math.min((time - startedAt) / 2800, 1);
      point = {
        x: start.x + direction.x * progress,
        y: start.y + direction.y * progress,
      };
      heading = direction;
    } else {
      const bounceProgress = Math.min((time - collisionAt) / 620, 1);
      const distance = planetRadius + shipRadius + Math.min(width, height) * .16 * bounceProgress;
      point = {
        x: planetCenter.x + bounceDirection.x * distance,
        y: planetCenter.y + bounceDirection.y * distance,
      };
      heading = bounceDirection;
    }

    positionShip(point, heading);
    if (collisionAt === undefined && circlesOverlap(point, shipRadius, planetCenter, planetRadius)) {
      collisionAt = time;
      impactPoint = point;
      const dx = point.x - planetCenter.x;
      const dy = point.y - planetCenter.y;
      const separation = Math.hypot(dx, dy);
      bounceDirection = separation
        ? { x: dx / separation, y: dy / separation }
        : { x: -direction.x / directionLength, y: -direction.y / directionLength };
      impactFlash.style.left = `${impactPoint.x / width * 100}%`;
      impactFlash.style.top = `${impactPoint.y / height * 100}%`;
      impactFlash.dataset.active = "";
      ship.dataset.collided = "";
      playSceneCue("collision");
    }

    const finished = collisionAt === undefined
      ? time - startedAt >= 3400
      : time - collisionAt >= 900;
    if (!finished) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function addSceneSoundToggle(dialog) {
  if (!sceneSoundCues[dialog.dataset.scene] && !sceneActionCues[dialog.dataset.scene]) return null;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "signature-sound";
  button.dataset.soundToggle = "";
  button.setAttribute("aria-pressed", String(cutsceneSoundEnabled));
  button.textContent = cutsceneSoundEnabled ? "Mute sounds" : "Turn sound on";
  button.addEventListener("click", () => {
    setCutsceneSoundPreference(!cutsceneSoundEnabled);
  });
  return button;
}

document.addEventListener("pointerdown", resumeCutsceneAudio, true);
document.addEventListener("keydown", resumeCutsceneAudio, true);

const cutsceneArt = {
  caesar: { title: ["VENI.", "VIDI.", "VICI."], objects: ["✦", "V", "I", "✦"], layout: "poster" },
  holmes: {
    title: ["CASE CLOSED"],
    objects: ["+", "⟡", "+", "⌗"],
    layout: "terminal",
    lines: ["> OPEN CASE 221B", "> CONNECTING THE CLUES…", "✓ OBVIOUS, IN RETROSPECT"],
  },
  wizard: { title: ["A WIZARD", "ARRIVES"], objects: ["✧", "✦", "◇", "✧"], layout: "poster" },
  austen: { title: ["A SOCIETY", "SCANDAL"], objects: ["❧", "✿", "❦", "✧"], layout: "letter" },
  machiavelli: { title: ["A PRUDENT", "MOVE"], objects: ["♟", "♚", "♜", "♞"], layout: "chess" },
  dracula: { title: ["AFTER", "MIDNIGHT"], objects: ["🦇", "⋆", "🦇", "✦"], layout: "eclipse" },
  lincoln: { title: ["FOUR SCORE", "DRAFTS LATER"], objects: ["✶", "❧", "✶", "❧"], layout: "letter" },
  shakespeare: { title: ["EXIT, PURSUED", "BY A TOMATO"], objects: ["✧", "🍅", "✧", "✦"], layout: "stage" },
  churchill: {
    title: ["WE SHALL", "PROCEED"],
    objects: ["+", "◈", "+", "·"],
    layout: "terminal",
    lines: ["> FIELD REPORT RECEIVED", "> MORALE: INTACT", "✓ NEXT POSITION MARKED"],
  },
  confucian: { title: ["禮", "誠"], objects: ["·", "◌", "·", "○"], layout: "ink", lang: "zh-Hant" },
  trump: { title: ["TREMENDOUS", "SQUEAK"], objects: ["✷", "★", "★", "✷"], layout: "marquee" },
  dmitri: { title: ["I LOVE IT.", "I HATE IT."], objects: ["+", "−", "−", "+"], layout: "split" },
  beethoven: { title: ["DA DA DA", "DAAAM"], objects: ["♪", "♪", "♪", "♫"], layout: "score" },
  socrates: { title: ["WHAT IF…"], objects: ["?", "?", "?", "?"], layout: "balloon" },
  wilde: { title: ["THE HAT.", "THE SCANDAL."], objects: ["◇", "◆", "◆", "◇"], layout: "deco" },
  yoda: { title: ["PATIENCE", "YOU MUST HAVE"], objects: ["·", "✧", "⋆", "◒"], layout: "orbit" },
  regency: { title: ["TEA FIRST.", "SCANDAL LATER."], objects: ["✿", "❧", "❧", "✿"], layout: "porcelain" },
  renaissance: { title: ["ENTER", "THE CURTAIN"], objects: ["❧", "✤", "✤", "❧"], layout: "playbill" },
  props: { title: ["PLOT", "TWIST!"], objects: ["✷", "◆", "✦", "◆"], layout: "comic" },
};

function mountCutscene(dialog, duration) {
  if (document.querySelector("dialog[open]")) return;
  const previousFocus = document.activeElement;
  let closeTimer;
  const keepOpen = (time = duration) => {
    clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => dialog.close(), time);
  };
  dialog.querySelector("[data-skip-scene]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    clearTimeout(closeTimer);
    if (activeSoundDialog === dialog) {
      activeSoundDialog = null;
      stopCutsceneAudio();
    }
    dialog.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  keepOpen();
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
  let orbitScene;
  if (egg.scene.key === "yoda") {
    orbitScene = document.createElement("div");
    orbitScene.className = "signature-orbit-scene";
    orbitScene.setAttribute("aria-hidden", "true");
    for (const className of ["signature-orbit-planet", "signature-orbit-ship", "signature-orbit-impact"]) {
      const object = document.createElement("span");
      object.className = className;
      orbitScene.append(object);
    }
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
  const controls = document.createElement("div");
  controls.className = "signature-controls";
  const soundToggle = addSceneSoundToggle(dialog);
  if (soundToggle) controls.append(soundToggle);
  controls.append(skip);
  if (orbitScene) view.append(decor, orbitScene, content);
  else view.append(decor, content);
  dialog.append(view, controls);

  const keepOpen = mountCutscene(dialog, 5100);
  if (!keepOpen) return;
  playSceneSoundTrack(egg.scene.key, dialog);
  if (orbitScene) animateYodaCollision(dialog, orbitScene);
  const burst = eggMotion(content, egg.scene.prop);
  let windingUp = false;
  action.addEventListener("click", () => {
    keepOpen();
    if (egg.sound !== "beethoven-fifth") playSceneActionCue(egg.scene.key, dialog);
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
