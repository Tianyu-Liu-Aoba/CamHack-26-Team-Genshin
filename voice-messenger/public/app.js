const toast = document.querySelector("#toast");
let toastTimer;
let authMode = "login";
let currentUser = null;
let activeConversation = null;
let conversations = [];
let personas = [];
let activePersonaIndex = -1;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3600);
}

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body;
}

function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === "register";
  document.querySelector("#auth-title").textContent = signup ? "There is always room for one more." : "Come in and make yourself at home.";
  document.querySelector("#auth-submit").firstChild.textContent = signup ? "Create account " : "Sign in ";
  document.querySelector("#auth-switch-label").textContent = signup ? "Already have an account?" : "New to the parlour?";
  document.querySelector("#auth-switch").textContent = signup ? "Sign in" : "Create an account";
  document.querySelector("#auth-first-admin").classList.toggle("hidden", !signup);
  document.querySelector("#auth-error").textContent = "";
}

document.querySelector("#auth-switch").addEventListener("click", () => setAuthMode(authMode === "login" ? "register" : "login"));
document.querySelector("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const submit = document.querySelector("#auth-submit");
  submit.disabled = true;
  document.querySelector("#auth-error").textContent = "";
  try {
    const result = await api(`/${authMode}`, {
      method: "POST",
      body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
    });
    currentUser = result.user;
    enterApp();
  } catch (error) {
    document.querySelector("#auth-error").textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

function enterApp() {
  document.querySelector("#auth-screen").classList.add("hidden");
  document.querySelector("#app-frame").classList.remove("hidden");
  document.querySelector(".demo-banner")?.remove();
  const name = currentUser?.username ?? "You";
  document.querySelector(".profile-copy strong").textContent = name;
  document.querySelector(".avatar-you").textContent = name.slice(0, 1).toUpperCase();
  document.querySelector("#message-stream").replaceChildren();
  loadWorkspace();
}

async function loadWorkspace() {
  try {
    await loadPersonas();
    await loadConversations();
    if (currentUser?.is_admin) {
      document.querySelector('[data-page="admin"]').classList.remove("hidden");
      document.querySelector("#auth-first-admin").textContent = "Your account is the first administrator for this local server.";
    }
  } catch (error) {
    showToast(error.message);
  }
}

async function loadPersonas() {
  const result = await api("/personas");
  personas = result.personas ?? [];
  if (personas.length && activePersonaIndex >= 0) setPersonaDetails(personas[activePersonaIndex % personas.length]);
}

function setPersonaDetails(persona) {
  if (!persona) return;
  document.querySelector("#persona-name").textContent = persona.name;
  document.querySelector("#persona-description").textContent = persona.description || "A voice shaped by its own time, place, and point of view.";
  document.querySelector(".persona-origin strong").textContent = persona.name;
  document.querySelector(".persona-origin small").textContent = persona.era_place || "A voice from another time";
  document.querySelector("#selected-voice-label").textContent = persona.name;
}

async function choosePersona() {
  if (!personas.length) {
    document.querySelector("#persona-file").click();
    return;
  }
  activePersonaIndex = (activePersonaIndex + 1) % personas.length;
  const persona = personas[activePersonaIndex];
  setPersonaDetails(persona);
  if (activeConversation) renderMembers(activeConversation.members);
  if (activeConversation) {
    try {
      await api(`/conversations/${activeConversation.id}/persona`, { method: "PUT", body: JSON.stringify({ persona_id: persona.id, intensity: document.querySelector("#intensity-select").value }) });
      showToast(`${persona.name} will guide your future messages in this conversation.`);
    } catch (error) { showToast(error.message); }
  } else {
    showToast(`${persona.name} selected. Choose a conversation to set this voice.`);
  }
}

document.querySelector("#change-voice").addEventListener("click", choosePersona);
document.querySelector("#open-personas").addEventListener("click", choosePersona);
document.querySelector("#intensity-select").addEventListener("change", async (event) => {
  if (!activeConversation || activePersonaIndex < 0 || !personas[activePersonaIndex]) return;
  try {
    await api(`/conversations/${activeConversation.id}/persona`, { method: "PUT", body: JSON.stringify({ persona_id: personas[activePersonaIndex].id, intensity: event.target.value }) });
    showToast(`Voice intensity set to ${event.target.value}.`);
  } catch (error) { showToast(error.message); }
});
document.querySelector('[data-page="personas"]').addEventListener("click", () => document.querySelector("#persona-file").click());
document.querySelector("#persona-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const content = await file.text();
    const name = content.match(/^#\s+(.+)$/m)?.[1]?.trim() || file.name.replace(/\.md$/i, "");
    const era = content.match(/^Era and place:\s*(.+)$/mi)?.[1]?.trim() || "";
    const description = content.match(/^##?\s*Characteristics\s*\n+([\s\S]*?)(?:\n\s*#|$)/mi)?.[1]?.trim() || "";
    const visibility = window.confirm("Share this persona with other accounts on this server? Choose Cancel to keep it private.") ? "shared" : "private";
    const created = await api("/personas", { method: "POST", body: JSON.stringify({ name, era_place: era, description, prompt_content: content, visibility }) });
    await loadPersonas();
    activePersonaIndex = personas.findIndex((persona) => persona.id === created.id);
    const added = personas[activePersonaIndex];
    setPersonaDetails(added);
    if (activeConversation && added) {
      await api(`/conversations/${activeConversation.id}/persona`, { method: "PUT", body: JSON.stringify({ persona_id: added.id, intensity: document.querySelector("#intensity-select").value }) });
      renderMembers(activeConversation.members);
    }
    showToast(`${name} added to your persona library.`);
  } catch (error) { showToast(error.message); }
  event.target.value = "";
});

async function loadConversations() {
  const result = await api("/conversations");
  conversations = result.conversations ?? [];
  renderConversations();
  if (conversations.length && !activeConversation) await openConversation(conversations[0]);
  if (!conversations.length) showEmptyConversationState();
}

function renderConversations() {
  const list = document.querySelector("#conversation-list");
  list.replaceChildren();
  for (const conversation of conversations) {
    const button = document.createElement("button");
    button.className = `conversation-card${activeConversation?.id === conversation.id ? " selected" : ""}`;
    const avatar = document.createElement("span");
    avatar.className = "chat-avatar avatar-violet";
    avatar.textContent = (conversation.title || "?").slice(0, 1).toUpperCase();
    const copy = document.createElement("span");
    copy.className = "conversation-copy";
    const top = document.createElement("span"); top.className = "conversation-top";
    const title = document.createElement("strong"); title.textContent = conversation.title || "Conversation";
    const time = document.createElement("time"); time.textContent = "";
    const bottom = document.createElement("span"); bottom.className = "conversation-bottom";
    const tag = document.createElement("span"); tag.className = "persona-tag"; tag.textContent = `${conversation.members.length} members`;
    const preview = document.createElement("span"); preview.className = "last-message"; preview.textContent = "Open conversation";
    top.append(title, time); bottom.append(tag, preview); copy.append(top, bottom); button.append(avatar, copy);
    button.addEventListener("click", () => openConversation(conversation));
    list.append(button);
  }
}

function showEmptyConversationState() {
  activeConversation = null;
  renderMembers([currentUser.username]);
  document.querySelector("#chat-title").textContent = "A fresh page";
  document.querySelector("#chat-subtitle").textContent = "Start a conversation with someone on your network";
  const stream = document.querySelector("#message-stream");
  stream.replaceChildren();
  const empty = document.createElement("div"); empty.className = "empty-state";
  const title = document.createElement("h3"); title.textContent = "The parlour is quiet.";
  const copy = document.createElement("p"); copy.textContent = "Start a one-to-one or group conversation with the + button.";
  empty.append(title, copy); stream.append(empty);
}

async function openConversation(conversation) {
  activeConversation = conversation;
  renderConversations();
  document.querySelector("#chat-title").textContent = conversation.title || "Conversation";
  document.querySelector("#chat-subtitle").textContent = `${conversation.members.length} participants across the centuries`;
  document.querySelector(".member-count").textContent = `${conversation.members.length} members`;
  renderMembers(conversation.members);
  try {
    const selection = await api(`/conversations/${conversation.id}/persona`);
    const index = personas.findIndex((persona) => persona.id === selection.persona?.id);
    activePersonaIndex = index;
    document.querySelector("#intensity-select").value = selection.persona?.intensity || "medium";
    if (index >= 0) setPersonaDetails(personas[index]);
    else document.querySelector("#selected-voice-label").textContent = "Choose a persona";
    renderMembers(conversation.members);
  } catch (error) { showToast(error.message); }
  await loadMessages();
}

function renderMembers(members) {
  const container = document.querySelector("#room-members");
  const heading = container.querySelector(".section-heading");
  container.replaceChildren(heading);
  members.forEach((username, index) => {
    const own = username === currentUser.username;
    const row = document.createElement("div"); row.className = "member-row";
    const avatar = document.createElement("span"); avatar.className = `member-avatar ${own ? "avatar-you" : index % 2 ? "avatar-rose" : "avatar-sage"}`; avatar.textContent = username.slice(0, 1).toUpperCase();
    const info = document.createElement("span");
    const name = document.createElement("strong"); name.textContent = own ? `${username} · You` : username;
    const detail = document.createElement("small"); detail.textContent = own && activePersonaIndex >= 0 ? personas[activePersonaIndex]?.name ?? "Choose a persona" : "Personal voice";
    const status = document.createElement("span"); status.className = `member-status${own ? " online" : ""}`;
    info.append(name, detail); row.append(avatar, info, status); container.append(row);
  });
}

async function loadMessages() {
  if (!activeConversation) return;
  try {
    const result = await api(`/conversations/${activeConversation.id}/messages`);
    renderMessages(result.messages ?? []);
  } catch (error) { showToast(error.message); }
}

function renderMessages(messages) {
  const stream = document.querySelector("#message-stream");
  const atBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 80;
  stream.replaceChildren();
  if (!messages.length) {
    const empty = document.createElement("div"); empty.className = "empty-state";
    const title = document.createElement("h3"); title.textContent = "The conversation begins with you.";
    const copy = document.createElement("p"); copy.textContent = "Choose your voice, write naturally, and the model will do the rest.";
    empty.append(title, copy); stream.append(empty); return;
  }
  for (const message of messages) {
    const row = document.createElement("article");
    const own = message.sender_id === currentUser.id;
    row.className = `message-row ${own ? "sent" : "received"}`;
    const avatar = document.createElement("span"); avatar.className = `message-avatar ${own ? "avatar-you" : "avatar-rose"}`; avatar.textContent = message.username.slice(0, 1).toUpperCase();
    const content = document.createElement("div"); content.className = "message-content";
    const meta = document.createElement("div"); meta.className = "message-meta";
    const name = document.createElement("strong"); name.textContent = own ? "You" : message.username;
    const time = document.createElement("time"); time.textContent = new Date(message.created_at * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const voice = document.createElement("span"); voice.className = "voice-label"; voice.textContent = "✳ Rewritten voice";
    if (own) meta.append(time, voice, name); else meta.append(name, voice, time);
    const bubble = document.createElement("button"); bubble.className = `message-bubble${own ? " own" : ""}`; bubble.textContent = message.rewritten; bubble.title = "Click to see the original; double-click to recall your own message";
    bubble.addEventListener("click", () => showToast(`Original message: “${message.original}”`));
    if (own) bubble.addEventListener("dblclick", async () => {
      if (!window.confirm("Recall this message for everyone?")) return;
      try { await api(`/messages/${message.id}`, { method: "DELETE" }); await loadMessages(); }
      catch (error) { showToast(error.message); }
    });
    content.append(meta, bubble);
    if (own) row.append(content, avatar); else row.append(avatar, content);
    stream.append(row);
  }
  if (atBottom) stream.scrollTop = stream.scrollHeight;
}

document.querySelector(".new-chat").addEventListener("click", async () => {
  const usernames = window.prompt("Enter the username or usernames to invite, separated by commas:");
  if (!usernames) return;
  const title = window.prompt("Room name (leave blank for a one-to-one chat):") ?? "";
  try {
    const created = await api("/conversations", { method: "POST", body: JSON.stringify({ title, usernames: usernames.split(",").map((value) => value.trim()).filter(Boolean) }) });
    await loadConversations();
    const conversation = conversations.find((item) => item.id === created.id);
    if (conversation) await openConversation(conversation);
  } catch (error) { showToast(error.message); }
});

document.querySelector("#composer").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = document.querySelector("#message-input");
  const original = input.value.trim();
  if (!original) return;
  if (!activeConversation) { showToast("Open or create a conversation first."); return; }
  const sendButton = document.querySelector(".send-button"); sendButton.disabled = true;
  try {
    await api(`/conversations/${activeConversation.id}/messages`, { method: "POST", body: JSON.stringify({ original }) });
    input.value = "";
    await loadMessages();
  } catch (error) {
    input.value = original;
    showToast(error.message.replace(/\nOriginal message:[\s\S]*$/, ""));
  } finally { sendButton.disabled = false; input.focus(); }
});

document.querySelector(".banner-close").addEventListener("click", () => document.querySelector(".demo-banner")?.remove());
function addAdminRow(container, titleText, detailText, actions = []) {
  const row = document.createElement("div"); row.className = "admin-row";
  const copy = document.createElement("span"); copy.className = "admin-row-copy";
  const title = document.createElement("strong"); title.textContent = titleText;
  const detail = document.createElement("small"); detail.textContent = detailText;
  copy.append(title, detail); row.append(copy);
  for (const action of actions) {
    const button = document.createElement("button"); button.textContent = action.label;
    if (action.danger) button.classList.add("danger");
    button.addEventListener("click", action.run); row.append(button);
  }
  container.append(row);
}

async function loadAdmin() {
  const [providers, usage, users, shared] = await Promise.all([
    api("/admin/providers"), api("/admin/usage"), api("/admin/users"), api("/admin/personas"),
  ]);
  const providerList = document.querySelector("#provider-list"); providerList.replaceChildren();
  document.querySelector("#provider-count").textContent = `${providers.providers.length} connected`;
  if (!providers.providers.length) providerList.innerHTML = '<div class="empty-list">No provider keys added yet.</div>';
  providers.providers.forEach((provider) => addAdminRow(providerList, `${provider.name} · ${provider.model}`, `${provider.base_url}${provider.is_default ? " · Default" : ""}`, provider.is_default ? [] : [{ label: "Make default", run: async () => { await api(`/admin/providers/${provider.id}/default`, { method: "POST" }); await loadAdmin(); } }]));

  const totals = usage.totals;
  document.querySelector("#usage-summary").innerHTML = `<div class="usage-stat"><strong>${totals.calls}</strong><small>API calls</small></div><div class="usage-stat"><strong>${(totals.input_tokens + totals.output_tokens).toLocaleString()}</strong><small>Tokens</small></div><div class="usage-stat"><strong>${Number(totals.estimated_cost).toFixed(4)}</strong><small>Estimated cost</small></div><div class="usage-stat"><strong>${totals.failures}</strong><small>Failed calls</small></div>`;
  const breakdowns = document.querySelector("#usage-breakdowns"); breakdowns.replaceChildren();
  const byProviderHeading = document.createElement("div"); byProviderHeading.className = "usage-breakdown-title"; byProviderHeading.textContent = "By provider"; breakdowns.append(byProviderHeading);
  usage.by_provider.forEach((item) => addAdminRow(breakdowns, item.name, `${item.calls} calls · ${(item.input_tokens + item.output_tokens).toLocaleString()} tokens · ${Number(item.estimated_cost).toFixed(4)}`));
  const byUserHeading = document.createElement("div"); byUserHeading.className = "usage-breakdown-title"; byUserHeading.textContent = "By user"; breakdowns.append(byUserHeading);
  usage.by_user.forEach((item) => addAdminRow(breakdowns, item.username, `${item.calls} calls · ${(item.input_tokens + item.output_tokens).toLocaleString()} tokens · ${Number(item.estimated_cost).toFixed(4)}`));
  const errorsHeading = document.createElement("div"); errorsHeading.className = "usage-breakdown-title"; errorsHeading.textContent = "Recent errors"; breakdowns.append(errorsHeading);
  if (!usage.recent_errors.length) addAdminRow(breakdowns, "No provider errors", "Recent failures will appear here.");
  usage.recent_errors.forEach((item) => addAdminRow(breakdowns, `${item.provider} · ${item.username}`, item.error));

  const userList = document.querySelector("#admin-users"); userList.replaceChildren();
  users.users.forEach((user) => addAdminRow(userList, `${user.username}${user.is_admin ? " · Admin" : ""}`, user.disabled ? "Disabled" : "Active", [{ label: user.disabled ? "Enable" : "Disable", danger: !user.disabled, run: async () => { await api(`/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ disabled: !user.disabled }) }); await loadAdmin(); } }]));

  const personaList = document.querySelector("#admin-personas"); personaList.replaceChildren();
  if (!shared.personas.length) personaList.innerHTML = '<div class="empty-list">No shared personas yet.</div>';
  shared.personas.forEach((persona) => addAdminRow(personaList, persona.name, `${persona.era_place || "No era set"} · by ${persona.owner}`, [{ label: "Remove", danger: true, run: async () => { if (window.confirm(`Remove ${persona.name} from the shared library?`)) { await api(`/admin/personas/${persona.id}`, { method: "DELETE" }); await loadAdmin(); } } }]));
}

document.querySelector('[data-page="admin"]').addEventListener("click", async () => {
  if (!currentUser?.is_admin) return;
  document.querySelector("#admin-modal").classList.remove("hidden");
  try { await loadAdmin(); } catch (error) { showToast(error.message); }
});
document.querySelector("#admin-close").addEventListener("click", () => document.querySelector("#admin-modal").classList.add("hidden"));
document.querySelector("#refresh-admin").addEventListener("click", () => loadAdmin().catch((error) => showToast(error.message)));
document.querySelector("#provider-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const payload = Object.fromEntries(form.entries());
  payload.input_cost_million = Number(payload.input_cost_million || 0);
  payload.output_cost_million = Number(payload.output_cost_million || 0);
  try {
    await api("/admin/providers", { method: "POST", body: JSON.stringify(payload) });
    event.currentTarget.reset();
    await loadAdmin();
    showToast("Provider connection saved. Its key is stored by the server.");
  } catch (error) { showToast(error.message); }
});

document.querySelector("#admin-modal").addEventListener("click", (event) => {
  if (event.target.id === "admin-modal") event.currentTarget.classList.add("hidden");
});

document.querySelector(".profile-button").addEventListener("click", async () => {
  if (!window.confirm("Sign out of Parlour on this device?")) return;
  try { await api("/logout", { method: "POST" }); window.location.reload(); }
  catch (error) { showToast(error.message); }
});

setInterval(() => { if (currentUser && activeConversation) loadMessages(); }, 1800);

api("/session").then((result) => {
  if (result.user) { currentUser = result.user; enterApp(); }
}).catch(() => {});
