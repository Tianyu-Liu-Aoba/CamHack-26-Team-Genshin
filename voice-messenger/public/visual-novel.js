(() => {
  const scene = document.querySelector("#visual-novel");
  if (!scene) return;

  const byId = (id) => document.getElementById(id);
  const openButton = byId("open-visual-novel");
  const title = byId("visual-title");
  const backdrop = byId("visual-backdrop");
  const castRoot = byId("visual-cast");
  const dialogue = byId("visual-dialogue");
  const speaker = byId("visual-speaker");
  const voice = byId("visual-voice");
  const line = byId("visual-line");
  const history = byId("visual-history");
  const historyHome = history.parentElement;
  const historyList = byId("visual-history-list");
  const historyButton = byId("visual-history-toggle");
  const previous = byId("visual-prev");
  const next = byId("visual-next");
  const latest = byId("visual-latest");
  const reply = byId("visual-write");
  const composeHost = byId("visual-compose-host");
  const composerHome = composer.parentElement;
  const toast = byId("toast");
  const toastHome = toast.parentElement;
  const character = byId("visual-character");
  const characterButton = byId("visual-character-toggle");
  const silverChoice = character.querySelector('[data-character="silver"]');
  const help = byId("visual-help");
  const helpButton = byId("visual-help-toggle");
  const outfitSelect = byId("visual-outfit");
  const expressionSelect = byId("visual-expression");
  const liveExpression = byId("visual-live-expression");
  const library = byId("visual-avatar-library");
  const libraryOptions = byId("visual-library-options");
  const fileInput = byId("visual-upload");
  const chooseFile = byId("visual-choose-file");
  const uploadVariant = byId("visual-upload-variant");
  const renameAvatar = byId("visual-rename-avatar");
  const profileOptions = byId("visual-profile-options");
  const useReference = byId("visual-use-reference");
  const useNeutral = byId("visual-use-neutral");
  const costumeOption = outfitSelect.querySelector('option[value="costume"]');
  const artworkOption = outfitSelect.querySelector('option[value="artwork"]');
  const removePortrait = byId("visual-remove-portrait");
  const uploadStatus = byId("visual-upload-status");
  const redrawStatus = byId("visual-redraw");
  const redrawMessage = byId("visual-redraw-message");
  const redrawProgress = byId("visual-redraw-progress");
  const redrawRetry = byId("visual-redraw-retry");
  const backlog = document.createElement("dialog");
  backlog.className = "visual-backlog";
  backlog.setAttribute("aria-labelledby", "visual-history-title");
  backlog.innerHTML = `<header class="visual-backlog-bar">
    <button type="button" class="visual-button"><span class="visual-glyph" aria-hidden="true">‹</span> Back to scene</button>
    <p></p>
  </header>`;
  const backlogBack = backlog.querySelector("button");
  const backlogRoom = backlog.querySelector("p");
  historyButton.setAttribute("aria-haspopup", "dialog");
  scene.append(backlog);
  const historyDate = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });

  let room;
  let messages = [];
  let selectedId;
  let cast = [];
  let portraits = [];
  let profiles;
  let profilePortraits = [];
  let variantUpload = false;
  let privateSilver = false;
  let imageProvider = false;
  let costumePortraits = false;
  let requestVersion = 0;
  let historyJump;
  let writing = false;
  let updating = false;
  let previewingSlot = false;
  let libraryRequest;
  let activeRedraw;
  let changingBackdrop;
  const redrawResults = new Map();
  const redrawRetryDelay = 5000;
  const actors = new Map();
  const preparedUploads = new Map();
  const neckMeasurements = new Map();
  const portraitTools = () => import("/visual-portrait-prep.js?v=costume-redraws");

  const conversationPath = () => "/conversations/" + room.id + "/scene";
  const portraitPath = (userId, slot, expression) => `/api${conversationPath()}/portraits/${userId}/${slot}/${expression}`;
  const referencePath = (id) => `/api/scene/profiles/${id}/reference`;
  const profilePortraitPath = (member, slot, expression) =>
    `/api${conversationPath()}/profiles/${member.id}/${member.profile_id}/${slot}/${expression}`;
  const assistantPortrait = (id, expression) => `/visual/characters/${id}/${expression}.webp?v=reference-portraits`;
  const ownActor = () => cast.find((member) => member.id === currentUser.id);
  const ownPortraits = () => {
    const profile = ownActor()?.profile_id;
    return profile ? profilePortraits.filter((portrait) => portrait.profile_id === profile && portrait.revision !== "removed")
      : portraits.filter((portrait) => portrait.user_id === currentUser.id);
  };
  const costumeSlot = (costume) => `costume-${costume.artwork ?? costume.cut}-${costume.hue}`;
  const selectedSlot = () => outfitSelect.value === "costume" ? costumeSlot(ownActor().costume) : outfitSelect.value;
  const portraitSlotPath = (id, slot, expression) =>
    `${id ? `/scene/profiles/${id}` : "/scene"}/portraits/${slot}/${expression}`;
  const slotPath = () => portraitSlotPath(ownActor().profile_id, selectedSlot(), expressionSelect.value);
  const messageIndex = () => selectedId ? messages.findIndex((message) => message.id === selectedId) : messages.length - 1;

  const defaultCuts = { modern: "suit", period: "scholar", fantasy: "wizard" };

  function avatarOf(member) {
    if (member.avatar) return member.avatar;
    const seed = [...member.id].reduce((value, char) => (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0, 0);
    return { sprite: seed % 4, hair_hue: seed % 360, accent_hue: (seed >>> 8) % 360, clip: (seed >>> 16) % 4 };
  }

  function artwork(member, outfit, expression, previewing) {
    const costume = outfit === member.outfit && member.costume
      ? member.costume : { cut: defaultCuts[outfit], hue: 0, badge: "" };
    if (member.profile_id) {
      const slots = profilePortraits.filter((slot) => slot.profile_id === member.profile_id && slot.revision !== "removed");
      const find = (key) => slots.find((slot) => slot.outfit === key && slot.expression === expression)
        ?? slots.find((slot) => slot.outfit === key);
      const url = (slot) => `${profilePortraitPath(member, slot.outfit, slot.expression)}?v=${slot.revision}`;
      const preferred = previewing && ["artwork", "base"].includes(outfitSelect.value)
        ? outfitSelect.value : costumeSlot(costume);
      const chosen = find(preferred) ?? find(outfit) ?? find("base") ?? find("artwork") ?? slots[0];
      if (chosen?.outfit === "base") {
        return { image: url(chosen), costume, preparation: chosen.revision === "silver-head-v1" ? "silver" : undefined };
      }
      if (chosen) return { image: url(chosen), framed: chosen.framed, badge: chosen.outfit === preferred ? costume.badge : undefined };
    }
    if (member.character === "custom") {
      const slots = portraits.filter((slot) => slot.user_id === member.id);
      const slotFor = (kind) => slots.find((slot) => slot.outfit === kind && slot.expression === expression)
        ?? slots.find((slot) => slot.outfit === kind);
      const url = (slot) => `${portraitPath(member.id, slot.outfit, slot.expression)}?v=${slot.revision}`;
      const finished = (!previewing || outfitSelect.value === "costume") && slotFor(costumeSlot(costume));
      if (finished) return { image: url(finished), badge: costume.badge };
      const exactOutfit = slotFor(outfit);
      const base = slotFor("base");
      if (base && !(previewing && outfitSelect.value !== "base" && exactOutfit)) {
        return { image: url(base), costume, preparation: base.revision.startsWith("prepared-") ? undefined : "head" };
      }
      const full = exactOutfit ?? slotFor("modern") ?? slots.find((slot) => ["period", "fantasy"].includes(slot.outfit));
      if (full) return { image: url(full), preparation: full.revision.startsWith("prepared-") ? undefined : "background" };
    }
    if (member.character === "auburn") return { image: `/visual/auburn-head-${expression}.webp`, costume };
    if (member.character === "silver") {
      if (member.silver_cape && costume.cut === "wizard" && !costume.artwork && costume.hue === 0) {
        return { image: portraitPath(member.id, "silver-cape", expression), badge: costume.badge };
      }
      return { image: portraitPath(member.id, "silver", expression), costume, preparation: "silver" };
    }
    if (member.character === "deepseek" && costume.cut === "suit" && !costume.artwork) {
      const suit = { 0: "suit", 95: "suit-green" }[costume.hue];
      if (suit) return { image: `/visual/characters/deepseek/${suit}-${expression}.webp`, badge: costume.badge };
    }
    if (!member.profile_id && !["custom", "generated"].includes(member.character)) {
      return { image: assistantPortrait(member.character, expression), costume };
    }
    const avatar = avatarOf(member);
    return { image: `/visual/avatar-${avatar.sprite}-${expression}.webp`, costume, avatar };
  }

  function createActor(member) {
    const element = document.createElement("figure");
    element.className = "visual-actor";
    const sprite = document.createElement("div");
    sprite.className = "visual-sprite";
    const [image, hair, garment] = ["visual-portrait", "visual-hair", "visual-garment"].map((className) => {
      const layer = document.createElement("img");
      layer.className = className;
      layer.alt = "";
      return layer;
    });
    const clip = document.createElement("span");
    clip.className = "visual-avatar-clip";
    clip.setAttribute("aria-hidden", "true");
    const badge = document.createElement("span");
    badge.className = "visual-costume-badge";
    badge.setAttribute("aria-hidden", "true");
    const neck = document.createElement("span");
    neck.className = "visual-neck";
    const fittedGarment = document.createElement("canvas");
    fittedGarment.className = "visual-garment visual-fitted-garment";
    fittedGarment.width = fittedGarment.height = 512;
    fittedGarment.setAttribute("aria-hidden", "true");
    sprite.append(neck, image, hair, clip, garment, fittedGarment, badge);
    const caption = document.createElement("figcaption");
    caption.textContent = member.id === currentUser.id ? member.username + " · You" : member.username;
    element.append(sprite, caption);
    const actor = { element, sprite, image, hair, clip, garment, fittedGarment, neck, badge };
    image.addEventListener("load", () => fitCollar(actor));
    garment.addEventListener("load", () => fitCollar(actor));
    return actor;
  }

  // Width and center of each garment opening in the shared 512px sprite frame.
  const collars = {
    scholar: [77, 260], regency: [87, 259], doublet: [88, 262],
    toga: [101, 241], detective: [78, 257], suit: [81, 256],
    wizard: [81, 258], gothic: [84, 263], concert: [91, 258],
  };

  // Hand-traced openings for costumes whose collars differ from the shared garment.
  const costumeCollars = {
    "ocean-scholar": [80, 256, "42.19% 56.45%, 42.19% 61.72%, 42.97% 62.70%, 44.34% 63.48%, 46.09% 64.45%, 47.27% 65.04%, 48.24% 66.02%, 48.83% 67.58%, 49.22% 69.14%, 49.80% 69.92%, 50.20% 68.95%, 50.59% 67.38%, 51.37% 66.02%, 52.34% 65.23%, 53.52% 64.45%, 55.86% 63.48%, 57.03% 62.70%, 57.81% 61.52%, 57.81% 56.45%"],
    "lincoln": [77, 256.5, "42.58% 56.45%, 42.58% 61.72%, 43.75% 63.48%, 46.68% 65.23%, 49.22% 66.60%, 50.20% 67.38%, 50.98% 66.60%, 53.52% 65.04%, 56.45% 63.48%, 57.62% 61.72%, 57.62% 56.45%"],
    "karamazov": [64, 256, "43.75% 56.45%, 43.75% 60.74%, 44.53% 61.91%, 46.68% 62.70%, 48.83% 63.67%, 49.80% 64.26%, 50.59% 64.65%, 51.17% 63.87%, 53.52% 63.09%, 55.47% 62.11%, 56.25% 60.74%, 56.25% 56.45%"],
    "machiavelli": [69, 256.5, "43.36% 56.45%, 43.36% 61.13%, 44.73% 62.50%, 46.68% 63.09%, 49.02% 63.67%, 49.80% 65.23%, 50.20% 66.41%, 50.78% 64.84%, 51.56% 63.67%, 53.71% 62.89%, 55.66% 62.30%, 56.84% 60.94%, 56.84% 56.45%"],
    "wilde": [73, 255.5, "42.77% 56.45%, 42.77% 61.52%, 43.95% 62.70%, 46.09% 63.87%, 48.05% 64.65%, 49.80% 68.95%, 51.95% 64.65%, 54.49% 63.48%, 56.45% 62.30%, 57.03% 61.33%, 57.03% 56.45%"],
    "socrates": [65, 256.5, "43.55% 56.45%, 43.55% 61.33%, 42.77% 62.50%, 41.60% 63.28%, 39.45% 64.06%, 37.70% 64.84%, 37.70% 65.43%, 39.06% 66.80%, 41.21% 67.97%, 43.95% 69.14%, 46.88% 69.73%, 50.00% 69.92%, 53.13% 69.73%, 56.05% 68.95%, 58.59% 67.77%, 60.55% 66.60%, 61.33% 65.43%, 61.13% 64.84%, 59.18% 64.06%, 57.62% 63.09%, 57.03% 62.11%, 56.45% 61.33%, 56.45% 56.45%"],
    "churchill": [71, 256.5, "43.16% 56.45%, 43.16% 61.72%, 44.14% 62.89%, 46.09% 64.06%, 48.24% 65.23%, 50.20% 67.77%, 52.34% 65.04%, 54.30% 64.06%, 56.05% 62.70%, 57.03% 61.52%, 57.03% 56.45%"],
    "yoda": [68, 254, "42.97% 56.45%, 42.97% 61.33%, 43.95% 62.89%, 46.29% 63.67%, 48.44% 64.45%, 49.61% 65.82%, 50.39% 65.43%, 50.98% 64.45%, 53.71% 63.48%, 55.86% 62.50%, 56.25% 61.33%, 56.25% 56.45%"],
    "regency-wit": [78, 255, "42.19% 56.45%, 42.19% 61.33%, 42.77% 62.50%, 44.92% 63.28%, 47.46% 64.06%, 49.80% 66.99%, 50.39% 66.99%, 52.34% 63.87%, 54.88% 63.28%, 56.84% 62.50%, 57.42% 61.33%, 57.42% 56.45%"],
    "renaissance-player": [68, 256, "43.36% 56.45%, 43.36% 61.52%, 44.14% 62.30%, 46.09% 62.89%, 48.63% 63.48%, 51.37% 63.67%, 53.71% 63.09%, 55.86% 62.30%, 56.64% 61.52%, 56.64% 56.45%"],
  };

  async function fitCollar({ sprite, image, garment, fittedGarment }) {
    const source = image.currentSrc;
    if (image.hidden || !image.complete || image.naturalWidth !== 512 || image.naturalHeight !== 512) return;
    const tools = await portraitTools().catch(() => null);
    if (!tools || !scene.open || !sprite.isConnected || image.hidden || !image.complete || source !== image.currentSrc) return;
    const collar = costumeCollars[sprite.dataset.artwork] ?? collars[sprite.dataset.cut];
    if (!collar) return;
    if (!neckMeasurements.has(source)) {
      neckMeasurements.set(source, tools.measureStageNeck(image));
    }
    const measurement = neckMeasurements.get(source);
    if (!measurement) return;
    const { center, width, skin, bottom } = measurement;
    const [openingWidth, openingCenter] = collar;
    const scale = Math.min(1.24, Math.max(.62, width / openingWidth));
    const offset = center - 256 - (openingCenter - 256) * scale;
    sprite.style.setProperty("--collar-scale", String(scale));
    sprite.style.setProperty("--collar-shift", `${offset / 5.12}%`);
    sprite.style.setProperty("--neck-skin", `linear-gradient(90deg, ${skin[0]} 43%, ${skin[1]} 50%, ${skin[2]} 57%)`);
    sprite.style.setProperty("--neck-fade-start", `${(bottom - 9) / 5.12}%`);
    sprite.style.setProperty("--neck-fade-end", `${bottom / 5.12}%`);
    if (!garment.complete || garment.naturalWidth !== 512 || garment.naturalHeight !== 512) return;
    const opening = getComputedStyle(sprite).getPropertyValue("--neck-opening");
    const fit = [garment.currentSrc, opening, scale, offset].join("|");
    if (fittedGarment.dataset.fit !== fit) {
      if (!tools.fitGarmentOpening(garment, fittedGarment, opening, scale, offset)) return;
      fittedGarment.dataset.fit = fit;
    }
    sprite.setAttribute("data-fitted-garment", "");
  }

  function setLayer(layer, url) {
    layer.hidden = !url;
    if (url && layer.getAttribute("src") !== url) layer.src = url;
  }

  function setPortrait(layer, source, preparation) {
    if (layer.dataset.source === source) return;
    layer.dataset.source = source;
    if (!preparation) {
      setLayer(layer, source);
      return;
    }
    if (!preparedUploads.has(source)) {
      const prepared = portraitTools()
        .then(({ cleanStoredPortrait, frameStoredHead }) => preparation === "background"
          ? cleanStoredPortrait(source) : frameStoredHead(source, preparation === "silver"))
        .catch(() => null);
      preparedUploads.set(source, prepared);
    }
    layer.hidden = true;
    preparedUploads.get(source).then((url) => {
      if (scene.open && layer.dataset.source === source) setLayer(layer, url ?? source);
    });
  }

  function renderCast(message = messages[messageIndex()]) {
    const nextActors = new Map();
    for (const member of cast) {
      const actor = actors.get(member.id) ?? createActor(member);
      const speaking = message?.sender_id === member.id;
      const previewing = previewingSlot && !character.hidden && member.id === currentUser.id;
      const outfit = previewing && ["modern", "period", "fantasy"].includes(outfitSelect.value) ? outfitSelect.value : member.outfit;
      const smiles = speaking && /(?:😊|😄|😂|😁|❤️|\b(?:thanks|thank you|happy|congrats|haha|yay)\b)/iu.test(message.original ?? message.rewritten);
      const automatic = smiles ? "smile" : "neutral";
      const expression = previewing ? expressionSelect.value
        : ["smile", "neutral"].includes(member.expression) ? member.expression : automatic;
      const { image, preparation, costume, avatar, framed, badge = costume?.badge } = artwork(member, outfit, expression, previewing);
      const garmentUrl = costume ? `/visual/costume-${costume.artwork ?? costume.cut}.webp` : null;
      if (actor.image.dataset.source !== image || actor.garment.getAttribute("src") !== garmentUrl || !costume) {
        actor.sprite.removeAttribute("data-fitted-garment");
      }
      setPortrait(actor.image, image, preparation);
      setLayer(actor.hair, avatar ? image : null);
      setLayer(actor.garment, garmentUrl);
      actor.neck.hidden = !costume;
      actor.sprite.dataset.cut = costume?.cut ?? "";
      actor.sprite.toggleAttribute("data-framed", Boolean(framed));
      actor.sprite.dataset.artwork = costume?.artwork ?? "";
      actor.sprite.style.setProperty("--neck-opening", costumeCollars[costume?.artwork]?.[2] ?? "");
      fitCollar(actor);
      actor.clip.hidden = !avatar;
      actor.sprite.style.setProperty("--garment-hue", (costume?.hue ?? 0) + "deg");
      actor.sprite.style.setProperty("--hair-hue", (avatar?.hair_hue ?? 0) + "deg");
      actor.sprite.style.setProperty("--avatar-accent", (avatar?.accent_hue ?? 0) + "deg");
      actor.clip.dataset.shape = avatar?.clip ?? "";
      actor.badge.textContent = badge ?? "";
      actor.badge.hidden = !badge;
      actor.element.toggleAttribute("data-speaking", speaking);
      actor.element.dataset.outfit = outfit;
      actor.element.dataset.expression = expression;
      nextActors.set(member.id, actor);
    }
    const nextIds = [...nextActors.keys()];
    if (nextIds.join() !== [...actors.keys()].join()) {
      castRoot.replaceChildren(...[...nextActors.values()].map(({ element }) => element));
      actors.clear();
      for (const [id, actor] of nextActors) actors.set(id, actor);
    }
  }

  function renderHistory() {
    if (history.hidden) return;
    const scrollTop = historyList.scrollTop;
    const atBottom = historyList.scrollHeight - scrollTop - historyList.clientHeight < 40;
    const focusedId = historyList.contains(document.activeElement) ? document.activeElement.dataset.messageId : undefined;
    const currentId = messages[messageIndex()]?.id;
    const entries = messages.map((message) => {
      const entry = document.createElement("button");
      entry.type = "button";
      entry.className = "visual-history-entry";
      entry.dataset.messageId = message.id;
      entry.dataset.typography = message.typography ?? "modern";
      if (message.id === currentId) entry.setAttribute("aria-current", "true");
      const meta = document.createElement("span");
      meta.className = "visual-history-meta";
      const who = document.createElement("strong");
      who.textContent = message.sender_id === currentUser.id ? "You" : message.username;
      meta.append(who);
      if (backlog.open) {
        const persona = document.createElement("span");
        persona.textContent = message.persona_name ?? "";
        const time = document.createElement("time");
        const date = new Date(message.created_at * 1000);
        time.dateTime = date.toISOString();
        time.textContent = historyDate.format(date);
        meta.append(persona, time);
      }
      const text = document.createElement("span");
      text.className = "visual-history-text";
      text.textContent = message.rewritten;
      entry.append(meta, text);
      return entry;
    });
    if (!entries.length) {
      const empty = document.createElement("p");
      empty.className = "visual-history-empty";
      empty.textContent = "No messages yet";
      entries.push(empty);
    }
    historyList.replaceChildren(...entries);
    historyList.scrollTop = atBottom ? historyList.scrollHeight : scrollTop;
    if (focusedId) entries.find((entry) => entry.dataset.messageId === focusedId)?.focus({ preventScroll: true });
  }

  function renderMessage() {
    if (selectedId && messageIndex() === -1) selectedId = undefined;
    const index = messageIndex();
    const message = messages[index];
    speaker.textContent = message ? (message.sender_id === currentUser.id ? "You" : message.username) : "";
    voice.textContent = message?.persona_name ?? "";
    line.dataset.typography = message?.typography ?? "modern";
    const text = message?.rewritten ?? "No messages yet";
    if (line.textContent !== text) {
      line.textContent = text;
      line.scrollTop = 0;
    }
    previous.disabled = index <= 0;
    next.disabled = index >= messages.length - 1;
    latest.hidden = !selectedId;
    renderCast(message);
    renderHistory();
  }

  function renderSlots() {
    const own = ownActor();
    if (silverChoice) {
      silverChoice.hidden = !own || !privateSilver;
      if (!silverChoice.hidden) setLayer(silverChoice.querySelector("img"), portraitPath(own.id, "silver", "neutral"));
    }
    renderProfileOptions();
    const uploads = ownPortraits();
    if (costumeOption) costumeOption.hidden = !costumePortraits;
    if (artworkOption) artworkOption.hidden = !own?.profile_id;
    if (!own?.profile_id && outfitSelect.value === "artwork") outfitSelect.value = "base";
    const slot = own ? selectedSlot() : "";
    const filled = uploads.some((item) => item.outfit === slot && item.expression === expressionSelect.value);
    if (useNeutral) {
      useNeutral.disabled = updating;
      useNeutral.hidden = !(imageProvider && outfitSelect.value === "costume" && expressionSelect.value === "smile"
        && uploads.some((item) => item.outfit === slot && item.expression === "neutral"));
    }
    for (const button of character.querySelectorAll("[data-character]")) {
      button.setAttribute("aria-pressed", String(button.dataset.character === own?.character));
      if (own && button.dataset.character === "generated") setLayer(button.querySelector("img"), `/visual/avatar-${avatarOf(own).sprite}-neutral.webp`);
      const legacy = button.dataset.character === "custom";
      const hasLegacy = legacy && portraits.some((item) => item.user_id === currentUser.id);
      if (legacy) button.hidden = Boolean(profiles) && !hasLegacy;
      button.disabled = updating || !own || (legacy && !hasLegacy);
    }
    chooseFile.disabled = updating || !own;
    if (uploadVariant) uploadVariant.disabled = updating || !own;
    for (const button of [renameAvatar, useReference]) if (button) {
      button.hidden = !own?.profile_id;
      button.disabled = updating;
    }
    removePortrait.disabled = updating;
    removePortrait.hidden = !filled;
    uploadStatus.textContent = filled ? "Portrait saved for this slot." : "";
    if (liveExpression) {
      liveExpression.disabled = updating || !own?.expression;
      liveExpression.value = own?.expression ?? "auto";
    }
  }

  function renderProfileOptions() {
    if (!profileOptions) return;
    profileOptions.hidden = !profiles?.length;
    const snapshot = JSON.stringify(profiles ?? []);
    if (snapshot === profileOptions.dataset.snapshot) return;
    profileOptions.dataset.snapshot = snapshot;
    profileOptions.replaceChildren(...(profiles ?? []).map(({ id, name }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "visual-button";
      button.dataset.character = `profile:${id}`;
      const image = document.createElement("img");
      image.src = referencePath(id);
      image.loading = "lazy";
      image.alt = "";
      const label = document.createElement("span");
      label.textContent = name;
      button.append(image, label);
      return button;
    }));
  }

  function openLibrary() {
    if (libraryRequest || !library.open) return;
    libraryRequest = fetch("/visual/characters/index.json").then(async (response) => {
      if (!response.ok) throw Error("Could not load the shared avatars.");
      const entries = await response.json();
      libraryOptions.replaceChildren(...entries.map(({id, name}) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "visual-button";
        button.dataset.character = id;
        const image = document.createElement("img");
        image.src = assistantPortrait(id, "neutral");
        image.alt = "";
        image.loading = "lazy";
        button.append(image, name);
        return button;
      }));
      renderSlots();
    }).catch(() => {
      libraryRequest = undefined;
      showToast("Could not load the shared avatars.");
    });
  }
  library?.addEventListener("toggle", openLibrary);

  async function refreshCast(reportError = false) {
    if (!scene.open) return;
    const version = ++requestVersion;
    try {
      const result = await api(conversationPath());
      if (!scene.open || version !== requestVersion) return;
      cast = result.cast;
      portraits = result.portraits;
      profiles = result.profiles;
      profilePortraits = result.profile_portraits ?? [];
      privateSilver = result.private_silver;
      imageProvider = result.image_provider && result.costume_portraits;
      costumePortraits = result.costume_portraits;
      if (changingBackdrop !== room) renderBackdrop(result.backdrop);
      renderCast();
      if (!character.hidden) renderSlots();
      syncRedraw();
    } catch (error) {
      if (reportError && scene.open && version === requestVersion) showToast(error.message);
    }
  }

  function redrawTarget() {
    const actor = ownActor();
    if (!scene.open || scene.inert || !costumePortraits || !actor?.profile_id || !actor.costume) return;
    const id = actor.profile_id;
    const slot = costumeSlot(actor.costume);
    return { id, slot, key: `${id}/${slot}` };
  }

  function syncRedraw() {
    const target = redrawTarget();
    const saved = target && profilePortraits.find((portrait) => portrait.profile_id === target.id
      && portrait.outfit === target.slot && portrait.expression === "neutral");
    const result = target && redrawResults.get(target.key);
    const waiting = result?.retryAt > Date.now();
    const canRequest = !result || (result.retryAt && !waiting);
    if (target && imageProvider && !saved && canRequest && !activeRedraw && !updating) {
      activeRedraw = target;
      void redrawCostume(target);
    }
    const failure = target && imageProvider && !saved && result?.error;
    const ready = saved && saved.revision !== "removed" && result?.readyUntil > Date.now();
    let pending = "";
    if (target && !saved) {
      if (!imageProvider) {
        pending = currentUser.is_admin ? "Enable automatic redraws in Admin → Avatar drawing." : "An admin can enable automatic avatar redraws.";
      } else if (waiting) {
        pending = "Waiting for Codex to finish another avatar…";
      }
    }
    const message = scene.open && (activeRedraw?.message || failure || pending || (ready ? "Costume portrait ready." : ""));
    redrawStatus.hidden = !message;
    if (redrawMessage.textContent !== (message || "")) redrawMessage.textContent = message || "";
    redrawRetry.hidden = !failure || Boolean(activeRedraw);
  }

  async function redrawCostume(target) {
    let finishProgress;
    target.message = "Preparing avatar reference…";
    try {
      const tools = await portraitTools();
      const source = await loadPortraitBlob(referencePath(target.id), "Could not load the avatar reference.");
      const reference = await tools.avatarReference(source);
      target.message = "Drawing costume. Allow up to four minutes.";
      finishProgress = tools.showDrawingProgress(redrawProgress);
      syncRedraw();
      const portrait = await tools.drawAvatarProfile(reference, `/api/scene/portraits/${target.slot}/neutral/draw`);
      finishProgress();
      finishProgress = undefined;
      target.message = "Saving costume portrait…";
      syncRedraw();
      const png = await tools.encodeAvatarImage(portrait);
      await api(portraitSlotPath(target.id, target.slot, "neutral"), {
        method: "PUT", headers: { "If-None-Match": "*" }, body: JSON.stringify({ png, framed: false }),
      }).catch((error) => { if (error.status !== 412) throw error; });
      redrawResults.set(target.key, { readyUntil: Date.now() + 6000 });
      window.setTimeout(syncRedraw, 6000);
      await refreshCast();
    } catch (error) {
      if (error.status === 429) {
        const delay = redrawRetryDelay + Math.random() * 1000;
        redrawResults.set(target.key, { retryAt: Date.now() + delay });
        window.setTimeout(syncRedraw, delay);
      } else {
        const message = error.status === 502 ? "Codex couldn’t finish this redraw." : error.message;
        redrawResults.set(target.key, { error: message || "Costume redraw failed." });
      }
    } finally {
      finishProgress?.();
      activeRedraw = undefined;
      syncRedraw();
    }
  }

  redrawRetry.addEventListener("click", () => {
    const target = redrawTarget();
    if (target) redrawResults.delete(target.key);
    syncRedraw();
  });

  function setPanel(panel) {
    previewingSlot = false;
    character.hidden = panel !== character;
    help.hidden = panel !== help;
    characterButton.setAttribute("aria-expanded", String(!character.hidden));
    helpButton.setAttribute("aria-expanded", String(!help.hidden));
    if (!character.hidden) renderSlots();
    renderCast();
  }

  function renderLayout() {
    scene.toggleAttribute("data-writing", writing);
    dialogue.hidden = writing;
    history.hidden = !writing && !backlog.open;
    historyButton.setAttribute("aria-expanded", String(backlog.open));
    reply.textContent = writing ? "Read" : "Reply";
    composeHost.hidden = !writing;
    renderHistory();
  }

  function setWriting(enabled) {
    writing = enabled;
    if (writing) setPanel(null);
    voiceSwitch.open = false;
    (writing ? composeHost : composerHome).append(composer);
    renderLayout();
    sizeComposer();
    (writing ? writer : reply).focus({ preventScroll: true });
  }

  function openHistory() {
    if (backlog.open) return;
    voiceSwitch.open = false;
    setPanel(null);
    backlogRoom.textContent = title.textContent;
    backlog.append(history);
    backlog.showModal();
    renderLayout();
    if (selectedId) historyList.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" });
    else historyList.scrollTop = historyList.scrollHeight;
    backlogBack.focus({ preventScroll: true });
  }

  function showMessage(index) {
    if (index < 0 || index >= messages.length) return;
    selectedId = index < messages.length - 1 ? messages[index].id : undefined;
    renderMessage();
  }

  function renderBackdrop(value, loading = false) {
    const choice = [...backdrop.options].find((option) => option.value === value) ?? backdrop.options[0];
    backdrop.value = scene.dataset.backdrop = choice.value;
    backdrop.disabled = loading;
  }

  backdrop.addEventListener("change", async () => {
    if (!room || changingBackdrop === room) return;
    const currentRoom = room;
    const selection = backdrop.value;
    changingBackdrop = currentRoom;
    backdrop.disabled = true;
    try {
      const result = await api(conversationPath() + "/backdrop", {
        method: "PUT", body: JSON.stringify({ backdrop: selection }),
      });
      if (scene.open && room === currentRoom) renderBackdrop(result.backdrop);
    } catch (error) {
      if (scene.open && room === currentRoom) {
        renderBackdrop(scene.dataset.backdrop);
        showToast(error.message);
      }
    } finally {
      if (changingBackdrop === currentRoom) changingBackdrop = undefined;
    }
  });

  openButton.addEventListener("click", () => {
    if (!activeConversation || room) return;
    room = activeConversation;
    messages = room.messages ?? [];
    selectedId = undefined;
    voiceSwitch.open = false;
    title.textContent = room.title || "Conversation";
    renderBackdrop(undefined, true);
    scene.append(toast);
    scene.showModal();
    renderMessage();
    renderLayout();
    title.focus();
    refreshCast(true);
    loadMessages();
  });

  scene.addEventListener("close", () => {
    delete scene.dataset.leaving;
    scene.inert = false;
    requestVersion++;
    if (backlog.open) backlog.close();
    scene.querySelector(".visual-portrait-prep[open]")?.close();
    if (writing) setWriting(false);
    voiceSwitch.open = false;
    toastHome.append(toast);
    setPanel(null);
    cast = [];
    portraits = [];
    renderCast();
    for (const prepared of preparedUploads.values()) prepared.then((url) => { if (url) URL.revokeObjectURL(url); });
    preparedUploads.clear();
    neckMeasurements.clear();
    room = undefined;
    syncRedraw();
    openButton.focus({ preventScroll: true });
  });

  function returnToChat() {
    if (!scene.open || scene.hasAttribute("data-leaving")) return;
    scene.dataset.leaving = "";
    const fade = scene.getAnimations().find((animation) => animation.transitionProperty === "opacity");
    if (!fade) {
      scene.close();
      return;
    }
    scene.inert = true;
    const close = () => { if (scene.open && scene.hasAttribute("data-leaving")) scene.close(); };
    fade.finished.then(close, close);
  }

  byId("visual-exit").addEventListener("click", returnToChat);
  reply.addEventListener("click", () => setWriting(!writing));
  historyButton.addEventListener("click", openHistory);
  previous.addEventListener("click", () => showMessage(messageIndex() - 1));
  next.addEventListener("click", () => showMessage(messageIndex() + 1));
  latest.addEventListener("click", () => showMessage(messages.length - 1));
  characterButton.addEventListener("click", () => {
    if (character.hidden) {
      outfitSelect.value = outfitSelect.querySelector('[value="base"]') ? "base" : ownActor()?.outfit ?? "modern";
      expressionSelect.value = "neutral";
      setPanel(character);
    } else setPanel(null);
  });
  helpButton.addEventListener("click", () => setPanel(help.hidden ? help : null));
  historyList.addEventListener("click", (event) => {
    const entry = event.target.closest("[data-message-id]");
    if (!entry) return;
    if (backlog.open) {
      historyJump = entry.dataset.messageId;
      backlog.close();
      return;
    }
    if (writing) setWriting(false);
    showMessage(messages.findIndex((message) => message.id === entry.dataset.messageId));
    line.focus({ preventScroll: true });
  });

  backlogBack.addEventListener("click", () => backlog.close());
  backlog.addEventListener("close", () => {
    historyHome.insertBefore(history, composeHost);
    const index = historyJump ? messages.findIndex((message) => message.id === historyJump) : -1;
    historyJump = undefined;
    if (!scene.open) return;
    if (index !== -1) {
      if (writing) setWriting(false);
      showMessage(index);
    }
    renderLayout();
    (index !== -1 ? line : writing ? writer : historyButton).focus({ preventScroll: true });
  });

  scene.addEventListener("keydown", (event) => {
    if (event.target.closest("dialog") !== scene || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dismissLayer();
      return;
    }
    if (event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === "/" && !writing) {
      event.preventDefault();
      setWriting(true);
    } else if (event.key === "ArrowUp" && !event.target.closest(".visual-line, .visual-history")) {
      event.preventDefault();
      openHistory();
    } else if (["ArrowLeft", "ArrowRight"].includes(event.key) && character.hidden && help.hidden) {
      event.preventDefault();
      showMessage(messageIndex() + (event.key === "ArrowLeft" ? -1 : 1));
    }
  });

  function dismissLayer() {
    if (voiceSwitch.open) {
      voiceSwitch.open = false;
      byId("voice-trigger").focus();
    } else if (!character.hidden || !help.hidden) {
      const trigger = character.hidden ? helpButton : characterButton;
      setPanel(null);
      trigger.focus();
    } else returnToChat();
  }

  scene.addEventListener("cancel", (event) => {
    if (event.target !== scene) return;
    event.preventDefault();
    dismissLayer();
  });

  function chooseCharacter(character) {
    return api("/scene/character", { method: "PUT", body: JSON.stringify({ character }) });
  }

  async function updateCharacter(action) {
    if (updating) return;
    const currentRoom = room;
    updating = true;
    renderSlots();
    try {
      await action();
      if (scene.open && room === currentRoom) await refreshCast(true);
    } catch (error) {
      showToast(error.message);
    } finally {
      updating = false;
      renderSlots();
      syncRedraw();
    }
  }

  character.addEventListener("click", (event) => {
    const button = event.target.closest("[data-character]");
    if (!button) return;
    previewingSlot = false;
    updateCharacter(() => chooseCharacter(button.dataset.character));
  });
  for (const select of [outfitSelect, expressionSelect]) {
    select.addEventListener("change", () => {
      previewingSlot = true;
      renderSlots();
      renderCast();
    });
  }
  liveExpression?.addEventListener("change", () => {
    const expression = liveExpression.value;
    previewingSlot = false;
    updateCharacter(() => api(conversationPath() + "/expression", { method: "PUT", body: JSON.stringify({ expression }) }));
  });
  chooseFile.addEventListener("click", () => {
    variantUpload = false;
    fileInput.click();
  });
  uploadVariant?.addEventListener("click", () => {
    variantUpload = true;
    fileInput.click();
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    if (profiles && !variantUpload) createAvatar(file);
    else editPortrait(() => file);
  });

  function avatarNameField(value = "") {
    const label = document.createElement("label");
    label.className = "visual-avatar-name";
    const input = document.createElement("input");
    input.name = "name";
    input.required = true;
    input.maxLength = 48;
    input.value = value;
    input.autocomplete = "off";
    input.setAttribute("autofocus", "");
    label.append("Avatar name", input);
    return label;
  }

  async function createAvatar(file) {
    const currentRoom = room;
    if (!ownActor()) return;
    try {
      const tools = await portraitTools();
      const reference = await tools.avatarReference(file);
      const framed = await tools.referenceHasBackdrop(reference);
      if (!scene.open || room !== currentRoom) return;
      const content = document.createElement("div");
      content.className = "visual-avatar-form";
      const thumbnail = document.createElement("img");
      const previewUrl = URL.createObjectURL(reference);
      thumbnail.src = previewUrl;
      thumbnail.alt = "Avatar reference";
      const status = document.createElement("p");
      status.className = "visual-prep-hint";
      status.setAttribute("role", "status");
      content.append(thumbnail, avatarNameField(), status);
      const dialog = showDialog({
        title: "New avatar",
        message: imageProvider ? "Codex uses this reference to draw costumes as you use them." : undefined,
        content,
        action: "Create avatar",
        onSubmit: async ({ name }) => {
          if (!name.trim()) throw Error("Enter an avatar name.");
          status.textContent = "Saving your avatar…";
          try {
            const png = await tools.encodeAvatarImage(reference);
            await api("/scene/profiles", { method: "POST", body: JSON.stringify({
              name, reference: png, outfit: "artwork", expression: "neutral", portrait: { png, framed },
            }) });
            if (scene.open && room === currentRoom) {
              previewingSlot = false;
              await refreshCast(true);
              outfitSelect.value = imageProvider ? "costume" : "artwork";
              expressionSelect.value = "neutral";
              renderSlots();
            }
            showToast("Avatar created.");
          } finally {
            status.textContent = "";
          }
        },
      });
      dialog.addEventListener("close", () => URL.revokeObjectURL(previewUrl), { once: true });
    } catch (error) {
      showToast(error.message);
    }
  }

  renameAvatar?.addEventListener("click", () => {
    const profile = profiles?.find(({ id }) => id === ownActor()?.profile_id);
    if (!profile) return;
    showDialog({
      title: "Rename avatar",
      content: avatarNameField(profile.name),
      action: "Save name",
      onSubmit: async ({ name }) => {
        await api(`/scene/profiles/${profile.id}`, { method: "PATCH", body: JSON.stringify({ name }) });
        await refreshCast(true);
      },
    });
  });

  async function loadPortraitBlob(url, errorMessage) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw Error(errorMessage);
    return response.blob();
  }

  useReference?.addEventListener("click", () => {
    const url = referencePath(ownActor().profile_id);
    editPortrait(() => loadPortraitBlob(url, "Could not load your avatar reference."));
  });
  useNeutral?.addEventListener("click", () => {
    const own = ownActor();
    const url = own.profile_id ? profilePortraitPath(own, selectedSlot(), "neutral")
      : portraitPath(own.id, selectedSlot(), "neutral");
    editPortrait(() => loadPortraitBlob(url, "Could not load the saved neutral portrait."), true);
  });

  function editPortrait(loadFile, expressionEdit = false) {
    const profile = ownActor().profile_id;
    const slot = selectedSlot();
    const expression = expressionSelect.value;
    const path = slotPath();
    const automatic = outfitSelect.value === "base";
    const currentRoom = room;
    updateCharacter(async () => {
      const file = await loadFile();
      if (room !== currentRoom || !scene.open) return;
      const { preparePortrait, encodeAvatarImage } = await portraitTools();
      const drawUrl = imageProvider && slot !== "artwork" ? `/api/scene/portraits/${slot}/${expression}/draw` : undefined;
      const result = await preparePortrait(file, { automatic, scene, drawUrl, expressionEdit, profileSlot: Boolean(profile) });
      if (!result) return;
      if (profile) {
        const png = await encodeAvatarImage(result.png);
        await api(path, { method: "PUT", body: JSON.stringify({ png, framed: result.framed }) });
      } else {
        await api(path, { method: "PUT", body: result, headers: { "Content-Type": "image/png", "X-Parlour-Prepared-Portrait": "1" } });
        await chooseCharacter("custom");
      }
    });
  }
  removePortrait.addEventListener("click", () => updateCharacter(() => api(slotPath(), { method: "DELETE" })));

  window.setInterval(() => { if (!document.hidden) refreshCast(); }, 3600);
  window.visualNovel = {
    close() { if (scene.open) scene.close(); },
    refreshCast,
    updateMessages(chat) {
      if (!scene.open || room !== chat) return;
      messages = chat.messages;
      renderMessage();
    },
  };
})();
