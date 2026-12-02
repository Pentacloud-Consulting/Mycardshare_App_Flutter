// Forced rebuild comment
import { NextResponse } from "next/server";
import { apiAdapter } from "@/backend/utils/api-adapter";
import { resolveAuth } from "@/backend/middleware/auth-handler";
import userService from "@/backend/services/user.service";
import cardService from "@/backend/services/card.service";
import companyService from "@/backend/services/company.service";
import { success } from "@/backend/utils/apiResponse";
import { extractSocialLinksMap } from "@/lib/socialLinks";

export const GET = apiAdapter(async (request) => {
  const context = await resolveAuth(request);

  if (!context.user) {
    return NextResponse.json(
      { success: false, error: "Profile not found" },
      { status: 404 },
    );
  }

  // Merge socialLinks from MongoDB card if Firestore lacks them or card is newer
  try {
    const card = await cardService.getCardByUserId(context.uid);
    const mergedUserSocials = extractSocialLinksMap(context.user);
    const cardSocials = extractSocialLinksMap(card);

    if (card) {
      const hasUserArray =
        Array.isArray(context.user.socialLinks) && context.user.socialLinks.length > 0;
      const hasCardArray =
        Array.isArray(card.socialLinks) && card.socialLinks.length > 0;

      if (Object.keys(cardSocials).length > 0) {
        const userUpdatedMs = context.user.updatedAt?.toMillis
          ? context.user.updatedAt.toMillis()
          : context.user.updatedAt
            ? new Date(context.user.updatedAt).getTime()
            : 0;
        const cardUpdatedMs = card.updatedAt ? new Date(card.updatedAt).getTime() : 0;

        if (
          Object.keys(mergedUserSocials).length === 0 ||
          (cardUpdatedMs && userUpdatedMs && cardUpdatedMs >= userUpdatedMs)
        ) {
          Object.assign(context.user, cardSocials);
          if (hasCardArray) {
            context.user.socialLinks = card.socialLinks;
          }
        } else {
          Object.assign(context.user, mergedUserSocials);
        }
      } else if (Object.keys(mergedUserSocials).length > 0) {
        Object.assign(context.user, mergedUserSocials);
      }

      if (!hasUserArray && hasCardArray) {
        context.user.socialLinks = card.socialLinks;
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
        if (company.companyBanner) context.user.bannerUrl = company.companyBanner;
        if (company.companyLogo) context.user.companyLogo = company.companyLogo;
        context.user.companyName = company.companyName;
        context.user.slug = company.slug; // Inject workspace slug for Profile display
        context.user.brandColor = company.brandColor || "#D4642C";
        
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

