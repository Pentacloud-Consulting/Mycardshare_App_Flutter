import { GoogleAuth } from "google-auth-library";
import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import { env } from "../config/env";

const DEFAULT_ISSUER_ID = "3388000000023060239";

function getIssuerId() {
  return (
    process.env.ISSUER_ID ||
    env.ISSUER_ID ||
    process.env.GOOGLE_WALLET_ISSUER_ID ||
    DEFAULT_ISSUER_ID
  ).trim();
}

const baseUrl = "https://walletobjects.googleapis.com/walletobjects/v1";

// ============================================
// IMAGE STORE (FOR GOOGLE WALLET CACHE BUSTING)
// ============================================
const imageStore = new Map();

function storeImage(userId, imageType, base64Data) {
  const timestamp = Date.now();
  const key = `${userId}_${imageType}_${timestamp}`;

  for (const [existingKey] of imageStore.entries()) {
    if (existingKey.startsWith(`${userId}_${imageType}_`)) {
      imageStore.delete(existingKey);
    }
  }

  imageStore.set(key, base64Data);
  return key;
}

function getImage(key) {
  return imageStore.get(key);
}

// ============================================
// GOOGLE AUTH CLIENT
// ============================================
let credentials = null;
let auth = null;
let authClient = null;

function loadWalletCredentials() {
  if (credentials) return credentials;

  // 1. Check inline JSON env vars (Vercel / container secrets)
  const rawJsonEnv =
    process.env.GOOGLE_WALLET_CREDENTIALS ||
    env.GOOGLE_WALLET_CREDENTIALS ||
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (rawJsonEnv) {
    try {
      credentials =
        typeof rawJsonEnv === "string" ? JSON.parse(rawJsonEnv) : rawJsonEnv;
      console.log("✅ Wallet credentials loaded from JSON env var");
      return credentials;
    } catch (e) {
      console.warn("⚠️ Failed to parse GOOGLE_WALLET_CREDENTIALS:", e.message);
    }
  }

  // 2. Check split Firebase/Google service account env vars (same pattern as firebase.js)
  const envEmail =
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ||
    process.env.FIREBASE_CLIENT_EMAIL;
  const envKey =
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ||
    process.env.FIREBASE_PRIVATE_KEY;
  if (envEmail && envKey) {
    credentials = {
      type: "service_account",
      project_id:
        process.env.GOOGLE_CLOUD_PROJECT ||
        process.env.FIREBASE_PROJECT_ID ||
        "mycardshare-23c8d",
      client_email: envEmail.trim(),
      private_key: envKey.replace(/\\n/g, "\n"),
    };
    console.log("✅ Wallet credentials loaded from service-account env vars");
    return credentials;
  }

  // 3. Fallback to key files on disk (cwd and parent dir)
  const possiblePaths = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.resolve(process.cwd(), "google-wallet-key.json"),
    path.resolve(process.cwd(), "..", "google-wallet-key.json"),
    path.resolve(process.cwd(), "firebase-admin-key.json"),
    path.resolve(process.cwd(), "..", "firebase-admin-key.json"),
    path.resolve(
      process.cwd(),
      "mycardshare-23c8d-firebase-adminsdk-fbsvc-7e1b81ace4.json",
    ),
  ].filter(Boolean);

  for (const credPath of possiblePaths) {
    try {
      if (fs.existsSync(credPath)) {
        credentials = JSON.parse(fs.readFileSync(credPath, "utf8"));
        console.log("✅ Wallet credentials loaded from:", credPath);
        return credentials;
      }
    } catch {
      // try next path
    }
  }

  console.warn(
    "⚠️  Wallet Service: No credentials found. Checked env vars and paths:",
    possiblePaths.join(", "),
  );
  return null;
}

loadWalletCredentials();

async function getAuthClient() {
  const creds = loadWalletCredentials();
  if (!creds) {
    throw new Error("Google Wallet credentials are not configured.");
  }
  if (!auth) {
    auth = new GoogleAuth({
      credentials: creds,
      scopes: ["https://www.googleapis.com/auth/wallet_object.issuer"],
    });
  }
  if (!authClient) {
    authClient = await auth.getClient();
  }
  return authClient;
}

async function makeApiRequest(endpoint, method = "GET", body = null) {
  const client = await getAuthClient();
  const url = `${baseUrl}${endpoint}`;

  const options = {
    method: method,
    headers: { "Content-Type": "application/json" },
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await client.request({ url, ...options });
  return response.data;
}

// ============================================
// HELPERS
// ============================================
const ORANGE_BRAND_DEFAULT = "#D4642C";
const LEGACY_BLUE_DEFAULTS = new Set([
  "0A84FF",
  "0052FF",
  "3B82F6",
  "4285F4",
  "2563EB",
  "6366F1",
  "1E293B",
]);

function formatHexColor(color) {
  if (!color || typeof color !== "string") return ORANGE_BRAND_DEFAULT;
  const hex = color.trim().replace("#", "").toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(hex) || LEGACY_BLUE_DEFAULTS.has(hex)) {
    return ORANGE_BRAND_DEFAULT;
  }
  return `#${hex}`;
}

function getValidImageUrl(url, type = "logo", userId = null) {
  if (!url || url.includes("placeholder") || typeof url !== "string")
    return null;

  if (url.startsWith("https://")) return url;

  if (url.startsWith("data:image/") && userId) {
    let backendUrl = process.env.BACKEND_URL || "";
    backendUrl = backendUrl.trim().replace(/\/$/, "");

    if (!backendUrl || backendUrl.includes("localhost")) {
      return "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&q=80&w=200";
    }

    const imageKey = storeImage(userId, type, url);
    // Next.js route: /api/wallet/image/[key]
    // Express route (if using standalone backend): /wallet/image/:key (depending on proxy/base path)
    // We standardize on the Next.js API path here.
    return `${backendUrl}/api/wallet/image/${imageKey}`;
  }
  return null;
}

// ============================================
// CORE WALLET LOGIC
// ============================================
const walletService = {
  getImageStore: () => imageStore,
  getImageByKey: (key) => getImage(key),

  /** True when service account credentials + Issuer ID are available. */
  isGoogleWalletConfigured() {
    return Boolean(loadWalletCredentials() && getIssuerId());
  },

  async ensureGenericClass() {
    const issuerId = getIssuerId();
    // Bumping the class ID forces Google Wallet to pick up the new template
    // layout for existing users (old cards still reference the v1 class).
    const classId = `${issuerId}.business_card_class_v2`;
    const genericClass = {
      id: classId,
      // Modern business-card layout:
      //   Row 1  →  Email   |   Phone       (two columns)
      //   Row 2  →  Website                 (full width)
      //   Row 3  →  Location                (full width)
      classTemplateInfo: {
        cardTemplateOverride: {
          cardRowTemplateInfos: [
            {
              twoItems: {
                startItem: {
                  firstValue: {
                    fields: [
                      { fieldPath: "object.textModulesData['email']" },
                    ],
                  },
                },
                endItem: {
                  firstValue: {
                    fields: [
                      { fieldPath: "object.textModulesData['phone']" },
                    ],
                  },
                },
              },
            },
            {
              oneItem: {
                item: {
                  firstValue: {
                    fields: [
                      { fieldPath: "object.textModulesData['website']" },
                    ],
                  },
                },
              },
            },
            {
              oneItem: {
                item: {
                  firstValue: {
                    fields: [
                      { fieldPath: "object.textModulesData['location']" },
                    ],
                  },
                },
              },
            },
          ],
        },
        // Keep the detail view tidy: surface the primary fields in a
        // predictable order instead of whatever arrival order the array has.
        detailsTemplateOverride: {
          detailsItemInfos: [
            {
              item: {
                firstValue: {
                  fields: [{ fieldPath: "object.textModulesData['email']" }],
                },
              },
            },
            {
              item: {
                firstValue: {
                  fields: [{ fieldPath: "object.textModulesData['phone']" }],
                },
              },
            },
            {
              item: {
                firstValue: {
                  fields: [{ fieldPath: "object.textModulesData['website']" }],
                },
              },
            },
            {
              item: {
                firstValue: {
                  fields: [{ fieldPath: "object.textModulesData['location']" }],
                },
              },
            },
          ],
        },
      },
    };

    try {
      try {
        await makeApiRequest(`/genericClass/${classId}`, "GET");
        // Best-effort template sync; do not fail pass creation if class already exists
        await makeApiRequest(`/genericClass/${classId}`, "PUT", genericClass).catch(
          (putErr) => {
            console.warn("⚠️ Non-fatal genericClass PUT warning:", putErr?.message);
          },
        );
      } catch (getError) {
        if (getError.code === 404 || getError.response?.status === 404) {
          await makeApiRequest("/genericClass", "POST", genericClass);
        } else {
          throw getError;
        }
      }
      return classId;
    } catch (error) {
      console.error("❌ Error ensuring generic class:", error.message);
      throw error;
    }
  },

  async createWalletPass(cardData) {
    const issuerId = getIssuerId();
    const rawUserId = String(cardData.userId || Date.now()).replace(
      /[^a-zA-Z0-9_.-]/g,
      "_",
    );
    const objectId = `${issuerId}.${rawUserId}`;
    const classId = `${issuerId}.business_card_class_v2`;
    const userId = rawUserId || `user_${Date.now()}`;

    const logoUrl = getValidImageUrl(cardData.avatarUrl, "logo", userId);
    const bannerUrl = getValidImageUrl(cardData.bannerUrl, "banner", userId);

    const email = (cardData.workEmail || cardData.email || "").trim();
    const phone = (cardData.workPhone || cardData.phoneNumber || "").trim();
    const website = (cardData.website || "").trim();
    const locationParts = [
      cardData.address,
      cardData.city,
      cardData.country,
    ]
      .map((p) => (p || "").trim())
      .filter(Boolean);
    const location = locationParts.join(", ");

    // Structured contact rows — one logical module per field so the class
    // template can lay them out as its own row/column instead of one giant
    // mashed-together blob of text.
    const textModulesData = [
      email && { id: "email", header: "EMAIL", body: email },
      phone && { id: "phone", header: "PHONE", body: phone },
      website && { id: "website", header: "WEBSITE", body: website },
      location && { id: "location", header: "LOCATION", body: location },
    ].filter(Boolean);

    // Clickable action links shown under the card header on Android.
    const linkUris = [
      email && {
        uri: `mailto:${email}`,
        description: "Email",
        id: "link_email",
      },
      phone && {
        uri: `tel:${phone.replace(/[^+\d]/g, "")}`,
        description: "Call",
        id: "link_phone",
      },
      website && {
        uri: /^https?:\/\//i.test(website) ? website : `https://${website}`,
        description: "Website",
        id: "link_website",
      },
      cardData.publicCardUrl && {
        uri: cardData.publicCardUrl,
        description: "View full card",
        id: "link_card",
      },
    ].filter(Boolean);

    const resolvedCompany = (cardData.companyName || "").trim() || "My Card Share";
    const resolvedTitle = (cardData.jobTitle || "").trim();
    const resolvedName = (cardData.fullName || "").trim() || "Professional";

    const genericObject = {
      id: objectId,
      classId: classId,
      state: "ACTIVE",
      // Company brand sits at the very top of the pass, next to the logo.
      cardTitle: {
        defaultValue: {
          language: "en-US",
          value: resolvedCompany,
        },
      },
      // Job title goes just above the big name; omit when empty because Google
      // Wallet rejects empty LocalizedString values with 400.
      ...(resolvedTitle
        ? {
            subheader: {
              defaultValue: {
                language: "en-US",
                value: resolvedTitle,
              },
            },
          }
        : {}),
      // Primary, largest text on the card.
      header: {
        defaultValue: {
          language: "en-US",
          value: resolvedName,
        },
      },
      textModulesData,
      linksModuleData: linkUris.length ? { uris: linkUris } : undefined,
      barcode: {
        type: "QR_CODE",
        value: cardData.publicCardUrl || "https://mycardshare.com",
        alternateText: "Scan to view full card",
      },
      hexBackgroundColor: formatHexColor(cardData.themeColor),
    };

    // Logo slot — the small circular image shown with the card header.
    if (logoUrl) {
      genericObject.logo = {
        sourceUri: { uri: logoUrl },
        contentDescription: {
          defaultValue: { language: "en-US", value: "Profile Logo" },
        },
      };
    }

    // Hero slot — the large banner strip. Prefer the user's cover banner so
    // the pass matches the live card preview; fall back to the avatar only
    // when no banner is available.
    const heroSourceUri = bannerUrl || logoUrl;
    if (heroSourceUri) {
      genericObject.heroImage = {
        sourceUri: { uri: heroSourceUri },
        contentDescription: {
          defaultValue: {
            language: "en-US",
            value: bannerUrl ? "Cover Banner" : "Profile Picture",
          },
        },
      };
    }

    try {
      await makeApiRequest("/genericObject", "POST", genericObject);
      return objectId;
    } catch (error) {
      if (error.code === 409 || error.response?.status === 409) {
        await makeApiRequest(
          `/genericObject/${objectId}`,
          "PUT",
          genericObject,
        );
        return objectId;
      }
      // If Google Wallet rejected an external avatar/banner image URL (400), retry without images
      if (
        (error.code === 400 || error.response?.status === 400) &&
        (genericObject.logo || genericObject.heroImage)
      ) {
        console.warn("⚠️ Google Wallet 400 with images — retrying pass without logo/heroImage:", error?.message);
        const strippedObject = { ...genericObject };
        delete strippedObject.logo;
        delete strippedObject.heroImage;
        try {
          await makeApiRequest("/genericObject", "POST", strippedObject);
          return objectId;
        } catch (retryErr) {
          if (retryErr.code === 409 || retryErr.response?.status === 409) {
            await makeApiRequest(
              `/genericObject/${objectId}`,
              "PUT",
              strippedObject,
            );
            return objectId;
          }
          throw retryErr;
        }
      }
      throw error;
    }
  },

  generateSaveUrl(objectId) {
    const creds = loadWalletCredentials();
    if (!creds)
      throw new Error("Credentials mismatch for token signing.");

    const issuerId = getIssuerId();
    const classId = `${issuerId}.business_card_class_v2`;
    const origins = Array.from(
      new Set(
        [
          env.CLIENT_ORIGIN,
          process.env.FRONTEND_URL,
          process.env.NEXT_PUBLIC_FRONTEND_URL,
          process.env.NEXT_PUBLIC_BASE_URL,
          "https://mycardshare.com",
          "https://www.mycardshare.com",
        ]
          .map((o) => (typeof o === "string" ? o.trim().replace(/\/+$/, "") : ""))
          .filter(Boolean),
      ),
    );
    const claims = {
      iss: creds.client_email,
      aud: "google",
      origins,
      typ: "savetowallet",
      payload: {
        genericObjects: [{ id: objectId, classId: classId }],
      },
    };

    return jwt.sign(claims, creds.private_key, { algorithm: "RS256" });
  },
};

export default walletService;
