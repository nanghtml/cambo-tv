
/* =====================================================
   CAMBO TV
   CLOUDFLARE WORKER API
   Version: 3.0.0

   Features:
   - Public Channel API
   - Secure Admin Login
   - Signed Admin Sessions
   - Add / Edit / Delete Channels
   - Automatic Channel Discovery
   - Country Filtering
   - Pending Discovery Candidates
   - Manual Rights Approval
   - Cloudflare KV Database

   Environment:
   ADMIN_PASSWORD
   SESSION_SECRET
   ALLOWED_ORIGIN

   KV binding:
   CAMBO_TV_DB
===================================================== */

const VERSION = "3.0.0";

const CHANNELS_KEY = "cambo_tv_channels";
const DISCOVERY_KEY = "cambo_tv_discovery_candidates";

const SESSION_DURATION = 8 * 60 * 60;
const DISCOVERY_LIMIT = 500;

const CHANNELS_API =
  "https://iptv-org.github.io/api/channels.json";

const STREAMS_API =
  "https://iptv-org.github.io/api/streams.json";

const DISCOVERY_SOURCE =
  "https://github.com/iptv-org/iptv";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const DEFAULT_CHANNELS = [];

const COUNTRY_NAMES = {
  KH: "Cambodia",
  TH: "Thailand",
  VN: "Vietnam",
  LA: "Laos",
  SG: "Singapore",
  MY: "Malaysia",
  ID: "Indonesia",
  PH: "Philippines",
  US: "United States",
  GB: "United Kingdom",
  FR: "France",
  DE: "Germany",
  JP: "Japan",
  KR: "South Korea",
  CN: "China",
  IN: "India",
  AU: "Australia",
  CA: "Canada",
  NZ: "New Zealand",
  ES: "Spain",
  IT: "Italy",
  NL: "Netherlands",
  BR: "Brazil",
  TR: "Turkey"
};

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
    "Access-Control-Allow-Methods":
      "GET, POST, PUT, DELETE, OPTIONS",

    "Access-Control-Allow-Headers":
      "Content-Type, Authorization",

    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };

  if (allowed === "*") {
    headers["Access-Control-Allow-Origin"] = "*";
  } else if (
    origin &&
    allowed.split(",").map(x => x.trim()).includes(origin)
  ) {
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
   ENCODING HELPERS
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

  const binary = atob(padded);

  return Uint8Array.from(
    binary,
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
   CONSTANT-TIME COMPARISON
===================================================== */

function constantTimeEqual(a, b) {
  const left = encoder.encode(String(a));
  const right = encoder.encode(String(b));

  let difference = left.length ^ right.length;

  const maxLength = Math.max(
    left.length,
    right.length
  );

  for (let i = 0; i < maxLength; i++) {
    difference |=
      (left[i % (left.length || 1)] || 0) ^
      (right[i % (right.length || 1)] || 0);
  }

  return difference === 0;
}

/* =====================================================
   TOKEN SIGNING
===================================================== */

async function getSigningKey(secret) {
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET must contain at least 32 characters."
    );
  }

  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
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
  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return null;
  }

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

/* =====================================================
   AUTHENTICATION
===================================================== */

async function authenticate(request, env) {
  const authorization =
    request.headers.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }

  const token = authorization.slice(7).trim();

  return verifyToken(token, env);
}

async function requireAdmin(request, env) {
  const user = await authenticate(request, env);

  if (!user) return null;

  return user.role === "admin" ? user : null;
}

/* =====================================================
   DATABASE
===================================================== */

function requireDatabase(env) {
  if (!env.CAMBO_TV_DB) {
    throw new Error(
      "CAMBO_TV_DB KV binding is missing."
    );
  }
}

async function getChannels(env) {
  requireDatabase(env);

  const channels = await env.CAMBO_TV_DB.get(
    CHANNELS_KEY,
    "json"
  );

  return Array.isArray(channels)
    ? channels
    : DEFAULT_CHANNELS;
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

  const candidates = await env.CAMBO_TV_DB.get(
    DISCOVERY_KEY,
    "json"
  );

  return Array.isArray(candidates)
    ? candidates
    : [];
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

  if (
    typeof value !== "string" ||
    value.length > 2048
  ) {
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

  const name = String(input.name || "").trim();
  const country = String(input.country || "").trim();
  const category = String(input.category || "").trim();
  const streamUrl = String(input.streamUrl || "").trim();
  const sourceName = String(input.sourceName || "").trim();
  const sourceUrl = String(input.sourceUrl || "").trim();
  const logo = String(input.logo || "").trim();

  if (!name || name.length > 100) {
    return "Channel name is required and must be under 100 characters.";
  }

  if (!country || country.length > 60) {
    return "Country is required and must be under 60 characters.";
  }

  if (!category || category.length > 60) {
    return "Category is required and must be under 60 characters.";
  }

  if (!isSafeHttpsUrl(streamUrl, true)) {
    return "Stream URL must be a valid HTTPS URL.";
  }

  if (!sourceName || sourceName.length > 120) {
    return "Source name is required.";
  }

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

    name: String(input.name).trim(),

    shortName: String(
      input.shortName ||
      input.name.substring(0, 4)
    ).trim().substring(0, 12),

    country: String(input.country).trim(),

    category: String(input.category).trim(),

    streamUrl: String(input.streamUrl).trim(),

    logo: String(input.logo || "").trim(),

    sourceName: String(input.sourceName).trim(),

    sourceUrl: String(input.sourceUrl).trim(),

    rightsConfirmed: true,

    enabled: input.enabled !== false,

    featured: input.featured === true,

    updatedAt: new Date().toISOString(),

    createdAt:
      existing.createdAt || new Date().toISOString()
  };
}

/* =====================================================
   REQUEST BODY
===================================================== */

async function readBody(request) {
  const contentType =
    request.headers.get("Content-Type") || "";

  if (!contentType.includes("application/json")) {
    throw new Error(
      "Content-Type must be application/json."
    );
  }

  const text = await request.text();

  if (text.length > 30000) {
    throw new Error("Request body is too large.");
  }

  return JSON.parse(text);
}

/* =====================================================
   DISCOVERY HELPERS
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
      headers: {
        "Accept": "application/json",
        "User-Agent": "CAMBO-TV-Discovery/3.0"
      },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(
        "Discovery source returned HTTP " +
        response.status
      );
    }

    return await response.json();

  } finally {
    clearTimeout(timeout);
  }
}

function normalizeCountryCode(value) {
  return String(value || "")
    .trim()
    .toUpperCase();
}

function countryName(code) {
  return COUNTRY_NAMES[code] || code;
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

async function makeCandidateId(channelId, streamUrl) {
  const value = channelId + "|" + streamUrl;

  const hash = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(value)
  );

  return base64urlEncode(
    new Uint8Array(hash)
  ).substring(0, 32);
}

function isHttpsStream(value) {
  if (!isSafeHttpsUrl(value, true)) {
    return false;
  }

  return true;
}

/* =====================================================
   AUTO CHANNEL DISCOVERY
===================================================== */

async function adminDiscoverChannels(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(
      request,
      env,
      "Unauthorized.",
      401
    );
  }

  const url = new URL(request.url);

  const requestedCountry = normalizeCountryCode(
    url.searchParams.get("country") || "KH"
  );

  const allowedCountries = [
    "KH", "TH", "VN", "LA", "SG",
    "MY", "ID", "PH", "US", "GB",
    "FR", "DE", "JP", "KR", "CN",
    "IN", "AU", "CA", "NZ", "ES",
    "IT", "NL", "BR", "TR", "ALL"
  ];

  if (!allowedCountries.includes(requestedCountry)) {
    return errorResponse(
      request,
      env,
      "Unsupported country code."
    );
  }

  try {
    const [channelData, streamData] = await Promise.all([
      fetchJson(CHANNELS_API),
      fetchJson(STREAMS_API)
    ]);

    if (
      !Array.isArray(channelData) ||
      !Array.isArray(streamData)
    ) {
      throw new Error(
        "Discovery source returned invalid data."
      );
    }

    const channelsById = new Map();

    for (const channel of channelData) {
      if (!channel || !channel.id || !channel.name) {
        continue;
      }

      const code = normalizeCountryCode(channel.country);

      if (
        requestedCountry !== "ALL" &&
        code !== requestedCountry
      ) {
        continue;
      }

      if (
        channel.closed ||
        channel.replaced_by ||
        channel.is_nsfw === true
      ) {
        continue;
      }

      channelsById.set(channel.id, channel);
    }

    const existingChannels = await getChannels(env);

    const existingKeys = new Set(
      existingChannels.map(channel =>
        String(channel.name).toLowerCase() +
        "|" +
        String(channel.country).toLowerCase()
      )
    );

    const candidates = [];
    const seen = new Set();

    for (const stream of streamData) {
      if (
        !stream ||
        !stream.channel ||
        !stream.url ||
        !isHttpsStream(stream.url)
      ) {
        continue;
      }

      const channel = channelsById.get(stream.channel);

      if (!channel) continue;

      const duplicateKey =
        String(channel.name).toLowerCase() +
        "|" +
        countryName(channel.country).toLowerCase();

      if (existingKeys.has(duplicateKey)) {
        continue;
      }

      const uniqueKey = stream.channel + "|" + stream.url;

      if (seen.has(uniqueKey)) continue;

      seen.add(uniqueKey);

      const candidateId = await makeCandidateId(
        stream.channel,
        stream.url
      );

      candidates.push({
        candidateId,

        externalId: channel.id,

        name: channel.name,

        shortName: channel.name.substring(0, 4),

        country: countryName(channel.country),

        countryCode: channel.country,

        category: normalizeCategory(channel.categories),

        streamUrl: stream.url,

        quality: stream.quality || null,

        labels: Array.isArray(stream.labels)
          ? stream.labels
          : [],

        sourceName: "IPTV-org public directory",

        sourceUrl: isSafeHttpsUrl(channel.website)
          ? channel.website
          : DISCOVERY_SOURCE,

        directoryUrl: DISCOVERY_SOURCE,

        rightsStatus: "pending",

        enabled: false,

        discoveredAt: new Date().toISOString()
      });

      if (candidates.length >= DISCOVERY_LIMIT) {
        break;
      }
    }

    await saveCandidates(env, candidates);

    return respond(request, env, {
      success: true,

      version: VERSION,

      message: "Channel discovery completed.",

      country: requestedCountry,

      totalMetadataChannels: channelsById.size,

      totalCandidates: candidates.length,

      pendingApproval: candidates.length,

      candidates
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
   ADMIN: LIST DISCOVERY CANDIDATES
===================================================== */

async function adminListCandidates(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(
      request,
      env,
      "Unauthorized.",
      401
    );
  }

  const candidates = await getCandidates(env);

  return respond(request, env, {
    success: true,
    total: candidates.length,
    candidates
  });
}

/* =====================================================
   ADMIN: IMPORT DISCOVERED CHANNEL
===================================================== */

async function adminImportCandidate(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(
      request,
      env,
      "Unauthorized.",
      401
    );
  }

  let body;

  try {
    body = await readBody(request);
  } catch (error) {
    return errorResponse(
      request,
      env,
      error.message
    );
  }

  const candidateId = String(
    body.candidateId || ""
  ).trim();

  if (!candidateId || candidateId.length > 100) {
    return errorResponse(
      request,
      env,
      "Valid candidateId is required."
    );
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
      "Discovery candidate not found. Run discovery again.",
      404
    );
  }

  if (!isHttpsStream(candidate.streamUrl)) {
    return errorResponse(
      request,
      env,
      "Candidate stream URL is not a valid HTTPS URL."
    );
  }

  const channels = await getChannels(env);

  const duplicate = channels.some(channel =>
    channel.name.toLowerCase() ===
      candidate.name.toLowerCase() &&
    channel.country.toLowerCase() ===
      candidate.country.toLowerCase()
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

    // Imported channels stay disabled until
    // the administrator checks and enables them.
    enabled: false,
    featured: false
  });

  channels.push(newChannel);

  await saveChannels(env, channels);

  const remainingCandidates = candidates.filter(
    item => item.candidateId !== candidateId
  );

  await saveCandidates(env, remainingCandidates);

  return respond(request, env, {
    success: true,

    message:
      "Channel imported successfully. It is disabled until reviewed.",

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
      logo: channel.logo,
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
    return errorResponse(
      request,
      env,
      error.message
    );
  }

  if (
    typeof body.password !== "string" ||
    body.password.length > 256 ||
    !constantTimeEqual(
      body.password,
      env.ADMIN_PASSWORD
    )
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
    return errorResponse(
      request,
      env,
      error.message,
      500
    );
  }
}

/* =====================================================
   ADMIN: LIST CHANNELS
===================================================== */

async function adminListChannels(request, env) {
  const user = await requireAdmin(request, env);

  if (!user) {
    return errorResponse(
      request,
      env,
      "Unauthorized.",
      401
    );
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
    return errorResponse(
      request,
      env,
      "Unauthorized.",
      401
    );
  }

  let body;

  try {
    body = await readBody(request);
  } catch (error) {
    return errorResponse(
      request,
      env,
      error.message
    );
  }

  const validation = validateChannel(body);

  if (validation) {
    return errorResponse(
      request,
      env,
      validation
    );
  }

  const channels = await getChannels(env);

  const duplicate = channels.some(channel =>
    channel.name.toLowerCase() ===
      body.name.trim().toLowerCase() &&
    channel.country.toLowerCase() ===
      body.country.trim().toLowerCase()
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
    return errorResponse(
      request,
      env,
      "Unauthorized.",
      401
    );
  }

  let body;

  try {
    body = await readBody(request);
  } catch (error) {
    return errorResponse(
      request,
      env,
      error.message
    );
  }

  const validation = validateChannel(body);

  if (validation) {
    return errorResponse(
      request,
      env,
      validation
    );
  }

  const channels = await getChannels(env);

  const index = channels.findIndex(
    channel => channel.id === id
  );

  if (index === -1) {
    return errorResponse(
      request,
      env,
      "Channel not found.",
      404
    );
  }

  const duplicate = channels.some((channel, i) =>
    i !== index &&
    channel.name.toLowerCase() ===
      body.name.trim().toLowerCase() &&
    channel.country.toLowerCase() ===
      body.country.trim().toLowerCase()
  );

  if (duplicate) {
    return errorResponse(
      request,
      env,
      "Another channel already uses this name and country.",
      409
    );
  }

  const updated = normalizeChannel(
    body,
    channels[index]
  );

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
    return errorResponse(
      request,
      env,
      "Unauthorized.",
      401
    );
  }

  const channels = await getChannels(env);

  const index = channels.findIndex(
    channel => channel.id === id
  );

  if (index === -1) {
    return errorResponse(
      request,
      env,
      "Channel not found.",
      404
    );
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

  if (
    path === "/api/health" &&
    method === "GET"
  ) {
    return healthCheck(request, env);
  }

  if (
    path === "/api/channels" &&
    method === "GET"
  ) {
    return publicChannels(request, env);
  }

  if (
    path === "/api/admin/login" &&
    method === "POST"
  ) {
    return adminLogin(request, env);
  }

  if (
    path === "/api/admin/me" &&
    method === "GET"
  ) {
    const user = await requireAdmin(request, env);

    if (!user) {
      return errorResponse(
        request,
        env,
        "Unauthorized.",
        401
      );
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

  if (
    path === "/api/admin/discover" &&
    method === "GET"
  ) {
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

  if (
    path === "/api/admin/channels" &&
    method === "GET"
  ) {
    return adminListChannels(request, env);
  }

  if (
    path === "/api/admin/channels" &&
    method === "POST"
  ) {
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
      console.error(
        "CAMBO TV API error:",
        error
      );

      return respond(request, env, {
        success: false,
        error: "Internal server error."
      }, 500);
    }
  }
};
