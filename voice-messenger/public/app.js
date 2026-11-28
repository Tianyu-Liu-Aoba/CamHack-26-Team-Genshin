const appFrame = document.querySelector("#app-frame");
const authScreen = document.querySelector("#auth-screen");
const authForm = document.querySelector("#auth-form");
const conversationList = document.querySelector("#conversation-list");
const messageStream = document.querySelector("#message-stream");
const composer = document.querySelector("#composer");
const personaSelect = document.querySelector("#persona-select");
const intensitySelect = document.querySelector("#intensity-select");
const personaFile = document.querySelector("#persona-file");
let authMode = "login";
let currentUser;
let activeConversation;
let personas = [];
let messageSnapshot;

const compactLayout = window.matchMedia("(max-width: 900px)");
const sidebarButtons = [...document.querySelectorAll(".sidebar-toggle")];
const sidebarBackdrop = document.querySelector("#sidebar-backdrop");
const desktopDefaults = ["navigation-sidebar", "conversations-sidebar", "details-sidebar"];
let desktopSidebars = desktopDefaults;
try {
  const saved = JSON.parse(localStorage.getItem("parlour-sidebars"));
  if (Array.isArray(saved)) desktopSidebars = desktopDefaults.filter((id) => saved.includes(id));
} catch {
  // Sidebar controls work even if browser storage is unavailable.
}
let openDrawer = null;

function renderSidebars() {
  const visible = compactLayout.matches ? [openDrawer] : desktopSidebars;
  for (const button of sidebarButtons) {
    const id = button.getAttribute("aria-controls");
    const expanded = visible.includes(id);
    document.getElementById(id).hidden = !expanded;
    button.setAttribute("aria-expanded", String(expanded));
    appFrame.classList.toggle(id + "-closed", !expanded);
  }
  const drawerVisible = compactLayout.matches && Boolean(openDrawer);
  sidebarBackdrop.hidden = !drawerVisible;
  messageStream.inert = drawerVisible;
  document.querySelector("#composer-wrap").inert = drawerVisible;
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
    if (compactLayout.matches) {
      openDrawer = openDrawer === id ? null : id;
    } else {
      desktopSidebars = desktopSidebars.includes(id)
        ? desktopSidebars.filter((sidebar) => sidebar !== id)
        : [...desktopSidebars, id];
      try { localStorage.setItem("parlour-sidebars", JSON.stringify(desktopSidebars)); } catch {}
    }
    renderSidebars();
  });
}
sidebarBackdrop.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDrawer();
});
compactLayout.addEventListener("change", () => {
  openDrawer = null;
  renderSidebars();
});
renderSidebars();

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
  const selected = personaSelect.value;
  personaSelect.replaceChildren(new Option("Choose voice", ""));
  personaSelect.options[0].disabled = true;
  for (const persona of personas) {
    personaSelect.add(new Option(persona.name, persona.id));
  }
  personaSelect.value = personas.some((persona) => persona.id === selected) ? selected : "";
}

function renderPersona(persona, intensity = "medium") {
  personaSelect.value = persona?.id ?? "";
  intensitySelect.value = intensity;
  const pending = Boolean(activeConversation?.personaPending);
  personaSelect.disabled = pending;
  intensitySelect.disabled = pending || !persona;
  document.querySelector("#persona-name").textContent = persona?.name ?? "None selected";
  const era = document.querySelector("#persona-era");
  era.textContent = persona?.era_place ?? "";
  era.hidden = !era.textContent;
}

async function savePersona(personaId, intensity) {
  const chat = activeConversation;
  if (!chat || chat.personaPending || !personaId) return;
  const persona = personas.find((item) => item.id === personaId);
  if (!persona) return;
  chat.personaPending = true;
  personaSelect.disabled = true;
  intensitySelect.disabled = true;
  try {
    await api("/conversations/" + chat.id + "/persona", {
      method: "PUT",
      body: JSON.stringify({ persona_id: personaId, intensity }),
    });
    chat.persona = { ...persona, intensity };
  } catch (error) {
    showToast(error.message);
  } finally {
    chat.personaPending = false;
    if (activeConversation === chat) renderPersona(chat.persona, chat.persona?.intensity);
  }
}

for (const control of [personaSelect, intensitySelect]) {
  control.addEventListener("change", () => savePersona(personaSelect.value, intensitySelect.value));
}

document.querySelector("#upload-persona").addEventListener("click", () => personaFile.click());
personaFile.addEventListener("change", async () => {
  const file = personaFile.files[0];
  if (!file) return;
  try {
    const content = await file.text();
    const name = content.match(/^#\s+(.+)$/m)?.[1]?.trim() || file.name.replace(/\.md$/i, "");
    const era = content.match(/^Era and place:\s*(.+)$/mi)?.[1]?.trim() || "";
    const description = content.match(/^##?\s*Characteristics\s*\n+([\s\S]*?)(?:\n\s*#|$)/mi)?.[1]?.trim() || "";
    const visibility = window.confirm("Share this persona? Select Cancel to keep it private.") ? "shared" : "private";
    const created = await api("/personas", {
      method: "POST",
      body: JSON.stringify({ name, era_place: era, description, prompt_content: content, visibility }),
    });
    await loadPersonas();
    await savePersona(created.id, intensitySelect.value);
    showToast("Persona uploaded.");
  } catch (error) {
    showToast(error.message);
  } finally {
    personaFile.value = "";
  }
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
  const chat = conversations.find((item) => item.id === openId) ?? conversations[0];
  if (chat) {
    await openConversation(chat);
  } else {
    document.querySelector("#room-members").replaceChildren();
    const empty = setEmptyMessage("No conversations");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "outline-button";
    button.textContent = "New conversation";
    button.addEventListener("click", createConversation);
    empty.append(button);
  }
}

function renderConversations() {
  conversationList.replaceChildren();
  for (const chat of conversations) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "conversation-card";
    button.textContent = chat.title || "Conversation";
    if (activeConversation?.id === chat.id) button.setAttribute("aria-current", "true");
    button.addEventListener("click", () => {
      closeDrawer();
      openConversation(chat);
    });
    conversationList.append(button);
  }
}

async function openConversation(chat) {
  activeConversation = chat;
  messageSnapshot = undefined;
  renderConversations();
  document.querySelector("#chat-title").textContent = chat.title || "Conversation";
  document.querySelector("#composer-wrap").hidden = false;
  const members = chat.members.map((username) => {
    const member = document.createElement("li");
    member.textContent = username === currentUser.username ? username + " · You" : username;
    return member;
  });
  document.querySelector("#room-members").replaceChildren(...members);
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

async function loadMessages() {
  const chat = activeConversation;
  if (!chat) return;
  try {
    const result = await api("/conversations/" + chat.id + "/messages");
    if (chat !== activeConversation) return;
    const snapshot = result.messages.map((message) => message.id).join(",");
    if (snapshot === messageSnapshot) return;
    messageSnapshot = snapshot;
    renderMessages(result.messages);
  } catch (error) {
    showToast(error.message);
  }
}

function renderMessages(messages) {
  const atBottom = messageStream.scrollHeight - messageStream.scrollTop - messageStream.clientHeight < 80;
  if (!messages.length) {
    setEmptyMessage("No messages");
    return;
  }
  const rows = messages.map((message) => {
    const own = message.sender_id === currentUser.id;
    const row = document.createElement("article");
    row.className = own ? "message-row sent" : "message-row";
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
      recall.addEventListener("click", async () => {
        if (!window.confirm("Recall this message for everyone?")) return;
        try {
          await api("/messages/" + message.id, { method: "DELETE" });
          await loadMessages();
        } catch (error) {
          showToast(error.message);
        }
      });
      metadata.append(recall);
    }
    const bubble = document.createElement("button");
    bubble.type = "button";
    bubble.className = "message-bubble";
    bubble.textContent = message.rewritten;
    bubble.title = "Show original";
    bubble.addEventListener("click", () => showToast(message.original));
    row.append(metadata, bubble);
    return row;
  });
  messageStream.replaceChildren(...rows);
  if (atBottom) messageStream.scrollTop = messageStream.scrollHeight;
}

async function createConversation() {
  const usernames = window.prompt("Usernames, separated by commas");
  if (!usernames) return;
  const title = window.prompt("Conversation name (optional)");
  if (title === null) return;
  try {
    const created = await api("/conversations", {
      method: "POST",
      body: JSON.stringify({ title, usernames: usernames.split(",").map((name) => name.trim()).filter(Boolean) }),
    });
    closeDrawer();
    await loadConversations(created.id);
  } catch (error) {
    showToast(error.message);
  }
}
document.querySelector("#new-chat").addEventListener("click", createConversation);

composer.addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = document.querySelector("#message-input");
  const draft = input.value;
  if (!activeConversation || !draft.trim()) return;
  if (activeConversation.personaPending) {
    showToast("Wait for the voice selection to finish.");
    return;
  }
  const submit = composer.querySelector("[type=submit]");
  submit.disabled = true;
  try {
    await api("/conversations/" + activeConversation.id + "/messages", {
      method: "POST",
      body: JSON.stringify({ original: draft }),
    });
    if (input.value === draft) input.value = "";
    await loadMessages();
  } catch (error) {
    showToast(error.message.replace(/\nOriginal message:[\s\S]*$/, ""));
  } finally {
    submit.disabled = false;
  }
});

window.setInterval(() => { if (activeConversation) loadMessages(); }, 1800);

api("/session").then(({ user }) => {
  if (user) return enterApp(user);
}).catch((error) => {
  document.querySelector("#auth-error").textContent = error.message;
});
