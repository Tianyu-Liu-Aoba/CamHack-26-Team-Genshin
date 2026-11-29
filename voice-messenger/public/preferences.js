const shortcuts = {
  newChat: { label: "New conversation", key: "N" },
  chats: { label: "Open chat list", key: "C" },
  voice: { label: "Choose voice", key: "V" },
  settings: { label: "Open settings", key: "S" },
};
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const settingsPage = document.querySelector("#settings-page");
let preferences = defaultPreferences();
let preferenceStorageKey;

function defaultPreferences() {
  return {
    theme: "system",
    textSize: "default",
    reduceMotion: false,
    soundEffects: true,
    soundVolume: 100,
    send: "enter",
    chatBackgrounds: {},
    chatOrganization: {},
    keys: Object.fromEntries(Object.entries(shortcuts).map(([id, binding]) => [id, binding.key])),
  };
}

function setCutsceneSoundPreference(enabled) {
  const soundEffects = Boolean(enabled);
  if (soundEffects && !setCutsceneSoundEnabled(true, true)) {
    preferences.soundEffects = false;
    renderSettings();
    return;
  }
  preferences.soundEffects = soundEffects;
  savePreferences();
  renderSettings();
}

function readPreferences(value) {
  preferences = defaultPreferences();
  try {
    const saved = JSON.parse(value);
    if (saved) {
      const keys = { ...preferences.keys, ...saved.keys };
      preferences = { ...preferences, ...saved, keys };
      if (typeof saved.soundEffects !== "boolean") preferences.soundEffects = true;
      preferences.soundVolume = Number.isFinite(saved.soundVolume)
        ? Math.min(150, Math.max(0, Math.round(saved.soundVolume)))
        : 100;
    }
  } catch {
    // Use defaults if the saved preferences are invalid.
  }
}

function loadPreferences(userId) {
  preferenceStorageKey = "parlour-preferences:" + userId;
  let saved = null;
  try { saved = localStorage.getItem(preferenceStorageKey); }
  catch { /* Settings still work for this session without browser storage. */ }
  readPreferences(saved);
  loadColorProfiles(userId);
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
  setCutsceneSoundEnabled(preferences.soundEffects);
  setCutsceneSoundVolume(preferences.soundVolume);
  applyColorProfile();
}

function savePreferences() {
  try { localStorage.setItem(preferenceStorageKey, JSON.stringify(preferences)); }
  catch { showToast("Settings apply for this session."); }
  applyPreferences();
}

function renderSettings() {
  if (!settingsPage) return;
  document.querySelector("#theme-setting").value = preferences.theme;
  document.querySelector("#text-size-setting").value = preferences.textSize;
  document.querySelector("#motion-setting").checked = preferences.reduceMotion;
  document.querySelector("#sound-effects-setting").checked = preferences.soundEffects;
  document.querySelector("#sound-volume-setting").value = preferences.soundVolume;
  document.querySelector("#sound-volume-value").value = preferences.soundVolume + "%";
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
  settingsPage?.querySelector(selector).addEventListener("change", (event) => {
    preferences[name] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    savePreferences();
  });
}
settingsPage?.querySelector("#sound-effects-setting").addEventListener("change", (event) => {
  setCutsceneSoundPreference(event.target.checked);
});
settingsPage?.querySelector("#sound-volume-setting").addEventListener("input", (event) => {
  preferences.soundVolume = Number(event.target.value);
  document.querySelector("#sound-volume-value").value = preferences.soundVolume + "%";
  savePreferences();
});
settingsPage?.querySelector("#reset-preferences").addEventListener("click", () => {
  preferences = defaultPreferences();
  resetColorProfile();
  if (preferences.soundEffects) setCutsceneSoundEnabled(true, true);
  savePreferences();
  renderSettings();
});
systemTheme.addEventListener("change", applyPreferences);
window.addEventListener("storage", (event) => {
  if (!preferenceStorageKey || event.storageArea !== localStorage ||
      (event.key !== preferenceStorageKey && event.key !== null)) return;
  readPreferences(event.newValue);
  applyPreferences();
  renderSettings();
});
