const appFrame = document.querySelector("#app-frame");
const authScreen = document.querySelector("#auth-screen");
const startupScreen = document.querySelector("#session-startup") ?? document.createElement("main");
const sessionStatus = document.createElement("p");
const retrySession = document.createElement("button");
const authForm = document.querySelector("#auth-form");
const conversationList = document.querySelector("#conversation-list");
const messageStream = document.querySelector("#message-stream");
const composer = document.querySelector("#composer");
const writer = document.querySelector("#message-input");
const composerExpand = document.querySelector("#composer-expand");
const voiceSwitch = document.querySelector("#voice-switch");
const voiceSearch = document.querySelector("#voice-search");
const voiceSheet = document.querySelector(".voice-sheet");
const voiceIntensity = document.querySelector("#voice-intensity");
const intensityReadout = voiceIntensity.querySelector("legend");
const intensitySlider = voiceIntensity.querySelector("input");
const intensityLevels = ["light", "medium", "heavy", "ultra"];
const ultraHelp = document.querySelector("#ultra-help");
const chatView = document.querySelector(".chat-view");
const chatHeader = document.querySelector(".chat-header");
const backgroundOptions = [...document.querySelectorAll('input[name="chat-background"]')];
const wallpapersByVoice = new Map([["roman", "roman"], ["ink", "ink"], ["music", "vienna"]]);
const utilityPages = {
  "/settings": document.querySelector("#settings-page"),
  "/marketplace": document.querySelector("#marketplace-page"),
};
let currentRoute = Object.hasOwn(utilityPages, location.pathname) ? location.pathname : "/";
let marketFilter = "shared";
let authMode = "login";
let currentUser;
let activeConversation;
let personas = [];
let messageSnapshot;
let expandedOriginals = new Set();

const compactLayout = window.matchMedia("(max-width: 900px)");
const sidebarButtons = [...document.querySelectorAll(".sidebar-toggle")];
const sidebarBackdrop = document.querySelector("#sidebar-backdrop");
const desktopDefaults = ["conversations-sidebar", "details-sidebar"];
let desktopSidebars = desktopDefaults;
try {
  const saved = JSON.parse(localStorage.getItem("parlour-sidebars"));
  if (Array.isArray(saved)) {
    desktopSidebars = desktopDefaults.filter((id) => saved.includes(id));
  }
} catch {
  // Sidebar controls work even if browser storage is unavailable.
}
let openDrawer = null;

function saveDesktopSidebars() {
  try { localStorage.setItem("parlour-sidebars", JSON.stringify(desktopSidebars)); } catch {}
}

function renderSidebars() {
  const visible = compactLayout.matches ? [openDrawer] : desktopSidebars;
  for (const button of sidebarButtons) {
    const id = button.getAttribute("aria-controls");
    const expanded = currentRoute === "/" && visible.includes(id);
    const sidebar = document.getElementById(id);
    sidebar.hidden = !expanded;
    sidebar.inert = !expanded;
    button.setAttribute("aria-expanded", String(expanded));
    appFrame.classList.toggle(id + "-closed", !expanded);
  }
  const drawerVisible = compactLayout.matches && Boolean(openDrawer);
  if (document.querySelector("#conversations-sidebar").hidden) closeChatMenu();
  sidebarBackdrop.hidden = !drawerVisible;
  messageStream.inert = drawerVisible;
  document.querySelector("#composer-wrap").inert = drawerVisible;
  for (const page of Object.values(utilityPages)) page.inert = drawerVisible;
}

function closeDrawer() {
  if (!openDrawer) return;
  const button = sidebarButtons.find((item) => item.getAttribute("aria-controls") === openDrawer);
  openDrawer = null;
  renderSidebars();
  button.focus();
}

for (const button of sidebarButtons) {
  button.addEventListener("click", () => {
    const id = button.getAttribute("aria-controls");
    if (currentRoute !== "/") {
      setPage("/");
      showSidebar(id);
      return;
    }
    if (compactLayout.matches) {
      openDrawer = openDrawer === id ? null : id;
    } else {
      desktopSidebars = desktopSidebars.includes(id)
        ? desktopSidebars.filter((sidebar) => sidebar !== id)
        : [...desktopSidebars, id];
      saveDesktopSidebars();
    }
    renderSidebars();
  });
}
sidebarBackdrop.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (event) => {
  if (!event.defaultPrevented && event.key === "Escape" && !document.querySelector("dialog[open]")) {
    if (voiceSwitch.open) {
      voiceSwitch.open = false;
      document.querySelector("#voice-trigger").focus();
    } else if (openDrawer) {
      closeDrawer();
    }
  }
});
compactLayout.addEventListener("change", () => {
  openDrawer = null;
  renderSidebars();
});
renderSidebars();

function showSidebar(id) {
  if (compactLayout.matches) {
    openDrawer = id;
  } else if (!desktopSidebars.includes(id)) {
    desktopSidebars = [...desktopSidebars, id];
    saveDesktopSidebars();
  }
  renderSidebars();
}

function setPage(path, { push = true, focus = false } = {}) {
  if (push && path !== location.pathname) history.pushState(null, "", path);
  if (path !== "/") {
    document.querySelector(".word-catch-game[open]")?.close();
    window.visualNovel?.close();
  }
  currentRoute = path;
  openDrawer = null;
  voiceSwitch.open = false;
  chatView.hidden = path !== "/";
  chatHeader.hidden = path !== "/";
  for (const [route, page] of Object.entries(utilityPages)) page.hidden = path !== route;
  for (const link of document.querySelectorAll("[data-route]")) {
    if (link.dataset.route === path) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (path === "/marketplace") renderMarketplace();
  if (path === "/") renderChatBackground();
  renderSidebars();
  if (focus) utilityPages[path]?.querySelector("h1").focus();
}

document.addEventListener("click", (event) => {
  const link = event.target.closest("[data-route]");
  if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  setPage(link.dataset.route, { focus: true });
  if (currentRoute === "/marketplace") loadPersonas().catch((error) => showToast(error.message));
});
window.addEventListener("popstate", () => {
  setPage(Object.hasOwn(utilityPages, location.pathname) ? location.pathname : "/", { push: false });
});

document.addEventListener("keydown", (event) => {
  if (!currentUser || event.defaultPrevented || event.isComposing || event.repeat || document.querySelector("dialog[open]")) return;
  const key = shortcutKey(event);
  if (!key) return;
  const id = Object.keys(shortcuts).find((item) => preferences.keys[item] === key);
  if (!id) return;
  event.preventDefault();
  if (id === "settings") {
    setPage("/settings", { focus: true });
    return;
  }
  setPage("/");
  if (id === "newChat") createConversation();
  if (id === "chats") {
    showSidebar("conversations-sidebar");
    (conversationList.querySelector("button") ?? document.querySelector("#new-chat")).focus();
  }
  if (id === "voice" && activeConversation && !activeConversation.personaPending) voiceSwitch.open = true;
});

document.querySelector("#auth-switch").addEventListener("click", (event) => {
  const signup = authMode === "login";
  authMode = signup ? "register" : "login";
  document.querySelector("#auth-title").textContent = signup ? "Create an account" : "Sign in";
  document.querySelector("#auth-submit").textContent = signup ? "Create account" : "Sign in";
  event.currentTarget.textContent = signup ? "Sign in" : "Create an account";
  authForm.elements.password.autocomplete = signup ? "new-password" : "current-password";
  document.querySelector("#auth-error").textContent = "";
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = document.querySelector("#auth-submit");
  const errorField = document.querySelector("#auth-error");
  submit.disabled = true;
  errorField.textContent = "";
  try {
    const result = await api("/" + authMode, {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(authForm))),
    });
    authForm.reset();
    await enterApp(result.user);
  } catch (error) {
    errorField.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

async function enterApp(user) {
  currentUser = user;
  document.querySelector("#profile-name").textContent = user.username;
  document.querySelector("#profile-initial").textContent = user.username[0].toUpperCase();
  document.querySelector("#admin-link").hidden = !user.is_admin;
  loadPreferences(user.id);
  setPage(currentRoute, { push: false });
  startupScreen.hidden = true;
  authScreen.hidden = true;
  appFrame.hidden = false;
  try {
    await loadPersonas();
    await loadConversations();
  } catch (error) {
    showToast(error.message);
  }
}

document.querySelector("#sign-out").addEventListener("click", async () => {
  try {
    await api("/logout", { method: "POST" });
    window.location.reload();
  } catch (error) {
    showToast(error.message);
  }
});

async function loadPersonas() {
  const result = await api("/personas");
  personas = result.personas;
  renderVoiceOptions();
  renderMarketplace();
}

function showIntensity(index) {
  const level = intensityLevels[index];
  intensitySlider.value = index;
  intensitySlider.setAttribute("aria-valuetext", level);
  intensityReadout.textContent = level;
  voiceIntensity.dataset.level = level;
  if (ultraHelp) {
    ultraHelp.hidden = level !== "ultra";
    if (ultraHelp.hidden) intensitySlider.removeAttribute("aria-describedby");
    else intensitySlider.setAttribute("aria-describedby", ultraHelp.id);
  }
}

function renderPersona(persona, intensity = "medium") {
  const pending = Boolean(activeConversation?.personaPending);
  document.querySelector("#voice-label").textContent = persona?.name ?? "Choose voice";
  if (persona?.appearance) voiceSwitch.dataset.personaAppearance = persona.appearance;
  else delete voiceSwitch.dataset.personaAppearance;
  renderChatBackground();
  const intensityLabel = document.querySelector("#intensity-label");
  intensityLabel.textContent = intensity;
  intensityLabel.hidden = !persona;
  document.querySelector("#voice-trigger").setAttribute("aria-disabled", String(pending));
  voiceIntensity.disabled = pending || !persona;
  const index = intensityLevels.indexOf(intensity);
  showIntensity(index === -1 ? 1 : index);
  renderVoiceOptions();
}

async function savePersona(personaId, intensity) {
  const chat = activeConversation;
  if (!chat || chat.personaPending || !personaId) return false;
  const persona = personas.find((item) => item.id === personaId);
  if (!persona) return false;
  chat.personaPending = true;
  renderPersona(chat.persona, intensity);
  try {
    await api("/conversations/" + chat.id + "/persona", {
      method: "PUT",
      body: JSON.stringify({ persona_id: personaId, intensity }),
    });
    chat.persona = { ...persona, intensity };
    window.visualNovel?.refreshCast();
    return true;
  } catch (error) {
    showToast(error.message);
    return false;
  } finally {
    chat.personaPending = false;
    if (activeConversation === chat) renderPersona(chat.persona, chat.persona?.intensity);
  }
}

function matchingPersonas(personas, term) {
  const query = term.trim().toLowerCase();
  if (!query) return personas;
  return personas.filter((persona) => [persona.name, persona.era_place, persona.description].some(
    (part) => part?.toLowerCase().includes(query),
  ));
}

function renderVoiceOptions() {
  const list = document.querySelector("#voice-options");
  list.replaceChildren();
  const matches = matchingPersonas(personas, voiceSearch.value);
  if (!matches.length) list.textContent = "No matching personas";
  for (const persona of matches) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "voice-option";
    if (persona.appearance) button.dataset.personaAppearance = persona.appearance;
    button.disabled = Boolean(activeConversation?.personaPending);
    const selected = activeConversation?.persona?.id === persona.id;
    button.setAttribute("aria-pressed", String(selected));
    const name = document.createElement("strong");
    name.textContent = persona.name;
    const caption = document.createElement("span");
    caption.append(name);
    const duplicate = personas.some((item) => item.id !== persona.id && item.name === persona.name);
    if (duplicate) {
      const source = document.createElement("small");
      source.textContent = persona.owner_id === null ? "Starter" : persona.owner_id === currentUser?.id ? "Your upload" : "Shared upload";
      caption.append(source);
    }
    button.append(caption);
    if (selected) button.append(icon("check"));
    button.addEventListener("click", async () => {
      const intensity = activeConversation?.persona?.intensity ?? "medium";
      if (await savePersona(persona.id, intensity)) voiceSearch.focus();
    });
    list.append(button);
  }
}

voiceSearch.addEventListener("input", renderVoiceOptions);
document.querySelector("#voice-trigger").addEventListener("click", (event) => {
  if (activeConversation?.personaPending) event.preventDefault();
});
voiceSwitch.addEventListener("toggle", () => {
  voiceSheet.inert = !voiceSwitch.open;
  if (voiceSwitch.open) {
    voiceSearch.value = "";
    renderVoiceOptions();
    voiceSearch.focus();
  }
});
document.addEventListener("pointerdown", (event) => {
  if (voiceSwitch.open && !voiceSwitch.contains(event.target)) voiceSwitch.open = false;
});
intensitySlider.addEventListener("input", () => showIntensity(intensitySlider.valueAsNumber));
intensitySlider.addEventListener("change", async () => {
  const chat = activeConversation;
  const intensity = intensityLevels[intensitySlider.valueAsNumber];
  if (!chat?.persona || intensity === chat.persona.intensity) return;
  const restoreFocus = document.activeElement === intensitySlider;
  await savePersona(chat.persona.id, intensity);
  if (restoreFocus && activeConversation === chat && voiceSwitch.open && document.activeElement === document.body) {
    intensitySlider.focus({ preventScroll: true });
  }
});

const marketSearch = document.querySelector("#market-search");
const marketButtons = [...document.querySelectorAll("[data-market-filter]")];

function renderMarketplace() {
  const filtered = personas.filter((persona) => marketFilter === "mine"
    ? persona.owner_id === currentUser?.id
    : persona.visibility === "shared");
  const matches = matchingPersonas(filtered, marketSearch.value);
  const grid = document.querySelector("#market-grid");
  const empty = document.querySelector("#market-empty");
  empty.hidden = matches.length > 0;
  empty.textContent = marketSearch.value ? "No matching personas" : marketFilter === "mine" ? "You haven’t uploaded any personas yet." : "No shared personas";
  for (const button of marketButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.marketFilter === marketFilter));
  }
  grid.replaceChildren();
  for (const persona of matches) {
    const card = document.createElement("article");
    card.className = "persona-card";
    if (persona.appearance) card.dataset.personaAppearance = persona.appearance;
    const mark = document.createElement("span");
    mark.className = "persona-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = [...persona.name][0]?.toUpperCase() ?? "P";
    const name = document.createElement("h2");
    name.textContent = persona.name;
    card.append(mark, name);
    if (persona.era_place) {
      const era = document.createElement("p");
      era.className = "persona-era";
      era.textContent = persona.era_place;
      card.append(era);
    }
    if (persona.description) {
      const description = document.createElement("p");
      description.textContent = persona.description;
      card.append(description);
    }
    const footer = document.createElement("div");
    footer.className = "persona-card-actions";
    const visibility = document.createElement("span");
    visibility.className = "chip";
    visibility.textContent = persona.owner_id === null ? "Starter" : persona.visibility === "private" ? "Private" : "Shared";
    footer.append(visibility);
    if (persona.easter_egg) {
      const play = document.createElement("button");
      play.type = "button";
      play.className = "outline-button";
      play.textContent = "Play Easter egg";
      play.setAttribute("aria-label", "Play Easter egg for " + persona.name);
      play.addEventListener("click", () => openEasterEgg(persona.easter_egg));
      footer.append(play);
    }
    if (activeConversation) {
      const useVoice = document.createElement("button");
      useVoice.type = "button";
      useVoice.className = "outline-button";
      useVoice.textContent = "Use in chat";
      useVoice.addEventListener("click", async () => {
        useVoice.disabled = true;
        if (await savePersona(persona.id, activeConversation?.persona?.intensity ?? "medium")) setPage("/");
        useVoice.disabled = false;
      });
      footer.append(useVoice);
    }
    card.append(footer);
    grid.append(card);
  }
}

marketSearch.addEventListener("input", renderMarketplace);
for (const button of marketButtons) {
  button.addEventListener("click", () => {
    marketFilter = button.dataset.marketFilter;
    renderMarketplace();
  });
}
document.querySelector("#upload-persona").addEventListener("click", () => {
  openPersonaUpload(async ({ personas: added }) => {
    marketFilter = "mine";
    marketSearch.value = "";
    try {
      await loadPersonas();
      showToast(added.length === 1 ? "Persona uploaded." : `${added.length} personas uploaded.`);
    }
    catch (error) { showToast(error.message); }
  });
});

function setEmptyMessage(text) {
  const element = document.createElement("p");
  element.className = "empty-state";
  element.textContent = text;
  messageStream.replaceChildren(element);
  return element;
}

let conversations = [];

async function loadConversations(openId) {
  const result = await api("/conversations");
  conversations = result.conversations;
  if (openId) showingArchivedChats = false;
  const chat = conversations.find((item) => item.id === openId) ?? visibleConversations()[0];
  if (chat) {
    await openConversation(chat);
  } else {
    clearActiveConversation();
  }
}

function clearActiveConversation() {
  activeConversation = undefined;
  messageSnapshot = undefined;
  expandedOriginals = new Set();
  voiceSwitch.open = false;
  document.querySelector("#chat-title").textContent = "Chats";
  document.querySelector("#composer-wrap").hidden = true;
  renderConversationDetails(null);
  renderPersona(null);
  renderConversations();
  const empty = setEmptyMessage(conversations.length ? "No conversation selected" : "No conversations");
  if (conversations.length) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "outline-button";
  button.textContent = "New conversation";
  button.addEventListener("click", createConversation);
  empty.append(button);
}

function renderConversations() {
  closeChatMenu();
  conversationList.replaceChildren();
  archiveToggle.hidden = !showingArchivedChats && !conversations.some((chat) => chatOrganization(chat).archived);
  archiveToggle.textContent = showingArchivedChats ? "Back to inbox" : "Archived chats";
  archiveToggle.setAttribute("aria-pressed", String(showingArchivedChats));
  for (const chat of visibleConversations()) {
    const entry = document.createElement("div");
    entry.className = "conversation-entry";
    const state = chatOrganization(chat);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "conversation-card";
    button.textContent = chat.title || "Conversation";
    button.toggleAttribute("data-pinned", Boolean(state.pinned));
    button.toggleAttribute("data-unread", Boolean(state.unread));
    if (state.unread) button.setAttribute("aria-label", button.textContent + " (unread)");
    if (activeConversation?.id === chat.id) button.setAttribute("aria-current", "true");
    button.addEventListener("click", () => {
      if (chatOrganization(chat).unread) updateChatOrganization(chat, { unread: false });
      closeDrawer();
      openConversation(chat);
    });
    const trigger = makeChatMenuTrigger(chat);
    entry.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : undefined;
      openChatMenu(chat, trigger, point);
    });
    entry.addEventListener("keydown", (event) => {
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        event.preventDefault();
        openChatMenu(chat, trigger);
      }
    });
    entry.append(button, trigger);
    conversationList.append(entry);
  }
}

async function openConversation(chat) {
  if (activeConversation?.id !== chat.id) expandedOriginals = new Set();
  activeConversation = chat;
  voiceSwitch.open = false;
  messageSnapshot = undefined;
  renderConversations();
  document.querySelector("#chat-title").textContent = chat.title || "Conversation";
  document.querySelector("#composer-wrap").hidden = false;
  sizeComposer();
  renderConversationDetails(chat);
  messageStream.replaceChildren();
  chat.personaPending = true;
  renderPersona(chat.persona, chat.persona?.intensity);
  try {
    const { persona } = await api("/conversations/" + chat.id + "/persona");
    chat.persona = persona;
  } catch (error) {
    showToast(error.message);
  } finally {
    chat.personaPending = false;
    if (activeConversation === chat) renderPersona(chat.persona, chat.persona?.intensity);
  }
  await loadMessages();
}

function renderConversationDetails(chat) {
  document.querySelector("#chat-details").hidden = !chat;
  document.querySelector("#no-chat-details").hidden = Boolean(chat);
  if (!chat) return;
  document.querySelector("#details-kind").textContent = chat.members.length > 2 ? "Group chat" : "Direct chat";
  document.querySelector("#details-name").textContent = chat.title;
  document.querySelector("#details-date").textContent = new Date(chat.created_at * 1000).toLocaleDateString(
    undefined, { dateStyle: "medium" },
  );
  document.querySelector("#details-count").textContent = chat.members.length;
  const members = chat.members.map((username) => {
    const item = document.createElement("li");
    item.textContent = username === currentUser.username ? username + " · You" : username;
    return item;
  });
  document.querySelector("#room-members").replaceChildren(...members);
}

function renderChatBackground() {
  const chat = activeConversation;
  const preference = preferences.chatBackgrounds?.[chat?.id];
  const selected = backgroundOptions.find((option) => option.value === preference) ?? backgroundOptions[0];
  selected.checked = true;
  chatView.dataset.wallpaper = selected.value === "voice"
    ? wallpapersByVoice.get(chat?.persona?.appearance) ?? "solid"
    : selected.value;
}

document.querySelector("#chat-backgrounds").addEventListener("change", (event) => {
  if (!activeConversation) return;
  const backgrounds = { ...preferences.chatBackgrounds };
  if (event.target.value === "solid") delete backgrounds[activeConversation.id];
  else backgrounds[activeConversation.id] = event.target.value;
  preferences.chatBackgrounds = backgrounds;
  savePreferences();
  renderChatBackground();
});

window.addEventListener("storage", (event) => {
  if (event.key === preferenceStorageKey || event.key === null) renderChatBackground();
});

async function loadMessages() {
  const chat = activeConversation;
  if (!chat) return;
  try {
    const result = await api("/conversations/" + chat.id + "/messages");
    if (chat !== activeConversation) return;
    const snapshot = result.messages.map((message) => message.id).join(",");
    if (snapshot === messageSnapshot) return;
    chat.messages = result.messages;
    window.visualNovel?.updateMessages(chat);
    const previousIds = messageSnapshot === undefined ? null : new Set(messageSnapshot.split(","));
    messageSnapshot = snapshot;
    renderMessages(result.messages, previousIds);
  } catch (error) {
    showToast(error.message);
  }
}

function renderMessages(messages, previousIds) {
  const atBottom = messageStream.scrollHeight - messageStream.scrollTop - messageStream.clientHeight < 80;
  if (!messages.length) {
    setEmptyMessage("No messages");
    return;
  }
  const arrivals = previousIds && !chatView.hidden && !document.hidden
    ? messages.filter((message) => !previousIds.has(message.id))
    : [];
  const rows = messages.map((message) => {
    const own = message.sender_id === currentUser.id;
    const row = document.createElement("article");
    row.className = own ? "message-row sent" : "message-row";
    row.dataset.typography = message.typography === "classical" ? "classical" : "modern";
    if (message.appearance) row.dataset.personaAppearance = message.appearance;
    const metadata = document.createElement("div");
    metadata.className = "message-meta";
    const name = document.createElement("strong");
    name.textContent = own ? "You" : message.username;
    const time = document.createElement("time");
    time.textContent = new Date(message.created_at * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    metadata.append(name, time);
    if (own) {
      const recall = document.createElement("button");
      recall.type = "button";
      recall.className = "text-button";
      recall.textContent = "Recall";
      recall.addEventListener("click", () => showDialog({
        title: "Recall this message?",
        message: "The message will disappear for everyone in this chat.",
        action: "Recall",
        danger: true,
        onSubmit: async () => {
          await api("/messages/" + message.id, { method: "DELETE" });
          expandedOriginals.delete(message.id);
          await loadMessages();
        },
      }));
      metadata.append(recall);
    }
    const bubble = document.createElement("button");
    bubble.type = "button";
    bubble.className = "message-bubble";
    bubble.textContent = message.rewritten;
    const original = document.createElement("div");
    original.className = "original-message";
    original.id = "original-" + message.id;
    const heading = document.createElement("div");
    heading.className = "original-message-heading";
    const label = document.createElement("strong");
    label.textContent = "Original";
    heading.append(label);
    if (message.persona_name) {
      const persona = document.createElement("span");
      persona.className = "original-persona";
      persona.textContent = message.persona_name;
      persona.title = "Persona used for the rewrite";
      heading.append(persona);
    }
    const text = document.createElement("p");
    text.textContent = message.original;
    original.append(heading, text);
    const egg = message.easter_egg;
    const ribbon = egg && renderEasterEgg(egg);
    const decoration = ribbon?.element;
    if (decoration) decoration.id = "egg-" + message.id;
    const details = decoration ? [original, decoration] : [original];
    bubble.setAttribute("aria-controls", details.map((detail) => detail.id).join(" "));
    const setOriginalVisibility = (open) => {
      for (const detail of details) {
        detail.hidden = !open;
        detail.inert = !open;
      }
      bubble.setAttribute("aria-expanded", String(open));
      bubble.title = (open ? "Hide original" : "Show original") + (decoration ? " and Easter egg" : "");
    };
    setOriginalVisibility(expandedOriginals.has(message.id));
    bubble.addEventListener("click", () => {
      const open = original.hidden;
      if (open) expandedOriginals.add(message.id);
      else expandedOriginals.delete(message.id);
      setOriginalVisibility(open);
      if (open) ribbon?.animateReveal();
    });
    row.append(metadata);
    if (decoration && egg.prefix) row.append(decoration);
    row.append(bubble, original);
    if (decoration && !egg.prefix) row.append(decoration);
    return row;
  });
  messageStream.replaceChildren(...rows);
  if (atBottom) messageStream.scrollTop = messageStream.scrollHeight;
  const scenes = arrivals.filter((message) => message.easter_egg);
  const premiere = scenes.find((message) => message.easter_egg.id === "wizard-barrier") ?? scenes.at(-1);
  if (premiere) {
    openEasterEgg(premiere.easter_egg);
    return;
  }
  for (const message of arrivals) {
    // A message has an appearance when the rewrite explicitly allows decoration.
    if (message.appearance && message.rewritten !== message.original && maybeOpenWordCatchGame(message.rewritten)) break;
  }
}

function createConversation() {
  const fields = document.createElement("div");
  fields.className = "dialog-fields";
  for (const [name, title, placeholder] of [
    ["usernames", "Usernames", "Separate multiple usernames with commas"],
    ["title", "Conversation name (optional)", ""],
  ]) {
    const label = document.createElement("label");
    label.textContent = title;
    const input = document.createElement("input");
    input.name = name;
    input.placeholder = placeholder;
    input.required = name === "usernames";
    input.autocomplete = "off";
    label.append(input);
    fields.append(label);
  }
  showDialog({
    title: "New conversation",
    content: fields,
    action: "Create",
    onSubmit: async ({ title, usernames }) => {
      const created = await api("/conversations", {
        method: "POST",
        body: JSON.stringify({ title, usernames: usernames.split(",").map((name) => name.trim()).filter(Boolean) }),
      });
      closeDrawer();
      await loadConversations(created.id);
    },
  });
}
document.querySelector("#new-chat").addEventListener("click", createConversation);

composer.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = composer.querySelector("[type=submit]");
  const draft = writer.value;
  if (submit.disabled || !activeConversation || !draft.trim()) return;
  if (activeConversation.personaPending) {
    showToast("Wait for the voice selection to finish.");
    return;
  }
  submit.disabled = true;
  submit.textContent = "Rewriting…";
  composer.setAttribute("aria-busy", "true");
  try {
    await api("/conversations/" + activeConversation.id + "/messages", {
      method: "POST",
      body: JSON.stringify({ original: draft }),
    });
    if (writer.value === draft) {
      writer.value = "";
      sizeComposer();
    }
    await loadMessages();
  } catch (error) {
    showToast(error.message.replace(/\nOriginal message:[\s\S]*$/, ""));
  } finally {
    submit.disabled = false;
    submit.textContent = "Send";
    composer.removeAttribute("aria-busy");
  }
});

let composerResize;

function sizeComposer() {
  composerResize?.cancel();
  writer.style.height = "auto";
  writer.style.height = writer.scrollHeight + "px";
}

composerExpand.addEventListener("click", () => {
  const startHeight = writer.offsetHeight;
  const expanded = composer.classList.toggle("composer-expanded");
  const label = expanded ? "Collapse composer" : "Expand composer";
  composerExpand.setAttribute("aria-expanded", String(expanded));
  composerExpand.setAttribute("aria-label", label);
  composerExpand.title = label;
  sizeComposer();
  const endHeight = writer.offsetHeight;
  const styles = getComputedStyle(writer);
  const duration = parseFloat(styles.getPropertyValue("--motion-standard"));
  if (startHeight !== endHeight && duration > 0 && !composer.closest("#visual-novel")) {
    composerResize = writer.animate(
      [startHeight, endHeight].map((height) => ({ height: height + "px", minHeight: "0px", maxHeight: "none" })),
      { duration, easing: styles.getPropertyValue("--motion-ease").trim() },
    );
  }
});
writer.addEventListener("input", sizeComposer);
window.addEventListener("resize", sizeComposer);

writer.addEventListener("keydown", (event) => {
  if (!matchesSendShortcut(event)) return;
  event.preventDefault();
  composer.requestSubmit();
});

window.setInterval(() => { if (activeConversation) loadMessages(); }, 1800);

async function checkSession() {
  startupScreen.setAttribute("aria-busy", "true");
  retrySession.hidden = true;
  sessionStatus.textContent = "Loading Parlour…";
  try {
    const { user } = await api("/session", { cache: "no-store" });
    if (user) {
      await enterApp(user);
    } else {
      startupScreen.hidden = true;
      authScreen.hidden = false;
    }
  } catch {
    sessionStatus.textContent = "Could not check your session.";
    retrySession.hidden = false;
  } finally {
    startupScreen.setAttribute("aria-busy", "false");
  }
}

authScreen.hidden = true;
// An already running server can still serve the previous HTML with updated assets.
if (!startupScreen.isConnected) {
  startupScreen.id = "session-startup";
  startupScreen.className = "session-startup";
  authScreen.before(startupScreen);
}
sessionStatus.setAttribute("role", "status");
retrySession.type = "button";
retrySession.className = "outline-button";
retrySession.id = "retry-session";
retrySession.textContent = "Retry";
retrySession.addEventListener("click", checkSession);
startupScreen.append(sessionStatus, retrySession);
checkSession();
