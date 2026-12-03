
/* =====================================================
   CAMBO TV — ADMIN DASHBOARD
   Version: 3.0.0

   Features:
   - Secure Admin Login
   - Session Verification
   - Channel CRUD
   - Dashboard Statistics
   - Search / Country / Status Filters
   - Auto Channel Discovery
   - Candidate Review and Import
   - Responsive Navigation
   - Safe HTML Rendering
===================================================== */

"use strict";

/* =====================================================
   CONFIGURATION
===================================================== */

const API_BASE = "https://cambo-tv.nang143143.workers.dev/api";
const TOKEN_KEY = "cambo_tv_admin_token";

const API = {
  login: `${API_BASE}/admin/login`,
  me: `${API_BASE}/admin/me`,
  channels: `${API_BASE}/admin/channels`,
  discover: `${API_BASE}/admin/discover`,
  candidates: `${API_BASE}/admin/discover/candidates`,
  importCandidate: `${API_BASE}/admin/discover/import`
};

/* =====================================================
   STATE
===================================================== */

let adminToken = localStorage.getItem(TOKEN_KEY) || "";
let channels = [];
let candidates = [];
let currentView = "overview";
let isSaving = false;
let isDiscovering = false;

/* =====================================================
   DOM HELPERS
===================================================== */

const $ = (selector) => document.querySelector(selector);

const $$ = (selector) => Array.from(document.querySelectorAll(selector));

function getElement(id) {
  return document.getElementById(id);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function showElement(element) {
  if (element) element.classList.remove("hidden");
}

function hideElement(element) {
  if (element) element.classList.add("hidden");
}

function setText(id, value) {
  const element = getElement(id);
  if (element) element.textContent = String(value ?? "");
}

function setButtonLoading(button, loading, loadingText, normalText) {
  if (!button) return;

  button.disabled = loading;

  if (loading) {
    button.dataset.originalText = button.innerHTML;
    button.textContent = loadingText || "Please wait...";
  } else {
    button.innerHTML = button.dataset.originalText || normalText || "Submit";
    delete button.dataset.originalText;
  }
}

function showToast(message, type = "success") {
  const toast = getElement("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.className = `toast show ${type}`;

  window.clearTimeout(showToast.timer);

  showToast.timer = window.setTimeout(() => {
    toast.className = "toast";
  }, 3500);
}

function showError(id, message) {
  const element = getElement(id);
  if (!element) return;

  element.textContent = message || "";
}

function clearError(id) {
  showError(id, "");
}

function formatCountry(country) {
  return String(country || "Unknown").trim();
}

function isEnabled(channel) {
  return channel.enabled === true || channel.status === "active";
}

/* =====================================================
   API REQUEST
===================================================== */

async function apiRequest(url, options = {}) {
  const headers = {
    "Accept": "application/json",
    ...(options.headers || {})
  };

  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (adminToken) {
    headers.Authorization = `Bearer ${adminToken}`;
  }

  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers
    });
  } catch (error) {
    throw new Error(
      "មិនអាចភ្ជាប់ទៅ CAMBO TV API បានទេ។ សូមពិនិត្យ Internet និង Worker។"
    );
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(`API returned an invalid response (${response.status}).`);
  }

  if (response.status === 401 || response.status === 403) {
    const error = new Error(
      data.message || data.error || "Session ផុតកំណត់ ឬមិនមានសិទ្ធិចូលប្រើ។"
    );

    error.status = response.status;
    throw error;
  }

  if (!response.ok || data.success === false) {
    throw new Error(
      data.message ||
      data.error ||
      `Request failed (${response.status})`
    );
  }

  return data;
}

/* =====================================================
   LOGIN / SESSION
===================================================== */

function showLogin() {
  showElement(getElement("loginScreen"));
  hideElement(getElement("dashboard"));
}

function showDashboard() {
  hideElement(getElement("loginScreen"));
  showElement(getElement("dashboard"));
}

async function handleLogin(event) {
  event.preventDefault();

  const passwordInput = getElement("password");
  const button = getElement("loginButton");

  const password = passwordInput?.value || "";

  clearError("loginError");

  if (!password.trim()) {
    showError("loginError", "សូមបញ្ចូល Administrator Password។");
    return;
  }

  setButtonLoading(button, true, "Signing in...");

  try {
    const result = await apiRequest(API.login, {
      method: "POST",
      body: JSON.stringify({ password })
    });

    const token =
      result.token ||
      result.accessToken ||
      result.session?.token;

    if (!token) {
      throw new Error("API មិនបានផ្ញើ Admin Token មកវិញទេ។");
    }

    adminToken = token;
    localStorage.setItem(TOKEN_KEY, adminToken);

    passwordInput.value = "";

    showDashboard();
    showToast("Admin Login បានជោគជ័យ។");

    await initializeDashboard();

  } catch (error) {
    adminToken = "";
    localStorage.removeItem(TOKEN_KEY);

    showLogin();
    showError("loginError", error.message);
  } finally {
    setButtonLoading(button, false);
  }
}

async function verifySession() {
  if (!adminToken) return false;

  try {
    await apiRequest(API.me, {
      method: "GET"
    });

    return true;

  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      adminToken = "";
      localStorage.removeItem(TOKEN_KEY);
      return false;
    }

    showToast(error.message, "error");
    return false;
  }
}

function logout(showMessage = true) {
  adminToken = "";
  localStorage.removeItem(TOKEN_KEY);

  channels = [];
  candidates = [];

  showLogin();

  if (showMessage) {
    showToast("អ្នកបាន Sign Out ហើយ។");
  }
}

/* =====================================================
   DASHBOARD INITIALIZATION
===================================================== */

async function initializeDashboard() {
  showDashboard();

  await loadChannels();

  setView("overview");
}

async function loadChannels() {
  const table = getElement("channelTable");
  const recent = getElement("recentChannels");

  if (table) {
    table.innerHTML = `
      <tr>
        <td colspan="6" class="empty-cell">Loading channels...</td>
      </tr>
    `;
  }

  try {
    const result = await apiRequest(API.channels, {
      method: "GET"
    });

    channels = Array.isArray(result.channels)
      ? result.channels
      : [];

    renderDashboardStats();
    renderRecentChannels();
    renderChannelTable();
    populateCountryFilter();

    return channels;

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

    if (recent) {
      recent.innerHTML = `
        <tr>
          <td colspan="3" class="empty-cell">
            Unable to load channels.
          </td>
        </tr>
      `;
    }

    showToast(error.message, "error");

    return [];
  }
}

/* =====================================================
   DASHBOARD STATISTICS
===================================================== */

function renderDashboardStats() {
  const total = channels.length;
  const active = channels.filter(isEnabled).length;

  const countries = new Set(
    channels
      .map(channel => formatCountry(channel.country))
      .filter(country => country !== "Unknown")
  );

  setText("totalChannels", total);
  setText("activeChannels", active);
  setText("totalCountries", countries.size);
}

/* =====================================================
   RECENT CHANNELS
===================================================== */

function renderRecentChannels() {
  const tbody = getElement("recentChannels");
  if (!tbody) return;

  const recent = [...channels].slice(-5).reverse();

  if (!recent.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="3" class="empty-cell">
          No channels have been added yet.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = recent.map(channel => `
    <tr>
      <td>
        <strong>${escapeHTML(channel.name)}</strong>
      </td>
      <td>${escapeHTML(channel.country)}</td>
      <td>
        <span class="status-badge ${isEnabled(channel) ? "active" : "disabled"}">
          ${isEnabled(channel) ? "Active" : "Disabled"}
        </span>
      </td>
    </tr>
  `).join("");
}

/* =====================================================
   COUNTRY FILTER
===================================================== */

function populateCountryFilter() {
  const select = getElement("countryFilter");
  if (!select) return;

  const selected = select.value;

  const countries = [...new Set(
    channels
      .map(channel => formatCountry(channel.country))
      .filter(country => country !== "Unknown")
  )].sort();

  select.innerHTML = `
    <option value="">All countries</option>
    ${countries.map(country => `
      <option value="${escapeHTML(country)}">
        ${escapeHTML(country)}
      </option>
    `).join("")}
  `;

  if (countries.includes(selected)) {
    select.value = selected;
  }
}

/* =====================================================
   CHANNEL TABLE
===================================================== */

function getFilteredChannels() {
  const search = (
    getElement("channelSearch")?.value || ""
  ).trim().toLowerCase();

  const country = getElement("countryFilter")?.value || "";
  const status = getElement("statusFilter")?.value || "";

  return channels.filter(channel => {
    const matchesSearch = [
      channel.name,
      channel.shortName,
      channel.country,
      channel.category
    ].some(value =>
      String(value || "").toLowerCase().includes(search)
    );

    const matchesCountry =
      !country || channel.country === country;

    const matchesStatus =
      !status ||
      (status === "active" && isEnabled(channel)) ||
      (status === "disabled" && !isEnabled(channel));

    return matchesSearch && matchesCountry && matchesStatus;
  });
}

function renderChannelTable() {
  const tbody = getElement("channelTable");
  if (!tbody) return;

  const filtered = getFilteredChannels();

  if (!filtered.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="empty-cell">
          No channels found.
        </td>
      </tr>
    `;
  } else {
    tbody.innerHTML = filtered.map(channel => {
      const id = escapeHTML(channel.id);
      const enabled = isEnabled(channel);

      return `
        <tr>
          <td>
            <div class="channel-cell">
              ${
                channel.logoUrl
                  ? `<img
                      src="${escapeHTML(channel.logoUrl)}"
                      alt=""
                      class="channel-logo"
                      loading="lazy"
                      onerror="this.style.display='none'"
                    >`
                  : ""
              }
              <div>
                <strong>${escapeHTML(channel.name)}</strong>
                <small>${escapeHTML(channel.shortName || "")}</small>
              </div>
            </div>
          </td>

          <td>${escapeHTML(channel.country)}</td>
          <td>${escapeHTML(channel.category)}</td>

          <td>
            <span class="status-badge ${enabled ? "active" : "disabled"}">
              ${enabled ? "Active" : "Disabled"}
            </span>
          </td>

          <td>
            ${channel.featured ? "Yes" : "No"}
          </td>

          <td>
            <div class="table-actions">
              <button
                class="secondary-btn small-btn"
                data-edit-channel="${id}"
                type="button"
              >Edit</button>

              <button
                class="secondary-btn small-btn danger-btn"
                data-delete-channel="${id}"
                type="button"
              >Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  setText(
    "tableCount",
    `${filtered.length} of ${channels.length} channels`
  );
}

/* =====================================================
   CHANNEL MODAL
===================================================== */

function openChannelModal(channel = null) {
  const modal = getElement("channelModal");
  const form = getElement("channelForm");

  if (!modal || !form) return;

  form.reset();

  clearError("channelError");

  setText(
    "modalTitle",
    channel ? "Edit Channel" : "Add Channel"
  );

  setText(
    "saveChannelButton",
    "Save Channel"
  );

  getElement("channelId").value = channel?.id || "";
  getElement("channelName").value = channel?.name || "";
  getElement("shortName").value = channel?.shortName || "";
  getElement("channelCountry").value = channel?.country || "";
  getElement("channelCategory").value = channel?.category || "";
  getElement("streamUrl").value = channel?.streamUrl || "";
  getElement("logoUrl").value = channel?.logoUrl || "";
  getElement("sourceName").value = channel?.sourceName || "";
  getElement("sourceUrl").value = channel?.sourceUrl || "";

  getElement("channelEnabled").checked =
    channel ? isEnabled(channel) : true;

  getElement("channelFeatured").checked =
    channel?.featured === true;

  getElement("rightsConfirmed").checked = false;

  showElement(modal);
  document.body.classList.add("modal-open");
}

function closeChannelModal() {
  hideElement(getElement("channelModal"));
  document.body.classList.remove("modal-open");
  clearError("channelError");
}

/* =====================================================
   CHANNEL FORM
===================================================== */

function getChannelFormData() {
  return {
    name: getElement("channelName").value.trim(),
    shortName: getElement("shortName").value.trim(),
    country: getElement("channelCountry").value,
    category: getElement("channelCategory").value,
    streamUrl: getElement("streamUrl").value.trim(),
    logoUrl: getElement("logoUrl").value.trim(),
    sourceName: getElement("sourceName").value.trim(),
    sourceUrl: getElement("sourceUrl").value.trim(),
    enabled: getElement("channelEnabled").checked,
    featured: getElement("channelFeatured").checked,
    rightsConfirmed: getElement("rightsConfirmed").checked
  };
}

async function saveChannel(event) {
  event.preventDefault();

  if (isSaving) return;

  clearError("channelError");

  const id = getElement("channelId").value.trim();
  const payload = getChannelFormData();

  if (!payload.rightsConfirmed) {
    showError(
      "channelError",
      "សូមបញ្ជាក់ថាអ្នកមានសិទ្ធិផ្សាយ ឬមានការអនុញ្ញាតពីម្ចាស់មាតិកា។"
    );
    return;
  }

  if (!payload.name || !payload.country || !payload.category) {
    showError("channelError", "សូមបំពេញព័ត៌មានដែលមានសញ្ញា * ទាំងអស់។");
    return;
  }

  if (!payload.streamUrl.startsWith("https://")) {
    showError("channelError", "Stream URL ត្រូវតែប្រើ HTTPS។");
    return;
  }

  if (
    !payload.sourceUrl.startsWith("https://")
  ) {
    showError("channelError", "Source Website URL ត្រូវតែប្រើ HTTPS។");
    return;
  }

  const button = getElement("saveChannelButton");

  isSaving = true;
  setButtonLoading(button, true, "Saving...");

  try {
    const url = id
      ? `${API.channels}/${encodeURIComponent(id)}`
      : API.channels;

    const result = await apiRequest(url, {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(payload)
    });

    closeChannelModal();

    showToast(
      result.message ||
      (id ? "Channel updated successfully." : "Channel added successfully.")
    );

    await loadChannels();

  } catch (error) {
    showError("channelError", error.message);
  } finally {
    isSaving = false;
    setButtonLoading(button, false);
  }
}

/* =====================================================
   EDIT CHANNEL
===================================================== */

function editChannel(id) {
  const channel = channels.find(
    item => String(item.id) === String(id)
  );

  if (!channel) {
    showToast("រក Channel នេះមិនឃើញទេ។", "error");
    return;
  }

  openChannelModal(channel);
}

/* =====================================================
   DELETE CHANNEL
===================================================== */

async function deleteChannel(id) {
  const channel = channels.find(
    item => String(item.id) === String(id)
  );

  if (!channel) return;

  const confirmed = window.confirm(
    `តើអ្នកប្រាកដថាចង់លុប "${channel.name}" មែនទេ?`
  );

  if (!confirmed) return;

  try {
    const result = await apiRequest(
      `${API.channels}/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );

    showToast(result.message || "Channel deleted successfully.");

    await loadChannels();

  } catch (error) {
    showToast(error.message, "error");
  }
}

/* =====================================================
   AUTO DISCOVERY
===================================================== */

function setDiscoveryMessage(message) {
  const tbody = getElement("candidateTable");
  if (!tbody) return;

  tbody.innerHTML = `
    <tr>
      <td colspan="7" class="empty-cell">
        ${escapeHTML(message)}
      </td>
    </tr>
  `;
}

function renderDiscoverySummary(data = {}) {
  setText(
    "metadataChannelCount",
    data.totalMetadataChannels ?? "—"
  );

  setText(
    "candidateChannelCount",
    data.totalCandidates ?? candidates.length
  );

  setText(
    "pendingChannelCount",
    data.pendingApproval ?? candidates.length
  );

  setText(
    "candidateCount",
    `${candidates.length} candidates`
  );
}

async function discoverChannels() {
  if (isDiscovering) return;

  const country = getElement("discoveryCountry")?.value || "KH";
  const button = getElement("discoverButton");

  isDiscovering = true;
  setButtonLoading(button, true, "Discovering...");

  setDiscoveryMessage("Searching public channel directory...");

  try {
    const url = `${API.discover}?country=${encodeURIComponent(country)}`;

    const result = await apiRequest(url, {
      method: "GET"
    });

    candidates = Array.isArray(result.candidates)
      ? result.candidates
      : [];

    renderDiscoverySummary(result);
    renderCandidates();

    showToast(
      result.message ||
      `Discovery completed. ${candidates.length} candidates found.`
    );

  } catch (error) {
    candidates = [];
    renderDiscoverySummary();
    setDiscoveryMessage(error.message);
    showToast(error.message, "error");
  } finally {
    isDiscovering = false;
    setButtonLoading(button, false);
  }
}

/* =====================================================
   RELOAD DISCOVERY CANDIDATES
===================================================== */

async function reloadCandidates() {
  const button = getElement("reloadCandidatesButton");

  setButtonLoading(button, true, "Refreshing...");

  try {
    const result = await apiRequest(API.candidates, {
      method: "GET"
    });

    candidates = Array.isArray(result.candidates)
      ? result.candidates
      : [];

    renderDiscoverySummary({
      totalCandidates: result.total ?? candidates.length,
      pendingApproval: candidates.length
    });

    renderCandidates();

    showToast("Candidate list refreshed.");

  } catch (error) {
    showToast(error.message, "error");
    setDiscoveryMessage(error.message);
  } finally {
    setButtonLoading(button, false);
  }
}

/* =====================================================
   RENDER CANDIDATES
===================================================== */

function renderCandidates() {
  const tbody = getElement("candidateTable");
  if (!tbody) return;

  if (!candidates.length) {
    setDiscoveryMessage(
      "No candidates found. Select a country and discover again."
    );
    setText("candidateCount", "0 candidates");
    return;
  }

  tbody.innerHTML = candidates.map(candidate => {
    const id = escapeHTML(candidate.candidateId);
    const imported = candidate.imported === true;

    const streamUrl = String(candidate.streamUrl || "");
    const hasStream = /^https:\/\//i.test(streamUrl);

    return `
      <tr>
        <td>
          <strong>${escapeHTML(candidate.name)}</strong>
          <small>${escapeHTML(candidate.shortName || "")}</small>
        </td>

        <td>
          ${escapeHTML(candidate.country || candidate.countryCode || "Unknown")}
        </td>

        <td>${escapeHTML(candidate.category || "General")}</td>

        <td>${escapeHTML(candidate.quality || "Unknown")}</td>

        <td>
          ${
            hasStream
              ? `<span class="status-badge active">Available</span>`
              : `<span class="status-badge disabled">No stream</span>`
          }
        </td>

        <td>
          ${
            candidate.sourceUrl
              ? `<a href="${escapeHTML(candidate.sourceUrl)}"
                    target="_blank"
                    rel="noopener noreferrer">Source ↗</a>`
              : escapeHTML(candidate.sourceName || "Unknown")
          }
        </td>

        <td>
          ${
            imported
              ? `<span class="status-badge disabled">Imported</span>`
              : `
                <button
                  type="button"
                  class="primary-btn small-btn"
                  data-import-candidate="${id}"
                  ${!hasStream ? "disabled" : ""}
                >
                  Review & Import
                </button>
              `
          }
        </td>
      </tr>
    `;
  }).join("");

  setText("candidateCount", `${candidates.length} candidates`);
}

/* =====================================================
   IMPORT CANDIDATE
===================================================== */

async function importCandidate(candidateId) {
  const candidate = candidates.find(
    item => String(item.candidateId) === String(candidateId)
  );

  if (!candidate) {
    showToast("Candidate not found.", "error");
    return;
  }

  if (!candidate.streamUrl || !candidate.streamUrl.startsWith("https://")) {
    showToast("Candidate មិនមាន HTTPS Stream URL ត្រឹមត្រូវទេ។", "error");
    return;
  }

  const confirmed = window.confirm(
    `Import "${candidate.name}"?\n\n` +
    `Country: ${candidate.country || candidate.countryCode || "Unknown"}\n` +
    `Source: ${candidate.sourceName || "Unknown"}\n\n` +
    `សូមបញ្ជាក់ថាអ្នកបានពិនិត្យ និងមានសិទ្ធិផ្សាយ Stream នេះ។\n\n` +
    `Channel ដែល Import នឹងនៅ Disabled រហូតដល់អ្នកពិនិត្យ និងបើកដោយខ្លួនឯង។`
  );

  if (!confirmed) return;

  try {
    const result = await apiRequest(API.importCandidate, {
      method: "POST",
      body: JSON.stringify({
        candidateId: String(candidateId),
        rightsConfirmed: true
      })
    });

    showToast(
      result.message ||
      "Candidate imported. It remains disabled pending review."
    );

    await Promise.all([
      reloadCandidates(),
      loadChannels()
    ]);

  } catch (error) {
    showToast(error.message, "error");
  }
}

/* =====================================================
   VIEW NAVIGATION
===================================================== */

const VIEW_CONFIG = {
  overview: {
    title: "Overview",
    element: "overviewView"
  },
  channels: {
    title: "Channels",
    element: "channelsView"
  },
  discovery: {
    title: "Auto Discovery",
    element: "discoveryView"
  }
};

function setView(viewName) {
  const config = VIEW_CONFIG[viewName] || VIEW_CONFIG.overview;

  currentView = viewName in VIEW_CONFIG ? viewName : "overview";

  $$(".view").forEach(view => {
    view.classList.remove("active");
  });

  const target = getElement(config.element);

  if (target) {
    target.classList.add("active");
  }

  $$(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.view === currentView
    );
  });

  setText("pageHeading", config.title);

  const sidebar = getElement("sidebar");
  if (sidebar) sidebar.classList.remove("open");

  if (currentView === "channels") {
    renderChannelTable();
  }

  if (currentView === "discovery" && candidates.length === 0) {
    reloadCandidates();
  }
}

/* =====================================================
   MOBILE SIDEBAR
===================================================== */

function toggleMobileMenu() {
  const sidebar = getElement("sidebar");
  if (!sidebar) return;

  sidebar.classList.toggle("open");
}

/* =====================================================
   EVENT LISTENERS
===================================================== */

function bindEvents() {
  getElement("loginForm")?.addEventListener(
    "submit",
    handleLogin
  );

  getElement("logoutButton")?.addEventListener(
    "click",
    () => logout(true)
  );

  getElement("mobileMenu")?.addEventListener(
    "click",
    toggleMobileMenu
  );

  $$(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
      setView(button.dataset.view);
    });
  });

  $$("[data-open-channels]").forEach(button => {
    button.addEventListener("click", () => {
      setView("channels");
    });
  });

  getElement("addChannelButton")?.addEventListener(
    "click",
    () => openChannelModal()
  );

  getElement("refreshButton")?.addEventListener(
    "click",
    loadChannels
  );

  getElement("channelSearch")?.addEventListener(
    "input",
    renderChannelTable
  );

  getElement("countryFilter")?.addEventListener(
    "change",
    renderChannelTable
  );

  getElement("statusFilter")?.addEventListener(
    "change",
    renderChannelTable
  );

  getElement("channelForm")?.addEventListener(
    "submit",
    saveChannel
  );

  getElement("closeModal")?.addEventListener(
    "click",
    closeChannelModal
  );

  getElement("cancelModal")?.addEventListener(
    "click",
    closeChannelModal
  );

  $$("[data-close-modal]").forEach(element => {
    element.addEventListener("click", closeChannelModal);
  });

  getElement("discoverButton")?.addEventListener(
    "click",
    discoverChannels
  );

  getElement("reloadCandidatesButton")?.addEventListener(
    "click",
    reloadCandidates
  );

  getElement("channelTable")?.addEventListener(
    "click",
    event => {
      const editButton = event.target.closest("[data-edit-channel]");
      const deleteButton = event.target.closest("[data-delete-channel]");

      if (editButton) {
        editChannel(editButton.dataset.editChannel);
      }

      if (deleteButton) {
        deleteChannel(deleteButton.dataset.deleteChannel);
      }
    }
  );

  getElement("candidateTable")?.addEventListener(
    "click",
    event => {
      const button = event.target.closest("[data-import-candidate]");

      if (button) {
        importCandidate(button.dataset.importCandidate);
      }
    }
  );

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeChannelModal();

      getElement("sidebar")?.classList.remove("open");
    }
  });
}

/* =====================================================
   APPLICATION START
===================================================== */

async function startAdminApp() {
  bindEvents();

  if (!adminToken) {
    showLogin();
    return;
  }

  showDashboard();

  const validSession = await verifySession();

  if (!validSession) {
    showLogin();
    return;
  }

  await initializeDashboard();
}

document.addEventListener("DOMContentLoaded", startAdminApp);
