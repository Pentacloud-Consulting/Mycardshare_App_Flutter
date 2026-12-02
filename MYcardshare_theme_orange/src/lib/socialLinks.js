export const SOCIAL_PLATFORM_IDS = [
  "whatsapp",
  "linkedin",
  "instagram",
  "twitter",
  "facebook",
  "github",
  "youtube",
  "website",
  "calendly",
  "telegram",
  "pinterest",
  "portfolio",
];

const SYNCED_FLAT_SOCIAL_KEYS = [
  "whatsapp",
  "linkedin",
  "instagram",
  "twitter",
  "facebook",
  "github",
  "youtube",
  "calendly",
  "telegram",
  "pinterest",
  "portfolio",
];

const PLATFORM_ALIASES = {
  whatsapp: "whatsapp",
  wa: "whatsapp",
  linkedin: "linkedin",
  instagram: "instagram",
  ig: "instagram",
  insta: "instagram",
  twitter: "twitter",
  x: "twitter",
  "x (twitter)": "twitter",
  facebook: "facebook",
  fb: "facebook",
  github: "github",
  youtube: "youtube",
  yt: "youtube",
  website: "website",
  web: "website",
  site: "website",
  url: "website",
  calendly: "calendly",
  telegram: "telegram",
  tg: "telegram",
  pinterest: "pinterest",
  portfolio: "portfolio",
};

const DISPLAY_PLATFORM_NAMES = {
  whatsapp: "WhatsApp",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  twitter: "X (Twitter)",
  facebook: "Facebook",
  github: "GitHub",
  youtube: "YouTube",
  website: "Website",
  calendly: "Calendly",
  telegram: "Telegram",
  pinterest: "Pinterest",
  portfolio: "Portfolio",
};

/**
 * Normalizes platform labels (e.g. "WhatsApp", "LinkedIn", "X (Twitter)")
 * into canonical card field keys.
 */
export function normalizeSocialPlatform(rawPlatform) {
  if (typeof rawPlatform !== "string") return null;
  const cleaned = rawPlatform.trim().toLowerCase();
  if (!cleaned) return null;

  if (PLATFORM_ALIASES[cleaned]) {
    return PLATFORM_ALIASES[cleaned];
  }

  for (const id of SOCIAL_PLATFORM_IDS) {
    if (cleaned.includes(id)) {
      return id;
    }
  }

  return null;
}

function parseSocialLinksCollection(socialLinks) {
  const parsed = {};
  if (!socialLinks) return parsed;

  if (Array.isArray(socialLinks)) {
    for (const item of socialLinks) {
      if (!item || typeof item !== "object") continue;
      const key = normalizeSocialPlatform(
        item.platform || item.name || item.label || item.id
      );
      const rawValue = item.url ?? item.value ?? item.link;
      const value = typeof rawValue === "string" ? rawValue.trim() : "";
      if (key && value) {
        parsed[key] = value;
      }
    }
    return parsed;
  }

  if (typeof socialLinks === "object") {
    for (const [rawKey, rawValue] of Object.entries(socialLinks)) {
      const key = normalizeSocialPlatform(rawKey);
      const value = typeof rawValue === "string" ? rawValue.trim() : "";
      if (key && value) {
        parsed[key] = value;
      }
    }
  }

  return parsed;
}

/**
 * Resolves social URLs for display, checking `data.socialLinks`, alternative
 * aliases (`socials`, `social_links`, `links`), and top-level flat fields.
 */
export function extractSocialLinksMap(data) {
  const result = {};
  if (!data || typeof data !== "object") return result;

  const collections = [
    data.socialLinks,
    data.socials,
    data.social_links,
    data.socialMedia,
    data.links,
  ];

  const mergedCollection = {};
  for (const col of collections) {
    Object.assign(mergedCollection, parseSocialLinksCollection(col));
  }

  for (const id of SOCIAL_PLATFORM_IDS) {
    const flatValue =
      typeof data[id] === "string" ? data[id].trim() : "";
    const resolved = mergedCollection[id] || flatValue;
    if (resolved) {
      result[id] = resolved;
    }
  }

  return result;
}

/**
 * Builds flattened top-level social fields to keep MongoDB `cards` documents
 * synchronized whenever `socialLinks` is saved.
 */
export function buildFlatSocialUpdates(cardData) {
  if (
    !cardData ||
    typeof cardData !== "object" ||
    cardData.socialLinks === undefined ||
    cardData.socialLinks === null
  ) {
    return {};
  }

  const parsed = parseSocialLinksCollection(cardData.socialLinks);
  const updates = {};

  if (Array.isArray(cardData.socialLinks)) {
    for (const key of SYNCED_FLAT_SOCIAL_KEYS) {
      if (parsed[key]) {
        updates[key] = parsed[key];
      } else if (cardData[key] !== undefined) {
        updates[key] =
          typeof cardData[key] === "string" ? cardData[key].trim() : cardData[key];
      } else {
        updates[key] = "";
      }
    }

    if (parsed.website) {
      updates.website = parsed.website;
    }
  } else if (typeof cardData.socialLinks === "object") {
    for (const key of SOCIAL_PLATFORM_IDS) {
      if (parsed[key]) {
        updates[key] = parsed[key];
      }
    }
  }

  return updates;
}

/**
 * Builds a `[{ platform, url }]` array from flat social fields (used when the
 * web portal saves flat social inputs so mobile/web remain synchronized).
 */
export function buildSocialLinksArrayFromData(data) {
  const map = extractSocialLinksMap(data);
  return Object.entries(map)
    .filter(([id, val]) => id !== "website" && Boolean(val))
    .map(([id, url]) => ({
      platform: DISPLAY_PLATFORM_NAMES[id] || id,
      url,
    }));
}

/**
 * Returns the ordered `{ id, value }` list expected by public card views
 * and previews.
 */
export function getOrderedSocials(data) {
  const map = extractSocialLinksMap(data);
  return SOCIAL_PLATFORM_IDS.map((id) => ({
    id,
    value: map[id] || "",
  })).filter((s) => Boolean(s.value));
}

/**
 * Resolves a stored handle, phone number, or URL into a clickable target URL.
 */
export function resolveSocialUrl(id, raw) {
  if (!raw) return null;
  const val = String(raw).trim();
  if (!val) return null;

  if (val.startsWith("http://") || val.startsWith("https://")) {
    return val;
  }

  if (id === "whatsapp") {
    const digits = val.replace(/[^0-9]/g, "");
    return digits ? `https://wa.me/${digits}` : null;
  }

  if (
    /^(www\.)?(instagram\.com|facebook\.com|x\.com|twitter\.com|github\.com|youtube\.com|linkedin\.com|calendly\.com|t\.me|pinterest\.com)/i.test(
      val
    )
  ) {
    return `https://${val.replace(/^www\./i, "")}`;
  }

  const bases = {
    linkedin: "https://linkedin.com/in/",
    twitter: "https://x.com/",
    instagram: "https://instagram.com/",
    github: "https://github.com/",
    youtube: "https://youtube.com/@",
    website: "https://",
    calendly: "https://calendly.com/",
    facebook: "https://facebook.com/",
    telegram: "https://t.me/",
    pinterest: "https://pinterest.com/",
    portfolio: "https://",
  };

  const clean = val.replace(/^@/, "").replace(/^\/+/, "");
  return (bases[id] || "https://") + clean;
}
