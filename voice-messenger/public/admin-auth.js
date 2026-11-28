const authForm = document.querySelector("#admin-auth-form");
const settingUp = authForm.dataset.mode === "setup";
const submit = authForm.querySelector("button");
const authError = document.querySelector("#auth-error");

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  submit.disabled = true;
  authError.textContent = "";
  try {
    await api(settingUp ? "/setup" : "/admin/login", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(authForm))),
    });
    window.location.replace("/admin");
  } catch (error) {
    if (settingUp && error.status === 409) {
      window.location.replace("/admin/sign-in");
    } else {
      authError.textContent = error.message;
    }
  } finally {
    submit.disabled = false;
  }
});
