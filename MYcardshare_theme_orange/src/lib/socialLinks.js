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
];

const PLATFORM_ALIASES = {
  whatsapp: "whatsapp",
  wa: "whatsapp",
  linkedin: "linkedin",
  instagram: "instagram",
  ig: "instagram",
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
 * Resolves social URLs for display, preferring entries from `data.socialLinks`
 * (used by mobile app saves) while falling back to top-level flat fields
 * (used by web dashboard edits).
 */
export function extractSocialLinksMap(data) {
  const result = {};
  if (!data || typeof data !== "object") return result;

  const fromCollection = parseSocialLinksCollection(data.socialLinks);

  for (const id of SOCIAL_PLATFORM_IDS) {
    const flatValue =
      typeof data[id] === "string" ? data[id].trim() : "";
    const resolved = fromCollection[id] || flatValue;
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
