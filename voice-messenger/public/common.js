async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error ?? `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return body;
}

let toastTimer;

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3600);
}

function icon(name) {
  const element = document.createElement("span");
  element.className = "symbol";
  element.setAttribute("aria-hidden", "true");
  element.textContent = name;
  return element;
}

function showDialog({ title, message, content, action, danger = false, onSubmit }) {
  const previousFocus = document.activeElement;
  const dialog = document.createElement("dialog");
  dialog.className = "parlour-dialog";
  dialog.setAttribute("aria-label", title);
  const form = document.createElement("form");
  form.method = "dialog";
  const heading = document.createElement("h2");
  heading.textContent = title;
  form.append(heading);
  if (message) {
    const text = document.createElement("p");
    text.className = "dialog-message";
    text.textContent = message;
    form.append(text);
  }
  if (content) form.append(content);
  const status = document.createElement("p");
  status.className = "dialog-error";
  status.setAttribute("role", "alert");
  form.append(status);
  const actions = document.createElement("div");
  actions.className = "dialog-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = action ? "outline-button" : "send-button";
  cancel.textContent = action ? "Cancel" : "Close";
  cancel.addEventListener("click", () => dialog.close());
  actions.append(cancel);
  if (action) {
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = danger ? "send-button danger-button" : "send-button";
    submit.textContent = action;
    actions.append(submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      cancel.disabled = true;
      status.textContent = "";
      try {
        await onSubmit(Object.fromEntries(new FormData(form)));
        dialog.close();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
        cancel.disabled = false;
      }
    });
    dialog.addEventListener("cancel", (event) => {
      if (submit.disabled) event.preventDefault();
    });
  }
  form.append(actions);
  dialog.append(form);
  dialog.addEventListener("close", async () => {
    dialog.inert = true;
    if (previousFocus?.isConnected) previousFocus.focus();
    // Keep the element in the top layer until its closing transition settles.
    await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
    dialog.remove();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
