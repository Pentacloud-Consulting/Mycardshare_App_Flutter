import { NextResponse } from "next/server";
import { apiAdapter } from "@/backend/utils/api-adapter";
import { resolveAuth } from "@/backend/middleware/auth-handler";
import { firestoreDb } from "@/backend/config/firebase";
import userService from "@/backend/services/user.service";
import cardService from "@/backend/services/card.service";
import companyService from "@/backend/services/company.service";
import { success } from "@/backend/utils/apiResponse";
import {
  buildFlatSocialUpdates,
  extractSocialLinksMap,
} from "@/lib/socialLinks";

function toMillis(val) {
  if (!val) return 0;
  if (typeof val?.toMillis === "function") return val.toMillis();
  if (typeof val?._seconds === "number") return val._seconds * 1000;
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function nonEmptyStr(val) {
  return typeof val === "string" ? val.trim() : "";
}

function isAbsoluteOrDataUrl(val) {
  const s = nonEmptyStr(val);
  return (
    s.startsWith("https://") ||
    s.startsWith("http://") ||
    s.startsWith("data:image")
  );
}

/**
 * Picks the best loadable image URL from an ordered list of candidates.
 * Prefers full https:// / http:// / data: URLs over relative /api/uploads/...
 * paths so records written with a relative path on production still render
 * in local dev and across origins.
 */
function pickBestImageUrl(candidates) {
  let relativeFallback = "";
  for (const raw of candidates) {
    const s = nonEmptyStr(raw);
    if (!s || s.startsWith("blob:")) continue;
    if (isAbsoluteOrDataUrl(s)) return s;
    if (!relativeFallback) relativeFallback = s;
  }
  return relativeFallback;
}

/**
 * Normalizes Flutter-written field names (`profilePhoto`, `bannerPhoto`,
 * `shortBio`, `websiteUrl`, `phoneNumber`, `roleTitle`, `userStatus`, `name`)
 * onto the canonical web keys so both platforms read identical values.
 */
function normalizeUserAliases(user) {
  if (!user || typeof user !== "object") return;

  if (!nonEmptyStr(user.fullName) && nonEmptyStr(user.name)) {
    user.fullName = user.name.trim();
  }
  if (!nonEmptyStr(user.jobTitle)) {
    const altTitle = nonEmptyStr(user.roleTitle) || nonEmptyStr(user.title);
    if (altTitle) user.jobTitle = altTitle;
  }
  if (!nonEmptyStr(user.companyName) && nonEmptyStr(user.company)) {
    user.companyName = user.company.trim();
  }
  if (!nonEmptyStr(user.bio) && nonEmptyStr(user.shortBio)) {
    user.bio = user.shortBio.trim();
  }
  if (!nonEmptyStr(user.workPhone)) {
    const altPhone = nonEmptyStr(user.phoneNumber) || nonEmptyStr(user.phone);
    if (altPhone) user.workPhone = altPhone;
  }
  if (!nonEmptyStr(user.phoneNumber) && nonEmptyStr(user.workPhone)) {
    user.phoneNumber = user.workPhone;
  }
  if (!nonEmptyStr(user.workEmail) && nonEmptyStr(user.email)) {
    user.workEmail = user.email.trim();
  }
  if (!nonEmptyStr(user.website) && nonEmptyStr(user.websiteUrl)) {
    user.website = user.websiteUrl.trim();
  }
  if (!nonEmptyStr(user.networkingStatus) && nonEmptyStr(user.userStatus)) {
    user.networkingStatus = user.userStatus.trim();
  }
  if (!nonEmptyStr(user.cardStatus) && typeof user.isPublished === "boolean") {
    user.cardStatus = user.isPublished ? "Published" : "Draft";
  }

  const bestAvatar = pickBestImageUrl([
    user.avatarUrl,
    user.profilePhoto,
    user.photoURL,
  ]);
  if (bestAvatar) user.avatarUrl = bestAvatar;

  const bestBanner = pickBestImageUrl([
    user.bannerUrl,
    user.bannerPhoto,
  ]);
  if (bestBanner) user.bannerUrl = bestBanner;
}

export const GET = apiAdapter(async (request) => {
  const context = await resolveAuth(request);

  if (!context.user) {
    return NextResponse.json(
      { success: false, error: "Profile not found" },
      { status: 404 },
    );
  }

  // Also check email-keyed Firestore user doc (Flutter IndividualProfileStore writes here too)
  const rawEmail = nonEmptyStr(context.user.email || context.auth?.email).toLowerCase();
  if (rawEmail && firestoreDb) {
    try {
      const emailDocId = rawEmail.replace(/[^a-z0-9]/g, "_");
      if (emailDocId && emailDocId !== context.uid) {
        const emailSnap = await firestoreDb.collection("users").doc(emailDocId).get();
        if (emailSnap.exists && emailSnap.data()) {
          const emailData = emailSnap.data();
          const uidMs = toMillis(context.user.updatedAt);
          const emailMs = toMillis(emailData.updatedAt);
          const emailIsNewer = emailMs > uidMs;
          for (const [k, v] of Object.entries(emailData)) {
            if (v === null || v === undefined) continue;
            if (typeof v === "string" && !v.trim()) continue;
            const cur = context.user[k];
            const curEmpty =
              cur === null ||
              cur === undefined ||
              (typeof cur === "string" && !cur.trim()) ||
              (Array.isArray(cur) && cur.length === 0);
            if (curEmpty || (emailIsNewer && k !== "role" && k !== "companyId")) {
              context.user[k] = v;
            }
          }
        }
      }
    } catch (e) {
      console.warn("[User/Me] Email doc fallback note:", e?.message || e);
    }
  }

  normalizeUserAliases(context.user);

  // Merge profile fields & socialLinks from MongoDB card if Firestore lacks them or card is newer
  try {
    const card = await cardService.getCardByUserId(context.uid);
    const mergedUserSocials = extractSocialLinksMap(context.user);
    const cardSocials = extractSocialLinksMap(card);

    if (card) {
      const userUpdatedMs = toMillis(context.user.updatedAt);
      const cardUpdatedMs = Math.max(
        toMillis(card.updatedAt),
        toMillis(card.lastUpdated),
      );
      const cardIsNewer = Boolean(cardUpdatedMs && (!userUpdatedMs || cardUpdatedMs >= userUpdatedMs));

      const pickField = (userVal, cardVal) => {
        const u = typeof userVal === "string" ? userVal.trim() : userVal;
        const c = typeof cardVal === "string" ? cardVal.trim() : cardVal;
        if (cardIsNewer && c) return c;
        return u || c || "";
      };

      context.user.fullName = pickField(context.user.fullName, card.fullName || card.name);
      context.user.jobTitle = pickField(context.user.jobTitle, card.jobTitle || card.roleTitle || card.title);
      context.user.companyName = pickField(context.user.companyName, card.companyName || card.company);
      context.user.bio = pickField(context.user.bio, card.bio || card.shortBio);
      context.user.experience = pickField(context.user.experience, card.experience);
      context.user.city = pickField(context.user.city, card.city);
      context.user.country = pickField(context.user.country, card.country);
      context.user.address = pickField(context.user.address, card.address);
      context.user.focusAreas = pickField(context.user.focusAreas, card.focusAreas);
      context.user.networkingStatus = pickField(
        context.user.networkingStatus,
        card.networkingStatus || card.userStatus,
      );
      context.user.workPhone = pickField(
        context.user.workPhone,
        card.workPhone || card.phone || card.phoneNumber,
      );
      context.user.phoneNumber = context.user.workPhone || context.user.phoneNumber || "";
      context.user.workEmail = pickField(context.user.workEmail, card.workEmail || card.email);
      context.user.website = pickField(context.user.website, card.website || card.websiteUrl);
      context.user.cardSlug = pickField(context.user.cardSlug, card.cardSlug || card.slug);
      context.user.cardLayout = pickField(context.user.cardLayout, card.cardLayout);
      context.user.themeColor = pickField(context.user.themeColor, card.themeColor);
      context.user.resumeUrl = pickField(context.user.resumeUrl, card.resumeUrl);
      context.user.resumeFileName = pickField(context.user.resumeFileName, card.resumeFileName);
      context.user.brochureUrl = pickField(context.user.brochureUrl, card.brochureUrl);
      context.user.brochureFileName = pickField(context.user.brochureFileName, card.brochureFileName);

      if (cardIsNewer && nonEmptyStr(card.cardStatus)) {
        context.user.cardStatus = card.cardStatus;
        context.user.isPublished = card.cardStatus === "Published" || card.isPublished === true;
      } else if (!nonEmptyStr(context.user.cardStatus)) {
        if (nonEmptyStr(card.cardStatus)) {
          context.user.cardStatus = card.cardStatus;
        } else if (typeof card.isPublished === "boolean") {
          context.user.cardStatus = card.isPublished ? "Published" : "Draft";
        }
      }

      const avatarCandidates = cardIsNewer
        ? [card.avatarUrl, card.profilePhoto, card.photoURL, context.user.avatarUrl, context.user.profilePhoto, context.user.photoURL]
        : [context.user.avatarUrl, context.user.profilePhoto, context.user.photoURL, card.avatarUrl, card.profilePhoto, card.photoURL];
      const resolvedAvatar = pickBestImageUrl(avatarCandidates);
      if (resolvedAvatar) context.user.avatarUrl = resolvedAvatar;

      const bannerCandidates = cardIsNewer
        ? [card.bannerUrl, card.bannerPhoto, context.user.bannerUrl, context.user.bannerPhoto]
        : [context.user.bannerUrl, context.user.bannerPhoto, card.bannerUrl, card.bannerPhoto];
      const resolvedBanner = pickBestImageUrl(bannerCandidates);
      if (resolvedBanner) context.user.bannerUrl = resolvedBanner;

      const hasUserArray =
        Array.isArray(context.user.socialLinks) && context.user.socialLinks.length > 0;
      const hasCardArray =
        Array.isArray(card.socialLinks) && card.socialLinks.length > 0;

      if (hasCardArray && (!hasUserArray || cardIsNewer)) {
        context.user.socialLinks = card.socialLinks;
      }

      if (Array.isArray(context.user.socialLinks) && context.user.socialLinks.length > 0) {
        const preservedWebsite = nonEmptyStr(context.user.website);
        Object.assign(
          context.user,
          buildFlatSocialUpdates({ socialLinks: context.user.socialLinks }),
        );
        if (!nonEmptyStr(context.user.website) && preservedWebsite) {
          context.user.website = preservedWebsite;
        }
      } else if (Object.keys(cardSocials).length > 0) {
        if (Object.keys(mergedUserSocials).length === 0 || cardIsNewer) {
          Object.assign(context.user, cardSocials);
        } else {
          Object.assign(context.user, mergedUserSocials);
        }
      } else if (Object.keys(mergedUserSocials).length > 0) {
        Object.assign(context.user, mergedUserSocials);
      }
    } else if (Array.isArray(context.user.socialLinks) && context.user.socialLinks.length > 0) {
      const preservedWebsite = nonEmptyStr(context.user.website);
      Object.assign(
        context.user,
        buildFlatSocialUpdates({ socialLinks: context.user.socialLinks }),
      );
      if (!nonEmptyStr(context.user.website) && preservedWebsite) {
        context.user.website = preservedWebsite;
      }
    } else if (Object.keys(mergedUserSocials).length > 0) {
      Object.assign(context.user, mergedUserSocials);
    }
  } catch (e) {
    const fallbackSocials = extractSocialLinksMap(context.user);
    Object.assign(context.user, fallbackSocials);
    console.warn("[User/Me] Could not merge card social links:", e?.message || e);
  }

  // Inject workspace branding if user belongs to a company
  const targetCompanyId = context.user.companyId || context.user.workspaceId;
  console.log("[User/Me] Target company ID:", targetCompanyId);
  if (targetCompanyId) {
    try {
      const company = await companyService.getCompany(targetCompanyId);
      console.log("[User/Me] Fetched company:", company);
      if (company) {
        const isBannerLocked = Boolean(
          company.isBannerLocked || company.bannerLocked || company.lockBanner,
        );
        const companyBanner = pickBestImageUrl([
          company.lockedBannerUrl,
          company.companyBanner,
          company.bannerUrl,
        ]);
        if (companyBanner && (isBannerLocked || !nonEmptyStr(context.user.bannerUrl))) {
          context.user.bannerUrl = companyBanner;
        }
        const companyLogo = pickBestImageUrl([
          company.companyLogo,
          company.logoUrl,
        ]);
        if (companyLogo) context.user.companyLogo = companyLogo;
        if (nonEmptyStr(company.companyName) && company.companyName !== "Organization") {
          context.user.companyName = company.companyName;
        } else if (!nonEmptyStr(context.user.companyName) && nonEmptyStr(company.companyName)) {
          context.user.companyName = company.companyName;
        }
        if (nonEmptyStr(company.slug)) {
          context.user.slug = company.slug; // Inject workspace slug for Profile display
        }
        context.user.brandColor = company.brandColor || "#D4642C";
        context.user.isBannerLocked = isBannerLocked;
        context.user.isColorLocked = Boolean(company.isColorLocked);

        // Ensure enterprise admin credentials and status are properly set
        if (company.adminUid === context.uid || company.id === context.uid || context.user.role === "enterprise") {
          context.user.role = "enterprise";
          context.user.status = company.status || company.approvalStatus || "active";
          context.user.subscriptionStatus = company.subscriptionStatus || "active";
        }

        // Inject integration settings so LeadForm and layout can read them
        if (company.isIntegrationEnabled !== undefined) {
          context.user.isIntegrationEnabled = company.isIntegrationEnabled;
        }
        if (company.zapierWebhookUrl) {
          context.user.zapierWebhookUrl = company.zapierWebhookUrl;
        }
      }
    } catch (e) {
      console.warn("Could not fetch company branding for user", e);
    }
  }

  return NextResponse.json(success(context.user));
});

export const PATCH = apiAdapter(async (request) => {
  const context = await resolveAuth(request);
  const updates = await request.json();

  await userService.updateProfile(context.uid, updates);

  return NextResponse.json(success({ message: "Profile updated" }));
});

export const DELETE = apiAdapter(async (request) => {
  const context = await resolveAuth(request);

  await userService.deleteUser(context.uid);

  return NextResponse.json(success({ message: "Account deleted successfully" }));
});

