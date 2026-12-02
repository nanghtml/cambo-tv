
/* =====================================================
   CAMBO TV
   MAIN APPLICATION
   Version: 1.0.0

   Features:
   - Live TV HLS Player
   - Country Filtering
   - Search Channels
   - Favorites
   - English / Khmer
   - Responsive Navigation

   IMPORTANT:
   Demo channels do not contain broadcast streams.
   Add only authorized public stream URLs.
===================================================== */

"use strict";

/* =====================================================
   CONFIGURATION
===================================================== */

const APP_CONFIG = {
  name: "CAMBO TV",
  version: "1.0.0",
  storageKey: "cambo_tv_favorites",
  languageKey: "cambo_tv_language"
};

/* =====================================================
   COUNTRY DATA
===================================================== */

const countries = {
  Cambodia: {
    name: "Cambodia",
    flag: "🇰🇭",
    code: "KH"
  },
  Thailand: {
    name: "Thailand",
    flag: "🇹🇭",
    code: "TH"
  },
  Vietnam: {
    name: "Vietnam",
    flag: "🇻🇳",
    code: "VN"
  },
  Laos: {
    name: "Laos",
    flag: "🇱🇦",
    code: "LA"
  },
  USA: {
    name: "United States",
    flag: "🇺🇸",
    code: "US"
  },
  Japan: {
    name: "Japan",
    flag: "🇯🇵",
    code: "JP"
  },
  Korea: {
    name: "South Korea",
    flag: "🇰🇷",
    code: "KR"
  }
};

/* =====================================================
   CHANNEL DATABASE
===================================================== */

/*
  These are demonstration entries only.

  Replace streamUrl with a verified stream URL
  for which you have permission to broadcast.

  Supported:
  - HLS (.m3u8)
  - Native browser-supported video streams

  Do not add unauthorized or private streams.
*/

const channels = [
  {
    id: "kh-demo-01",
    name: "Cambodia TV Demo 01",
    shortName: "KH01",
    country: "Cambodia",
    category: "Entertainment",
    streamUrl: "",
    logo: "",
    featured: true
  },
  {
    id: "kh-demo-02",
    name: "Cambodia TV Demo 02",
    shortName: "KH02",
    country: "Cambodia",
    category: "News",
    streamUrl: "",
    logo: "",
    featured: true
  },
  {
    id: "th-demo-01",
    name: "Thailand TV Demo",
    shortName: "TH01",
    country: "Thailand",
    category: "Entertainment",
    streamUrl: "",
    logo: "",
    featured: true
  },
  {
    id: "vn-demo-01",
    name: "Vietnam TV Demo",
    shortName: "VN01",
    country: "Vietnam",
    category: "News",
    streamUrl: "",
    logo: "",
    featured: false
  },
  {
    id: "la-demo-01",
    name: "Laos TV Demo",
    shortName: "LA01",
    country: "Laos",
    category: "General",
    streamUrl: "",
    logo: "",
    featured: false
  },
  {
    id: "us-demo-01",
    name: "USA TV Demo",
    shortName: "US01",
    country: "USA",
    category: "News",
    streamUrl: "",
    logo: "",
    featured: true
  },
  {
    id: "jp-demo-01",
    name: "Japan TV Demo",
    shortName: "JP01",
    country: "Japan",
    category: "Entertainment",
    streamUrl: "",
    logo: "",
    featured: false
  },
  {
    id: "kr-demo-01",
    name: "Korea TV Demo",
    shortName: "KR01",
    country: "Korea",
    category: "Entertainment",
    streamUrl: "",
    logo: "",
    featured: false
  }
];

/* =====================================================
   APPLICATION STATE
===================================================== */

let currentCountry = "all";
let currentPage = "home";
let currentSearch = "";
let currentChannel = null;
let currentLanguage = getSavedLanguage();
let showAllChannels = false;

let hlsInstance = null;
let isLoadingStream = false;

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
    noChannels: "No Channels Found",
    noChannelsDescription: "Try searching for another channel.",
    noFavorites: "No Favorite Channels",
    noFavoritesDescription: "Add channels to your favorites.",
    selectChannel: "No Channel Selected",
    chooseChannel: "Choose a channel",
    loading: "Loading...",
    streamUnavailable: "Stream not configured yet.",
    streamError: "Unable to play this channel.",
    tryAgain: "Try Again",
    free: "FREE",
    livePlayer: "LIVE PLAYER",
    search: "Search channels...",
    explore: "Explore Channels"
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
    noChannels: "រកមិនឃើញប៉ុស្តិ៍ទេ",
    noChannelsDescription: "សូមសាកល្បងស្វែងរកឈ្មោះផ្សេង។",
    noFavorites: "មិនទាន់មានប៉ុស្តិ៍ចូលចិត្តទេ",
    noFavoritesDescription: "សូមបន្ថែមប៉ុស្តិ៍ទៅក្នុង Favorite។",
    selectChannel: "មិនទាន់ជ្រើសរើសប៉ុស្តិ៍ទេ",
    chooseChannel: "សូមជ្រើសរើសប៉ុស្តិ៍",
    loading: "កំពុងផ្ទុក...",
    streamUnavailable: "មិនទាន់មានប្រភពផ្សាយផ្ទាល់ទេ។",
    streamError: "មិនអាចចាក់ប៉ុស្តិ៍នេះបានទេ។",
    tryAgain: "ព្យាយាមម្ដងទៀត",
    free: "ឥតគិតថ្លៃ",
    livePlayer: "កម្មវិធីចាក់ LIVE",
    search: "ស្វែងរកប៉ុស្តិ៍...",
    explore: "ស្វែងរកប៉ុស្តិ៍"
  }
};

function t(key) {
  return translations[currentLanguage]?.[key] ||
         translations.en[key] ||
         key;
}

/* =====================================================
   STORAGE
===================================================== */

function getSavedFavorites() {
  try {
    const saved = localStorage.getItem(APP_CONFIG.storageKey);
    const parsed = saved ? JSON.parse(saved) : [];

    return Array.isArray(parsed)
      ? parsed.filter(id =>
          typeof id === "string" &&
          channels.some(channel => channel.id === id)
        )
      : [];

  } catch (error) {
    console.warn("Unable to read favorites:", error);
    return [];
  }
}

function saveFavorites(favorites) {
  try {
    localStorage.setItem(
      APP_CONFIG.storageKey,
      JSON.stringify(favorites)
    );
  } catch (error) {
    console.warn("Unable to save favorites:", error);
  }
}

let favorites = getSavedFavorites();

function getSavedLanguage() {
  try {
    const language = localStorage.getItem(APP_CONFIG.languageKey);
    return language === "km" ? "km" : "en";
  } catch {
    return "en";
  }
}

/* =====================================================
   HELPERS
===================================================== */

function getChannelById(id) {
  return channels.find(channel => channel.id === id);
}

function getCountryInfo(country) {
  return countries[country] || {
    name: country,
    flag: "🌍",
    code: "--"
  };
}

function isFavorite(id) {
  return favorites.includes(id);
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

function isValidStreamUrl(url) {
  if (typeof url !== "string" || !url.trim()) {
    return false;
  }

  try {
    const parsed = new URL(url);

    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:"
    );

  } catch {
    return false;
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
   CHANNEL FILTERING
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

      return (
        channel.name.toLowerCase().includes(query) ||
        channel.country.toLowerCase().includes(query) ||
        channel.category.toLowerCase().includes(query) ||
        country.name.toLowerCase().includes(query)
      );
    });
  }

  if (!showAllChannels && currentPage === "home" &&
      currentCountry === "all" && !currentSearch) {
    result = result.filter(channel => channel.featured);
  }

  return result;
}

/* =====================================================
   RENDER CHANNEL CARDS
===================================================== */

function createChannelCard(channel) {
  const country = getCountryInfo(channel.country);
  const favorite = isFavorite(channel.id);

  const logoContent = channel.logo
    ? `<img src="${escapeHTML(channel.logo)}"
            alt="${escapeHTML(channel.name)} logo"
            style="width:100%;height:100%;object-fit:contain"
            loading="lazy">`
    : escapeHTML(channel.shortName);

  return `
    <article class="channel-card
      ${currentChannel?.id === channel.id ? "selected" : ""}"
      data-channel-id="${escapeHTML(channel.id)}"
      tabindex="0"
      role="button"
      aria-label="Select ${escapeHTML(channel.name)}">

      <div class="channel-card-top">

        <span class="channel-live-tag">CHANNEL</span>

        <button
          class="channel-card-favorite ${favorite ? "active" : ""}"
          data-favorite-id="${escapeHTML(channel.id)}"
          aria-label="Toggle favorite"
          aria-pressed="${favorite}">
          ${favorite ? "♥" : "♡"}
        </button>

        <div class="channel-card-logo">
          ${logoContent}
        </div>

      </div>

      <div class="channel-card-info">
        <h3>${escapeHTML(channel.name)}</h3>
        <p>${country.flag} ${escapeHTML(country.name)}</p>
      </div>

      <div class="channel-card-bottom">
        <span>${escapeHTML(channel.category)}</span>
        <strong>${favorite ? "♥ SAVED" : "▶ WATCH"}</strong>
      </div>

    </article>
  `;
}

function renderChannels() {
  if (!elements.channelGrid) return;

  const filtered = getFilteredChannels();

  elements.channelGrid.innerHTML = "";

  if (filtered.length === 0) {
    elements.emptyState?.classList.remove("hidden");

    if (elements.emptyState) {
      const heading = elements.emptyState.querySelector("h3");
      const description = elements.emptyState.querySelector("p");

      if (heading) {
        heading.textContent = currentPage === "favorites"
          ? t("noFavorites")
          : t("noChannels");
      }

      if (description) {
        description.textContent = currentPage === "favorites"
          ? t("noFavoritesDescription")
          : t("noChannelsDescription");
      }
    }

    return;
  }

  elements.emptyState?.classList.add("hidden");

  elements.channelGrid.innerHTML = filtered
    .map(createChannelCard)
    .join("");
}

/* =====================================================
   FAVORITE SYSTEM
===================================================== */

function toggleFavorite(id) {
  const channel = getChannelById(id);

  if (!channel) return;

  if (isFavorite(id)) {
    favorites = favorites.filter(item => item !== id);
  } else {
    favorites.push(id);
  }

  saveFavorites(favorites);

  updateStatistics();
  renderChannels();
  updatePlayerFavorite();

  showToast(
    isFavorite(id)
      ? currentLanguage === "km"
        ? "បានបន្ថែមទៅ Favorite"
        : "Added to Favorites"
      : currentLanguage === "km"
        ? "បានដកចេញពី Favorite"
        : "Removed from Favorites"
  );
}

function updatePlayerFavorite() {
  if (!elements.playerFavorite) return;

  if (!currentChannel) {
    elements.playerFavorite.textContent = "♡";
    elements.playerFavorite.classList.remove("active");
    return;
  }

  const favorite = isFavorite(currentChannel.id);

  elements.playerFavorite.textContent = favorite ? "♥" : "♡";

  elements.playerFavorite.classList.toggle(
    "active",
    favorite
  );

  elements.playerFavorite.setAttribute(
    "aria-pressed",
    String(favorite)
  );
}

/* =====================================================
   VIDEO PLAYER
===================================================== */

function destroyPlayer() {
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  if (elements.videoPlayer) {
    elements.videoPlayer.pause();
    elements.videoPlayer.removeAttribute("src");
    elements.videoPlayer.load();
  }

  isLoadingStream = false;
}

function showPlayerPlaceholder() {
  elements.playerPlaceholder?.classList.remove("hidden");
  elements.playerError?.classList.add("hidden");
}

function showPlayerError(message) {
  elements.playerPlaceholder?.classList.add("hidden");
  elements.playerError?.classList.remove("hidden");

  if (elements.playerErrorText) {
    elements.playerErrorText.textContent = message;
  }
}

async function startVideo(url) {
  const video = elements.videoPlayer;

  if (!video) return;

  destroyPlayer();

  showPlayerPlaceholder();

  if (!isValidStreamUrl(url)) {
    showPlayerError(t("streamUnavailable"));
    return;
  }

  isLoadingStream = true;

  elements.playerPlaceholder?.classList.remove("hidden");

  const isHLS = /\.m3u8($|[?#])/i.test(url);

  try {

    if (isHLS && window.Hls && Hls.isSupported()) {

      hlsInstance = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
        maxBufferLength: 30
      });

      hlsInstance.loadSource(url);
      hlsInstance.attachMedia(video);

      hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
        isLoadingStream = false;
        elements.playerPlaceholder?.classList.add("hidden");

        video.play().catch(error => {
          console.info("Playback requires user interaction:", error);
        });
      });

      hlsInstance.on(Hls.Events.ERROR, (event, data) => {
        if (!data.fatal) return;

        console.error("HLS playback error:", data);

        isLoadingStream = false;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          showPlayerError(t("streamError"));
          hlsInstance?.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hlsInstance?.recoverMediaError();
        } else {
          destroyPlayer();
          showPlayerError(t("streamError"));
        }
      });

    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {

      video.src = url;

      video.addEventListener("loadedmetadata", () => {
        isLoadingStream = false;
        elements.playerPlaceholder?.classList.add("hidden");

        video.play().catch(error => {
          console.info("Playback requires user interaction:", error);
        });

      }, { once: true });

      video.addEventListener("error", () => {
        isLoadingStream = false;
        showPlayerError(t("streamError"));
      }, { once: true });

      video.load();

    } else {

      // Try native playback for other browser-supported formats.
      video.src = url;

      video.addEventListener("loadeddata", () => {
        isLoadingStream = false;
        elements.playerPlaceholder?.classList.add("hidden");
      }, { once: true });

      video.addEventListener("error", () => {
        isLoadingStream = false;
        showPlayerError(t("streamError"));
      }, { once: true });

      video.load();

    }

  } catch (error) {
    console.error("Player error:", error);
    isLoadingStream = false;
    showPlayerError(t("streamError"));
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
    elements.currentLogo.textContent = channel.shortName;
  }

  if (elements.currentChannel) {
    elements.currentChannel.textContent = channel.name;
  }

  const country = getCountryInfo(channel.country);

  if (elements.currentCountry) {
    elements.currentCountry.textContent =
      `${country.flag} ${country.name} • ${channel.category}`;
  }

  updatePlayerFavorite();

  renderChannels();

  startVideo(channel.streamUrl);

  elements.playerSection?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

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

  // Keyboard shortcut: Ctrl/Cmd + K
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
  currentPage = page;
  currentSearch = "";
  currentCountry = "all";
  showAllChannels = page !== "home";

  if (elements.searchInput) {
    elements.searchInput.value = "";
  }

  if (page === "countries") {
    showAllChannels = true;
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
}

function closeSidebar() {
  elements.sidebar?.classList.remove("open");
}

function setupSidebar() {
  elements.menuButton?.addEventListener("click", openSidebar);
  elements.closeSidebar?.addEventListener("click", closeSidebar);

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

      toggleFavorite(
        favoriteButton.dataset.favoriteId
      );

      return;
    }

    const card = event.target.closest("[data-channel-id]");

    if (card) {
      selectChannel(card.dataset.channelId);
    }
  });

  elements.channelGrid?.addEventListener("keydown", event => {
    if (event.target !== event.currentTarget &&
        event.target.closest("button")) {
      return;
    }

    if (event.key !== "Enter" && event.key !== " ") {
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
  const isKhmer = currentLanguage === "km";

  document.documentElement.lang = currentLanguage;

  if (elements.languageButton) {
    elements.languageButton.innerHTML = isKhmer
      ? 'KM <span>⌄</span>'
      : 'EN <span>⌄</span>';
  }

  const navKeys = {
    home: "home",
    live: "live",
    countries: "countries",
    favorites: "favorites"
  };

  document.querySelectorAll(".nav-item").forEach(button => {
    const key = navKeys[button.dataset.page];
    const label = button.lastChild;

    if (key && label) {
      label.textContent = " " + t(key);
    }
  });

  if (elements.searchInput) {
    elements.searchInput.placeholder = t("search");
  }

  if (elements.exploreButton) {
    elements.exploreButton.innerHTML =
      `<span>▶</span> ${t("explore")}`;
  }

  if (elements.totalChannels?.parentElement) {
    elements.totalChannels.parentElement.querySelector("p")
      .textContent = t("totalChannels");
  }

  if (elements.totalCountries?.parentElement) {
    elements.totalCountries.parentElement.querySelector("p")
      .textContent = t("totalCountries");
  }

  if (elements.totalFavorites?.parentElement) {
    elements.totalFavorites.parentElement.querySelector("p")
      .textContent = t("totalFavorites");
  }

  if (elements.retryButton) {
    elements.retryButton.textContent = t("tryAgain");
  }

  updatePage();
  renderChannels();
}

function toggleLanguage() {
  currentLanguage = currentLanguage === "en" ? "km" : "en";

  try {
    localStorage.setItem(
      APP_CONFIG.languageKey,
      currentLanguage
    );
  } catch (error) {
    console.warn("Language preference could not be saved:", error);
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
   TOAST NOTIFICATION
===================================================== */

function showToast(message) {
  let toast = document.getElementById("camboToast");

  if (!toast) {
    toast = document.createElement("div");
    toast.id = "camboToast";

    Object.assign(toast.style, {
      position: "fixed",
      bottom: "25px",
      left: "50%",
      transform: "translateX(-50%) translateY(20px)",
      background: "#1d2a3e",
      color: "#f0d48b",
      border: "1px solid rgba(214,173,87,.3)",
      padding: "12px 20px",
      borderRadius: "10px",
      fontSize: "12px",
      zIndex: "9999",
      opacity: "0",
      transition: ".25s",
      pointerEvents: "none",
      maxWidth: "90%",
      textAlign: "center"
    });

    document.body.appendChild(toast);
  }

  toast.textContent = message;

  toast.style.opacity = "1";
  toast.style.transform = "translateX(-50%) translateY(0)";

  clearTimeout(toast.hideTimeout);

  toast.hideTimeout = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform =
      "translateX(-50%) translateY(20px)";
  }, 2500);
}

/* =====================================================
   VIDEO EVENTS
===================================================== */

function setupVideoEvents() {
  elements.videoPlayer?.addEventListener("playing", () => {
    elements.playerPlaceholder?.classList.add("hidden");
    elements.playerError?.classList.add("hidden");
  });

  elements.videoPlayer?.addEventListener("waiting", () => {
    if (currentChannel && isLoadingStream) {
      elements.playerPlaceholder?.classList.remove("hidden");
    }
  });

  elements.retryButton?.addEventListener(
    "click",
    retryPlayer
  );
}

/* =====================================================
   INITIALIZE APPLICATION
===================================================== */

function initializeApp() {
  console.log(
    `${APP_CONFIG.name} v${APP_CONFIG.version} initialized`
  );

  updateStatistics();
  updatePage();

  setupFilters();
  setupSearch();
  setupNavigation();
  setupSidebar();
  setupChannelGrid();
  setupPlayerFavorite();
  setupLanguage();
  setupVideoEvents();

  updateLanguage();
  renderChannels();

  // Initial player state
  showPlayerPlaceholder();

  window.addEventListener("beforeunload", destroyPlayer);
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
