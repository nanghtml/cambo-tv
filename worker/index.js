
/* =====================================================
   CAMBO TV
   CLOUDFLARE WORKER API
   Version: 4.0.0

   Features:
   - Public Channel API
   - Secure Admin Login
   - Signed Admin Sessions
   - Add / Edit / Delete Channels
   - Smart Channel Discovery
   - Duplicate Detection
   - Multiple Stream Alternatives
   - Candidate Review and Import
   - HTTPS URL Format Validation
   - Cloudflare KV Database

   Environment:
   ADMIN_PASSWORD
   SESSION_SECRET
   ALLOWED_ORIGIN

   KV binding:
   CAMBO_TV_DB
===================================================== */

const VERSION = "4.0.0";

const CHANNELS_KEY = "cambo_tv_channels";
const DISCOVERY_KEY = "cambo_tv_discovery_candidates";

const SESSION_DURATION = 8 * 60 * 60;
const DISCOVERY_LIMIT = 500;

const CHANNELS_API = "https://iptv-org.github.io/api/channels.json";
const STREAMS_API = "https://iptv-org.github.io/api/streams.json";
const DISCOVERY_SOURCE = "https://github.com/iptv-org/iptv";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const COUNTRY_NAMES = {
  KH: "Cambodia", TH: "Thailand", VN: "Vietnam",
  LA: "Laos", SG: "Singapore", MY: "Malaysia",
  ID: "Indonesia", PH: "Philippines", US: "United States",
  GB: "United Kingdom", FR: "France", DE: "Germany",
  JP: "Japan", KR: "South Korea", CN: "China",
  IN: "India", AU: "Australia", CA: "Canada",
  NZ: "New Zealand", ES: "Spain", IT: "Italy",
  NL: "Netherlands", BR: "Brazil", TR: "Turkey"
};

const ALLOWED_COUNTRIES = [
  ...Object.keys(COUNTRY_NAMES),
  "ALL"
];

/* =====================================================
   RESPONSE HELPERS
===================================================== */

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = env.ALLOWED_ORIGIN || "";

  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };

  const allowedOrigins = allowed.split(",")
    .map(value => value.trim())
    .filter(Boolean);

  if (allowed === "*") {
    headers["Access-Control-Allow-Origin"] = "*";
  } else if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

function respond(request, env, data, status = 200) {
  return json(data, status, getCorsHeaders(request, env));
}

function errorResponse(request, env, message, status = 400) {
  return respond(request, env, {
    success: false,
    error: message
  }, status);
}

/* =====================================================
   ENCODING
===================================================== */

function base64urlEncode(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64urlDecode(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = base64.padEnd(
    Math.ceil(base64.length / 4) * 4,
    "="
  );

  return Uint8Array.from(
    atob(padded),
    character => character.charCodeAt(0)
  );
}

function encodeJSON(value) {
  return base64urlEncode(
    encoder.encode(JSON.stringify(value))
  );
}

function decodeJSON(value) {
  return JSON.parse(
    decoder.decode(base64urlDecode(value))
  );
}

/* =====================================================
   SECURITY
===================================================== */

function constantTimeEqual(a, b) {
  const left = encoder.encode(String(a));
  const right = encoder.encode(String(b));

  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);

  for (let i = 0; i < length; i++) {
    difference |= (left[i] || 0) ^ (right[i] || 0);
  }

  return difference === 0;
}

async function getSigningKey(secret) {
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET must contain at least 32 characters."
    );
  }

  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function createToken(env) {
  const now = Math.floor(Date.now() / 1000);

  const payload = {
    role: "admin",
    iat: now,
    exp: now + SESSION_DURATION,
    nonce: crypto.randomUUID()
  };

  const body = encodeJSON(payload);
  const key = await getSigningKey(env.SESSION_SECRET);

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(body)
  );

  return body + "." + base64urlEncode(
    new Uint8Array(signature)
  );
}

async function verifyToken(token, env) {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  try {
    const [body, signature] = parts;
    const key = await getSigningKey(env.SESSION_SECRET);

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64urlDecode(signature),
      encoder.encode(body)
    );

    if (!valid) return null;

    const payload = decodeJSON(body);
    const now = Math.floor(Date.now() / 1000);

    if (
      payload.role !== "admin" ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

async function requireAdmin(request, env) {
  const authorization = request.headers.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }

  const token = authorization.slice(7).trim();
  const user = await verifyToken(token, env);

  return user?.role === "admin" ? user : null;
}

/* =====================================================
   DATABASE
===================================================== */

function requireDatabase(env) {
  if (!env.CAMBO_TV_DB) {
    throw new Error("CAMBO_TV_DB KV binding is missing.");
  }
}

async function getChannels(env) {
  requireDatabase(env);

  const value = await env.CAMBO_TV_DB.get(CHANNELS_KEY, "json");
  return Array.isArray(value) ? value : [];
}

async function saveChannels(env, channels) {
  requireDatabase(env);

  await env.CAMBO_TV_DB.put(
    CHANNELS_KEY,
    JSON.stringify(channels)
  );
}

async function getCandidates(env) {
  requireDatabase(env);

  const value = await env.CAMBO_TV_DB.get(DISCOVERY_KEY, "json");
  return Array.isArray(value) ? value : [];
}

async function saveCandidates(env, candidates) {
  requireDatabase(env);

  await env.CAMBO_TV_DB.put(
    DISCOVERY_KEY,
    JSON.stringify(candidates)
  );
}

/* =====================================================
   URL VALIDATION
===================================================== */

function isSafeHttpsUrl(value, required = false) {
  if (!value) return !required;

  if (typeof value !== "string" || value.length > 2048) {
    return false;
  }

  try {
    const url = new URL(value);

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
   NORMALIZATION
===================================================== */

function cleanText(value, max = 120) {
  return String(value || "").trim().substring(0, max);
}

function normalizeName(value) {
  return cleanText(value, 120)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizeCountry(value) {
  return cleanText(value, 60).toLowerCase();
}

function channelDuplicateKey(name, country) {
  return normalizeName(name) + "|" + normalizeCountry(country);
}

function countryName(code) {
  return COUNTRY_NAMES[code] || code;
}

function normalizeCountryCode(value) {
  return String(value || "").trim().toUpperCase();
}

function normalizeCategory(categories) {
  if (!Array.isArray(categories) || !categories.length) {
    return "General";
  }

  const value = String(categories[0]).toLowerCase();

  const names = {
    general: "General",
    news: "News",
    sports: "Sports",
    movies: "Movies",
    entertainment: "Entertainment",
    music: "Music",
    education: "Education",
    kids: "Kids",
    documentary: "Documentary",
    religious: "Religious"
  };

  return names[value] || "General";
}

function qualityScore(value) {
  const match = String(value || "").match(/(\d{3,4})p/i);
  return match ? Number(match[1]) : 0;
}

function chooseBestStream(streams) {
  return [...streams].sort((a, b) => {
    return qualityScore(b.quality) - qualityScore(a.quality);
  })[0];
}

/* =====================================================
   REQUEST BODY
===================================================== */

async function readBody(request) {
  const contentType = request.headers.get("Content-Type") || "";

  if (!contentType.includes("application/json")) {
    throw new Error("Content-Type must be application/json.");
  }

  const text = await request.text();

  if (text.length > 30000) {
    throw new Error("Request body is too large.");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON request body.");
  }
}

/* =====================================================
   CHANNEL VALIDATION
===================================================== */

function validateChannel(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return "Invalid channel data.";
  }

  const name = cleanText(input.name, 100);
  const country = cleanText(input.country, 60);
  const category = cleanText(input.category, 60);
  const streamUrl = cleanText(input.streamUrl, 2048);
  const sourceName = cleanText(input.sourceName, 120);
  const sourceUrl = cleanText(input.sourceUrl, 2048);
  const logo = cleanText(input.logoUrl || input.logo, 2048);

  if (!name) return "Channel name is required.";
  if (!country) return "Country is required.";
  if (!category) return "Category is required.";

  if (!isSafeHttpsUrl(streamUrl, true)) {
    return "Stream URL must be a valid HTTPS URL.";
  }

  if (!sourceName) return "Source name is required.";

  if (!isSafeHttpsUrl(sourceUrl, true)) {
    return "Source URL must be HTTPS.";
  }

  if (logo && !isSafeHttpsUrl(logo)) {
    return "Logo URL must be HTTPS.";
  }

  if (input.rightsConfirmed !== true) {
    return "You must confirm that you have permission to publish this stream.";
  }

  if (
    input.enabled !== undefined &&
    typeof input.enabled !== "boolean"
  ) {
    return "Enabled must be true or false.";
  }

  return null;
}

function normalizeChannel(input, existing = {}) {
  return {
    id: existing.id || crypto.randomUUID(),

    name: cleanText(input.name, 100),

    shortName: cleanText(
      input.shortName || input.name.substring(0, 4),
      12
    ),

    country: cleanText(input.country, 60),
    category: cleanText(input.category, 60),
    streamUrl: cleanText(input.streamUrl, 2048),

    logo: cleanText(input.logoUrl || input.logo, 2048),

    sourceName: cleanText(input.sourceName, 120),
    sourceUrl: cleanText(input.sourceUrl, 2048),

    rightsConfirmed: true,
    enabled: input.enabled !== false,
    featured: input.featured === true,

    updatedAt: new Date().toISOString(),
    createdAt: existing.createdAt || new Date().toISOString()
  };
}

/* =====================================================
   DISCOVERY SOURCE
===================================================== */

async function fetchJson(url) {
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    20000
  );

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { "Accept": "application/json" },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error("Discovery source HTTP " + response.status);
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function makeCandidateId(channelId) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(String(channelId))
  );

  return base64urlEncode(new Uint8Array(hash)).substring(0, 32);
}

/* =====================================================
   DISCOVERY: SMART DUPLICATE DETECTION
===================================================== */

async function adminDiscoverChannels(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(request, env, "Unauthorized.", 401);
  }

  const url = new URL(request.url);

  const requestedCountry = normalizeCountryCode(
    url.searchParams.get("country") || "KH"
  );

  if (!ALLOWED_COUNTRIES.includes(requestedCountry)) {
    return errorResponse(request, env, "Unsupported country code.");
  }

  try {
    const [channelData, streamData, existingChannels] =
      await Promise.all([
        fetchJson(CHANNELS_API),
        fetchJson(STREAMS_API),
        getChannels(env)
      ]);

    if (!Array.isArray(channelData) || !Array.isArray(streamData)) {
      throw new Error("Discovery source returned invalid data.");
    }

    const metadata = new Map();

    for (const channel of channelData) {
      if (!channel?.id || !channel?.name) continue;

      const code = normalizeCountryCode(channel.country);

      if (requestedCountry !== "ALL" && code !== requestedCountry) {
        continue;
      }

      if (
        channel.closed ||
        channel.replaced_by ||
        channel.is_nsfw === true
      ) {
        continue;
      }

      metadata.set(channel.id, channel);
    }

    const existingKeys = new Set(
      existingChannels.map(channel =>
        channelDuplicateKey(channel.name, channel.country)
      )
    );

    // Group streams by channel ID, not by stream URL.
    const grouped = new Map();

    for (const stream of streamData) {
      if (!stream?.channel || !isSafeHttpsUrl(stream.url, true)) {
        continue;
      }

      const channel = metadata.get(stream.channel);
      if (!channel) continue;

      if (!grouped.has(stream.channel)) {
        grouped.set(stream.channel, []);
      }

      const list = grouped.get(stream.channel);

      if (!list.some(item => item.url === stream.url)) {
        list.push({
          url: stream.url,
          quality: stream.quality || null,
          labels: Array.isArray(stream.labels) ? stream.labels : []
        });
      }
    }

    const candidates = [];
    let alreadyRegistered = 0;

    for (const [channelId, streams] of grouped.entries()) {
      const channel = metadata.get(channelId);
      const country = countryName(channel.country);

      const key = channelDuplicateKey(channel.name, country);

      if (existingKeys.has(key)) {
        alreadyRegistered++;
        continue;
      }

      if (!streams.length) continue;

      const best = chooseBestStream(streams);
      const candidateId = await makeCandidateId(channelId);

      const candidate = {
        candidateId,
        externalId: channelId,

        name: channel.name,
        shortName: channel.name.substring(0, 4),

        country,
        countryCode: channel.country,

        category: normalizeCategory(channel.categories),

        streamUrl: best.url,
        quality: best.quality || null,

        alternateStreams: streams
          .filter(item => item.url !== best.url)
          .map(item => ({
            streamUrl: item.url,
            quality: item.quality || null,
            labels: item.labels
          })),

        streamCount: streams.length,

        // URL syntax is checked. Actual playback has not
        // been tested by this API.
        streamStatus: "not_tested",
        urlFormatValid: true,

        labels: best.labels,

        sourceName: "IPTV-org public directory",

        sourceUrl: isSafeHttpsUrl(channel.website)
          ? channel.website
          : DISCOVERY_SOURCE,

        directoryUrl: DISCOVERY_SOURCE,

        rightsStatus: "pending",
        enabled: false,

        discoveredAt: new Date().toISOString()
      };

      candidates.push(candidate);

      if (candidates.length >= DISCOVERY_LIMIT) break;
    }

    // One candidate per channel ID; also avoid duplicate names
    // across different external IDs in the same country.
    const uniqueCandidates = [];
    const seenNames = new Set();

    for (const candidate of candidates) {
      const key = channelDuplicateKey(
        candidate.name,
        candidate.country
      );

      if (seenNames.has(key)) continue;

      seenNames.add(key);
      uniqueCandidates.push(candidate);
    }

    await saveCandidates(env, uniqueCandidates);

    return respond(request, env, {
      success: true,
      version: VERSION,
      message: "Smart channel discovery completed.",
      country: requestedCountry,

      totalMetadataChannels: metadata.size,
      totalStreamChannels: grouped.size,
      totalCandidates: uniqueCandidates.length,
      pendingApproval: uniqueCandidates.length,
      alreadyRegistered,

      candidates: uniqueCandidates
    });

  } catch (error) {
    console.error("Discovery error:", error);

    return errorResponse(
      request,
      env,
      "Unable to discover channels. Please try again later.",
      502
    );
  }
}

/* =====================================================
   ADMIN: LIST CANDIDATES
===================================================== */

async function adminListCandidates(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(request, env, "Unauthorized.", 401);
  }

  const candidates = await getCandidates(env);

  return respond(request, env, {
    success: true,
    total: candidates.length,
    candidates
  });
}

/* =====================================================
   ADMIN: IMPORT CANDIDATE
===================================================== */

async function adminImportCandidate(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(request, env, "Unauthorized.", 401);
  }

  let body;

  try {
    body = await readBody(request);
  } catch (error) {
    return errorResponse(request, env, error.message);
  }

  const candidateId = cleanText(body.candidateId, 100);

  if (!candidateId) {
    return errorResponse(request, env, "Valid candidateId is required.");
  }

  if (body.rightsConfirmed !== true) {
    return errorResponse(
      request,
      env,
      "You must confirm that you have permission to publish this stream."
    );
  }

  const candidates = await getCandidates(env);

  const candidate = candidates.find(
    item => item.candidateId === candidateId
  );

  if (!candidate) {
    return errorResponse(
      request,
      env,
      "Candidate not found. Run discovery again.",
      404
    );
  }

  if (!isSafeHttpsUrl(candidate.streamUrl, true)) {
    return errorResponse(
      request,
      env,
      "Candidate stream URL is invalid."
    );
  }

  const channels = await getChannels(env);

  const duplicate = channels.some(channel =>
    channelDuplicateKey(channel.name, channel.country) ===
    channelDuplicateKey(candidate.name, candidate.country)
  );

  if (duplicate) {
    return errorResponse(
      request,
      env,
      "This channel already exists.",
      409
    );
  }

  const newChannel = normalizeChannel({
    name: candidate.name,
    shortName: candidate.shortName,
    country: candidate.country,
    category: candidate.category,
    streamUrl: candidate.streamUrl,
    logo: "",
    sourceName: candidate.sourceName,
    sourceUrl: candidate.sourceUrl,
    rightsConfirmed: true,
    enabled: false,
    featured: false
  });

  // Keep alternative streams for administrator reference.
  newChannel.alternateStreams = candidate.alternateStreams || [];
  newChannel.streamStatus = "not_tested";

  channels.push(newChannel);
  await saveChannels(env, channels);

  await saveCandidates(
    env,
    candidates.filter(item => item.candidateId !== candidateId)
  );

  return respond(request, env, {
    success: true,
    message: "Channel imported. It remains disabled pending review.",
    channel: newChannel
  }, 201);
}

/* =====================================================
   PUBLIC CHANNEL API
===================================================== */

async function publicChannels(request, env) {
  const channels = await getChannels(env);

  const result = channels
    .filter(channel =>
      channel.enabled === true &&
      channel.rightsConfirmed === true
    )
    .map(channel => ({
      id: channel.id,
      name: channel.name,
      shortName: channel.shortName,
      country: channel.country,
      category: channel.category,
      streamUrl: channel.streamUrl,
      logo: channel.logo || "",
      logoUrl: channel.logo || "",
      sourceName: channel.sourceName,
      sourceUrl: channel.sourceUrl,
      featured: channel.featured
    }));

  return respond(request, env, {
    success: true,
    version: VERSION,
    updatedAt: new Date().toISOString(),
    total: result.length,
    channels: result
  });
}

/* =====================================================
   ADMIN LOGIN
===================================================== */

async function adminLogin(request, env) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return errorResponse(
      request,
      env,
      "Admin security configuration is missing.",
      503
    );
  }

  let body;

  try {
    body = await readBody(request);
  } catch (error) {
    return errorResponse(request, env, error.message);
  }

  if (
    typeof body.password !== "string" ||
    body.password.length > 256 ||
    !constantTimeEqual(body.password, env.ADMIN_PASSWORD)
  ) {
    return errorResponse(
      request,
      env,
      "Invalid administrator password.",
      401
    );
  }

  try {
    const token = await createToken(env);

    return respond(request, env, {
      success: true,
      token,
      expiresIn: SESSION_DURATION,
      user: {
        role: "admin",
        name: "CAMBO TV Administrator"
      }
    });
  } catch (error) {
    return errorResponse(request, env, error.message, 500);
  }
}

/* =====================================================
   ADMIN: LIST CHANNELS
===================================================== */

async function adminListChannels(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(request, env, "Unauthorized.", 401);
  }

  const channels = await getChannels(env);

  return respond(request, env, {
    success: true,
    total: channels.length,
    channels
  });
}

/* =====================================================
   ADMIN: ADD CHANNEL
===================================================== */

async function adminAddChannel(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(request, env, "Unauthorized.", 401);
  }

  let body;

  try {
    body = await readBody(request);
  } catch (error) {
    return errorResponse(request, env, error.message);
  }

  const validation = validateChannel(body);

  if (validation) {
    return errorResponse(request, env, validation);
  }

  const channels = await getChannels(env);

  const duplicate = channels.some(channel =>
    channelDuplicateKey(channel.name, channel.country) ===
    channelDuplicateKey(body.name, body.country)
  );

  if (duplicate) {
    return errorResponse(
      request,
      env,
      "A channel with this name and country already exists.",
      409
    );
  }

  const channel = normalizeChannel(body);

  channels.push(channel);
  await saveChannels(env, channels);

  return respond(request, env, {
    success: true,
    message: "Channel created successfully.",
    channel
  }, 201);
}

/* =====================================================
   ADMIN: UPDATE CHANNEL
===================================================== */

async function adminUpdateChannel(request, env, id) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(request, env, "Unauthorized.", 401);
  }

  let body;

  try {
    body = await readBody(request);
  } catch (error) {
    return errorResponse(request, env, error.message);
  }

  const validation = validateChannel(body);

  if (validation) {
    return errorResponse(request, env, validation);
  }

  const channels = await getChannels(env);

  const index = channels.findIndex(channel => channel.id === id);

  if (index === -1) {
    return errorResponse(request, env, "Channel not found.", 404);
  }

  const duplicate = channels.some((channel, i) =>
    i !== index &&
    channelDuplicateKey(channel.name, channel.country) ===
    channelDuplicateKey(body.name, body.country)
  );

  if (duplicate) {
    return errorResponse(
      request,
      env,
      "Another channel already uses this name and country.",
      409
    );
  }

  const updated = normalizeChannel(body, channels[index]);

  // Preserve existing alternative stream information.
  updated.alternateStreams = channels[index].alternateStreams || [];
  updated.streamStatus = channels[index].streamStatus || "not_tested";

  channels[index] = updated;

  await saveChannels(env, channels);

  return respond(request, env, {
    success: true,
    message: "Channel updated successfully.",
    channel: updated
  });
}

/* =====================================================
   ADMIN: DELETE CHANNEL
===================================================== */

async function adminDeleteChannel(request, env, id) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(request, env, "Unauthorized.", 401);
  }

  const channels = await getChannels(env);
  const index = channels.findIndex(channel => channel.id === id);

  if (index === -1) {
    return errorResponse(request, env, "Channel not found.", 404);
  }

  channels.splice(index, 1);
  await saveChannels(env, channels);

  return respond(request, env, {
    success: true,
    message: "Channel deleted successfully."
  });
}

/* =====================================================
   HEALTH CHECK
===================================================== */

async function healthCheck(request, env) {
  return respond(request, env, {
    success: true,
    name: "CAMBO TV API",
    version: VERSION,
    status: "online",
    features: [
      "channels",
      "admin",
      "discovery",
      "duplicate-detection",
      "alternate-streams",
      "url-format-validation",
      "country-filter"
    ],
    timestamp: new Date().toISOString()
  });
}

/* =====================================================
   MAIN ROUTER
===================================================== */

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: getCorsHeaders(request, env)
    });
  }

  if (path === "/api/health" && method === "GET") {
    return healthCheck(request, env);
  }

  if (path === "/api/channels" && method === "GET") {
    return publicChannels(request, env);
  }

  if (path === "/api/admin/login" && method === "POST") {
    return adminLogin(request, env);
  }

  if (path === "/api/admin/me" && method === "GET") {
    const user = await requireAdmin(request, env);

    if (!user) {
      return errorResponse(request, env, "Unauthorized.", 401);
    }

    return respond(request, env, {
      success: true,
      user: {
        role: "admin",
        name: "CAMBO TV Administrator"
      },
      expiresAt: user.exp
    });
  }

  if (path === "/api/admin/discover" && method === "GET") {
    return adminDiscoverChannels(request, env);
  }

  if (
    path === "/api/admin/discover/candidates" &&
    method === "GET"
  ) {
    return adminListCandidates(request, env);
  }

  if (
    path === "/api/admin/discover/import" &&
    method === "POST"
  ) {
    return adminImportCandidate(request, env);
  }

  if (path === "/api/admin/channels" && method === "GET") {
    return adminListChannels(request, env);
  }

  if (path === "/api/admin/channels" && method === "POST") {
    return adminAddChannel(request, env);
  }

  const channelMatch = path.match(
    /^\/api\/admin\/channels\/([a-zA-Z0-9-]+)$/
  );

  if (channelMatch) {
    const id = channelMatch[1];

    if (method === "PUT") {
      return adminUpdateChannel(request, env, id);
    }

    if (method === "DELETE") {
      return adminDeleteChannel(request, env, id);
    }
  }

  return errorResponse(
    request,
    env,
    "API endpoint not found.",
    404
  );
}

/* =====================================================
   CLOUDFLARE WORKER ENTRY
===================================================== */

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (error) {
      console.error("CAMBO TV API error:", error);

      return respond(request, env, {
        success: false,
        error: "Internal server error."
      }, 500);
    }
  }
};
