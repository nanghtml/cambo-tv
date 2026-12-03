
/* =====================================================
   CAMBO TV
   MAIN APPLICATION
   Version: 2.2.0

   Features:
   - Cloudflare Worker API
   - HLS.js / Native HLS Player
   - YouTube Live Embed Player
   - Native MP4 Player
   - Country Filtering
   - Search Channels
   - Favorites
   - English / Khmer
   - Responsive Navigation
   - SVG Icons only
   - Improved API error handling
   - Improved player lifecycle

   IMPORTANT:
   Only display channels enabled by the API.
   Use authorized public broadcast streams only.
===================================================== */

"use strict";

/* =====================================================
   CONFIGURATION
===================================================== */

const APP_CONFIG = {
  name: "CAMBO TV",
  version: "2.2.0",
  apiBase: "https://cambo-tv.nang143143.workers.dev/api",
  storageKey: "cambo_tv_favorites",
  languageKey: "cambo_tv_language",
  requestTimeout: 15000,
  toastDuration: 2500
};

/* =====================================================
   COUNTRY DATA
===================================================== */

const countries = {
  Cambodia: {
    name: "Cambodia",
    km: "កម្ពុជា",
    code: "KH"
  },
  Thailand: {
    name: "Thailand",
    km: "ថៃ",
    code: "TH"
  },
  Vietnam: {
    name: "Vietnam",
    km: "វៀតណាម",
    code: "VN"
  },
  Laos: {
    name: "Laos",
    km: "ឡាវ",
    code: "LA"
  },
  USA: {
    name: "United States",
    km: "សហរដ្ឋអាមេរិក",
    code: "US"
  },
  Japan: {
    name: "Japan",
    km: "ជប៉ុន",
    code: "JP"
  },
  Korea: {
    name: "South Korea",
    km: "កូរ៉េខាងត្បូង",
    code: "KR"
  }
};

/* =====================================================
   SVG ICONS
===================================================== */

const ICONS = {
  heart: `
    <svg viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         stroke-width="1.8"
         stroke-linecap="round"
         stroke-linejoin="round"
         aria-hidden="true">
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>
    </svg>
  `,

  play: `
    <svg viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         stroke-width="1.8"
         stroke-linecap="round"
         stroke-linejoin="round"
         aria-hidden="true">
      <path d="m8 5 12 7-12 7V5Z"/>
    </svg>
  `,

  globe: `
    <svg viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         stroke-width="1.8"
         stroke-linecap="round"
         stroke-linejoin="round"
         aria-hidden="true">
      <circle cx="12" cy="12" r="10"/>
      <path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>
    </svg>
  `,

  search: `
    <svg viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         stroke-width="1.8"
         stroke-linecap="round"
         stroke-linejoin="round"
         aria-hidden="true">
      <circle cx="11" cy="11" r="7"/>
      <path d="m16 16 5 5"/>
    </svg>
  `,

  tv: `
    <svg viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         stroke-width="1.8"
         stroke-linecap="round"
         stroke-linejoin="round"
         aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2"/>
      <path d="m8 2 4 3 4-3M8 22h8"/>
    </svg>
  `,

  close: `
    <svg viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         stroke-width="1.8"
         stroke-linecap="round"
         stroke-linejoin="round"
         aria-hidden="true">
      <path d="m18 6-12 12M6 6l12 12"/>
    </svg>
  `,

  refresh: `
    <svg viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         stroke-width="1.8"
         stroke-linecap="round"
         stroke-linejoin="round"
         aria-hidden="true">
      <path d="M20 7v5h-5M4 17v-5h5"/>
      <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2"/>
    </svg>
  `
};

/* =====================================================
   TRANSLATIONS
===================================================== */

const translations = {
  en: {
    home: "Home",
    live: "Live TV",
    countries: "Countries",
    favorites: "My Favorites",
    discover: "Discover Television",
    heroTitle: "Watch The World",

    totalChannels: "Total Channels",
    totalCountries: "Countries",
    totalFavorites: "Favorites",

    popular: "Popular Channels",
    allChannels: "All Channels",
    favoriteChannels: "My Favorite Channels",

    noChannels: "No Channels Available",
    noChannelsDescription:
      "Channels will appear here after they are added through the Admin Dashboard.",

    noSearchResults: "No Channels Found",
    noSearchDescription:
      "Try searching for another channel.",

    noFavorites: "No Favorite Channels",
    noFavoritesDescription:
      "Add channels to your favorites.",

    selectChannel: "No Channel Selected",
    chooseChannel: "Choose a channel",

    loading: "Loading channels...",
    loadingStream: "Loading stream...",

    streamUnavailable:
      "Stream is not configured or available.",

    streamError:
      "Unable to play this channel. Please try again.",

    networkError:
      "Unable to connect to CAMBO TV server.",

    tryAgain: "Try Again",
    livePlayer: "LIVE PLAYER",

    search: "Search channels...",
    explore: "Explore Channels",

    watch: "WATCH",
    saved: "SAVED",
    channel: "CHANNEL",
    free: "FREE",
    retry: "Retry",

    allCountries: "All Countries",
    refresh: "Refresh",

    addedFavorite: "Added to Favorites",
    removedFavorite: "Removed from Favorites",

    unknownCountry: "Unknown",
    removeFavorite: "Remove from favorites",
    addFavorite: "Add to favorites"
  },

  km: {
    home: "ទំព័រដើម",
    live: "ទូរទស្សន៍ផ្ទាល់",
    countries: "ប្រទេស",
    favorites: "ប៉ុស្តិ៍ដែលចូលចិត្ត",
    discover: "ស្វែងរកទូរទស្សន៍",
    heroTitle: "មើលទូរទស្សន៍ជុំវិញពិភពលោក",

    totalChannels: "ប៉ុស្តិ៍សរុប",
    totalCountries: "ប្រទេស",
    totalFavorites: "ប៉ុស្តិ៍ចូលចិត្ត",

    popular: "ប៉ុស្តិ៍ពេញនិយម",
    allChannels: "ប៉ុស្តិ៍ទាំងអស់",
    favoriteChannels: "ប៉ុស្តិ៍ដែលខ្ញុំចូលចិត្ត",

    noChannels: "មិនទាន់មានប៉ុស្តិ៍ទេ",
    noChannelsDescription:
      "ប៉ុស្តិ៍នឹងបង្ហាញនៅទីនេះ បន្ទាប់ពីបន្ថែមតាម Admin Dashboard។",

    noSearchResults: "រកមិនឃើញប៉ុស្តិ៍ទេ",
    noSearchDescription:
      "សូមសាកល្បងស្វែងរកឈ្មោះផ្សេង។",

    noFavorites: "មិនទាន់មានប៉ុស្តិ៍ចូលចិត្តទេ",
    noFavoritesDescription:
      "សូមបន្ថែមប៉ុស្តិ៍ទៅក្នុង Favorite។",

    selectChannel: "មិនទាន់ជ្រើសរើសប៉ុស្តិ៍ទេ",
    chooseChannel: "សូមជ្រើសរើសប៉ុស្តិ៍",

    loading: "កំពុងផ្ទុកប៉ុស្តិ៍...",
    loadingStream: "កំពុងផ្ទុកការផ្សាយ...",

    streamUnavailable:
      "មិនទាន់មានប្រភពផ្សាយ ឬប្រភពមិនអាចប្រើបានទេ។",

    streamError:
      "មិនអាចចាក់ប៉ុស្តិ៍នេះបានទេ។ សូមព្យាយាមម្ដងទៀត។",

    networkError:
      "មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេ CAMBO TV បានទេ។",

    tryAgain: "ព្យាយាមម្ដងទៀត",
    livePlayer: "កម្មវិធីចាក់ LIVE",

    search: "ស្វែងរកប៉ុស្តិ៍...",
    explore: "ស្វែងរកប៉ុស្តិ៍",

    watch: "មើល",
    saved: "បានរក្សាទុក",
    channel: "ប៉ុស្តិ៍",
    free: "ឥតគិតថ្លៃ",
    retry: "ព្យាយាមម្ដងទៀត",

    allCountries: "គ្រប់ប្រទេស",
    refresh: "ផ្ទុកឡើងវិញ",

    addedFavorite: "បានបន្ថែមទៅ Favorite",
    removedFavorite: "បានដកចេញពី Favorite",

    unknownCountry: "មិនស្គាល់",
    removeFavorite: "ដកចេញពី Favorite",
    addFavorite: "បន្ថែមទៅ Favorite"
  }
};

/* =====================================================
   APPLICATION STATE
===================================================== */

let channels = [];
let favorites = loadFavorites();

let currentCountry = "all";
let currentPage = "home";
let currentSearch = "";
let currentChannel = null;
let currentLanguage = loadLanguage();

let showAllChannels = false;

let hlsInstance = null;
let youtubeFrame = null;

let apiLoading = false;
let apiHasLoaded = false;

let playerRequestId = 0;
let apiRequestController = null;
let toastTimer = null;

/* =====================================================
   DOM ELEMENTS
===================================================== */

const elements = {
  sidebar: document.getElementById("sidebar"),
  menuButton: document.getElementById("menuButton"),
  closeSidebar: document.getElementById("closeSidebar"),

  searchInput: document.getElementById("searchInput"),
  searchBox: document.querySelector(".search-box"),
  languageButton: document.getElementById("languageButton"),

  channelGrid: document.getElementById("channelGrid"),
  emptyState: document.getElementById("emptyState"),

  videoPlayer: document.getElementById("videoPlayer"),
  playerPlaceholder: document.getElementById("playerPlaceholder"),
  playerError: document.getElementById("playerError"),
  playerErrorText: document.getElementById("playerErrorText"),
  retryButton: document.getElementById("retryButton"),

  currentLogo: document.getElementById("currentLogo"),
  currentChannel: document.getElementById("currentChannel"),
  currentCountry: document.getElementById("currentCountry"),
  playerFavorite: document.getElementById("playerFavorite"),

  totalChannels: document.getElementById("totalChannels"),
  totalCountries: document.getElementById("totalCountries"),
  totalFavorites: document.getElementById("totalFavorites"),

  channelHeading: document.getElementById("channelHeading"),
  pageName: document.getElementById("pageName"),
  pageTitle: document.getElementById("pageTitle"),

  exploreButton: document.getElementById("exploreButton"),
  viewAllButton: document.getElementById("viewAllButton"),

  filterTabs: document.getElementById("filterTabs"),
  playerSection: document.getElementById("playerSection"),
  channelsSection: document.getElementById("channelsSection")
};

/* =====================================================
   STORAGE
===================================================== */

function loadFavorites() {
  try {
    const saved = localStorage.getItem(APP_CONFIG.storageKey);
    const parsed = saved ? JSON.parse(saved) : [];

    return Array.isArray(parsed)
      ? [...new Set(
          parsed.filter(id => typeof id === "string")
        )]
      : [];
  } catch (error) {
    console.warn("Unable to read favorites:", error);
    return [];
  }
}

function saveFavorites() {
  try {
    localStorage.setItem(
      APP_CONFIG.storageKey,
      JSON.stringify(favorites)
    );
  } catch (error) {
    console.warn("Unable to save favorites:", error);
  }
}

function loadLanguage() {
  try {
    return localStorage.getItem(APP_CONFIG.languageKey) === "km"
      ? "km"
      : "en";
  } catch {
    return "en";
  }
}

/* =====================================================
   HELPERS
===================================================== */

function t(key) {
  return (
    translations[currentLanguage]?.[key] ||
    translations.en[key] ||
    key
  );
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function isFavorite(id) {
  return favorites.includes(id);
}

function getChannelById(id) {
  return channels.find(channel => channel.id === id);
}

function getCountryInfo(country) {
  return countries[country] || {
    name: country || "Unknown",
    km: country || "មិនស្គាល់",
    code: "--"
  };
}

function countryLabel(country) {
  const info = getCountryInfo(country);

  return currentLanguage === "km"
    ? info.km
    : info.name;
}

function validHttpsUrl(value) {
  if (typeof value !== "string" || !value.trim()) {
    return "";
  }

  try {
    const url = new URL(value.trim());

    if (url.protocol !== "https:") {
      return "";
    }

    return url.href;
  } catch {
    return "";
  }
}

function isValidStreamUrl(value) {
  return Boolean(validHttpsUrl(value));
}

function safeImageUrl(value) {
  return validHttpsUrl(value);
}

function setIcon(element, iconName, active = false) {
  if (!element || !ICONS[iconName]) return;

  element.innerHTML = ICONS[iconName];
  element.classList.toggle("active", active);
}

/* =====================================================
   YOUTUBE URL DETECTION
===================================================== */

function getYouTubeVideoId(value) {
  const safeUrl = validHttpsUrl(value);

  if (!safeUrl) return "";

  try {
    const url = new URL(safeUrl);
    const host = url.hostname.toLowerCase();

    const allowedHosts = [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "youtube-nocookie.com",
      "www.youtube-nocookie.com",
      "youtu.be",
      "www.youtu.be"
    ];

    if (!allowedHosts.includes(host)) {
      return "";
    }

    let videoId = "";

    if (host.includes("youtu.be")) {
      videoId = url.pathname.split("/").filter(Boolean)[0] || "";

    } else if (
      url.pathname === "/watch" ||
      url.pathname === "/watch/"
    ) {
      videoId = url.searchParams.get("v") || "";

    } else {
      const segments = url.pathname.split("/").filter(Boolean);

      if (
        segments.length >= 2 &&
        ["embed", "live", "v", "shorts"].includes(segments[0])
      ) {
        videoId = segments[1];
      }
    }

    // YouTube video IDs contain 11 valid characters.
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return "";
    }

    return videoId;

  } catch {
    return "";
  }
}

function isYouTubeUrl(value) {
  if (!validHttpsUrl(value)) return false;

  try {
    const host = new URL(value).hostname.toLowerCase();

    return [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "youtube-nocookie.com",
      "www.youtube-nocookie.com",
      "youtu.be",
      "www.youtu.be"
    ].includes(host);
  } catch {
    return false;
  }
}

function createYouTubeEmbedUrl(videoId) {
  return (
    "https://www.youtube-nocookie.com/embed/" +
    encodeURIComponent(videoId) +
    "?autoplay=1&playsinline=1&rel=0"
  );
}

/* =====================================================
   NORMALIZE CHANNEL
===================================================== */

function normalizeChannel(channel) {
  return {
    id: String(channel.id),
    name: String(channel.name || "Unnamed Channel"),

    shortName: String(
      channel.shortName ||
      channel.code ||
      channel.name?.slice(0, 5) ||
      "TV"
    ),

    country: String(channel.country || "Unknown"),
    category: String(channel.category || "General"),

    streamUrl: String(
      channel.streamUrl ||
      channel.stream ||
      ""
    ),

    logo: String(
      channel.logo ||
      channel.logoUrl ||
      ""
    ),

    featured: channel.featured === true,
    enabled: channel.enabled === true
  };
}

/* =====================================================
   API
===================================================== */

async function fetchChannels() {
  if (apiLoading) return;

  apiLoading = true;

  if (channels.length === 0) {
    renderLoadingState();
  }

  const controller = new AbortController();
  apiRequestController = controller;

  const timeout = setTimeout(() => {
    controller.abort();
  }, APP_CONFIG.requestTimeout);

  try {
    const response = await fetch(
      `${APP_CONFIG.apiBase}/channels`,
      {
        method: "GET",
        headers: {
          "Accept": "application/json"
        },
        cache: "no-store",
        signal: controller.signal
      }
    );

    if (!response.ok) {
      throw new Error(`API request failed: ${response.status}`);
    }

    const data = await response.json();

    if (
      !data ||
      data.success !== true ||
      !Array.isArray(data.channels)
    ) {
      throw new Error("Invalid channel API response");
    }

    const receivedChannels = data.channels
      .filter(channel => {
        return (
          channel &&
          channel.enabled === true &&
          typeof channel.id === "string" &&
          typeof channel.name === "string" &&
          channel.id.trim() !== "" &&
          channel.name.trim() !== ""
        );
      })
      .map(normalizeChannel);

    channels = receivedChannels;

    favorites = favorites.filter(id =>
      channels.some(channel => channel.id === id)
    );

    saveFavorites();

    if (
      currentChannel &&
      !channels.some(channel => channel.id === currentChannel.id)
    ) {
      currentChannel = null;
      destroyPlayer();
      resetPlayerInformation();

    } else if (currentChannel) {
      currentChannel = getChannelById(currentChannel.id);
    }

    apiHasLoaded = true;

    updateStatistics();
    renderChannels();
    updatePlayerFavorite();

    console.info(
      `CAMBO TV: loaded ${channels.length} enabled channels`
    );

  } catch (error) {
    console.error("CAMBO TV API error:", error);

    if (channels.length > 0) {
      renderChannels();
      showToast(t("networkError"));
    } else {
      renderApiError();
    }

  } finally {
    clearTimeout(timeout);

    if (apiRequestController === controller) {
      apiRequestController = null;
    }

    apiLoading = false;
  }
}

/* =====================================================
   STATISTICS
===================================================== */

function updateStatistics() {
  if (elements.totalChannels) {
    elements.totalChannels.textContent = channels.length;
  }

  if (elements.totalCountries) {
    elements.totalCountries.textContent =
      new Set(channels.map(channel => channel.country)).size;
  }

  if (elements.totalFavorites) {
    elements.totalFavorites.textContent = favorites.length;
  }
}

/* =====================================================
   FILTERING
===================================================== */

function getFilteredChannels() {
  let result = [...channels];

  if (currentCountry !== "all") {
    result = result.filter(channel =>
      channel.country === currentCountry
    );
  }

  if (currentPage === "favorites") {
    result = result.filter(channel =>
      isFavorite(channel.id)
    );
  }

  if (currentSearch.trim()) {
    const query = currentSearch.toLowerCase().trim();

    result = result.filter(channel => {
      const country = getCountryInfo(channel.country);

      return [
        channel.name,
        channel.country,
        country.name,
        country.km,
        channel.category,
        channel.shortName
      ].some(value =>
        String(value).toLowerCase().includes(query)
      );
    });
  }

  if (
    !showAllChannels &&
    currentPage === "home" &&
    currentCountry === "all" &&
    !currentSearch
  ) {
    const featured = result.filter(channel =>
      channel.featured
    );

    if (featured.length > 0) {
      result = featured;
    }
  }

  return result;
}

/* =====================================================
   CHANNEL CARD
===================================================== */

function createChannelCard(channel) {
  const country = getCountryInfo(channel.country);
  const favorite = isFavorite(channel.id);
  const logoUrl = safeImageUrl(channel.logo);

  const logoContent = logoUrl
    ? `
      <img
        src="${escapeHTML(logoUrl)}"
        alt="${escapeHTML(channel.name)}"
        loading="lazy"
        referrerpolicy="no-referrer"
      >
    `
    : `
      <span class="channel-short-name">
        ${escapeHTML(channel.shortName)}
      </span>
    `;

  return `
    <article
      class="channel-card ${
        currentChannel?.id === channel.id ? "selected" : ""
      }"
      data-channel-id="${escapeHTML(channel.id)}"
      tabindex="0"
      role="button"
      aria-label="Select ${escapeHTML(channel.name)}"
      aria-pressed="${currentChannel?.id === channel.id}"
    >
      <div class="channel-card-top">

        <span class="channel-live-tag">
          ${t("channel")}
        </span>

        <button
          type="button"
          class="channel-card-favorite ${
            favorite ? "active" : ""
          }"
          data-favorite-id="${escapeHTML(channel.id)}"
          aria-label="${
            favorite ? t("removeFavorite") : t("addFavorite")
          }"
          aria-pressed="${favorite}"
        >
          ${ICONS.heart}
        </button>

        <div class="channel-card-logo">
          ${logoContent}
        </div>

      </div>

      <div class="channel-card-info">
        <h3>${escapeHTML(channel.name)}</h3>

        <p>
          <span class="country-code">
            ${escapeHTML(country.code)}
          </span>

          ${escapeHTML(countryLabel(channel.country))}
        </p>
      </div>

      <div class="channel-card-bottom">

        <span>
          ${escapeHTML(channel.category)}
        </span>

        <strong>
          ${favorite ? t("saved") : t("watch")}
          ${ICONS.play}
        </strong>

      </div>
    </article>
  `;
}

/* =====================================================
   RENDER CHANNELS
===================================================== */

function renderChannels() {
  if (!elements.channelGrid) return;

  const filtered = getFilteredChannels();

  elements.channelGrid.innerHTML = "";

  if (filtered.length === 0) {
    showEmptyState();
    return;
  }

  elements.emptyState?.classList.add("hidden");

  elements.channelGrid.innerHTML = filtered
    .map(createChannelCard)
    .join("");
}

function showEmptyState() {
  elements.emptyState?.classList.remove("hidden");

  if (!elements.emptyState) return;

  const heading = elements.emptyState.querySelector("h3");
  const description = elements.emptyState.querySelector("p");

  let headingText = t("noChannels");
  let descriptionText = t("noChannelsDescription");

  if (currentPage === "favorites") {
    headingText = t("noFavorites");
    descriptionText = t("noFavoritesDescription");

  } else if (currentSearch.trim()) {
    headingText = t("noSearchResults");
    descriptionText = t("noSearchDescription");
  }

  if (heading) {
    heading.textContent = headingText;
  }

  if (description) {
    description.textContent = descriptionText;
  }
}

function renderLoadingState() {
  if (!elements.channelGrid) return;

  elements.channelGrid.innerHTML = `
    <div class="channel-loading">
      <span class="loading-spinner"></span>
      <p>${t("loading")}</p>
    </div>
  `;

  elements.emptyState?.classList.add("hidden");
}

function renderApiError() {
  if (!elements.channelGrid) return;

  elements.channelGrid.innerHTML = "";

  elements.emptyState?.classList.remove("hidden");

  const heading = elements.emptyState?.querySelector("h3");
  const description = elements.emptyState?.querySelector("p");

  if (heading) {
    heading.textContent = t("networkError");
  }

  if (description) {
    description.textContent = t("noChannelsDescription");
  }
}

/* =====================================================
   FAVORITES
===================================================== */

function toggleFavorite(id) {
  const channel = getChannelById(id);

  if (!channel) return;

  if (isFavorite(id)) {
    favorites = favorites.filter(item => item !== id);
    showToast(t("removedFavorite"));

  } else {
    favorites.push(id);
    showToast(t("addedFavorite"));
  }

  saveFavorites();
  updateStatistics();
  renderChannels();
  updatePlayerFavorite();
}

function updatePlayerFavorite() {
  const button = elements.playerFavorite;

  if (!button) return;

  const favorite = currentChannel
    ? isFavorite(currentChannel.id)
    : false;

  setIcon(button, "heart", favorite);

  button.setAttribute(
    "aria-pressed",
    String(favorite)
  );

  button.setAttribute(
    "aria-label",
    favorite ? t("removeFavorite") : t("addFavorite")
  );
}

/* =====================================================
   PLAYER LIFECYCLE
===================================================== */

function destroyYouTubePlayer() {
  if (youtubeFrame) {
    youtubeFrame.src = "about:blank";
    youtubeFrame.remove();
    youtubeFrame = null;
  }
}

function destroyPlayer() {
  playerRequestId++;

  if (hlsInstance) {
    try {
      hlsInstance.destroy();
    } catch (error) {
      console.warn("Unable to destroy HLS instance:", error);
    }

    hlsInstance = null;
  }

  destroyYouTubePlayer();

  const video = elements.videoPlayer;

  if (video) {
    video.pause();
    video.removeAttribute("src");

    while (video.firstChild) {
      video.removeChild(video.firstChild);
    }

    video.hidden = false;
    video.style.display = "";

    video.load();
  }
}

/* =====================================================
   PLAYER UI
===================================================== */

function showPlayerPlaceholder(message = "") {
  elements.playerPlaceholder?.classList.remove("hidden");
  elements.playerError?.classList.add("hidden");

  if (message && elements.playerPlaceholder) {
    const text = elements.playerPlaceholder.querySelector("p");

    if (text) {
      text.textContent = message;
    }
  }
}

function hidePlayerPlaceholder() {
  elements.playerPlaceholder?.classList.add("hidden");
  elements.playerError?.classList.add("hidden");
}

function showPlayerError(message) {
  elements.playerPlaceholder?.classList.add("hidden");
  elements.playerError?.classList.remove("hidden");

  if (elements.playerErrorText) {
    elements.playerErrorText.textContent = message;
  }
}

/* =====================================================
   YOUTUBE PLAYER
===================================================== */

function startYouTubePlayer(videoId, requestId) {
  const video = elements.videoPlayer;

  if (!video) return;

  if (!videoId) {
    showPlayerError(t("streamUnavailable"));
    return;
  }

  const wrapper = video.parentElement;

  if (!wrapper) {
    showPlayerError(t("streamError"));
    return;
  }

  // Hide native video while YouTube is active.
  video.pause();
  video.hidden = true;
  video.style.display = "none";

  const frame = document.createElement("iframe");

  frame.className = "youtube-player-frame";
  frame.title = currentChannel?.name || "CAMBO TV YouTube Player";

  frame.src = createYouTubeEmbedUrl(videoId);

  frame.allow =
    "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";

  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";

  frame.loading = "eager";

  // Make the iframe fill the existing video area.
  frame.style.display = "block";
  frame.style.width = "100%";
  frame.style.height = "100%";
  frame.style.minHeight = "100%";
  frame.style.border = "0";
  frame.style.position = "absolute";
  frame.style.inset = "0";
  frame.style.background = "#000";

  const wrapperPosition = window.getComputedStyle(wrapper).position;

  if (wrapperPosition === "static") {
    wrapper.style.position = "relative";
  }

  youtubeFrame = frame;

  frame.addEventListener("load", () => {
    if (requestId !== playerRequestId) return;

    hidePlayerPlaceholder();
  }, { once: true });

  wrapper.appendChild(frame);
}

/* =====================================================
   VIDEO PLAYER
===================================================== */

async function startVideo(url) {
  const video = elements.videoPlayer;

  if (!video) return;

  destroyPlayer();

  const requestId = playerRequestId;

  showPlayerPlaceholder(t("loadingStream"));

  const safeUrl = validHttpsUrl(url);

  if (!safeUrl) {
    showPlayerError(t("streamUnavailable"));
    return;
  }

  const isCurrentRequest = () =>
    requestId === playerRequestId;

  // YouTube Live / YouTube video URL.
  if (isYouTubeUrl(safeUrl)) {
    const videoId = getYouTubeVideoId(safeUrl);

    if (!videoId) {
      showPlayerError(t("streamUnavailable"));
      return;
    }

    startYouTubePlayer(videoId, requestId);
    return;
  }

  // Native video is visible for HLS / MP4.
  video.hidden = false;
  video.style.display = "";

  const isHLS = /\.m3u8($|[?#])/i.test(safeUrl);

  try {
    // HLS.js playback for browsers that do not support HLS natively.
    if (
      isHLS &&
      window.Hls &&
      Hls.isSupported()
    ) {
      const instance = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
        maxBufferLength: 30
      });

      hlsInstance = instance;

      instance.on(
        Hls.Events.MANIFEST_PARSED,
        () => {
          if (!isCurrentRequest()) return;

          hidePlayerPlaceholder();

          video.play().catch(error => {
            console.info(
              "Playback requires user interaction:",
              error
            );
          });
        }
      );

      instance.on(
        Hls.Events.ERROR,
        (event, data) => {
          if (!isCurrentRequest()) return;
          if (!data.fatal) return;

          console.error("HLS fatal error:", data);

          if (
            data.type === Hls.ErrorTypes.MEDIA_ERROR
          ) {
            instance.recoverMediaError();
            return;
          }

          destroyPlayer();
          showPlayerError(t("streamError"));
        }
      );

      instance.loadSource(safeUrl);
      instance.attachMedia(video);

      return;
    }

    // Native HLS / MP4 / supported video playback.
    video.addEventListener(
      "loadedmetadata",
      () => {
        if (!isCurrentRequest()) return;

        hidePlayerPlaceholder();

        video.play().catch(error => {
          console.info(
            "Playback requires user interaction:",
            error
          );
        });
      },
      { once: true }
    );

    video.addEventListener(
      "error",
      () => {
        if (!isCurrentRequest()) return;

        showPlayerError(t("streamError"));
      },
      { once: true }
    );

    video.src = safeUrl;
    video.load();

  } catch (error) {
    console.error("Player error:", error);

    if (isCurrentRequest()) {
      showPlayerError(t("streamError"));
    }
  }
}

/* =====================================================
   SELECT CHANNEL
===================================================== */

function selectChannel(id) {
  const channel = getChannelById(id);

  if (!channel) return;

  currentChannel = channel;

  if (elements.currentLogo) {
    const logoUrl = safeImageUrl(channel.logo);

    if (logoUrl) {
      elements.currentLogo.innerHTML = `
        <img
          src="${escapeHTML(logoUrl)}"
          alt="${escapeHTML(channel.name)}"
          referrerpolicy="no-referrer"
        >
      `;
    } else {
      elements.currentLogo.textContent = channel.shortName;
    }
  }

  if (elements.currentChannel) {
    elements.currentChannel.textContent = channel.name;
  }

  const country = getCountryInfo(channel.country);

  if (elements.currentCountry) {
    elements.currentCountry.textContent =
      `${countryLabel(channel.country)} · ${channel.category}`;
  }

  updatePlayerFavorite();
  renderChannels();

  startVideo(channel.streamUrl);

  elements.playerSection?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function resetPlayerInformation() {
  if (elements.currentLogo) {
    elements.currentLogo.textContent = "TV";
  }

  if (elements.currentChannel) {
    elements.currentChannel.textContent = t("selectChannel");
  }

  if (elements.currentCountry) {
    elements.currentCountry.textContent = t("chooseChannel");
  }

  updatePlayerFavorite();
}

/* =====================================================
   RETRY PLAYER
===================================================== */

function retryPlayer() {
  if (!currentChannel) {
    showPlayerError(t("selectChannel"));
    return;
  }

  startVideo(currentChannel.streamUrl);
}

/* =====================================================
   COUNTRY FILTER
===================================================== */

function setCountry(country) {
  currentCountry = country;
  currentPage = "home";
  showAllChannels = true;

  document.querySelectorAll(".country-nav").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.country === country
    );
  });

  document.querySelectorAll(".filter-tab").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.filter === country
    );
  });

  updatePage();
  renderChannels();
}

/* =====================================================
   FILTER TABS
===================================================== */

function setupFilters() {
  elements.filterTabs?.addEventListener("click", event => {
    const button = event.target.closest("[data-filter]");

    if (!button) return;

    setCountry(button.dataset.filter);
  });
}

/* =====================================================
   SEARCH
===================================================== */

function setupSearch() {
  if (!elements.searchInput) return;

  elements.searchInput.addEventListener("input", event => {
    currentSearch = event.target.value;

    if (currentSearch.trim()) {
      currentPage = "home";
      showAllChannels = true;
    }

    updatePage();
    renderChannels();
  });

  elements.searchInput.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      elements.searchInput.value = "";
      currentSearch = "";
      renderChannels();
    }
  });

  elements.searchBox?.addEventListener("click", () => {
    elements.searchBox.classList.add("expanded");

    if (window.innerWidth <= 760) {
      elements.searchInput.focus();
    }
  });

  document.addEventListener("click", event => {
    if (
      window.innerWidth <= 760 &&
      !elements.searchBox?.contains(event.target)
    ) {
      elements.searchBox?.classList.remove("expanded");
    }
  });

  document.addEventListener("keydown", event => {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "k"
    ) {
      event.preventDefault();

      elements.searchInput.focus();
      elements.searchBox?.classList.add("expanded");
    }
  });
}

/* =====================================================
   NAVIGATION
===================================================== */

function setPage(page) {
  const allowedPages = [
    "home",
    "live",
    "countries",
    "favorites"
  ];

  if (!allowedPages.includes(page)) {
    page = "home";
  }

  currentPage = page;
  currentSearch = "";
  currentCountry = "all";

  showAllChannels = page !== "home";

  if (elements.searchInput) {
    elements.searchInput.value = "";
  }

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });

  document.querySelectorAll(".country-nav").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.country === "all"
    );
  });

  document.querySelectorAll(".filter-tab").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.filter === "all"
    );
  });

  updatePage();
  renderChannels();

  if (page !== "home") {
    elements.channelsSection?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
}

function setupNavigation() {
  document.querySelectorAll(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
      setPage(button.dataset.page);
      closeSidebar();
    });
  });

  document.querySelectorAll(".country-nav").forEach(button => {
    button.addEventListener("click", () => {
      setCountry(button.dataset.country);
      closeSidebar();
    });
  });

  elements.exploreButton?.addEventListener("click", () => {
    setPage("live");

    elements.channelsSection?.scrollIntoView({
      behavior: "smooth"
    });
  });

  elements.viewAllButton?.addEventListener("click", () => {
    setPage("live");
  });
}

/* =====================================================
   SIDEBAR
===================================================== */

function openSidebar() {
  elements.sidebar?.classList.add("open");
  document.body.classList.add("sidebar-open");
}

function closeSidebar() {
  elements.sidebar?.classList.remove("open");
  document.body.classList.remove("sidebar-open");
}

function setupSidebar() {
  elements.menuButton?.addEventListener(
    "click",
    openSidebar
  );

  elements.closeSidebar?.addEventListener(
    "click",
    closeSidebar
  );

  const overlay =
    document.getElementById("sidebarOverlay") ||
    document.querySelector(".sidebar-overlay");

  overlay?.addEventListener("click", closeSidebar);

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeSidebar();
    }
  });
}

/* =====================================================
   CHANNEL GRID EVENTS
===================================================== */

function setupChannelGrid() {
  elements.channelGrid?.addEventListener("click", event => {
    const favoriteButton = event.target.closest(
      "[data-favorite-id]"
    );

    if (favoriteButton) {
      event.stopPropagation();

      toggleFavorite(favoriteButton.dataset.favoriteId);
      return;
    }

    const card = event.target.closest("[data-channel-id]");

    if (card) {
      selectChannel(card.dataset.channelId);
    }
  });

  elements.channelGrid?.addEventListener("keydown", event => {
    if (event.target.closest("button")) return;

    if (
      event.key !== "Enter" &&
      event.key !== " "
    ) {
      return;
    }

    const card = event.target.closest("[data-channel-id]");

    if (!card) return;

    event.preventDefault();

    selectChannel(card.dataset.channelId);
  });
}

/* =====================================================
   PLAYER FAVORITE
===================================================== */

function setupPlayerFavorite() {
  elements.playerFavorite?.addEventListener("click", () => {
    if (!currentChannel) {
      showToast(t("selectChannel"));
      return;
    }

    toggleFavorite(currentChannel.id);
  });
}

/* =====================================================
   LANGUAGE
===================================================== */

function updateLanguage() {
  document.documentElement.lang = currentLanguage;

  if (elements.languageButton) {
    elements.languageButton.textContent =
      currentLanguage === "km" ? "KM" : "EN";
  }

  document.querySelectorAll("[data-i18n]").forEach(element => {
    const key = element.dataset.i18n;

    if (translations[currentLanguage]?.[key]) {
      element.textContent = t(key);
    }
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach(element => {
    const key = element.dataset.i18nPlaceholder;

    if (translations[currentLanguage]?.[key]) {
      element.placeholder = t(key);
    }
  });

  document.querySelectorAll("[data-i18n-aria]").forEach(element => {
    const key = element.dataset.i18nAria;

    if (translations[currentLanguage]?.[key]) {
      element.setAttribute("aria-label", t(key));
    }
  });

  const navKeys = {
    home: "home",
    live: "live",
    countries: "countries",
    favorites: "favorites"
  };

  document.querySelectorAll(".nav-item").forEach(button => {
    const key = navKeys[button.dataset.page];
    const label = button.querySelector(".nav-label");

    if (key && label) {
      label.textContent = t(key);
    }
  });

  if (elements.searchInput) {
    elements.searchInput.placeholder = t("search");
  }

  if (elements.exploreButton) {
    const label = elements.exploreButton.querySelector(
      ".button-label"
    );

    if (label) {
      label.textContent = t("explore");
    }
  }

  const statLabels = [
    [elements.totalChannels, "totalChannels"],
    [elements.totalCountries, "totalCountries"],
    [elements.totalFavorites, "totalFavorites"]
  ];

  statLabels.forEach(([element, key]) => {
    const label = element?.parentElement?.querySelector("p");

    if (label) {
      label.textContent = t(key);
    }
  });

  if (elements.retryButton) {
    elements.retryButton.textContent = t("tryAgain");
  }

  updatePage();
  resetPlayerInformationIfNeeded();
  updatePlayerFavorite();
  renderChannels();
}

function resetPlayerInformationIfNeeded() {
  if (!currentChannel) {
    resetPlayerInformation();
    return;
  }

  const country = getCountryInfo(currentChannel.country);

  if (elements.currentCountry) {
    elements.currentCountry.textContent =
      `${countryLabel(currentChannel.country)} · ${currentChannel.category}`;
  }
}

function toggleLanguage() {
  currentLanguage = currentLanguage === "en"
    ? "km"
    : "en";

  try {
    localStorage.setItem(
      APP_CONFIG.languageKey,
      currentLanguage
    );
  } catch (error) {
    console.warn("Unable to save language:", error);
  }

  updateLanguage();
}

function setupLanguage() {
  elements.languageButton?.addEventListener(
    "click",
    toggleLanguage
  );
}

/* =====================================================
   PAGE TITLE
===================================================== */

function updatePage() {
  const titles = {
    home: {
      name: t("home"),
      title: t("discover"),
      heading: t("popular")
    },

    live: {
      name: t("live"),
      title: t("allChannels"),
      heading: t("allChannels")
    },

    countries: {
      name: t("countries"),
      title: t("countries"),
      heading: t("allChannels")
    },

    favorites: {
      name: t("favorites"),
      title: t("favorites"),
      heading: t("favoriteChannels")
    }
  };

  const data = titles[currentPage] || titles.home;

  if (elements.pageName) {
    elements.pageName.textContent = data.name;
  }

  if (elements.pageTitle) {
    elements.pageTitle.textContent = data.title;
  }

  if (elements.channelHeading) {
    elements.channelHeading.textContent = data.heading;
  }
}

/* =====================================================
   TOAST
===================================================== */

function showToast(message) {
  let toast = document.getElementById("camboToast");

  if (!toast) {
    toast = document.createElement("div");

    toast.id = "camboToast";
    toast.className = "cambo-toast";

    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");

    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, APP_CONFIG.toastDuration);
}

/* =====================================================
   VIDEO EVENTS
===================================================== */

function setupVideoEvents() {
  elements.videoPlayer?.addEventListener("playing", () => {
    hidePlayerPlaceholder();
  });

  elements.videoPlayer?.addEventListener("waiting", () => {
    if (currentChannel) {
      elements.playerPlaceholder?.classList.remove("hidden");
    }
  });

  elements.videoPlayer?.addEventListener("ended", () => {
    if (currentChannel) {
      showPlayerError(t("streamError"));
    }
  });

  elements.retryButton?.addEventListener(
    "click",
    retryPlayer
  );
}

/* =====================================================
   REFRESH CHANNELS
===================================================== */

function setupRefresh() {
  const refreshButton = document.getElementById(
    "refreshChannels"
  );

  refreshButton?.addEventListener("click", () => {
    fetchChannels();
  });
}

/* =====================================================
   INITIALIZE APPLICATION
===================================================== */

async function initializeApp() {
  console.info(
    `${APP_CONFIG.name} v${APP_CONFIG.version} initialized`
  );

  setupFilters();
  setupSearch();
  setupNavigation();
  setupSidebar();
  setupChannelGrid();
  setupPlayerFavorite();
  setupLanguage();
  setupVideoEvents();
  setupRefresh();

  updateLanguage();
  updateStatistics();
  updatePage();
  resetPlayerInformation();
  showPlayerPlaceholder();

  await fetchChannels();

  window.addEventListener(
    "beforeunload",
    destroyPlayer
  );
}

/* =====================================================
   START APPLICATION
===================================================== */

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeApp,
    { once: true }
  );
} else {
  initializeApp();
}
