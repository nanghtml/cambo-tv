
/* =====================================================
   CAMBO TV
   ADMIN DASHBOARD
   Version: 2.1.0

   Features:
   - Secure Admin Login
   - Session Verification
   - Cloudflare Worker API
   - Channel CRUD
   - Search and Country Filters
   - Dashboard Statistics
   - Mobile Navigation
   - Form Validation
===================================================== */

"use strict";

/* =====================================================
   CONFIGURATION
===================================================== */

const API_BASE = "https://cambo-tv.nang143143.workers.dev/api";
const TOKEN_KEY = "cambo_tv_admin_token";

let adminToken = sessionStorage.getItem(TOKEN_KEY) || "";
let channels = [];
let toastTimer = null;
let isSaving = false;
let isLoadingChannels = false;

/* =====================================================
   DOM HELPERS
===================================================== */

const $ = selector => document.querySelector(selector);

const loginScreen = $("#loginScreen");
const dashboard = $("#dashboard");
const loginForm = $("#loginForm");
const loginError = $("#loginError");
const channelForm = $("#channelForm");
const channelModal = $("#channelModal");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function safeImageURL(value) {
  try {
    const url = new URL(String(value || ""));

    if (url.protocol !== "https:") {
      return "";
    }

    if (url.username || url.password) {
      return "";
    }

    return url.href;

  } catch {
    return "";
  }
}

function safeChannelURL(value) {
  try {
    const url = new URL(String(value || ""));

    return (
      url.protocol === "https:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );

  } catch {
    return false;
  }
}

/* =====================================================
   NOTIFICATIONS
===================================================== */

function showToast(message, type = "success") {
  const toast = $("#toast");

  if (!toast) return;

  toast.textContent = message;

  toast.className =
    "toast show" +
    (type === "error" ? " error" : "");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.className = "toast";
  }, 3500);
}

/* =====================================================
   BUTTON LOADING
===================================================== */

function setButtonLoading(button, loading, text = "") {
  if (!button) return;

  if (loading) {
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent;
    }

    button.disabled = true;
    button.textContent = text || "Please wait...";

  } else {
    button.disabled = false;

    button.textContent =
      button.dataset.originalText || text || "Submit";

    delete button.dataset.originalText;
  }
}

/* =====================================================
   API REQUEST
===================================================== */

async function apiRequest(path, options = {}) {
  const headers = {
    ...(options.headers || {})
  };

  if (options.body !== undefined && options.body !== null) {
    headers["Content-Type"] = "application/json";
  }

  if (adminToken) {
    headers.Authorization = "Bearer " + adminToken;
  }

  let response;

  try {
    response = await fetch(API_BASE + path, {
      ...options,
      headers,
      cache: "no-store"
    });

  } catch {
    throw new Error(
      "Cannot connect to CAMBO TV API. Please check your internet connection."
    );
  }

  let data;

  try {
    data = await response.json();

  } catch {
    throw new Error(
      "The API returned an invalid response."
    );
  }

  if (!response.ok || data.success === false) {
    if (response.status === 401 && path !== "/admin/login") {
      logout(false);
      showToast(
        "Your admin session has expired. Please sign in again.",
        "error"
      );
    }

    throw new Error(
      data.error ||
      "API request failed (" + response.status + ")."
    );
  }

  return data;
}

/* =====================================================
   AUTHENTICATION
===================================================== */

async function login(password) {
  const button = $("#loginButton");

  setButtonLoading(button, true, "Signing in...");
  loginError.textContent = "";

  try {
    const result = await apiRequest("/admin/login", {
      method: "POST",
      body: JSON.stringify({ password })
    });

    if (!result.token) {
      throw new Error(
        "The API did not return an administrator token."
      );
    }

    adminToken = result.token;

    sessionStorage.setItem(
      TOKEN_KEY,
      adminToken
    );

    $("#password").value = "";

    const verified = await verifySession();

    if (!verified) {
      throw new Error(
        "Unable to verify administrator session."
      );
    }

    showToast("Welcome to CAMBO TV Admin.");

  } catch (error) {
    adminToken = "";

    sessionStorage.removeItem(TOKEN_KEY);

    showLogin();

    loginError.textContent = error.message;

  } finally {
    setButtonLoading(button, false, "Sign In");
  }
}

async function verifySession() {
  if (!adminToken) {
    showLogin();
    return false;
  }

  try {
    const result = await apiRequest("/admin/me");

    if (!result.success) {
      throw new Error("Invalid administrator session.");
    }

    showDashboard();

    await loadChannels();

    return true;

  } catch (error) {
    adminToken = "";

    sessionStorage.removeItem(TOKEN_KEY);

    showLogin();

    return false;
  }
}

function showLogin() {
  loginScreen.classList.remove("hidden");
  dashboard.classList.add("hidden");

  document.body.style.overflow = "";
}

function showDashboard() {
  loginScreen.classList.add("hidden");
  dashboard.classList.remove("hidden");
}

function logout(showMessage = true) {
  adminToken = "";

  sessionStorage.removeItem(TOKEN_KEY);

  channels = [];

  closeModal();
  showLogin();

  renderDashboard();
  renderChannelTable();

  $("#channelTable").innerHTML = `
    <tr>
      <td colspan="6" class="empty-cell">
        Please sign in to manage channels.
      </td>
    </tr>
  `;

  if (showMessage) {
    showToast("You have signed out.");
  }
}

/* =====================================================
   CHANNEL LOADING
===================================================== */

async function loadChannels() {
  if (!adminToken || isLoadingChannels) {
    return;
  }

  isLoadingChannels = true;

  const table = $("#channelTable");
  const refreshButton = $("#refreshButton");

  if (refreshButton) {
    setButtonLoading(
      refreshButton,
      true,
      "Refreshing..."
    );
  }

  table.innerHTML = `
    <tr>
      <td colspan="6" class="empty-cell">
        Loading channels...
      </td>
    </tr>
  `;

  try {
    const result = await apiRequest("/admin/channels");

    channels = Array.isArray(result.channels)
      ? result.channels
      : [];

    renderDashboard();
    renderChannelTable();
    updateCountryFilter();

  } catch (error) {
    table.innerHTML = `
      <tr>
        <td colspan="6" class="empty-cell">
          ${escapeHTML(error.message)}
        </td>
      </tr>
    `;

    showToast(error.message, "error");

  } finally {
    isLoadingChannels = false;

    if (refreshButton) {
      setButtonLoading(
        refreshButton,
        false,
        "Refresh"
      );
    }
  }
}

/* =====================================================
   DASHBOARD OVERVIEW
===================================================== */

function renderDashboard() {
  const active = channels.filter(channel =>
    channel.enabled === true &&
    channel.rightsConfirmed === true
  );

  const countries = new Set(
    channels
      .map(channel => channel.country)
      .filter(Boolean)
  );

  $("#totalChannels").textContent = channels.length;
  $("#activeChannels").textContent = active.length;
  $("#totalCountries").textContent = countries.size;

  const recent = [...channels]
    .sort((a, b) =>
      String(b.updatedAt || b.createdAt || "")
        .localeCompare(
          String(a.updatedAt || a.createdAt || "")
        )
    )
    .slice(0, 5);

  $("#recentChannels").innerHTML = recent.length
    ? recent.map(channel => `
        <tr>
          <td>${renderChannelName(channel)}</td>

          <td>
            ${escapeHTML(channel.country)}
          </td>

          <td>
            <span class="status ${
              channel.enabled && channel.rightsConfirmed
                ? "active"
                : "disabled"
            }">
              ${
                channel.enabled && channel.rightsConfirmed
                  ? "ACTIVE"
                  : "DISABLED"
              }
            </span>
          </td>
        </tr>
      `).join("")
    : `
      <tr>
        <td colspan="3" class="empty-cell">
          No channels added yet.
        </td>
      </tr>
    `;

  attachImageFallbacks($("#recentChannels"));
}

/* =====================================================
   CHANNEL DISPLAY
===================================================== */

function renderChannelName(channel) {
  const logo = safeImageURL(channel.logo);

  const fallbackText = (
    channel.shortName ||
    channel.name ||
    "TV"
  ).substring(0, 3);

  const image = logo
    ? `
      <img
        class="channel-logo"
        src="${escapeHTML(logo)}"
        alt=""
        loading="lazy"
      >
    `
    : `
      <div class="channel-fallback">
        ${escapeHTML(fallbackText)}
      </div>
    `;

  return `
    <div class="channel-cell">
      ${image}

      <div>
        <strong>
          ${escapeHTML(channel.name)}
        </strong>

        <small>
          ${escapeHTML(channel.sourceName || "Unknown source")}
        </small>
      </div>
    </div>
  `;
}

function attachImageFallbacks(container) {
  if (!container) return;

  container.querySelectorAll("img.channel-logo").forEach(image => {
    image.addEventListener("error", () => {
      const fallback = document.createElement("div");

      fallback.className = "channel-fallback";
      fallback.textContent = "TV";

      image.replaceWith(fallback);

    }, { once: true });
  });
}

/* =====================================================
   COUNTRY FILTER
===================================================== */

function updateCountryFilter() {
  const select = $("#countryFilter");
  const current = select.value;

  const countries = [
    ...new Set(
      channels
        .map(channel => channel.country)
        .filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b));

  select.innerHTML = `
    <option value="">All countries</option>

    ${countries.map(country => `
      <option value="${escapeHTML(country)}">
        ${escapeHTML(country)}
      </option>
    `).join("")}
  `;

  if (countries.includes(current)) {
    select.value = current;
  }
}

/* =====================================================
   CHANNEL FILTERING
===================================================== */

function getFilteredChannels() {
  const search = $("#channelSearch")
    .value
    .trim()
    .toLowerCase();

  const country = $("#countryFilter").value;
  const status = $("#statusFilter").value;

  return channels.filter(channel => {
    const matchesSearch = [
      channel.name,
      channel.shortName,
      channel.country,
      channel.category,
      channel.sourceName
    ].some(value =>
      String(value || "")
        .toLowerCase()
        .includes(search)
    );

    const matchesCountry =
      !country || channel.country === country;

    const isActive =
      channel.enabled === true &&
      channel.rightsConfirmed === true;

    const matchesStatus =
      !status ||
      (status === "active" && isActive) ||
      (status === "disabled" && !isActive);

    return (
      matchesSearch &&
      matchesCountry &&
      matchesStatus
    );
  });
}

/* =====================================================
   CHANNEL TABLE
===================================================== */

function renderChannelTable() {
  const table = $("#channelTable");
  const filtered = getFilteredChannels();

  $("#tableCount").textContent =
    filtered.length +
    " of " +
    channels.length +
    " channels";

  if (!filtered.length) {
    table.innerHTML = `
      <tr>
        <td colspan="6" class="empty-cell">
          No matching channels found.
        </td>
      </tr>
    `;

    return;
  }

  table.innerHTML = filtered.map(channel => {
    const isActive =
      channel.enabled === true &&
      channel.rightsConfirmed === true;

    return `
      <tr>
        <td>
          ${renderChannelName(channel)}
        </td>

        <td>
          ${escapeHTML(channel.country)}
        </td>

        <td>
          ${escapeHTML(channel.category)}
        </td>

        <td>
          <span class="status ${
            isActive ? "active" : "disabled"
          }">
            ${isActive ? "ACTIVE" : "DISABLED"}
          </span>
        </td>

        <td>
          ${channel.featured ? "Yes" : "No"}
        </td>

        <td>
          <div class="action-group">

            <button
              type="button"
              class="action-btn"
              data-action="edit"
              data-id="${escapeHTML(channel.id)}"
            >
              Edit
            </button>

            <button
              type="button"
              class="action-btn delete"
              data-action="delete"
              data-id="${escapeHTML(channel.id)}"
            >
              Delete
            </button>

          </div>
        </td>
      </tr>
    `;
  }).join("");

  attachImageFallbacks(table);
}

/* =====================================================
   NAVIGATION
===================================================== */

function showView(viewName) {
  document.querySelectorAll(".view").forEach(view => {
    view.classList.remove("active");
  });

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.view === viewName
    );
  });

  const view = $("#" + viewName + "View");

  if (view) {
    view.classList.add("active");
  }

  $("#pageHeading").textContent =
    viewName === "channels"
      ? "Channels"
      : "Overview";

  closeSidebar();
}

function closeSidebar() {
  $("#sidebar").classList.remove("open");
}

/* =====================================================
   CHANNEL MODAL
===================================================== */

function openModal(channel = null) {
  if (!channelForm) return;

  channelForm.reset();

  $("#channelError").textContent = "";
  $("#channelId").value = "";

  $("#channelEnabled").checked = true;
  $("#channelFeatured").checked = false;
  $("#rightsConfirmed").checked = false;

  if (channel) {
    $("#modalTitle").textContent = "Edit Channel";

    $("#channelId").value = channel.id || "";
    $("#channelName").value = channel.name || "";
    $("#shortName").value = channel.shortName || "";
    $("#channelCountry").value = channel.country || "";
    $("#channelCategory").value = channel.category || "";
    $("#streamUrl").value = channel.streamUrl || "";
    $("#logoUrl").value = channel.logo || "";
    $("#sourceName").value = channel.sourceName || "";
    $("#sourceUrl").value = channel.sourceUrl || "";

    $("#channelEnabled").checked =
      channel.enabled === true;

    $("#channelFeatured").checked =
      channel.featured === true;

    $("#rightsConfirmed").checked =
      channel.rightsConfirmed === true;

  } else {
    $("#modalTitle").textContent = "Add Channel";
  }

  channelModal.classList.remove("hidden");

  document.body.style.overflow = "hidden";

  $("#channelName").focus();
}

function closeModal() {
  if (!channelModal) return;

  channelModal.classList.add("hidden");

  document.body.style.overflow = "";

  if (channelForm) {
    channelForm.reset();
  }

  if ($("#channelError")) {
    $("#channelError").textContent = "";
  }
}

/* =====================================================
   FORM DATA
===================================================== */

function getChannelFormData() {
  return {
    name: $("#channelName").value.trim(),

    shortName: $("#shortName").value.trim(),

    country: $("#channelCountry").value.trim(),

    category: $("#channelCategory").value.trim(),

    streamUrl: $("#streamUrl").value.trim(),

    logo: $("#logoUrl").value.trim(),

    sourceName: $("#sourceName").value.trim(),

    sourceUrl: $("#sourceUrl").value.trim(),

    enabled: $("#channelEnabled").checked,

    featured: $("#channelFeatured").checked,

    rightsConfirmed: $("#rightsConfirmed").checked
  };
}

/* =====================================================
   FORM VALIDATION
===================================================== */

function validateChannelForm(data) {
  if (
    !data.name ||
    !data.country ||
    !data.category
  ) {
    return "Please complete all required channel information.";
  }

  if (
    !data.streamUrl ||
    !data.sourceUrl ||
    !data.sourceName
  ) {
    return "Stream URL, source name and source website are required.";
  }

  if (!safeChannelURL(data.streamUrl)) {
    return "Stream URL must be a valid HTTPS URL.";
  }

  if (!safeChannelURL(data.sourceUrl)) {
    return "Source website must be a valid HTTPS URL.";
  }

  if (
    data.logo &&
    !safeImageURL(data.logo)
  ) {
    return "Logo URL must be a valid HTTPS URL.";
  }

  if (!data.rightsConfirmed) {
    return "Please confirm that you have permission to publish this stream.";
  }

  return null;
}

/* =====================================================
   SAVE CHANNEL
===================================================== */

async function saveChannel(event) {
  event.preventDefault();

  if (isSaving) return;

  const data = getChannelFormData();
  const error = validateChannelForm(data);

  if (error) {
    $("#channelError").textContent = error;
    return;
  }

  const id = $("#channelId").value;
  const button = $("#saveChannelButton");

  isSaving = true;

  setButtonLoading(
    button,
    true,
    "Saving..."
  );

  $("#channelError").textContent = "";

  try {
    if (id) {
      await apiRequest(
        "/admin/channels/" + encodeURIComponent(id),
        {
          method: "PUT",
          body: JSON.stringify(data)
        }
      );

      showToast("Channel updated successfully.");

    } else {
      await apiRequest("/admin/channels", {
        method: "POST",
        body: JSON.stringify(data)
      });

      showToast("Channel added successfully.");
    }

    closeModal();

    await loadChannels();

  } catch (error) {
    $("#channelError").textContent = error.message;

  } finally {
    isSaving = false;

    setButtonLoading(
      button,
      false,
      "Save Channel"
    );
  }
}

/* =====================================================
   DELETE CHANNEL
===================================================== */

async function deleteChannel(id) {
  const channel = channels.find(item =>
    String(item.id) === String(id)
  );

  if (!channel) return;

  const confirmed = window.confirm(
    "Delete channel '" +
    channel.name +
    "'?\n\nThis action cannot be undone."
  );

  if (!confirmed) return;

  try {
    await apiRequest(
      "/admin/channels/" + encodeURIComponent(id),
      {
        method: "DELETE"
      }
    );

    showToast("Channel deleted successfully.");

    await loadChannels();

  } catch (error) {
    showToast(error.message, "error");
  }
}

/* =====================================================
   EVENT LISTENERS
===================================================== */

loginForm.addEventListener("submit", event => {
  event.preventDefault();

  const password = $("#password").value;

  if (!password) return;

  login(password);
});

$("#logoutButton").addEventListener("click", () => {
  logout();
});

document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => {
    showView(button.dataset.view);
  });
});

document.querySelectorAll("[data-open-channels]").forEach(button => {
  button.addEventListener("click", () => {
    showView("channels");
  });
});

$("#addChannelButton").addEventListener("click", () => {
  openModal();
});

$("#refreshButton").addEventListener("click", () => {
  loadChannels();
});

$("#mobileMenu").addEventListener("click", () => {
  $("#sidebar").classList.toggle("open");
});

$("#closeModal").addEventListener("click", closeModal);

$("#cancelModal").addEventListener("click", closeModal);

document.querySelectorAll("[data-close-modal]").forEach(element => {
  element.addEventListener("click", closeModal);
});

channelForm.addEventListener("submit", saveChannel);

$("#channelSearch").addEventListener("input", renderChannelTable);

$("#countryFilter").addEventListener("change", renderChannelTable);

$("#statusFilter").addEventListener("change", renderChannelTable);

$("#channelTable").addEventListener("click", event => {
  const button = event.target.closest(
    "button[data-action]"
  );

  if (!button) return;

  const id = button.dataset.id;
  const action = button.dataset.action;

  if (action === "edit") {
    const channel = channels.find(item =>
      String(item.id) === String(id)
    );

    if (channel) {
      openModal(channel);
    }
  }

  if (action === "delete") {
    deleteChannel(id);
  }
});

document.addEventListener("keydown", event => {
  if (
    event.key === "Escape" &&
    !channelModal.classList.contains("hidden")
  ) {
    closeModal();
  }

  if (
    event.key === "Escape" &&
    $("#sidebar").classList.contains("open")
  ) {
    closeSidebar();
  }
});

/* =====================================================
   INITIALIZATION
===================================================== */

async function initializeAdmin() {
  if (adminToken) {
    await verifySession();
  } else {
    showLogin();
  }
}

initializeAdmin();
