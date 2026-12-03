
/* =====================================================
   CAMBO TV ADMIN DASHBOARD
   Version: 3.1.0
   Premium Admin System

   Features:
   - Secure Admin Login
   - Session Verification
   - Cloudflare Worker API v3
   - Channel Management CRUD
   - Search & Country Filters
   - Dashboard Statistics
   - Auto Channel Discovery
   - Candidate Review & Import
   - Mobile Navigation
   - Error Handling
===================================================== */

"use strict";

/* =====================================================
   CONFIGURATION
===================================================== */

const API_BASE = "https://cambo-tv.nang143143.workers.dev/api";
const TOKEN_KEY = "cambo_tv_admin_token";

let adminToken = sessionStorage.getItem(TOKEN_KEY) || "";
let channels = [];
let candidates = [];

let toastTimer = null;
let isSaving = false;
let isLoadingChannels = false;
let isDiscovering = false;
let isImporting = false;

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

function safeURL(value) {
  try {
    const url = new URL(String(value || ""));

    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return "";
    }

    return url.href;
  } catch {
    return "";
  }
}

function safeChannelURL(value) {
  return Boolean(safeURL(value));
}

function setText(selector, value) {
  const element = $(selector);

  if (element) {
    element.textContent = String(value ?? "");
  }
}

/* =====================================================
   NOTIFICATIONS
===================================================== */

function showToast(message, type = "success") {
  const toast = $("#toast");

  if (!toast) return;

  toast.textContent = message;
  toast.className = "toast show";

  if (type === "error") {
    toast.classList.add("error");
  }

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.className = "toast";
  }, 4000);
}

/* =====================================================
   BUTTON LOADING
===================================================== */

function setButtonLoading(button, loading, message = "Please wait...") {
  if (!button) return;

  if (loading) {
    if (!button.dataset.originalHTML) {
      button.dataset.originalHTML = button.innerHTML;
    }

    button.disabled = true;
    button.textContent = message;

  } else {
    button.disabled = false;

    if (button.dataset.originalHTML) {
      button.innerHTML = button.dataset.originalHTML;
      delete button.dataset.originalHTML;
    }
  }
}

/* =====================================================
   API REQUEST
===================================================== */

async function apiRequest(path, options = {}) {
  const headers = {
    Accept: "application/json",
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
  } catch (error) {
    throw new Error(
      "Cannot connect to CAMBO TV API. Check your internet connection."
    );
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      "Invalid API response. Please check the Worker deployment."
    );
  }

  if (!response.ok || data.success === false) {
    if (
      response.status === 401 &&
      path !== "/admin/login"
    ) {
      clearSession();

      showLogin();

      showToast(
        "Session expired. Please sign in again.",
        "error"
      );
    }

    throw new Error(
      data.error ||
      data.message ||
      "Request failed (" + response.status + ")."
    );
  }

  return data;
}

/* =====================================================
   SESSION MANAGEMENT
===================================================== */

function saveSession(token) {
  adminToken = token;

  sessionStorage.setItem(
    TOKEN_KEY,
    token
  );
}

function clearSession() {
  adminToken = "";

  sessionStorage.removeItem(TOKEN_KEY);
}

/* =====================================================
   LOGIN
===================================================== */

async function login(password) {
  const button = $("#loginButton");

  if (!password) {
    loginError.textContent = "Please enter your password.";
    return;
  }

  setButtonLoading(button, true, "Signing in...");

  loginError.textContent = "";

  try {
    const result = await apiRequest("/admin/login", {
      method: "POST",
      body: JSON.stringify({ password })
    });

    if (!result.token) {
      throw new Error(
        "Login response does not contain an administrator token."
      );
    }

    saveSession(result.token);

    $("#password").value = "";

    const verified = await verifySession();

    if (!verified) {
      throw new Error(
        "Administrator session verification failed."
      );
    }

    showToast("Welcome to CAMBO TV Admin.");

  } catch (error) {
    clearSession();

    showLogin();

    loginError.textContent = error.message;

  } finally {
    setButtonLoading(button, false);
  }
}

/* =====================================================
   VERIFY SESSION
===================================================== */

async function verifySession() {
  if (!adminToken) {
    showLogin();
    return false;
  }

  try {
    const result = await apiRequest("/admin/me");

    if (result.success !== true) {
      throw new Error("Invalid administrator session.");
    }

    showDashboard();

    await loadChannels();

    return true;

  } catch (error) {
    clearSession();

    showLogin();

    return false;
  }
}

/* =====================================================
   SCREEN CONTROL
===================================================== */

function showLogin() {
  if (loginScreen) {
    loginScreen.classList.remove("hidden");
  }

  if (dashboard) {
    dashboard.classList.add("hidden");
  }

  document.body.style.overflow = "";
}

function showDashboard() {
  if (!adminToken) {
    showLogin();
    return;
  }

  if (loginScreen) {
    loginScreen.classList.add("hidden");
  }

  if (dashboard) {
    dashboard.classList.remove("hidden");
  }

  showView("overview");
}

function logout(showMessage = true) {
  clearSession();

  channels = [];
  candidates = [];

  closeModal();
  closeSidebar();
  showLogin();

  renderDashboard();
  renderChannelTable();

  if (showMessage) {
    showToast("You have signed out.");
  }
}

/* =====================================================
   DASHBOARD NAVIGATION
===================================================== */

function showView(viewName) {
  const allowedViews = [
    "overview",
    "channels",
    "discovery"
  ];

  if (!allowedViews.includes(viewName)) {
    viewName = "overview";
  }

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

  const headings = {
    overview: "Overview",
    channels: "Channels",
    discovery: "Auto Discovery"
  };

  setText("#pageHeading", headings[viewName]);

  closeSidebar();
}

function closeSidebar() {
  const sidebar = $("#sidebar");

  if (sidebar) {
    sidebar.classList.remove("open");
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

  if (table) {
    table.innerHTML = `
      <tr>
        <td colspan="6" class="empty-cell">
          Loading channels...
        </td>
      </tr>
    `;
  }

  setButtonLoading(refreshButton, true, "Refreshing...");

  try {
    const result = await apiRequest("/admin/channels");

    channels = Array.isArray(result.channels)
      ? result.channels
      : [];

    renderDashboard();
    renderChannelTable();
    updateCountryFilter();

  } catch (error) {
    if (table) {
      table.innerHTML = `
        <tr>
          <td colspan="6" class="empty-cell">
            ${escapeHTML(error.message)}
          </td>
        </tr>
      `;
    }

    showToast(error.message, "error");

  } finally {
    isLoadingChannels = false;

    setButtonLoading(refreshButton, false);
  }
}

/* =====================================================
   DASHBOARD STATISTICS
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

  setText("#totalChannels", channels.length);
  setText("#activeChannels", active.length);
  setText("#totalCountries", countries.size);

  const recent = [...channels]
    .sort((a, b) =>
      String(b.updatedAt || b.createdAt || "")
        .localeCompare(
          String(a.updatedAt || a.createdAt || "")
        )
    )
    .slice(0, 5);

  const container = $("#recentChannels");

  if (!container) return;

  container.innerHTML = recent.length
    ? recent.map(channel => {
        const isActive =
          channel.enabled === true &&
          channel.rightsConfirmed === true;

        return `
          <tr>
            <td>${renderChannelName(channel)}</td>

            <td>${escapeHTML(channel.country)}</td>

            <td>
              <span class="status ${
                isActive ? "active" : "disabled"
              }">
                ${isActive ? "ACTIVE" : "DISABLED"}
              </span>
            </td>
          </tr>
        `;
      }).join("")
    : `
      <tr>
        <td colspan="3" class="empty-cell">
          No channels added yet.
        </td>
      </tr>
    `;

  attachImageFallbacks(container);
}

/* =====================================================
   CHANNEL DISPLAY
===================================================== */

function renderChannelName(channel) {
  const logo = safeURL(channel.logo);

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
        <strong>${escapeHTML(channel.name)}</strong>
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

  if (!select) return;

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
  const search = ($("#channelSearch")?.value || "")
    .trim()
    .toLowerCase();

  const country = $("#countryFilter")?.value || "";
  const status = $("#statusFilter")?.value || "";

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

  if (!table) return;

  const filtered = getFilteredChannels();

  setText(
    "#tableCount",
    filtered.length + " of " + channels.length + " channels"
  );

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
        <td>${renderChannelName(channel)}</td>

        <td>${escapeHTML(channel.country)}</td>

        <td>${escapeHTML(channel.category)}</td>

        <td>
          <span class="status ${
            isActive ? "active" : "disabled"
          }">
            ${isActive ? "ACTIVE" : "DISABLED"}
          </span>
        </td>

        <td>${channel.featured ? "Yes" : "No"}</td>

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
   CHANNEL MODAL
===================================================== */

function openModal(channel = null) {
  if (!channelForm || !channelModal) return;

  channelForm.reset();

  setText("#channelError", "");

  $("#channelId").value = "";

  $("#channelEnabled").checked = true;
  $("#channelFeatured").checked = false;
  $("#rightsConfirmed").checked = false;

  if (channel) {
    setText("#modalTitle", "Edit Channel");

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
    setText("#modalTitle", "Add Channel");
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

  setText("#channelError", "");
}

/* =====================================================
   CHANNEL FORM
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

function validateChannelForm(data) {
  if (!data.name || !data.country || !data.category) {
    return "Please complete all required channel information.";
  }

  if (!data.streamUrl || !data.sourceUrl || !data.sourceName) {
    return "Stream URL, source name and source website are required.";
  }

  if (!safeChannelURL(data.streamUrl)) {
    return "Stream URL must be a valid HTTPS URL.";
  }

  if (!safeChannelURL(data.sourceUrl)) {
    return "Source website must be a valid HTTPS URL.";
  }

  if (data.logo && !safeURL(data.logo)) {
    return "Logo URL must be a valid HTTPS URL.";
  }

  if (!data.rightsConfirmed) {
    return "Please confirm broadcasting permission.";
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
    setText("#channelError", error);
    return;
  }

  const id = $("#channelId").value;
  const button = $("#saveChannelButton");

  isSaving = true;

  setButtonLoading(button, true, "Saving...");

  setText("#channelError", "");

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
    setText("#channelError", error.message);

  } finally {
    isSaving = false;

    setButtonLoading(button, false);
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
      { method: "DELETE" }
    );

    showToast("Channel deleted successfully.");

    await loadChannels();

  } catch (error) {
    showToast(error.message, "error");
  }
}

/* =====================================================
   AUTO DISCOVERY
===================================================== */

function renderDiscoveryStats(metadata, candidateCount, pending) {
  setText(
    "#metadataChannelCount",
    metadata === undefined || metadata === null ? "—" : metadata
  );

  setText("#candidateChannelCount", candidateCount);
  setText("#pendingChannelCount", pending);
}

function renderCandidates() {
  const table = $("#candidateTable");

  if (!table) return;

  setText(
    "#candidateCount",
    candidates.length + " candidates"
  );

  if (!candidates.length) {
    table.innerHTML = `
      <tr>
        <td colspan="7" class="empty-cell">
          No candidates found. Select a country and discover channels.
        </td>
      </tr>
    `;

    return;
  }

  table.innerHTML = candidates.map(candidate => {
    const sourceURL = safeURL(candidate.sourceUrl);
    const streamURL = safeURL(candidate.streamUrl);

    return `
      <tr>
        <td>
          <strong>${escapeHTML(candidate.name)}</strong>
          <small>${escapeHTML(candidate.shortName || "")}</small>
        </td>

        <td>${escapeHTML(candidate.country || candidate.countryCode)}</td>

        <td>${escapeHTML(candidate.category || "General")}</td>

        <td>${escapeHTML(candidate.quality || "Unknown")}</td>

        <td>
          ${
            streamURL
              ? '<span class="status active">AVAILABLE</span>'
              : '<span class="status disabled">NO STREAM</span>'
          }
        </td>

        <td>
          ${
            sourceURL
              ? `<a href="${escapeHTML(sourceURL)}"
                   target="_blank"
                   rel="noopener noreferrer">View Source</a>`
              : escapeHTML(candidate.sourceName || "Unknown")
          }
        </td>

        <td>
          <button
            type="button"
            class="action-btn"
            data-discovery-action="import"
            data-id="${escapeHTML(candidate.candidateId)}"
            ${!streamURL ? "disabled" : ""}
          >
            Import
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

async function loadDiscoveryCandidates() {
  if (!adminToken) return;

  const table = $("#candidateTable");

  if (table && candidates.length === 0) {
    table.innerHTML = `
      <tr>
        <td colspan="7" class="empty-cell">
          Loading candidates...
        </td>
      </tr>
    `;
  }

  try {
    const result = await apiRequest(
      "/admin/discover/candidates"
    );

    candidates = Array.isArray(result.candidates)
      ? result.candidates
      : [];

    renderCandidates();

    renderDiscoveryStats(
      $("#metadataChannelCount")?.textContent === "—"
        ? null
        : $("#metadataChannelCount")?.textContent,
      candidates.length,
      candidates.filter(item =>
        item.rightsStatus === "pending"
      ).length
    );

  } catch (error) {
    if (table) {
      table.innerHTML = `
        <tr>
          <td colspan="7" class="empty-cell">
            ${escapeHTML(error.message)}
          </td>
        </tr>
      `;
    }

    showToast(error.message, "error");
  }
}

async function discoverChannels() {
  if (isDiscovering || !adminToken) return;

  const button = $("#discoverButton");
  const country = $("#discoveryCountry")?.value || "KH";

  isDiscovering = true;

  setButtonLoading(button, true, "Discovering...");

  const table = $("#candidateTable");

  if (table) {
    table.innerHTML = `
      <tr>
        <td colspan="7" class="empty-cell">
          Searching public channel directory...
        </td>
      </tr>
    `;
  }

  try {
    const result = await apiRequest(
      "/admin/discover?country=" + encodeURIComponent(country)
    );

    candidates = Array.isArray(result.candidates)
      ? result.candidates
      : [];

    renderCandidates();

    renderDiscoveryStats(
      result.totalMetadataChannels ?? "—",
      result.totalCandidates ?? candidates.length,
      result.pendingApproval ?? candidates.length
    );

    showToast(
      candidates.length
        ? "Discovery completed. Review the candidates."
        : "Discovery completed. No candidates found."
    );

  } catch (error) {
    if (table) {
      table.innerHTML = `
        <tr>
          <td colspan="7" class="empty-cell">
            ${escapeHTML(error.message)}
          </td>
        </tr>
      `;
    }

    showToast(error.message, "error");

  } finally {
    isDiscovering = false;

    setButtonLoading(button, false);
  }
}

/* =====================================================
   IMPORT DISCOVERY CANDIDATE
===================================================== */

async function importCandidate(candidateId) {
  if (isImporting || !adminToken) return;

  const candidate = candidates.find(item =>
    String(item.candidateId) === String(candidateId)
  );

  if (!candidate) {
    showToast("Candidate not found.", "error");
    return;
  }

  if (!safeChannelURL(candidate.streamUrl)) {
    showToast("This candidate does not have a valid HTTPS stream.", "error");
    return;
  }

  const confirmed = window.confirm(
    "Import " + candidate.name + "?\n\n" +
    "IMPORTANT:\n" +
    "Confirm that you have verified the broadcasting rights " +
    "or have permission from the broadcaster.\n\n" +
    "The imported channel will remain DISABLED until reviewed."
  );

  if (!confirmed) return;

  isImporting = true;

  try {
    await apiRequest("/admin/discover/import", {
      method: "POST",
      body: JSON.stringify({
        candidateId: candidateId,
        rightsConfirmed: true
      })
    });

    showToast(
      "Channel imported. It remains disabled until reviewed."
    );

    await Promise.all([
      loadChannels(),
      loadDiscoveryCandidates()
    ]);

  } catch (error) {
    showToast(error.message, "error");

  } finally {
    isImporting = false;
  }
}

/* =====================================================
   EVENT LISTENERS
===================================================== */

function bindEvents() {

  /* LOGIN */

  loginForm?.addEventListener("submit", event => {
    event.preventDefault();

    login($("#password").value);
  });

  /* LOGOUT */

  $("#logoutButton")?.addEventListener("click", () => {
    logout();
  });

  /* NAVIGATION */

  document.querySelectorAll(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
      showView(button.dataset.view);

      if (button.dataset.view === "discovery") {
        loadDiscoveryCandidates();
      }
    });
  });

  document.querySelectorAll("[data-open-channels]").forEach(button => {
    button.addEventListener("click", () => {
      showView("channels");
    });
  });

  /* MOBILE */

  $("#mobileMenu")?.addEventListener("click", () => {
    $("#sidebar")?.classList.toggle("open");
  });

  /* CHANNELS */

  $("#addChannelButton")?.addEventListener("click", () => {
    openModal();
  });

  $("#refreshButton")?.addEventListener("click", () => {
    loadChannels();
  });

  $("#channelSearch")?.addEventListener("input", renderChannelTable);

  $("#countryFilter")?.addEventListener("change", renderChannelTable);

  $("#statusFilter")?.addEventListener("change", renderChannelTable);

  /* CHANNEL TABLE ACTIONS */

  $("#channelTable")?.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = button.dataset.id;

    if (button.dataset.action === "edit") {
      const channel = channels.find(item =>
        String(item.id) === String(id)
      );

      if (channel) openModal(channel);
    }

    if (button.dataset.action === "delete") {
      deleteChannel(id);
    }
  });

  /* DISCOVERY */

  $("#discoverButton")?.addEventListener("click", discoverChannels);

  $("#reloadCandidatesButton")?.addEventListener(
    "click",
    loadDiscoveryCandidates
  );

  $("#candidateTable")?.addEventListener("click", event => {
    const button = event.target.closest(
      "button[data-discovery-action='import']"
    );

    if (!button || button.disabled) return;

    importCandidate(button.dataset.id);
  });

  /* MODAL */

  $("#closeModal")?.addEventListener("click", closeModal);

  $("#cancelModal")?.addEventListener("click", closeModal);

  document.querySelectorAll("[data-close-modal]").forEach(element => {
    element.addEventListener("click", closeModal);
  });

  channelForm?.addEventListener("submit", saveChannel);

  /* KEYBOARD */

  document.addEventListener("keydown", event => {
    if (
      event.key === "Escape" &&
      channelModal &&
      !channelModal.classList.contains("hidden")
    ) {
      closeModal();
    }

    if (
      event.key === "Escape" &&
      $("#sidebar")?.classList.contains("open")
    ) {
      closeSidebar();
    }
  });
}

/* =====================================================
   INITIALIZATION
===================================================== */

async function initializeAdmin() {
  bindEvents();

  if (adminToken) {
    await verifySession();
  } else {
    showLogin();
  }
}

initializeAdmin();
