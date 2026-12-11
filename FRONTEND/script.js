const authView = document.getElementById("authView");
const authArtWind = document.getElementById("authArtWind");
const reducedMotionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const appView = document.getElementById("appView");
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.getElementById("authSubtitle");
const authSubmit = document.getElementById("authSubmit");
const authMessage = document.getElementById("authMessage");
const authLoadingOverlay = document.getElementById("authLoadingOverlay");
const authLoadingTitle = document.getElementById("authLoadingTitle");
const authLoadingDescription = document.getElementById("authLoadingDescription");
const recaptchaContainer = document.getElementById("recaptcha");
const recaptchaError = document.getElementById("recaptchaError");
const registryPage = document.getElementById("registryPage");
const profilePage = document.getElementById("profilePage");
const residentsNavButton = document.getElementById("residentsNavButton");
const profileNavButton = document.getElementById("profileNavButton");
const otpCodeInput = document.getElementById("otpCode");
const otpDigits = [...document.querySelectorAll(".otp-digit")];
const registrationSuccessDialog = document.getElementById("registrationSuccessDialog");
const closeRegistrationSuccess = document.getElementById("closeRegistrationSuccess");
const continueToSignIn = document.getElementById("continueToSignIn");
const confirmPasswordWrap = document.getElementById("confirmPasswordWrap");
const confirmPassword = document.getElementById("confirmPassword");
const loginTab = document.getElementById("loginTab");
const registerTab = document.getElementById("registerTab");
const registerFields = document.getElementById("registerFields");
const credentialFields = document.getElementById("credentialFields");
const registerSecurityFields = document.getElementById("registerSecurityFields");
const registrationControls = document.getElementById("registrationControls");
const registrationPrevious = document.getElementById("registrationPrevious");
const registrationNext = document.getElementById("registrationNext");
const registrationStepSections = [...document.querySelectorAll(".registration-step")];
const registrationStepHeadingIds = [
  "registrationPersonalTitle",
  "registrationAddressTitle",
  "registrationSecurityTitle",
];
const registrationStepNames = ["Personal details", "Residential address", "Account and security"];
const registrationStepCount = document.getElementById("registrationStepCount");
const registrationStepName = document.getElementById("registrationStepName");
const registrationProgressTrack = document.getElementById("registrationProgressTrack");
const registrationProgressFill = document.getElementById("registrationProgressFill");
const recaptchaWrap = document.getElementById("recaptchaWrap");
const residentDialog = document.getElementById("residentDialog");
const residentForm = document.getElementById("residentForm");
const residentStepSections = [...document.querySelectorAll(".resident-form-step")];
const residentStepCount = document.getElementById("residentStepCount");
const residentStepName = document.getElementById("residentStepName");
const residentProgressTrack = document.getElementById("residentProgressTrack");
const residentProgressFill = document.getElementById("residentProgressFill");
const residentPrevious = document.getElementById("residentPrevious");
const residentNext = document.getElementById("residentNext");
const residentRows = document.getElementById("residentRows");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const confirmationDialog = document.getElementById("confirmationDialog");
const confirmationCard = confirmationDialog.querySelector(".confirmation-card");
const confirmationTitle = document.getElementById("confirmationTitle");
const confirmationMessage = document.getElementById("confirmationMessage");
const confirmationCancel = document.getElementById("confirmationCancel");
const confirmationAccept = document.getElementById("confirmationAccept");
const emergencyContactFields = ["emergencyName", "emergencyRelationship", "emergencyPhone"]
  .map((id) => document.getElementById(id));
const emergencyDetailFields = [
  ...emergencyContactFields,
  document.getElementById("emergencyEmail"),
  document.getElementById("emergencyAddress"),
];
const registrationAddressFields = [
  { id: "purokStreet", key: "purok_street", label: "Purok / Street", rule: "purok-street" },
  { id: "registrationBarangay", key: "barangay", label: "Barangay", rule: "title-case" },
  { id: "cityMunicipality", key: "city_municipality", label: "Municipality / City", rule: "title-case" },
  { id: "province", key: "province", label: "Province", rule: "title-case" },
  { id: "country", key: "country", label: "Country", rule: "title-case" },
  { id: "zipCode", key: "zip_code", label: "ZIP Code", rule: "zip-code" },
];
let isRegisterMode = false;
let residents = [];
let toastTimer;
let pendingOtpPurpose = "register";
let pendingOtpEmail = "";
let pendingResetToken = "";
let failedLoginCount = 0;
let currentRegistrationStep = 1;
let idleTimer;
let idleActivityHandler;
let authWindTimer = null;
let confirmationResolver = null;
let confirmationReturnFocus = null;
const idleActivityEvents = ["click", "keydown", "mousemove", "touchstart", "wheel"];
const lockoutCountdownTimers = new Map();

function stopAuthWind() {
  if (authWindTimer !== null) {
    window.clearTimeout(authWindTimer);
    authWindTimer = null;
  }
  if (authArtWind) authArtWind.classList.remove("is-blowing");
}

function scheduleAuthWind() {
  if (
    !authArtWind
    || authView.classList.contains("hidden")
    || reducedMotionPreference.matches
  ) return;

  const wait = 800 + Math.random() * 3200;
  authWindTimer = window.setTimeout(() => {
    authWindTimer = null;
    if (authView.classList.contains("hidden") || reducedMotionPreference.matches) return;

    const startX = Math.round(80 + Math.random() * 420);
    const startY = Math.round(42 + Math.random() * 98);
    const length = Math.round(34 + Math.random() * 48);
    const lowerOffset = Math.round(7 + Math.random() * 7);
    const curve = `c${Math.round(length * 0.3)} -4 ${Math.round(length * 0.7)} -4 ${length} 0`;
    const duration = Math.round(1800 + Math.random() * 1600);

    authArtWind.setAttribute(
      "d",
      `M${startX} ${startY}${curve} M${startX + 12} ${startY + lowerOffset}${curve}`,
    );
    authArtWind.style.setProperty("--wind-duration", `${duration}ms`);
    authArtWind.classList.remove("is-blowing");
    authArtWind.getBoundingClientRect();
    authArtWind.classList.add("is-blowing");

    authWindTimer = window.setTimeout(() => {
      authWindTimer = null;
      authArtWind.classList.remove("is-blowing");
      scheduleAuthWind();
    }, duration);
  }, wait);
}

function startAuthWind() {
  stopAuthWind();
  scheduleAuthWind();
}

reducedMotionPreference.addEventListener("change", (event) => {
  if (event.matches) {
    stopAuthWind();
  } else if (!authView.classList.contains("hidden")) {
    startAuthWind();
  }
});

function clearLockoutCountdown(messageElement) {
  const timer = lockoutCountdownTimers.get(messageElement);
  if (timer !== undefined) window.clearInterval(timer);
  lockoutCountdownTimers.delete(messageElement);
  messageElement.classList.remove("is-lockout", "is-lockout-ended");
}

function clearAuthNotice(messageElement) {
  clearLockoutCountdown(messageElement);
  messageElement.textContent = "";
  messageElement.classList.remove("success");
}

function showAuthError(messageElement, message) {
  clearLockoutCountdown(messageElement);
  messageElement.classList.remove("success");
  const match = /^Too many attempts\. Try again in (\d+) seconds\.?$/.exec(message);
  if (!match) {
    messageElement.textContent = message;
    return;
  }

  const deadline = Date.now() + Number(match[1]) * 1000;
  messageElement.classList.add("is-lockout");
  const updateCountdown = () => {
    const remaining = Math.ceil((deadline - Date.now()) / 1000);
    if (remaining <= 0) {
      clearLockoutCountdown(messageElement);
      messageElement.classList.add("is-lockout-ended");
      messageElement.textContent = "The sign-in pause is over. You can try again now.";
      return;
    }
    messageElement.textContent =
      `Too many attempts. Try again in ${remaining} second${remaining === 1 ? "" : "s"}.`;
  };
  updateCountdown();
  if (Date.now() < deadline) {
    lockoutCountdownTimers.set(messageElement, window.setInterval(updateCountdown, 1000));
  }
}

function setPasswordVisibility(button, visible) {
  const input = document.getElementById(button.dataset.passwordToggle);
  input.type = visible ? "text" : "password";
  button.setAttribute("aria-label", visible ? "Hide password" : "Show password");
  button.setAttribute("title", visible ? "Hide password" : "Show password");
  button.setAttribute("aria-pressed", String(visible));
}

function resetPasswordToggles(container) {
  container.querySelectorAll("[data-password-toggle]").forEach((button) => {
    setPasswordVisibility(button, false);
  });
}

function renderAuthSubmit(register, loading = false) {
  authSubmit.disabled = loading;
  loginTab.disabled = loading;
  registerTab.disabled = loading;
  authView.inert = loading;
  authLoadingTitle.textContent = register ? "Creating your account..." : "Logging you in...";
  authLoadingDescription.textContent = register
    ? "Please wait while we set up your Barangay Records account."
    : "Please wait while we securely verify your account.";
  authLoadingOverlay.classList.toggle("hidden", !loading);
  authSubmit.classList.toggle("is-loading", loading);
  authSubmit.setAttribute("aria-busy", String(loading));
  let label;
  if (loading) label = register ? "Creating account..." : "Signing in...";
  else label = register ? "Create account" : "Sign in";
  const indicator = loading
    ? '<span class="auth-submit-spinner" aria-hidden="true"></span>'
    : '<span class="auth-submit-arrow" aria-hidden="true">→</span>';
  authSubmit.innerHTML = `<span class="auth-submit-label">${label}</span>${indicator}`;
}

function passwordRuleStatus(password) {
  return {
    length: password.length >= 8 && password.length <= 128,
    capital: /^\p{Lu}/u.test(password),
    number: /\p{N}/u.test(password),
    special: /[^\p{L}\p{N}\s]/u.test(password),
  };
}

function passwordPolicyMessage(password) {
  const rules = passwordRuleStatus(password);
  if (password.length > 128) return "Keep your password to 128 characters or fewer.";
  if (!rules.length) return "Use at least 8 characters for your password.";
  if (!rules.capital) return "Start your password with a capital letter.";
  if (!rules.number) return "Add at least one number to your password.";
  if (!rules.special) return "Add at least one special character, such as ! or #.";
  return "";
}

function updatePasswordStrength(inputId = "password", strengthId = "passwordStrength") {
  const password = document.getElementById(inputId).value;
  const indicator = document.getElementById(strengthId);
  const rules = passwordRuleStatus(password);
  const metCount = Object.values(rules).filter(Boolean).length;
  const strong = metCount === Object.keys(rules).length;
  const label = document.getElementById(`${strengthId}Label`);
  const meter = document.getElementById(`${strengthId}Meter`);
  indicator.classList.toggle("is-strong", strong);
  indicator.classList.toggle("is-weak", !strong);
  label.textContent = strong ? "Strong" : "Weak";
  meter.setAttribute("aria-valuenow", String(metCount));
  meter.setAttribute("aria-valuetext", strong ? "Strong" : "Weak");
  meter.querySelector("span").style.width = `${metCount * 25}%`;
  indicator.querySelectorAll("[data-password-rule]").forEach((item) => {
    item.classList.toggle("met", rules[item.dataset.passwordRule]);
  });
}

document.querySelectorAll("[data-password-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.passwordToggle);
    const show = input.type === "password";
    setPasswordVisibility(button, show);
  });
});

const authenticationQuestions = [
  { key: "birth_city", text: "In what city were you born?" },
  { key: "first_pet", text: "What was the name of your first pet?" },
  { key: "mother_maiden", text: "What is your mother's maiden name?" },
  { key: "first_school", text: "What was the name of your first school?" },
  { key: "favorite_teacher", text: "Who was your favorite teacher?" },
  { key: "childhood_friend", text: "What is the name of your closest childhood friend?" },
  { key: "first_car", text: "What was your first car or vehicle?" },
  { key: "favorite_food", text: "What is your favorite food?" },
  { key: "birth_street", text: "What street did you grow up on?" },
  { key: "first_concert", text: "What was the name of your first concert or live show?" },
];

function updateEmergencyContactRequirements() {
  const required = emergencyDetailFields.some((field) => field.value.trim());
  emergencyContactFields.forEach((field) => {
    field.required = required;
  });
}

emergencyContactFields.forEach((field) => {
  field.addEventListener("input", updateEmergencyContactRequirements);
});
emergencyDetailFields.slice(emergencyContactFields.length).forEach((field) => {
  field.addEventListener("input", updateEmergencyContactRequirements);
});
residentForm.addEventListener("reset", () => {
  emergencyContactFields.forEach((field) => {
    field.required = false;
  });
  document.querySelectorAll("#residentForm .field-error").forEach((error) => error.remove());
  document.querySelectorAll("#residentForm .has-error").forEach((host) => host.classList.remove("has-error"));
  document.querySelectorAll("#residentForm [aria-invalid], #residentForm [aria-describedby], #residentForm [data-touched]")
    .forEach((field) => {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
      delete field.dataset.touched;
    });
  document.getElementById("residentMessage").textContent = "";
  document.getElementById("residentMessage").classList.remove("resident-form-error");
  window.requestAnimationFrame(updateResidentAge);
});
updateEmergencyContactRequirements();

const residentFieldLabels = {
  fullName: "Full name",
  birthDate: "Date of birth",
  residentEmail: "Email address",
  phone: "Phone number",
  address: "Complete address",
  emergencyName: "Contact name",
  emergencyRelationship: "Relationship",
  emergencyPhone: "Contact phone",
  emergencyEmail: "Contact email",
  emergencyAddress: "Contact address",
};

function residentFieldMessage(field) {
  const value = field.value.trim();
  const label = residentFieldLabels[field.id];
  if (field.id === "fullName" || field.id === "emergencyName") {
    if (!value && field.id === "fullName") return "Enter the resident's full name.";
    if (/\p{N}/u.test(value)) return "Names cannot include numbers.";
    if (value && !/\p{L}/u.test(value)) return "Enter a name that includes letters.";
  }
  if (field.id === "birthDate" && value) {
    const parsedDate = new Date(`${value}T00:00:00`);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate > today) {
      return "Enter a valid date that is not in the future.";
    }
  }
  if (field.id === "address" && !value) return "Enter the resident's complete address.";
  if (field.id === "residentEmail" || field.id === "emergencyEmail") {
    if (value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) {
      return `Enter a valid ${label.toLowerCase()}.`;
    }
  }
  if (field.id === "phone" || field.id === "emergencyPhone") {
    if (value && !/^[0-9]{7,15}$/.test(value)) return "Use 7 to 15 digits only.";
  }
  if (value.length > field.maxLength && field.maxLength > 0) {
    return `${label || "This field"} must be ${field.maxLength} characters or fewer.`;
  }
  if (
    emergencyContactFields.includes(field)
    && emergencyDetailFields.some((contactField) => contactField.value.trim())
    && !value
  ) {
    const contactFieldName = {
      emergencyName: "name",
      emergencyRelationship: "relationship",
      emergencyPhone: "phone number",
    }[field.id];
    return `Enter the emergency contact's ${contactFieldName}.`;
  }
  return "";
}

function setResidentFieldError(field, message) {
  const host = field.closest(".form-field");
  let error = document.getElementById(`${field.id}Error`);
  if (!error) {
    error = document.createElement("span");
    error.id = `${field.id}Error`;
    error.className = "field-error";
    error.setAttribute("role", "alert");
    host.appendChild(error);
  }
  error.textContent = message;
  host.classList.add("has-error");
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", error.id);
}

function clearResidentFieldError(field) {
  document.getElementById(`${field.id}Error`)?.remove();
  field.closest(".form-field")?.classList.remove("has-error");
  field.removeAttribute("aria-invalid");
  field.removeAttribute("aria-describedby");
}

function updateResidentFieldError(field) {
  if (field.dataset.touched !== "true") return;
  const message = residentFieldMessage(field);
  if (message) setResidentFieldError(field, message);
  else clearResidentFieldError(field);
}

function validateResidentFields(fields) {
  let firstInvalidField = null;
  fields.forEach((field) => {
    field.dataset.touched = "true";
    const message = residentFieldMessage(field);
    if (message) {
      setResidentFieldError(field, message);
      if (!firstInvalidField) firstInvalidField = field;
    } else {
      clearResidentFieldError(field);
    }
  });
  if (firstInvalidField) {
    const invalidStep = firstInvalidField.closest(".resident-form-step");
    if (invalidStep && invalidStep.classList.contains("hidden")) {
      renderResidentStep(Number(invalidStep.dataset.residentStep));
    }
    firstInvalidField.focus();
    return false;
  }
  return true;
}

function validateResidentStep(step) {
  const section = residentStepSections.find(
    (element) => Number(element.dataset.residentStep) === step,
  );
  if (!section) return false;
  if (step === 2) updateEmergencyContactRequirements();
  const fields = [...section.querySelectorAll("input:not([type=hidden]):not([readonly]), select, textarea")];
  return validateResidentFields(fields);
}

function validateResidentForm() {
  updateEmergencyContactRequirements();
  const fields = [...residentForm.querySelectorAll("input:not([type=hidden]):not([readonly]), select, textarea")];
  return validateResidentFields(fields);
}

["fullName", "emergencyName"].forEach((id) => {
  const field = document.getElementById(id);
  field.addEventListener("beforeinput", (event) => {
    if (event.data && /\p{N}/u.test(event.data)) {
      event.preventDefault();
      field.dataset.touched = "true";
      setResidentFieldError(field, "Names cannot include numbers.");
    }
  });
  field.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text") || "";
    if (/\p{N}/u.test(text)) {
      event.preventDefault();
      field.dataset.touched = "true";
      setResidentFieldError(field, "Names cannot include numbers.");
    }
  });
});

["phone", "emergencyPhone"].forEach((id) => {
  const field = document.getElementById(id);
  field.addEventListener("beforeinput", (event) => {
    if (event.data && /\D/u.test(event.data)) {
      event.preventDefault();
      field.dataset.touched = "true";
      setResidentFieldError(field, "Phone numbers accept digits only.");
    }
  });
  field.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text") || "";
    if (/\D/u.test(text)) {
      event.preventDefault();
      field.dataset.touched = "true";
      setResidentFieldError(field, "Phone numbers accept digits only.");
    }
  });
});

residentForm.addEventListener("focusout", (event) => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return;
  if (field.id === "fullName" || field.id === "emergencyName") {
    field.value = capitalizeFirstLetter(field.value);
  }
  field.dataset.touched = "true";
  updateResidentFieldError(field);
});
residentForm.addEventListener("input", (event) => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return;
  if (field.id === "birthDate") updateResidentAge();
  if (field.id === "fullName" || field.id === "emergencyName") {
    const normalized = capitalizeFirstLetter(field.value);
    if (normalized !== field.value) field.value = normalized;
  }
  if (field.id === "phone" || field.id === "emergencyPhone") {
    field.value = field.value.replace(/\D/gu, "");
  }
  updateResidentFieldError(field);
});
residentForm.addEventListener("change", (event) => {
  if (event.target instanceof HTMLSelectElement) updateResidentFieldError(event.target);
});

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) {
    const sessionRequired = path === "/api/me"
      || path === "/api/session/refresh"
      || path.startsWith("/api/residents");
    if (response.status === 401 && sessionRequired) showAuth();
    throw new Error(data.error || "Something went wrong. Please try again.");
  }
  return data;
}

function showAuth() {
  authView.classList.remove("hidden");
  appView.classList.add("hidden");
  startAuthWind();
  clearIdleTimeout();
  failedLoginCount = 0;
  document.getElementById("forgotPasswordButton").classList.add("hidden");
  residentDialog.classList.add("hidden");
}

function showApp(user) {
  authView.classList.add("hidden");
  appView.classList.remove("hidden");
  stopAuthWind();
  showWorkspacePage("residents");
  const displayName = [user.first_name, user.middle_name, user.last_name].filter(Boolean).join(" ");
  const formalName = [displayName, user.name_extension].filter(Boolean).join(", ");
  document.getElementById("userEmail").textContent = formalName || user.email;
  document.getElementById("userAvatar").textContent = [user.first_name, user.middle_name, user.last_name]
    .filter(Boolean)
    .map((name) => name[0])
    .join("")
    .slice(0, 3)
    .toUpperCase() || user.email.slice(0, 1).toUpperCase();
  document.getElementById("userRole").textContent = user.email;
  document.getElementById("profileAvatar").textContent = document.getElementById("userAvatar").textContent;
  document.getElementById("profileName").textContent = formalName || user.email || "Your profile";
  document.getElementById("profileUsername").textContent = user.username ? `@${user.username}` : "Username not provided";
  document.getElementById("profileEmail").textContent = user.email || "Not provided";
  document.getElementById("profileBirthDate").textContent = formatProfileDate(user.birth_date);
  document.getElementById("profileAge").textContent =
    user.age == null ? "Not provided" : `${user.age} years old`;
  const address = [
    user.purok_street,
    user.barangay,
    user.city_municipality,
    user.province,
    user.country,
  ].filter(Boolean).join(", ");
  document.getElementById("profileAddress").textContent =
    [address, user.zip_code].filter(Boolean).join(", ") || "Not provided";
  startIdleTimeout(user.idle_timeout_seconds);
  loadResidents();
}

function formatProfileDate(value) {
  if (!value) return "Not provided";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

function showWorkspacePage(page) {
  const isProfile = page === "profile";
  registryPage.classList.toggle("hidden", isProfile);
  profilePage.classList.toggle("hidden", !isProfile);
  residentsNavButton.classList.toggle("active", !isProfile);
  profileNavButton.classList.toggle("active", isProfile);
  residentsNavButton.setAttribute("aria-current", isProfile ? "false" : "page");
  profileNavButton.setAttribute("aria-current", isProfile ? "page" : "false");
  document.getElementById("pageBreadcrumb").textContent = isProfile ? "My profile" : "Residents";
}

function clearIdleTimeout() {
  clearTimeout(idleTimer);
  if (idleActivityHandler) {
    idleActivityEvents.forEach((eventName) => {
      window.removeEventListener(eventName, idleActivityHandler);
    });
    idleActivityHandler = null;
  }
}

function startIdleTimeout(timeoutSeconds) {
  clearIdleTimeout();
  const timeoutMs = timeoutSeconds * 1000;
  if (!Number.isSafeInteger(timeoutSeconds) || timeoutSeconds <= 0) {
    showAuth();
    showToast("The server provided an invalid session timeout. Please sign in again.");
    return;
  }

  let lastSessionRefresh = Date.now();
  const resetIdleTimer = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const finishLogout = () => {
        residents = [];
        showAuth();
        showToast("You were signed out due to inactivity.");
      };
      api("/api/logout", { method: "POST", body: "{}" }).then(finishLogout, (error) => {
        console.error("Idle logout request failed:", error);
        finishLogout();
      });
    }, timeoutMs);

    const now = Date.now();
    if (now - lastSessionRefresh >= timeoutMs / 2) {
      lastSessionRefresh = now;
      api("/api/session/refresh", { method: "POST", body: "{}" }).catch((error) => {
        showAuth();
        showToast(error.message);
      });
    }
  };
  idleActivityHandler = resetIdleTimer;
  idleActivityEvents.forEach((eventName) => {
    window.addEventListener(eventName, resetIdleTimer, { passive: true });
  });
  resetIdleTimer();
}

function setAuthMode(register) {
  clearAuthFormErrors();
  resetPasswordToggles(authForm);
  isRegisterMode = register;
  currentRegistrationStep = 1;
  loginTab.classList.toggle("active", !register);
  registerTab.classList.toggle("active", register);
  loginTab.setAttribute("aria-selected", String(!register));
  registerTab.setAttribute("aria-selected", String(register));
  authTitle.textContent = register ? "Create your account." : "Good to have you back.";
  authSubtitle.textContent = register ? "Set up an account to access your resident registry." : "Sign in to manage your barangay resident records.";
  renderAuthSubmit(register);
  document.getElementById("passwordStrength").classList.toggle("hidden", !register);
  updatePasswordStrength();
  confirmPasswordWrap.classList.toggle("hidden", !register);
  confirmPassword.required = register;
  registerFields.classList.toggle("hidden", !register);
  renderRegistrationStep();
  document.getElementById("forgotPasswordButton").classList.toggle("hidden", register || failedLoginCount < 2);
  [
    "username",
    "firstName",
    "lastName",
    "registrationBirthDate",
    ...registrationAddressFields.map((field) => field.id),
  ].forEach((id) => {
    document.getElementById(id).required = register;
  });
  document.getElementById("privacyConsent").required = register;
  document.querySelectorAll("#securityQuestions input, #securityQuestions select").forEach((field) => {
    field.required = register;
  });
  document.getElementById("password").autocomplete = register ? "new-password" : "current-password";
  document.getElementById("password").placeholder = register ? "At least 8 characters" : "Enter your password.";
  const identifierInput = document.getElementById("email");
  identifierInput.type = register ? "email" : "text";
  identifierInput.autocomplete = register ? "email" : "username";
  identifierInput.placeholder = register ? "you@gmail.com" : "you@gmail.com or username";
  document.querySelector('label[for="email"]').textContent = register ? "Email address" : "Email or username";
  clearAuthNotice(authMessage);
}

loginTab.addEventListener("click", () => setAuthMode(false));
registerTab.addEventListener("click", () => setAuthMode(true));

function renderRegistrationStep(focusHeading = false) {
  registrationStepSections.forEach((section, index) => {
    section.classList.toggle("hidden", !isRegisterMode || index !== currentRegistrationStep - 1);
  });
  credentialFields.classList.toggle("hidden", isRegisterMode && currentRegistrationStep !== 3);
  registerSecurityFields.classList.toggle("hidden", !isRegisterMode || currentRegistrationStep !== 3);
  registrationControls.classList.toggle("hidden", !isRegisterMode);
  registrationPrevious.classList.toggle("hidden", !isRegisterMode || currentRegistrationStep === 1);
  registrationNext.classList.toggle("hidden", !isRegisterMode || currentRegistrationStep === 3);
  authSubmit.classList.toggle("hidden", isRegisterMode && currentRegistrationStep !== 3);
  recaptchaWrap.classList.toggle("hidden", isRegisterMode && currentRegistrationStep !== 3);
  registrationStepCount.textContent = `Step ${currentRegistrationStep} of ${registrationStepSections.length}`;
  registrationStepName.textContent = registrationStepNames[currentRegistrationStep - 1];
  registrationProgressTrack.setAttribute("aria-valuenow", String(currentRegistrationStep));
  registrationProgressFill.style.width =
    `${(currentRegistrationStep / registrationStepSections.length) * 100}%`;
  if (focusHeading && isRegisterMode) {
    document.getElementById(registrationStepHeadingIds[currentRegistrationStep - 1]).focus();
  }
}

registrationNext.addEventListener("click", () => {
  if (!validateRegistrationStep(currentRegistrationStep)) return;
  currentRegistrationStep += 1;
  renderRegistrationStep(true);
});
registrationPrevious.addEventListener("click", () => {
  if (currentRegistrationStep <= 1) return;
  currentRegistrationStep -= 1;
  renderRegistrationStep(true);
});

function clearRecaptchaError() {
  recaptchaError.textContent = "";
  recaptchaError.classList.add("hidden");
  recaptchaContainer.removeAttribute("aria-invalid");
  recaptchaContainer.removeAttribute("aria-describedby");
}

function setRecaptchaError(message) {
  recaptchaError.textContent = message;
  recaptchaError.classList.remove("hidden");
  recaptchaContainer.setAttribute("aria-invalid", "true");
  recaptchaContainer.setAttribute("aria-describedby", recaptchaError.id);
}

function getRecaptchaResponse() {
  if (
    !window.grecaptcha
    || typeof window.grecaptcha.getResponse !== "function"
    || !recaptchaContainer.querySelector("iframe")
  ) return "";
  return window.grecaptcha.getResponse();
}

function resetRecaptcha() {
  if (
    window.grecaptcha
    && typeof window.grecaptcha.reset === "function"
    && recaptchaContainer.querySelector("iframe")
  ) window.grecaptcha.reset();
  clearRecaptchaError();
}

window.recaptchaSolved = clearRecaptchaError;
window.recaptchaExpired = clearRecaptchaError;
window.recaptchaFailed = () => setRecaptchaError("Google reCAPTCHA is unavailable. Check your connection and try again.");

function buildSecurityQuestions() {
  const container = document.getElementById("securityQuestions");
  container.querySelectorAll(".security-question-row").forEach((row) => row.remove());
  authenticationQuestions.forEach(() => {});
  for (let index = 0; index < 3; index += 1) {
    const row = document.createElement("div");
    row.className = "security-question-row";
    const options = authenticationQuestions.map((question) =>
      `<option value="${question.key}">${question.text}</option>`
    ).join("");
    row.innerHTML = `<div class="auth-input-wrap security-select-wrap">
        <svg class="auth-input-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5"></circle>
          <path d="M9.8 9a2.3 2.3 0 1 1 3.8 1.7c-1 .9-1.6 1.2-1.6 2.8m0 3h.01"></path>
        </svg>
        <select id="securityQuestion${index + 1}" class="security-select" aria-label="Authentication question ${index + 1}" required>
          <option value="" selected disabled>Choose a question</option>${options}
        </select>
      </div>
      <div class="auth-input-wrap auth-input-plain">
        <svg class="auth-input-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5.5h16v13H4z"></path>
          <path d="m7 9 5 4 5-4m-10 6h4"></path>
        </svg>
        <input id="securityAnswer${index + 1}" class="security-answer" type="text" maxlength="100" placeholder="Answer" required />
      </div>`;
    container.appendChild(row);
  }
  updateQuestionChoices();
  container.querySelectorAll(".security-select").forEach((select) => {
    select.addEventListener("change", updateQuestionChoices);
  });
}

function updateQuestionChoices() {
  const selects = [...document.querySelectorAll(".security-select")];
  const chosen = new Set(selects.map((select) => select.value).filter(Boolean));
  selects.forEach((select) => {
    [...select.options].forEach((option) => {
      const baseLabel = option.dataset.baseLabel || option.textContent;
      option.dataset.baseLabel = baseLabel;
      const alreadySelected = Boolean(option.value)
        && option.value !== select.value
        && chosen.has(option.value);
      option.disabled = !option.value || alreadySelected;
      option.textContent = alreadySelected ? `${baseLabel} — Already selected` : baseLabel;
    });
  });
  selects.forEach(updateAuthFieldError);
}

function capitalizeFirstLetter(value) {
  const characters = Array.from(value);
  const firstLetter = characters.findIndex((character) => /\p{L}/u.test(character));
  if (firstLetter !== -1) characters[firstLetter] = characters[firstLetter].toLocaleUpperCase();
  return characters.join("");
}

function updateAgeFromBirthdate(value) {
  const ageField = document.getElementById("age");
  if (!value) {
    ageField.value = "";
    return;
  }
  const birthDate = new Date(`${value}T00:00:00`);
  const today = new Date();
  if (Number.isNaN(birthDate.getTime()) || birthDate > today) {
    ageField.value = "";
    return;
  }
  let age = today.getFullYear() - birthDate.getFullYear();
  if (
    today.getMonth() < birthDate.getMonth()
    || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())
  ) age -= 1;
  ageField.value = String(age);
}

function calculateResidentAge(value) {
  if (!value) return "";
  const birthDate = new Date(`${value}T00:00:00`);
  const today = new Date();
  if (Number.isNaN(birthDate.getTime()) || birthDate > today) return "";
  let age = today.getFullYear() - birthDate.getFullYear();
  if (
    today.getMonth() < birthDate.getMonth()
    || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())
  ) age -= 1;
  return String(age);
}

function updateResidentAge() {
  document.getElementById("residentAge").value =
    calculateResidentAge(document.getElementById("birthDate").value);
}

function titleCaseAddress(value) {
  const words = value.trim().split(/\s+/u).filter(Boolean);
  return words.map((word) => {
    const [first, ...rest] = [...word];
    return `${first.toLocaleUpperCase()}${rest.join("").toLocaleLowerCase()}`;
  }).join(" ");
}

function authFieldMessage(field) {
  const rawValue = field.type === "checkbox" ? "" : field.value;
  const value = rawValue.trim();
  if (field.id === "privacyConsent") {
    return field.checked ? "" : "Review and accept the privacy consent to create your account.";
  }
  if (
    (field.id === "firstName" || field.id === "middleName" || field.id === "lastName")
    && field.dataset.nameNumberWarning === "true"
  ) return "Use letters only; numbers aren't allowed in names.";
  if (field.id === "middleName" && !value) return "";
  if (field.id === "nameExtension" && !value) return "";
  if (!value) {
    if (field.id === "email") return isRegisterMode ? "Enter your email address." : "Enter your email or username.";
    if (field.id === "password") return "Enter your password.";
    if (field.id === "confirmPassword") return "Re-enter your password to confirm it.";
    if (field.id === "username") return "Choose a username to continue.";
    if (field.id === "firstName") return "Enter your first name.";
    if (field.id === "registrationBirthDate") return "Enter your birthdate.";
    if (field.id === "lastName") return "Enter your last name.";
    const addressField = registrationAddressFields.find((item) => item.id === field.id);
    if (addressField) return `Enter your ${addressField.label}.`;
    if (field.classList.contains("security-select")) return "Choose a security question.";
    if (field.classList.contains("security-answer")) return "Enter an answer to this question.";
    return "Complete this field to continue.";
  }
  if (field.id === "email") {
    const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
    const validUsername = value.length >= 6 && value.length <= 20 && /^[A-Za-z0-9_.-]+$/.test(value);
    if (isRegisterMode && !validEmail) return "Enter a valid email address, such as name@example.com.";
    if (!isRegisterMode && !validEmail && !validUsername) return "Enter a valid email address or username.";
  }
  if (field.id === "username") {
    if (value.length < 6 || value.length > 20) return "Use 6 to 20 characters for your username.";
    if (!/^[A-Za-z0-9_.-]+$/.test(value)) return "Use letters, numbers, dots, underscores, or hyphens only.";
  }
  if (field.classList.contains("security-select")) {
    const duplicates = [...document.querySelectorAll(".security-select")]
      .filter((select) => select.value === field.value).length;
    if (duplicates > 1) return "Choose a different question for each answer.";
  }
  if (field.id === "firstName" || field.id === "middleName" || field.id === "lastName") {
    if (/\p{N}/u.test(value)) return "Use letters only; numbers aren't allowed in names.";
    if (!/\p{L}/u.test(value)) return "Enter a name that includes at least one letter.";
    if (value.length > 50) return "Keep the name to 50 characters or fewer.";
  }
  if (field.id === "nameExtension" && value.length > 20) {
    return "Keep the name extension to 20 characters or fewer.";
  }
  if (field.id === "registrationBirthDate") {
    const birthDate = new Date(`${value}T00:00:00`);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (Number.isNaN(birthDate.getTime()) || birthDate > today) {
      return "Enter a valid birthdate that is not in the future.";
    }
  }
  const addressField = registrationAddressFields.find((item) => item.id === field.id);
  if (addressField?.rule === "purok-street") {
    if (value.length < 3 || value.length > 50) {
      return "Purok / Street must be 3 to 50 characters.";
    }
    if (!/^[\p{L}0-9]+(?: [\p{L}0-9]+)*$/u.test(value)) {
      return "Use letters, digits, and single spaces only; do not use double spaces.";
    }
  }
  if (addressField?.rule === "title-case") {
    if (value.length < 2 || value.length > 50) {
      return `${addressField.label} must be 2 to 50 characters.`;
    }
    if (!/^[\p{L} ]+$/u.test(value)) {
      return `${addressField.label} may contain letters and spaces only.`;
    }
  }
  if (addressField?.rule === "zip-code" && !/^[0-9]{4}$/.test(value)) {
    return "ZIP Code must be exactly 4 digits.";
  }
  if (field.id === "password") {
    if (isRegisterMode) return passwordPolicyMessage(rawValue);
    if (rawValue.length < 8) return "Use at least 8 characters for your password.";
    if (rawValue.length > 128) return "Keep your password to 128 characters or fewer.";
  }
  if (field.id === "confirmPassword" && rawValue !== document.getElementById("password").value) {
    return "These passwords don't match yet.";
  }
  return "";
}

function authFieldHost(field) {
  if (field.id === "privacyConsent") return document.getElementById("privacyConsentWrap");
  return field.closest(".auth-input-wrap") || field.closest(".form-field");
}

function setAuthFieldError(field, message) {
  const host = authFieldHost(field);
  let error = document.getElementById(`${field.id}Error`);
  if (!error) {
    error = document.createElement("span");
    error.id = `${field.id}Error`;
    error.className = "field-error";
    error.setAttribute("role", "alert");
    host.appendChild(error);
  }
  error.textContent = message;
  host.classList.add("has-error");
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", error.id);
}

function clearAuthFieldError(field) {
  const error = document.getElementById(`${field.id}Error`);
  if (error) error.remove();
  const host = authFieldHost(field);
  if (host) host.classList.remove("has-error");
  field.removeAttribute("aria-invalid");
  field.removeAttribute("aria-describedby");
  delete field.dataset.nameNumberWarning;
}

function updateAuthFieldError(field) {
  if (field.dataset.touched !== "true" && field.getAttribute("aria-invalid") !== "true") return;
  const message = authFieldMessage(field);
  if (message) setAuthFieldError(field, message);
  else clearAuthFieldError(field);
}

function clearAuthFormErrors() {
  document.querySelectorAll("#authForm .field-error:not(#recaptchaError)").forEach((error) => error.remove());
  document.querySelectorAll("#authForm .has-error").forEach((host) => host.classList.remove("has-error"));
  document.querySelectorAll("#authForm [aria-invalid], #authForm [aria-describedby], #authForm [data-touched], #authForm [data-name-number-warning]")
    .forEach((field) => {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
      delete field.dataset.touched;
      delete field.dataset.nameNumberWarning;
    });
  clearRecaptchaError();
}

function validateFields(fields) {
  let firstInvalidField = null;
  fields.forEach((field) => {
    field.dataset.touched = "true";
    const message = authFieldMessage(field);
    if (message) {
      setAuthFieldError(field, message);
      if (!firstInvalidField) firstInvalidField = field;
    } else {
      clearAuthFieldError(field);
    }
  });
  if (firstInvalidField) {
    firstInvalidField.focus();
    return false;
  }
  return true;
}

function registrationFieldsForStep(step) {
  if (step === 1) {
    return [
      document.getElementById("username"),
      document.getElementById("firstName"),
      document.getElementById("middleName"),
      document.getElementById("lastName"),
      document.getElementById("nameExtension"),
      document.getElementById("registrationBirthDate"),
    ];
  }
  if (step === 2) {
    return registrationAddressFields.map((field) => document.getElementById(field.id));
  }
  return [
    document.getElementById("email"),
    document.getElementById("password"),
    document.getElementById("confirmPassword"),
    document.getElementById("privacyConsent"),
    ...document.querySelectorAll("#securityQuestions select, #securityQuestions input"),
  ];
}

function validateRegistrationStep(step) {
  return validateFields(registrationFieldsForStep(step));
}

function validateAuthForm() {
  const fields = [
    document.getElementById("email"),
    document.getElementById("password"),
  ];
  if (isRegisterMode) {
    fields.push(
      document.getElementById("username"),
      document.getElementById("firstName"),
      document.getElementById("middleName"),
      document.getElementById("lastName"),
      document.getElementById("nameExtension"),
      document.getElementById("registrationBirthDate"),
      ...registrationAddressFields.map((field) => document.getElementById(field.id)),
      document.getElementById("privacyConsent"),
      document.getElementById("confirmPassword"),
      ...document.querySelectorAll("#securityQuestions select, #securityQuestions input"),
    );
  }
  if (!validateFields(fields)) return false;
  if (!getRecaptchaResponse()) {
    const message = window.grecaptcha
      ? "Please verify that you're human before continuing."
      : "Google reCAPTCHA is still loading. Check your connection and try again.";
    setRecaptchaError(message);
    recaptchaContainer.focus();
    return false;
  }
  clearRecaptchaError();
  return true;
}

["firstName", "middleName", "lastName"].forEach((id) => {
  const input = document.getElementById(id);
  input.addEventListener("beforeinput", (event) => {
    if (event.data && /^\p{N}+$/u.test(event.data)) {
      event.preventDefault();
      input.dataset.touched = "true";
      input.dataset.nameNumberWarning = "true";
      setAuthFieldError(input, "Use letters only; numbers aren't allowed in names.");
    }
  });
  input.addEventListener("input", () => {
    const original = input.value;
    const cursor = input.selectionStart ?? original.length;
    const prefix = original.slice(0, cursor);
    const containsNumber = /\p{N}/u.test(original);
    const normalized = capitalizeFirstLetter(original);
    if (normalized !== original) {
      input.value = normalized;
      const newCursor = capitalizeFirstLetter(prefix).length;
      input.setSelectionRange(newCursor, newCursor);
    }
    if (containsNumber) {
      input.dataset.touched = "true";
      input.dataset.nameNumberWarning = "true";
      setAuthFieldError(input, "Use letters only; numbers aren't allowed in names.");
    } else {
      delete input.dataset.nameNumberWarning;
      updateAuthFieldError(input);
    }
  });
});

authForm.addEventListener("focusout", (event) => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return;
  if (!authForm.contains(field) || field.closest(".hidden")) return;
  const addressField = registrationAddressFields.find((item) => item.id === field.id);
  if (addressField?.rule === "title-case") field.value = titleCaseAddress(field.value);
  field.dataset.touched = "true";
  updateAuthFieldError(field);
});
authForm.addEventListener("input", (event) => {
  const field = event.target;
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) updateAuthFieldError(field);
  if (field.id === "registrationBirthDate") updateAgeFromBirthdate(field.value);
  if (field.id === "password") updatePasswordStrength();
  if (field.id === "password" && isRegisterMode) updateAuthFieldError(confirmPassword);
});
authForm.addEventListener("change", (event) => {
  const field = event.target;
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) updateAuthFieldError(field);
  if (field.id === "registrationBirthDate") updateAgeFromBirthdate(field.value);
});

buildSecurityQuestions();
setAuthMode(false);

function clearRegistrationForm() {
  authForm.reset();
  resetPasswordToggles(authForm);
  buildSecurityQuestions();
  setAuthMode(false);
}

function closeDialogById(id) {
  document.getElementById(id).classList.add("hidden");
}

function syncOtpCode() {
  otpCodeInput.value = otpDigits.map((input) => input.value).join("");
}

function resetOtpFields() {
  otpDigits.forEach((input) => {
    input.value = "";
  });
  syncOtpCode();
}

otpDigits.forEach((input, index) => {
  input.addEventListener("input", () => {
    const digits = input.value.replace(/\D/g, "");
    if (digits.length > 1) {
      otpDigits.slice(index).forEach((digitInput, offset) => {
        digitInput.value = digits[offset] || "";
      });
    } else {
      input.value = digits;
    }

    syncOtpCode();
    if (digits.length > 1) {
      const nextIndex = Math.min(index + digits.length, otpDigits.length - 1);
      otpDigits[nextIndex].focus();
    } else if (input.value && otpDigits[index + 1]) {
      otpDigits[index + 1].focus();
    }
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Backspace" && !input.value && otpDigits[index - 1]) {
      otpDigits[index - 1].focus();
    } else if (event.key === "ArrowLeft" && otpDigits[index - 1]) {
      event.preventDefault();
      otpDigits[index - 1].focus();
    } else if (event.key === "ArrowRight" && otpDigits[index + 1]) {
      event.preventDefault();
      otpDigits[index + 1].focus();
    }
  });

  input.addEventListener("paste", (event) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, otpDigits.length - index);
    if (!pasted) return;
    event.preventDefault();
    otpDigits.slice(index).forEach((digitInput, offset) => {
      digitInput.value = pasted[offset] || "";
    });
    syncOtpCode();
    otpDigits[Math.min(index + pasted.length, otpDigits.length - 1)].focus();
  });
});

function clearForgotPasswordFields() {
  document.querySelectorAll("#forgotPasswordStep [data-password-toggle]").forEach((button) => {
    const input = document.getElementById(button.dataset.passwordToggle);
    input.value = "";
  });
  resetPasswordToggles(document.getElementById("forgotPasswordStep"));
  updatePasswordStrength("forgotNewPassword", "forgotPasswordStrength");
}

document.getElementById("forgotNewPassword").addEventListener("input", () => {
  updatePasswordStrength("forgotNewPassword", "forgotPasswordStrength");
  document.getElementById("forgotMessage").textContent = "";
});
document.getElementById("forgotConfirmPassword").addEventListener("input", () => {
  document.getElementById("forgotMessage").textContent = "";
});

function openOtpDialog(purpose, expiresMinutes = 5) {
  const copy = {
    register: {
      eyebrow: "ACCOUNT VERIFICATION",
      title: "Verify your email",
      description: `Enter the code sent to your email to complete registration. It expires in ${expiresMinutes} minutes.`,
      button: "Verify account"
    },
    login: {
      eyebrow: "SECURE SIGN-IN",
      title: "Confirm your sign-in",
      description: `Enter the login code sent to your email to finish signing in. It expires in ${expiresMinutes} minutes.`,
      button: "Verify and sign in"
    },
    reset: {
      eyebrow: "ACCOUNT RECOVERY",
      title: "Verify recovery code",
      description: `Enter the code sent to your email to continue to your security questions. It expires in ${expiresMinutes} minutes.`,
      button: "Verify code"
    }
  }[purpose];
  document.getElementById("otpEyebrow").textContent = copy.eyebrow;
  document.getElementById("otpTitle").textContent = copy.title;
  document.getElementById("otpDescription").textContent = copy.description;
  document.getElementById("verifyOtpButton").textContent = copy.button;
  resetOtpFields();
  clearAuthNotice(document.getElementById("otpMessage"));
  document.getElementById("otpDialog").classList.remove("hidden");
  otpDigits[0].focus();
}

document.getElementById("closeOtpButton").addEventListener("click", () => closeDialogById("otpDialog"));
document.getElementById("cancelOtpButton").addEventListener("click", () => closeDialogById("otpDialog"));

function closeForgotFlow() {
  closeDialogById("forgotDialog");
  pendingResetToken = "";
  clearForgotPasswordFields();
}

document.getElementById("closeForgotButton").addEventListener("click", closeForgotFlow);
document.getElementById("cancelForgotButton").addEventListener("click", closeForgotFlow);

document.getElementById("forgotPasswordButton").addEventListener("click", () => {
  const identifier = document.getElementById("email").value.trim();
  document.getElementById("forgotEmail").value = identifier.includes("@") ? identifier : "";
  pendingOtpEmail = "";
  pendingResetToken = "";
  clearForgotPasswordFields();
  showForgotStep("email");
  document.getElementById("forgotDialog").classList.remove("hidden");
});

function showForgotStep(step) {
  const copy = {
    email: {
      title: "Reset your password",
      description: "Confirm your email first. We'll send a one-time code before asking your security questions."
    },
    otp: {
      title: "Check your email",
      description: "Enter the one-time code to continue."
    },
    questions: {
      title: "Verify your identity",
      description: "Answer the security questions saved to your account."
    },
    password: {
      title: "Create a new password",
      description: "Choose a new password, then re-enter it to confirm."
    }
  }[step];
  document.getElementById("forgotTitle").textContent = copy.title;
  document.getElementById("forgotDescription").textContent = copy.description;
  document.getElementById("forgotEmailStep").classList.toggle("hidden", step !== "email");
  document.getElementById("forgotQuestionsStep").classList.toggle("hidden", step !== "questions");
  document.getElementById("forgotPasswordStep").classList.toggle("hidden", step !== "password");
  document.getElementById("sendResetOtpButton").classList.toggle("hidden", step !== "email");
  document.getElementById("verifyForgotAnswersButton").classList.toggle("hidden", step !== "questions");
  document.getElementById("saveForgotPasswordButton").classList.toggle("hidden", step !== "password");
  const stepOrder = ["email", "otp", "questions", "password"];
  document.querySelectorAll(".reset-progress-step").forEach((element, index) => {
    element.classList.toggle("active", stepOrder[index] === step);
    element.classList.toggle("complete", index < stepOrder.indexOf(step));
  });
  document.getElementById("forgotMessage").textContent = "";
}

function buildForgotQuestions(questionKeys) {
  const container = document.getElementById("forgotQuestions");
  if (!Array.isArray(questionKeys) || questionKeys.length !== 3) {
    throw new Error("The account's recovery questions could not be loaded.");
  }
  container.replaceChildren();
  questionKeys.forEach((key, index) => {
    const question = authenticationQuestions.find((item) => item.key === key);
    const card = document.createElement("div");
    card.className = "reset-question-card";
    const label = document.createElement("label");
    label.htmlFor = `forgotAnswer${index}`;
    label.textContent = question ? question.text : String(key).replace(/_/g, " ");
    const input = document.createElement("input");
    input.id = `forgotAnswer${index}`;
    input.className = "forgot-answer";
    input.dataset.questionKey = key;
    input.type = "text";
    input.maxLength = 100;
    input.autocomplete = "off";
    input.required = true;
    card.append(label, input);
    container.appendChild(card);
  });
}

document.getElementById("sendResetOtpButton").addEventListener("click", async () => {
  const email = document.getElementById("forgotEmail").value.trim();
  const button = document.getElementById("sendResetOtpButton");
  button.disabled = true;
  button.classList.add("is-loading");
  button.setAttribute("aria-busy", "true");
  button.innerHTML = '<span>Sending code...</span><span class="button-spinner" aria-hidden="true"></span>';
  try {
    const result = await api("/api/forgot/start", {
      method: "POST",
      body: JSON.stringify({ email })
    });
    pendingOtpPurpose = "reset";
    pendingOtpEmail = result.email;
    closeDialogById("forgotDialog");
    showForgotStep("otp");
    openOtpDialog("reset", result.expires_minutes);
  } catch (error) {
    document.getElementById("forgotMessage").textContent = error.message;
  } finally {
    button.disabled = false;
    button.classList.remove("is-loading");
    button.setAttribute("aria-busy", "false");
    button.textContent = "Send code";
  }
});

document.getElementById("verifyForgotAnswersButton").addEventListener("click", async () => {
  const answers = {};
  const inputs = [...document.querySelectorAll("#forgotQuestions .forgot-answer")];
  for (const input of inputs) {
    const answer = input.value.trim();
    if (!answer) {
      document.getElementById("forgotMessage").textContent = "Answer all three authentication questions.";
      return;
    }
    answers[input.dataset.questionKey] = answer;
  }
  const button = document.getElementById("verifyForgotAnswersButton");
  button.disabled = true;
  try {
    const result = await api("/api/forgot/questions", {
      method: "POST",
      body: JSON.stringify({
        email: pendingOtpEmail,
        reset_token: pendingResetToken,
        answers
      })
    });
    pendingResetToken = result.reset_token;
    clearForgotPasswordFields();
    showForgotStep("password");
  } catch (error) {
    document.getElementById("forgotMessage").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.getElementById("saveForgotPasswordButton").addEventListener("click", async () => {
  const password = document.getElementById("forgotNewPassword").value;
  const confirmPassword = document.getElementById("forgotConfirmPassword").value;
  const passwordError = passwordPolicyMessage(password);
  if (passwordError) {
    document.getElementById("forgotMessage").textContent = passwordError;
    return;
  }
  if (password !== confirmPassword) {
    document.getElementById("forgotMessage").textContent = "The passwords do not match.";
    return;
  }
  const button = document.getElementById("saveForgotPasswordButton");
  button.disabled = true;
  button.classList.add("is-loading");
  button.setAttribute("aria-busy", "true");
  button.innerHTML = '<span>Resetting password...</span><span class="button-spinner" aria-hidden="true"></span>';
  try {
    await api("/api/forgot/complete", {
      method: "POST",
      body: JSON.stringify({
        email: pendingOtpEmail,
        reset_token: pendingResetToken,
        password,
        confirm_password: confirmPassword
      })
    });
    closeForgotFlow();
    setAuthMode(false);
    document.getElementById("email").value = pendingOtpEmail;
    authMessage.textContent = "Password reset. Please sign in.";
    authMessage.classList.add("success");
  } catch (error) {
    document.getElementById("forgotMessage").textContent = error.message;
  } finally {
    button.disabled = false;
    button.classList.remove("is-loading");
    button.setAttribute("aria-busy", "false");
    button.textContent = "Reset password";
  }
});

document.getElementById("verifyOtpButton").addEventListener("click", async () => {
  const otp = document.getElementById("otpCode").value.trim();
  const button = document.getElementById("verifyOtpButton");
  button.disabled = true;
  try {
    if (pendingOtpPurpose === "register") {
      await api("/api/register/verify", {
        method: "POST",
        body: JSON.stringify({ email: pendingOtpEmail, otp })
      });
      closeDialogById("otpDialog");
      clearRegistrationForm();
      resetOtpFields();
      clearAuthNotice(authMessage);
      registrationSuccessDialog.classList.remove("hidden");
      continueToSignIn.focus();
    } else if (pendingOtpPurpose === "login") {
      const user = await api("/api/login/verify", {
        method: "POST",
        body: JSON.stringify({ email: pendingOtpEmail, otp })
      });
      closeDialogById("otpDialog");
      authForm.reset();
      resetPasswordToggles(authForm);
      showApp(user);
    } else {
      const result = await api("/api/forgot/verify", {
        method: "POST",
        body: JSON.stringify({ email: pendingOtpEmail, otp })
      });
      pendingResetToken = result.reset_token;
      buildForgotQuestions(result.questions);
      closeDialogById("otpDialog");
      showForgotStep("questions");
      document.getElementById("forgotDialog").classList.remove("hidden");
    }
  } catch (error) {
    showAuthError(document.getElementById("otpMessage"), error.message);
  } finally {
    button.disabled = false;
  }
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isRegisterMode && currentRegistrationStep < registrationStepSections.length) {
    if (!validateRegistrationStep(currentRegistrationStep)) return;
    currentRegistrationStep += 1;
    renderRegistrationStep(true);
    return;
  }
  if (!validateAuthForm()) return;
  clearAuthNotice(authMessage);
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const registering = isRegisterMode;
  renderAuthSubmit(registering, true);
  try {
    if (registering) {
      const rows = [...document.querySelectorAll(".security-question-row")];
      const questions = rows.map((row) => ({
        key: row.querySelector(".security-select").value,
        answer: row.querySelector(".security-answer").value.trim()
      }));
      const payload = {
        email,
        username: document.getElementById("username").value.trim(),
        first_name: document.getElementById("firstName").value.trim(),
        middle_name: document.getElementById("middleName").value.trim(),
        last_name: document.getElementById("lastName").value.trim(),
        name_extension: document.getElementById("nameExtension").value.trim(),
        birth_date: document.getElementById("registrationBirthDate").value,
        ...Object.fromEntries(registrationAddressFields.map(({ id, key }) => [
          key,
          document.getElementById(id).value.trim(),
        ])),
        privacy_consent: document.getElementById("privacyConsent").checked,
        password,
        confirm_password: confirmPassword.value,
        recaptcha_token: getRecaptchaResponse(),
        questions
      };
      const result = await api("/api/register", { method: "POST", body: JSON.stringify(payload) });
      pendingOtpPurpose = "register";
      pendingOtpEmail = email;
      openOtpDialog("register", result.expires_minutes);
    } else {
      const result = await api("/api/login", {
        method: "POST",
        body: JSON.stringify({
          identifier: email,
          password,
          recaptcha_token: getRecaptchaResponse()
        })
      });
      authForm.reset();
      resetPasswordToggles(authForm);
      if (result.otp_required) {
        pendingOtpPurpose = "login";
        pendingOtpEmail = result.email;
        openOtpDialog("login", result.expires_minutes);
      } else {
        showApp(result);
      }
    }
  } catch (error) {
    showAuthError(authMessage, error.message);
    if (!registering) {
      failedLoginCount += 1;
      if (failedLoginCount >= 2) {
        document.getElementById("forgotPasswordButton").classList.remove("hidden");
      }
    }
  } finally {
    resetRecaptcha();
    renderAuthSubmit(isRegisterMode);
  }
});

async function loadResidents() {
  try {
    residents = await api("/api/residents");
    renderResidents();
  } catch (error) {
    if (!authView.classList.contains("hidden")) return;
    showToast(error.message);
  }
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function formatDate(value) {
  if (!value) return "Resident";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "Resident" : `Born ${date.toLocaleDateString(undefined, { month: "short", year: "numeric" })}`;
}

function hasEmergencyContact(resident) {
  return Boolean(resident.emergency_name || resident.emergency_phone);
}

function renderResidents() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = residents.filter((resident) =>
    [
      resident.full_name, resident.address, resident.phone, resident.resident_email,
      resident.emergency_name, resident.emergency_phone, resident.emergency_email,
    ]
      .some((value) => (value || "").toLowerCase().includes(query))
  );
  residentRows.innerHTML = filtered.map((resident) => {
    const residentDetails = [resident.gender, resident.civil_status, resident.occupation]
      .filter(Boolean)
      .join(" · ");
    const emergencyContactExists = hasEmergencyContact(resident);
    const emergencyDetails = [
      resident.emergency_relationship,
      resident.emergency_phone,
      resident.emergency_email,
    ].filter(Boolean).join(" · ") || "Contact listed";
    return `
    <tr>
      <td>
        <div class="resident-cell">
          <span class="resident-avatar">${escapeHtml(initials(resident.full_name))}</span>
          <span class="resident-name">
            <strong>${escapeHtml(resident.full_name)}</strong>
            <small>${resident.age == null ? "Age not provided" : `${resident.age} years old`} · ${escapeHtml(formatDate(resident.birth_date))}</small>
            ${residentDetails ? `<small>${escapeHtml(residentDetails)}</small>` : ""}
          </span>
        </div>
      </td>
      <td>${escapeHtml(resident.address || "Address not provided")}</td>
      <td>
        ${emergencyContactExists
          ? `<span class="contact-cell"><strong>${escapeHtml(resident.emergency_name || "Emergency contact")}</strong><small>${escapeHtml(emergencyDetails)}</small></span>`
          : '<span class="contact-cell"><strong>No contact yet</strong><small>Add one to complete the record</small></span>'}
      </td>
      <td><span class="resident-status ${emergencyContactExists ? "is-complete" : "is-incomplete"}">${emergencyContactExists ? "Complete" : "Incomplete"}</span></td>
      <td>
        <div class="row-actions">
          <button class="row-action" type="button" data-edit="${resident.id}" aria-label="Edit ${escapeHtml(resident.full_name)}" title="Edit">✎</button>
          <button class="row-action delete" type="button" data-delete="${resident.id}" aria-label="Delete ${escapeHtml(resident.full_name)}" title="Delete">⌫</button>
        </div>
      </td>
    </tr>`;
  }).join("");
  const hasResidents = residents.length > 0;
  emptyState.classList.toggle("visible", filtered.length === 0);
  document.querySelector("table").classList.toggle("hidden", filtered.length === 0);
  document.getElementById("emptyTitle").textContent = hasResidents ? "No residents found" : "Your registry is ready";
  document.getElementById("emptyDescription").textContent = hasResidents ? "Try another name, address, or phone number." : "Add your first resident to start organizing community records.";
  document.getElementById("emptyAddButton").classList.toggle("hidden", hasResidents);
  document.getElementById("residentCount").textContent = residents.length;
  const contactCount = residents.filter(hasEmergencyContact).length;
  const contactPercentage = residents.length
    ? Math.round((contactCount / residents.length) * 100)
    : 0;
  document.getElementById("contactCount").textContent = contactCount;
  document.getElementById("contactRatio").textContent = residents.length
    ? `${contactCount} of ${residents.length} (${contactPercentage}%)`
    : "No residents yet";
  document.getElementById("contactProgressBar").setAttribute("aria-valuenow", String(contactPercentage));
  document.getElementById("contactProgress").style.width = `${contactPercentage}%`;
  const recentDate = new Date();
  recentDate.setDate(recentDate.getDate() - 30);
  document.getElementById("recentCount").textContent = residents.filter((resident) => new Date(resident.created_at) >= recentDate).length;
  document.getElementById("attentionCount").textContent = residents.length - contactCount;
  document.getElementById("tableCount").textContent = filtered.length;
  document.getElementById("tableFooterText").textContent = `Showing ${filtered.length} ${filtered.length === 1 ? "resident" : "residents"}`;
}

function renderResidentStep(step, focusHeading = false) {
  residentStepSections.forEach((section) => {
    section.classList.toggle("hidden", Number(section.dataset.residentStep) !== step);
  });
  residentStepCount.textContent = `Step ${step} of 2`;
  residentStepName.textContent = step === 1 ? "Resident information" : "Emergency contact";
  residentProgressTrack.setAttribute("aria-valuenow", String(step));
  residentProgressFill.style.width = step === 1 ? "50%" : "100%";
  residentPrevious.classList.toggle("hidden", step === 1);
  residentNext.classList.toggle("hidden", step === 2);
  document.getElementById("saveResidentButton").classList.toggle("hidden", step === 1);
  if (focusHeading) {
    const headingId = step === 1 ? "residentInfoTitle" : "emergencyInfoTitle";
    document.getElementById(headingId).focus();
  }
}

function openDialog(resident = null) {
  residentForm.reset();
  renderResidentStep(1);
  document.getElementById("residentId").value = resident ? resident.id : "";
  document.getElementById("dialogTitle").textContent = resident ? "Edit resident" : "Add resident";
  document.getElementById("saveResidentButton").textContent = resident ? "Save changes" : "Save resident";
  document.getElementById("residentMessage").textContent = "";
  document.getElementById("residentMessage").classList.remove("resident-form-error");
  if (resident) {
    document.getElementById("fullName").value = resident.full_name;
    document.getElementById("birthDate").value = resident.birth_date || "";
    updateResidentAge();
    document.getElementById("gender").value = resident.gender || "";
    document.getElementById("civilStatus").value = resident.civil_status || "";
    document.getElementById("occupation").value = resident.occupation || "";
    document.getElementById("residentEmail").value = resident.resident_email || "";
    document.getElementById("phone").value = resident.phone || "";
    document.getElementById("address").value = resident.address;
    document.getElementById("emergencyName").value = resident.emergency_name || "";
    document.getElementById("emergencyRelationship").value = resident.emergency_relationship || "";
    document.getElementById("emergencyPhone").value = resident.emergency_phone || "";
    document.getElementById("emergencyEmail").value = resident.emergency_email || "";
    document.getElementById("emergencyAddress").value = resident.emergency_address || "";
    document.getElementById("notes").value = resident.notes || "";
  } else {
    updateResidentAge();
  }
  updateEmergencyContactRequirements();
  residentDialog.classList.remove("hidden");
  document.getElementById("fullName").focus();
}

function closeDialog() {
  residentDialog.classList.add("hidden");
}

function showConfirmationDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
}) {
  if (confirmationResolver) return Promise.resolve(false);

  confirmationTitle.textContent = title;
  confirmationMessage.textContent = message;
  confirmationAccept.textContent = confirmLabel;
  confirmationCancel.textContent = cancelLabel;
  confirmationCard.classList.toggle("is-danger", danger);
  confirmationReturnFocus = document.activeElement;
  confirmationDialog.classList.remove("hidden");

  return new Promise((resolve) => {
    confirmationResolver = resolve;
    requestAnimationFrame(() => confirmationCancel.focus());
  });
}

function finishConfirmation(confirmed) {
  if (!confirmationResolver) return;

  const resolve = confirmationResolver;
  confirmationResolver = null;
  confirmationDialog.classList.add("hidden");
  if (confirmationReturnFocus instanceof HTMLElement && confirmationReturnFocus.isConnected) {
    confirmationReturnFocus.focus();
  }
  confirmationReturnFocus = null;
  resolve(confirmed);
}

document.getElementById("addResidentButton").addEventListener("click", () => openDialog());
document.getElementById("emptyAddButton").addEventListener("click", () => openDialog());
document.getElementById("closeDialogButton").addEventListener("click", closeDialog);
document.getElementById("cancelDialogButton").addEventListener("click", closeDialog);
function closeRegistrationSuccessDialog() {
  registrationSuccessDialog.classList.add("hidden");
  document.getElementById("email").focus();
}

closeRegistrationSuccess.addEventListener("click", closeRegistrationSuccessDialog);
continueToSignIn.addEventListener("click", closeRegistrationSuccessDialog);
registrationSuccessDialog.addEventListener("click", (event) => {
  if (event.target === registrationSuccessDialog) closeRegistrationSuccessDialog();
});
confirmationCancel.addEventListener("click", () => finishConfirmation(false));
confirmationAccept.addEventListener("click", () => finishConfirmation(true));
confirmationDialog.addEventListener("click", (event) => {
  if (event.target === confirmationDialog) finishConfirmation(false);
});
residentNext.addEventListener("click", () => {
  if (validateResidentStep(1)) renderResidentStep(2, true);
});
residentPrevious.addEventListener("click", () => renderResidentStep(1, true));
residentDialog.addEventListener("click", (event) => {
  if (event.target === residentDialog) closeDialog();
});
document.addEventListener("keydown", (event) => {
  if (!registrationSuccessDialog.classList.contains("hidden")) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeRegistrationSuccessDialog();
    } else if (event.key === "Tab") {
      if (event.shiftKey && document.activeElement === closeRegistrationSuccess) {
        event.preventDefault();
        continueToSignIn.focus();
      } else if (!event.shiftKey && document.activeElement === continueToSignIn) {
        event.preventDefault();
        closeRegistrationSuccess.focus();
      }
    }
    return;
  }
  if (!confirmationDialog.classList.contains("hidden")) {
    if (event.key === "Escape") {
      event.preventDefault();
      finishConfirmation(false);
    } else if (event.key === "Tab") {
      if (event.shiftKey && document.activeElement === confirmationCancel) {
        event.preventDefault();
        confirmationAccept.focus();
      } else if (!event.shiftKey && document.activeElement === confirmationAccept) {
        event.preventDefault();
        confirmationCancel.focus();
      }
    }
    return;
  }
  if (event.key === "Escape" && !residentDialog.classList.contains("hidden")) closeDialog();
  if (event.key === "/" && authView.classList.contains("hidden") && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
    event.preventDefault();
    searchInput.focus();
  }
});
searchInput.addEventListener("input", renderResidents);

residentRows.addEventListener("click", async (event) => {
  const editButton = event.target.closest("[data-edit]");
  const deleteButton = event.target.closest("[data-delete]");
  if (editButton) {
    const resident = residents.find((item) => item.id === Number(editButton.dataset.edit));
    if (resident) openDialog(resident);
  }
  if (deleteButton) {
    const resident = residents.find((item) => item.id === Number(deleteButton.dataset.delete));
    if (!resident) return;
    const confirmed = await showConfirmationDialog({
      title: "Delete resident?",
      message: `Are you sure you want to delete this resident? The record for ${resident.full_name} will be permanently removed.`,
      confirmLabel: "Yes, delete",
      cancelLabel: "No, keep resident",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api(`/api/residents/${resident.id}`, { method: "DELETE" });
      await loadResidents();
      showToast("Resident record deleted.");
    } catch (error) {
      showToast(error.message);
    }
  }
});

residentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const residentMessage = document.getElementById("residentMessage");
  residentMessage.textContent = "";
  residentMessage.classList.remove("resident-form-error");
  if (!validateResidentForm()) return;
  const id = document.getElementById("residentId").value;
  const payload = {
    full_name: document.getElementById("fullName").value.trim(),
    birth_date: document.getElementById("birthDate").value,
    gender: document.getElementById("gender").value,
    civil_status: document.getElementById("civilStatus").value,
    occupation: document.getElementById("occupation").value.trim(),
    resident_email: document.getElementById("residentEmail").value.trim(),
    phone: document.getElementById("phone").value.trim(),
    address: document.getElementById("address").value.trim(),
    emergency_name: document.getElementById("emergencyName").value.trim(),
    emergency_relationship: document.getElementById("emergencyRelationship").value.trim(),
    emergency_phone: document.getElementById("emergencyPhone").value.trim(),
    emergency_email: document.getElementById("emergencyEmail").value.trim(),
    emergency_address: document.getElementById("emergencyAddress").value.trim(),
    notes: document.getElementById("notes").value.trim()
  };
  const saveButton = document.getElementById("saveResidentButton");
  saveButton.disabled = true;
  try {
    await api(id ? `/api/residents/${id}` : "/api/residents", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(payload)
    });
    closeDialog();
    await loadResidents();
    showToast(id ? "Resident record updated." : "Resident added to the registry.");
  } catch (error) {
    residentMessage.textContent = error.message;
    residentMessage.classList.add("resident-form-error");
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById("logoutButton").addEventListener("click", async () => {
  const confirmed = await showConfirmationDialog({
    title: "Sign out?",
    message: "Are you sure you want to sign out of your account?",
    confirmLabel: "Yes, sign out",
    cancelLabel: "No, stay",
  });
  if (!confirmed) return;
  try {
    await api("/api/logout", { method: "POST", body: "{}" });
  } catch (error) {
    showToast(error.message);
  } finally {
    residents = [];
    showAuth();
  }
});

residentsNavButton.addEventListener("click", () => showWorkspacePage("residents"));
profileNavButton.addEventListener("click", () => showWorkspacePage("profile"));
document.getElementById("backToResidentsButton").addEventListener("click", () => {
  showWorkspacePage("residents");
});

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3000);
}

api("/api/me").then(showApp).catch(() => showAuth());