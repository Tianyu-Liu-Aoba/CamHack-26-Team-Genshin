const shortcuts = {
  newChat: { label: "New conversation", key: "N" },
  chats: { label: "Open chat list", key: "C" },
  voice: { label: "Choose voice", key: "V" },
  settings: { label: "Open settings", key: "S" },
};
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let preferences = defaultPreferences();
let preferenceStorageKey;

function defaultPreferences() {
  return {
    theme: "system",
    textSize: "default",
    reduceMotion: false,
    send: "enter",
    keys: Object.fromEntries(Object.entries(shortcuts).map(([id, binding]) => [id, binding.key])),
  };
}

function loadPreferences(userId) {
  preferenceStorageKey = "parlour-preferences:" + userId;
  preferences = defaultPreferences();
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceStorageKey));
    if (saved) {
      const keys = { ...preferences.keys, ...saved.keys };
      preferences = { ...preferences, ...saved, keys };
    }
  } catch {
    // This session can still change its settings without browser storage.
  }
  applyPreferences();
  renderSettings();
}

function applyPreferences() {
  const root = document.documentElement;
  root.dataset.theme = preferences.theme === "system"
    ? (systemTheme.matches ? "dark" : "light")
    : preferences.theme;
  root.dataset.textSize = preferences.textSize;
  root.classList.toggle("reduce-motion", preferences.reduceMotion);
}

function savePreferences() {
  try { localStorage.setItem(preferenceStorageKey, JSON.stringify(preferences)); }
  catch { showToast("Settings apply for this session."); }
  applyPreferences();
}

function renderSettings() {
  document.querySelector("#theme-setting").value = preferences.theme;
  document.querySelector("#text-size-setting").value = preferences.textSize;
  document.querySelector("#motion-setting").checked = preferences.reduceMotion;
  document.querySelector("#send-setting").value = preferences.send;
  const list = document.querySelector("#keybind-settings");
  list.replaceChildren();
  for (const [id, { label }] of Object.entries(shortcuts)) {
    const row = document.createElement("div");
    row.className = "settings-row";
    const title = document.createElement("span");
    title.textContent = label;
    const controls = document.createElement("div");
    controls.className = "settings-actions";
    const record = document.createElement("button");
    const clear = document.createElement("button");
    for (const button of [record, clear]) button.type = "button";
    record.className = "shortcut-button";
    clear.className = "text-button";
    clear.textContent = "Clear";
    clear.setAttribute("aria-label", "Clear shortcut for " + label);
    let recording = false;
    const refresh = () => {
      const key = preferences.keys[id];
      record.textContent = recording ? "Press Alt + Shift + letter" : key ? "Alt + Shift + " + key : "Set shortcut";
      record.setAttribute("aria-label", label + ": " + record.textContent);
      clear.hidden = !key;
    };
    record.addEventListener("click", () => {
      recording = true;
      refresh();
    });
    record.addEventListener("blur", () => {
      recording = false;
      refresh();
    });
    record.addEventListener("keydown", (event) => {
      if (!recording) return;
      if (event.key === "Tab") return;
      event.preventDefault();
      if (event.key === "Escape") {
        recording = false;
        refresh();
        return;
      }
      const key = shortcutKey(event);
      if (!key) return;
      const conflict = Object.keys(shortcuts).find((other) => other !== id && preferences.keys[other] === key);
      if (conflict) {
        showToast("This shortcut is assigned to " + shortcuts[conflict].label + ".");
        return;
      }
      preferences.keys[id] = key;
      recording = false;
      savePreferences();
      refresh();
    });
    clear.addEventListener("click", () => {
      preferences.keys[id] = "";
      savePreferences();
      refresh();
      record.focus();
    });
    refresh();
    controls.append(record, clear);
    row.append(title, controls);
    list.append(row);
  }
}

function shortcutKey(event) {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || !/^Key[A-Z]$/.test(event.code)) return "";
  return event.code.slice(3);
}

function matchesSendShortcut(event) {
  if (event.key !== "Enter" || event.isComposing || event.repeat || event.shiftKey || event.altKey) return false;
  if (preferences.send === "enter") return !event.ctrlKey && !event.metaKey;
  return preferences.send === "modified" && (event.ctrlKey || event.metaKey);
}

for (const [selector, name] of [
  ["#theme-setting", "theme"], ["#text-size-setting", "textSize"],
  ["#motion-setting", "reduceMotion"], ["#send-setting", "send"],
]) {
  document.querySelector(selector).addEventListener("change", (event) => {
    preferences[name] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    savePreferences();
  });
}
document.querySelector("#reset-preferences").addEventListener("click", () => {
  preferences = defaultPreferences();
  savePreferences();
  renderSettings();
});
systemTheme.addEventListener("change", applyPreferences);
