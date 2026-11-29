function reportAdminError(error) {
  if (error.status === 401 || error.status === 403) {
    window.location.replace("/admin/sign-in");
    return;
  }
  showToast(error.message);
}

function adminRow(container, titleText, detailText, actions = []) {
  const row = document.createElement("div");
  row.className = "admin-row";
  const copy = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = titleText;
  const detail = document.createElement("small");
  detail.textContent = detailText;
  copy.append(title, detail);
  row.append(copy);
  for (const action of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "outline-button";
    button.textContent = action.label;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await action.run();
      } catch (error) {
        reportAdminError(error);
      } finally {
        button.disabled = false;
      }
    });
    row.append(button);
  }
  container.append(row);
}

function renderProviders(providers) {
  const list = document.querySelector("#provider-list");
  list.replaceChildren();
  for (const provider of providers) {
    const detail = provider.is_default ? `${provider.base_url} · Default` : provider.base_url;
    const actions = [];
    if (!provider.is_default) actions.push({
      label: "Make default",
      run: async () => {
        await api(`/admin/providers/${provider.id}/default`, { method: "POST" });
        await loadAdmin();
      },
    });
    actions.push({
      label: "Remove",
      run: () => showDialog({
        title: `Remove ${provider.model}?`,
        message: "This removes the connection and its saved key. Usage history stays available.",
        action: "Remove model",
        danger: true,
        onSubmit: async () => {
          await api(`/admin/providers/${provider.id}`, { method: "DELETE" });
          await loadAdmin();
        },
      }),
    });
    adminRow(list, `${provider.name} · ${provider.model}`, detail, actions);
  }
}

function renderUsage(usage) {
  const { totals } = usage;
  const summary = document.querySelector("#usage-summary");
  summary.replaceChildren();
  const cost = (value) => Number(value).toFixed(4);
  for (const [label, value] of [
    ["API calls", totals.calls],
    ["Tokens", (totals.input_tokens + totals.output_tokens).toLocaleString()],
    ["Estimated cost", cost(totals.estimated_cost)],
    ["Failed calls", totals.failures],
  ]) {
    const item = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const definition = document.createElement("dd");
    definition.textContent = value;
    item.append(term, definition);
    summary.append(item);
  }

  const breakdowns = document.querySelector("#usage-breakdowns");
  breakdowns.replaceChildren();
  for (const [label, items] of [["By provider", usage.by_provider], ["By user", usage.by_user]]) {
    if (items.length === 0) continue;
    const heading = document.createElement("h3");
    heading.textContent = label;
    breakdowns.append(heading);
    for (const item of items) {
      const tokens = (item.input_tokens + item.output_tokens).toLocaleString();
      adminRow(breakdowns, item.name ?? item.username, `${item.calls} calls · ${tokens} tokens · ${cost(item.estimated_cost)}`);
    }
  }
  if (usage.recent_errors.length) {
    const heading = document.createElement("h3");
    heading.textContent = "Recent errors";
    breakdowns.append(heading);
    for (const item of usage.recent_errors) {
      adminRow(breakdowns, `${item.provider} · ${item.username}`, item.error);
    }
  }
}

function renderAccounts(users, currentUser) {
  const list = document.querySelector("#admin-users");
  list.replaceChildren();
  for (const user of users) {
    const action = user.id === currentUser.id ? undefined : {
      label: user.disabled ? "Enable" : "Disable",
      run: async () => {
        await api(`/admin/users/${user.id}`, {
          method: "PATCH",
          body: JSON.stringify({ disabled: !user.disabled }),
        });
        await loadAccounts();
      },
    };
    adminRow(list, user.username, `${user.is_admin ? "Admin" : "Member"} · ${user.disabled ? "Disabled" : "Active"}`, action ? [action] : []);
  }
}

function renderSharedPersonas(personas) {
  const list = document.querySelector("#admin-personas");
  list.replaceChildren();
  if (!personas.length) {
    list.textContent = "No shared personas";
    return;
  }
  for (const persona of personas) {
    const detail = [persona.era_place, persona.owner].filter(Boolean).join(" · ");
    adminRow(list, persona.name, detail, [{
      label: "Remove",
      run: () => showDialog({
        title: `Remove ${persona.name}?`,
        message: "This removes the persona from the marketplace and clears it from conversations that use it.",
        action: "Remove persona",
        danger: true,
        onSubmit: async () => {
          await api(`/admin/personas/${persona.id}`, { method: "DELETE" });
          await loadSharedPersonas();
        },
      }),
    }]);
  }
}

async function loadAdmin() {
  const [providers, usage, imageProvider] = await Promise.all([
    api("/admin/providers"),
    api("/admin/usage"),
    imageProviderForm ? api("/admin/image-provider", { cache: "no-store" }) : null,
    loadAccounts(),
  ]);
  renderProviders(providers.providers);
  renderUsage(usage);
  if (imageProvider) renderImageProvider(imageProvider);
}

async function loadAccounts() {
  const currentUser = await adminSession;
  const { users } = await api("/admin/users", { cache: "no-store" });
  renderAccounts(users, currentUser);
}

let sharedPersonasRequest;
let sharedPersonasSnapshot;

async function loadSharedPersonas() {
  const request = api("/admin/personas", { cache: "no-store" });
  sharedPersonasRequest = request;
  try {
    const { personas } = await request;
    if (sharedPersonasRequest !== request) return;
    const snapshot = JSON.stringify(personas);
    if (snapshot !== sharedPersonasSnapshot) {
      renderSharedPersonas(personas);
      sharedPersonasSnapshot = snapshot;
    }
  } finally {
    if (sharedPersonasRequest === request) sharedPersonasRequest = undefined;
  }
}

function refreshAdmin() {
  loadAdmin().catch(reportAdminError);
  loadSharedPersonas().catch(reportAdminError);
}

function pollSharedPersonas() {
  if (document.hidden || sharedPersonasRequest) return;
  loadSharedPersonas().catch((error) => {
    if (error.status === 401 || error.status === 403) reportAdminError(error);
  });
}

document.querySelector("#refresh-admin").addEventListener("click", refreshAdmin);
document.addEventListener("visibilitychange", pollSharedPersonas);
window.setInterval(pollSharedPersonas, 5000);

document.querySelector("#create-admin").addEventListener("click", () => {
  const fields = document.createElement("div");
  fields.className = "dialog-fields";
  fields.innerHTML = `
    <label>Username <input name="username" autocomplete="off" minlength="3" maxlength="32" required autofocus /></label>
    <label>Password <input type="password" name="password" autocomplete="new-password" minlength="10" maxlength="128" required /></label>
    <label>Confirm password <input type="password" name="confirmation" autocomplete="new-password" maxlength="128" required /></label>
  `;
  showDialog({
    title: "Create admin account",
    content: fields,
    action: "Create account",
    onSubmit: async ({ username, password, confirmation }) => {
      if (password !== confirmation) throw new Error("The passwords do not match.");
      const { user } = await api("/admin/users", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      showToast(`Admin account created for ${user.username}.`);
      loadAccounts().catch(reportAdminError);
    },
  });
});

const providerForm = document.querySelector("#provider-form");
providerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = providerForm.querySelector("[type=submit]");
  const payload = Object.fromEntries(new FormData(providerForm));
  payload.input_cost_million = Number(payload.input_cost_million);
  payload.output_cost_million = Number(payload.output_cost_million);
  button.disabled = true;
  try {
    await api("/admin/providers", { method: "POST", body: JSON.stringify(payload) });
    providerForm.reset();
    await loadAdmin();
    showToast("Provider saved.");
  } catch (error) {
    reportAdminError(error);
  } finally {
    button.disabled = false;
  }
});

const imageProviderForm = document.querySelector("#codex-drawing-form");
const removeImageProvider = document.querySelector("#remove-image-provider");

function renderImageProvider({ configured }) {
  document.querySelector("#image-provider-status").textContent = configured
    ? "Avatar drawing is enabled through Codex." : "Uses the ChatGPT sign-in in Codex on the Parlour host.";
  imageProviderForm.querySelector("[type=submit]").hidden = configured;
  removeImageProvider.hidden = !configured;
}

async function updateImageProvider(action) {
  const save = imageProviderForm.querySelector("[type=submit]");
  save.disabled = removeImageProvider.disabled = true;
  try {
    await api("/admin/image-provider", action);
    imageProviderForm.reset();
    renderImageProvider(await api("/admin/image-provider", { cache: "no-store" }));
  } catch (error) {
    reportAdminError(error);
  } finally {
    save.disabled = removeImageProvider.disabled = false;
  }
}

imageProviderForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  updateImageProvider({ method: "PUT" });
});
removeImageProvider?.addEventListener("click", () => updateImageProvider({ method: "DELETE" }));

document.querySelector("#admin-sign-out").addEventListener("click", async () => {
  try {
    await api("/logout", { method: "POST" });
    window.location.replace("/admin/sign-in");
  } catch (error) {
    reportAdminError(error);
  }
});

const adminSession = api("/session").then(({ user }) => {
  if (!user?.is_admin) throw Object.assign(new Error("Admin sign-in required."), { status: 403 });
  loadPreferences(user.id);
  document.querySelector(".admin-page").dataset.ready = "";
  return user;
});
refreshAdmin();
