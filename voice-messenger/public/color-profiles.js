const { load: loadColorProfiles, apply: applyColorProfile, reset: resetColorProfile } = (() => {
  const root = document.documentElement;
  const mount = document.querySelector("#color-profile-settings");
  const defaultProfile = { id: "parlour", name: "Parlour (default)", accent: "#7659a6", light: "#fffdfa", dark: "#211b28" };
  const builtIns = [
    defaultProfile,
    { id: "atlantic", name: "Atlantic", accent: "#147cb2", light: "#f2f8fd", dark: "#142735" },
    { id: "fern", name: "Fern", accent: "#39845e", light: "#f3f8ee", dark: "#202c23" },
    { id: "ember", name: "Ember", accent: "#b35c33", light: "#fdf4ec", dark: "#31231f" },
    { id: "graphite", name: "Graphite", accent: "#697681", light: "#f3f4f5", dark: "#232529" },
  ];
  const colorFields = [
    ["accent", "Accent"],
    ["light", "Light background"],
    ["dark", "Dark background"],
  ];
  let storageKey;
  let selectedId = defaultProfile.id;
  let customProfiles = [];
  let picker;
  let editButton;
  let deleteButton;

  function normalizeColor(value) {
    if (typeof value !== "string") return "";
    const hex = value.trim().toLowerCase().replace(/^#/, "");
    if (/^[\da-f]{6}$/.test(hex)) return "#" + hex;
    if (/^[\da-f]{3}$/.test(hex)) return "#" + [...hex].map((digit) => digit.repeat(2)).join("");
    return "";
  }

  function channels(color) {
    return color.slice(1).match(/../g).map((value) => parseInt(value, 16));
  }

  function mix(color, tint, amount) {
    const tintChannels = channels(tint);
    return "#" + channels(color).map((value, index) => {
      return Math.round(value + (tintChannels[index] - value) * amount).toString(16).padStart(2, "0");
    }).join("");
  }

  function luminance(color) {
    const [red, green, blue] = channels(color).map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  function contrast(first, second) {
    const a = luminance(first) + 0.05;
    const b = luminance(second) + 0.05;
    return Math.max(a, b) / Math.min(a, b);
  }

  function ensureContrast(color, backgrounds, fallback, minimum = 4.5) {
    for (let step = 0; step < 20; step++) {
      const candidate = mix(color, fallback, step / 20);
      if (backgrounds.every((background) => contrast(candidate, background) >= minimum)) return candidate;
    }
    return fallback;
  }

  function usableBackground(color, mode) {
    return color && contrast(color, mode === "dark" ? "#ffffff" : "#000000") >= 9;
  }

  function palette(profile, mode) {
    const dark = mode === "dark";
    const paper = profile[mode];
    const hue = profile.accent;
    const ink = dark ? "#ffffff" : "#000000";
    const soft = mix(paper, ink, 0.04);
    const panel = mix(paper, hue, 0.08);
    const raised = mix(paper, hue, 0.13);
    const bubble = ensureContrast(mix(paper, hue, 0.23), [ink], paper, 6);
    const accentContainer = ensureContrast(mix(paper, hue, 0.31), [ink], paper, 6);
    const surfaces = [paper, soft, panel, raised, bubble, accentContainer];
    const primary = ensureContrast(hue, surfaces, ink);
    const muted = ensureContrast(mix(ink, paper, 0.36), surfaces, ink);
    const onPrimary = contrast(primary, "#ffffff") >= contrast(primary, "#000000") ? "#ffffff" : "#000000";
    return {
      "--ink": ink,
      "--muted": muted,
      "--line": mix(paper, ink, 0.22),
      "--paper": paper,
      "--canvas": mix(paper, "#000000", 0.07),
      "--lavender": bubble,
      "--violet": primary,
      "--rose": ensureContrast(dark ? "#ffadb4" : "#a02d36", surfaces, ink),
      "--surface-panel": panel,
      "--surface-raised": raised,
      "--surface-soft": soft,
      "--accent-container": accentContainer,
      "--accent-ink": primary,
      "--on-primary": onPrimary,
    };
  }

  function setPalette(element, colors) {
    for (const [token, value] of Object.entries(colors)) element.style.setProperty(token, value);
  }

  function themeMode() {
    return root.dataset.theme === "dark" ? "dark" : "light";
  }

  function selectedProfile() {
    return [...builtIns, ...customProfiles].find(({ id }) => id === selectedId) ?? defaultProfile;
  }

  function apply() {
    const profile = selectedProfile();
    if (profile.id === defaultProfile.id && !root.dataset.colorProfile) return;
    const colors = palette(profile, themeMode());
    if (profile.id === defaultProfile.id) {
      for (const token of Object.keys(colors)) root.style.removeProperty(token);
      delete root.dataset.colorProfile;
      return;
    }
    setPalette(root, colors);
    root.dataset.colorProfile = profile.id;
  }

  function isStoredProfile(profile) {
    return profile && /^custom-\d+-\d+$/.test(profile.id) &&
      typeof profile.name === "string" && profile.name.trim() && profile.name.length <= 40 &&
      profile.accent && normalizeColor(profile.accent) === profile.accent &&
      ["light", "dark"].every((mode) => normalizeColor(profile[mode]) === profile[mode] && usableBackground(profile[mode], mode));
  }

  function readSavedProfiles(value) {
    customProfiles = [];
    selectedId = defaultProfile.id;
    try {
      const saved = JSON.parse(value);
      if (Array.isArray(saved?.custom)) customProfiles = saved.custom.filter(isStoredProfile);
      if ([...builtIns, ...customProfiles].some(({ id }) => id === saved?.selected)) selectedId = saved.selected;
    } catch {
      // A profile list from browser storage may have been cleared or damaged.
    }
  }

  function load(userId) {
    storageKey = "parlour-color-profiles:" + userId;
    let saved = null;
    try { saved = localStorage.getItem(storageKey); }
    catch { /* Profiles still work for this session if storage is unavailable. */ }
    readSavedProfiles(saved);
    renderOptions();
  }

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify({ selected: selectedId, custom: customProfiles })); }
    catch { showToast("Colour profiles apply for this session."); }
    renderOptions();
    apply();
  }

  function reset() {
    selectedId = defaultProfile.id;
    save();
  }

  function renderOptions() {
    if (!picker) return;
    picker.replaceChildren();
    for (const [label, profiles] of [["Built-in", builtIns], ["Custom", customProfiles]]) {
      if (!profiles.length) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const profile of profiles) group.append(new Option(profile.name, profile.id));
      picker.append(group);
    }
    picker.value = selectedId;
    const canEdit = customProfiles.some(({ id }) => id === selectedId);
    editButton.hidden = !canEdit;
    deleteButton.hidden = !canEdit;
  }

  function makePreview() {
    const preview = document.createElement("div");
    preview.className = "color-profile-preview";
    preview.setAttribute("role", "img");
    preview.setAttribute("aria-label", "Colour preview with a sidebar and chat bubbles");
    preview.innerHTML = `
      <div class="color-profile-preview-rail" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="color-profile-preview-chat" aria-hidden="true">
        <div class="color-profile-preview-messages"><span>Incoming</span><span>Outgoing</span></div>
        <div class="color-profile-preview-compose"><span></span><span></span></div>
      </div>`;
    return preview;
  }

  function editProfile(profile) {
    const seed = profile ?? selectedProfile();
    const content = document.createElement("div");
    content.className = "color-profile-editor";
    content.innerHTML = `
      <label>Profile name<input name="profileName" type="text" maxlength="40" autocomplete="off"></label>
      <div class="color-profile-fields"></div>
      <label class="settings-row">Preview mode<select><option value="light">Light</option><option value="dark">Dark</option></select></label>`;
    const name = content.querySelector("input");
    const fields = content.querySelector(".color-profile-fields");
    const mode = content.querySelector("select");
    const preview = makePreview();
    const colors = { accent: seed.accent, light: seed.light, dark: seed.dark };
    const updatePreview = () => setPalette(preview, palette(colors, mode.value));
    name.value = profile?.name ?? "";
    name.autofocus = true;
    mode.value = themeMode();

    for (const [field, title] of colorFields) {
      const label = document.createElement("label");
      label.textContent = title;
      const controls = document.createElement("span");
      const swatch = document.createElement("input");
      swatch.type = "color";
      swatch.value = colors[field];
      swatch.setAttribute("aria-label", "Pick " + title.toLowerCase());
      const hex = document.createElement("input");
      hex.type = "text";
      hex.name = field;
      hex.value = colors[field];
      hex.maxLength = 7;
      hex.spellcheck = false;
      hex.autocomplete = "off";

      const change = (value) => {
        colors[field] = value;
        if (field !== "accent") mode.value = field;
        updatePreview();
      };
      swatch.addEventListener("input", () => {
        hex.value = swatch.value;
        change(swatch.value);
      });
      hex.addEventListener("input", () => {
        const value = normalizeColor(hex.value);
        if (!value) return;
        swatch.value = value;
        change(value);
      });
      hex.id = "color-profile-" + field;
      label.htmlFor = hex.id;
      controls.append(swatch, hex);
      fields.append(label, controls);
    }

    mode.addEventListener("change", updatePreview);
    content.append(preview);
    updatePreview();
    showDialog({
      title: profile ? "Edit colour profile" : "New colour profile",
      content,
      action: "Save profile",
      onSubmit(data) {
        const profileName = data.profileName.trim();
        if (!profileName) throw new Error("Enter a profile name.");
        if ([...builtIns, ...customProfiles].some(({ name, id }) => id !== profile?.id && name.toLowerCase() === profileName.toLowerCase())) {
          throw new Error("Choose a different profile name.");
        }
        const accent = normalizeColor(data.accent);
        const light = normalizeColor(data.light);
        const dark = normalizeColor(data.dark);
        if (!accent || !light || !dark) throw new Error("Enter each colour as a hex value such as #7659a6.");
        if (!usableBackground(light, "light")) throw new Error("Choose a paler light background for readable text.");
        if (!usableBackground(dark, "dark")) throw new Error("Choose a deeper dark background for readable text.");
        if (profile && !customProfiles.some(({ id }) => id === profile.id)) throw new Error("This profile has been deleted.");
        const id = profile?.id ?? "custom-" + crypto.getRandomValues(new Uint32Array(2)).join("-");
        const savedProfile = { id, name: profileName, accent, light, dark };
        customProfiles = profile
          ? customProfiles.map((existing) => existing.id === id ? savedProfile : existing)
          : [...customProfiles, savedProfile];
        selectedId = id;
        save();
      },
    });
  }

  function deleteProfile() {
    const { id, name } = selectedProfile();
    const dialog = showDialog({
      title: "Delete colour profile?",
      message: name,
      action: "Delete profile",
      danger: true,
      onSubmit() {
        customProfiles = customProfiles.filter((profile) => profile.id !== id);
        if (selectedId === id) selectedId = defaultProfile.id;
        save();
      },
    });
    dialog.addEventListener("close", () => {
      if (deleteButton.hidden) picker.focus();
    }, { once: true });
  }

  if (mount) {
    mount.innerHTML = `
      <label class="settings-row">Colour profile<select aria-label="Colour profile"></select></label>
      <div class="color-profile-actions">
        <button class="outline-button" type="button" data-new-profile>New profile</button>
        <button class="outline-button" type="button" data-edit-profile hidden>Edit profile</button>
        <button class="text-button" type="button" data-delete-profile hidden>Delete profile</button>
      </div>`;
    picker = mount.querySelector("select");
    editButton = mount.querySelector("[data-edit-profile]");
    deleteButton = mount.querySelector("[data-delete-profile]");
    picker.closest("label").after(makePreview());
    picker.addEventListener("change", () => {
      selectedId = picker.value;
      save();
    });
    mount.querySelector("[data-new-profile]").addEventListener("click", () => editProfile());
    editButton.addEventListener("click", () => editProfile(selectedProfile()));
    deleteButton.addEventListener("click", deleteProfile);
  }

  window.addEventListener("storage", (event) => {
    if (!storageKey || event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null)) return;
    readSavedProfiles(event.newValue);
    renderOptions();
    apply();
  });

  return { load, apply, reset };
})();
