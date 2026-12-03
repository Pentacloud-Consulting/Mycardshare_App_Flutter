import { connectDB } from "../config/db";
import { firestoreDb } from "../config/firebase";
import companyService from "./company.service";
import {
  extractSocialLinksMap,
  buildFlatSocialUpdates,
} from "../../lib/socialLinks";

const cardService = {
  async getCardBySlug(slug) {
    const db = await connectDB();
    const cleanSlug = String(slug || "").trim().toLowerCase();
    const escapedSlug = cleanSlug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // Try matching by custom slug first (exact, then case-insensitive fallback)
    let card = await db.collection("cards").findOne({ cardSlug: cleanSlug });
    if (!card && escapedSlug) {
      card = await db.collection("cards").findOne({
        cardSlug: { $regex: new RegExp(`^${escapedSlug}$`, "i") },
      });
    }

    // If not found, try matching by userId as a fallback
    if (!card) {
      card = await db.collection("cards").findOne({ userId: slug });
    }

    // If not found, try Firestore users or employees fallback
    let firestoreProfileFallback = null;
    if (!card && firestoreDb) {
      try {
        const uSnap = await firestoreDb
          .collection("users")
          .where("cardSlug", "==", cleanSlug)
          .limit(1)
          .get();
        if (!uSnap.empty) {
          const doc = uSnap.docs[0];
          firestoreProfileFallback = { id: doc.id, ...doc.data() };
          card = await db.collection("cards").findOne({ userId: doc.id });
        }

        if (!card) {
          const empSnap = await firestoreDb
            .collectionGroup("employees")
            .where("cardSlug", "==", cleanSlug)
            .limit(1)
            .get();
          if (!empSnap.empty) {
            const doc = empSnap.docs[0];
            firestoreProfileFallback = firestoreProfileFallback || {
              id: doc.id,
              ...doc.data(),
            };
            card = await db.collection("cards").findOne({ userId: doc.id });
          }
        }

        if (!card && firestoreProfileFallback) {
          card = {
            ...firestoreProfileFallback,
            userId: firestoreProfileFallback.userId || firestoreProfileFallback.id,
            cardSlug: firestoreProfileFallback.cardSlug || cleanSlug,
            phone: firestoreProfileFallback.phone || firestoreProfileFallback.phoneNumber || "",
            website: firestoreProfileFallback.website || firestoreProfileFallback.websiteUrl || "",
            bio: firestoreProfileFallback.bio || firestoreProfileFallback.shortBio || "",
            avatarUrl: firestoreProfileFallback.avatarUrl || firestoreProfileFallback.profilePhoto || "",
            bannerUrl: firestoreProfileFallback.bannerUrl || firestoreProfileFallback.bannerPhoto || "",
            cardStatus:
              firestoreProfileFallback.cardStatus ||
              (firestoreProfileFallback.isPublished === false ? "Draft" : "Published"),
          };
        }
      } catch (e) {
        console.warn("Could not fetch card from Firestore fallback", e);
      }
    }

    // Backfill socialLinks from Firestore user doc if MongoDB card has none yet
    if (card && firestoreDb) {
      const currentSocials = extractSocialLinksMap(card);
      if (Object.keys(currentSocials).length === 0) {
        try {
          const candidateDocs = [];
          if (card.userId) {
            const byUid = await firestoreDb.collection("users").doc(String(card.userId)).get();
            if (byUid.exists) candidateDocs.push(byUid.data());
          }
          if (cleanSlug) {
            const bySlug = await firestoreDb
              .collection("users")
              .where("cardSlug", "==", cleanSlug)
              .limit(1)
              .get();
            if (!bySlug.empty) candidateDocs.push(bySlug.docs[0].data());
          }
          const rawEmail = String(card.email || card.workEmail || "").trim().toLowerCase();
          if (rawEmail) {
            const emailDocId = rawEmail.replace(/[^a-z0-9]/g, "_");
            const byEmail = await firestoreDb.collection("users").doc(emailDocId).get();
            if (byEmail.exists) candidateDocs.push(byEmail.data());
          }

          for (const fsData of candidateDocs) {
            if (!fsData) continue;
            const fsSocials = extractSocialLinksMap(fsData);
            if (Object.keys(fsSocials).length > 0) {
              card = {
                ...card,
                ...fsSocials,
                socialLinks:
                  Array.isArray(fsData.socialLinks) && fsData.socialLinks.length > 0
                    ? fsData.socialLinks
                    : card.socialLinks,
              };
              break;
            }
          }
        } catch (e) {
          console.warn("Could not backfill socialLinks from Firestore user doc", e);
        }
      }
    }

    // Normalize Published status
    if (card && (card.cardStatus === "Published" || card.isPublished === true || card.cardStatus === "active" || card.cardStatus === "Live")) {
      card.cardStatus = "Published";
    }

    // Ensure cardLayout is present (fallback to Firestore user profile if legacy card record)
    if (card && !card.cardLayout && card.userId && firestoreDb) {
      try {
        const uSnap = await firestoreDb.collection("users").doc(card.userId).get();
        if (uSnap.exists && uSnap.data().cardLayout) {
          card.cardLayout = uSnap.data().cardLayout;
        }
      } catch (e) {
        console.warn("Could not fetch cardLayout from user doc", e);
      }
    }
    
    // Inject workspace branding if card belongs to a company
    const targetCompanyId = card && (card.companyId || card.workspaceId);
    if (targetCompanyId) {
      try {
        const company = await companyService.getCompany(targetCompanyId);
        if (company) {
          const isBannerLocked = Boolean(
            company.isBannerLocked || company.bannerLocked || company.lockBanner,
          );
          const companyBanner =
            company.lockedBannerUrl || company.companyBanner || company.bannerUrl;
          if (companyBanner && (isBannerLocked || !card.bannerUrl)) {
            card.bannerUrl = companyBanner;
          }
          const companyLogo = company.companyLogo || company.logoUrl;
          if (companyLogo) card.companyLogo = companyLogo;
          if (company.companyName && company.companyName !== "Organization") {
            card.companyName = company.companyName;
          } else if (!card.companyName && company.companyName) {
            card.companyName = company.companyName;
          }
        }
      } catch (e) {
        console.warn("Could not fetch company branding for public card", e);
      }
    }

    if (card) {
      const normalizedSocials = extractSocialLinksMap(card);
      card = {
        ...card,
        ...normalizedSocials,
      };
    }

    return card;
  },

  async incrementViews(cardId) {
    const db = await connectDB();
    const result = await db.collection("cards").findOneAndUpdate(
      { _id: cardId },
      { $inc: { views: 1 } },
      { returnDocument: "after" }
    );
    const card = result?.value || result;
    if (card?.companyId) {
      try {
        const { firestoreDb } = await import("../config/firebase");
        if (firestoreDb) {
          const { FieldValue } = await import("firebase-admin/firestore");
          // Dual sync to Firestore enterprise doc
          firestoreDb.collection("enterprises").doc(card.companyId).set({
            views: FieldValue.increment(1),
            lastViewedAt: FieldValue.serverTimestamp()
          }, { merge: true }).catch(() => {});

          // Dual sync to employee doc if userId exists
          if (card.userId) {
            firestoreDb.collection("enterprises").doc(card.companyId)
              .collection("employees").doc(card.userId)
              .set({
                views: FieldValue.increment(1),
                updatedAt: FieldValue.serverTimestamp()
              }, { merge: true }).catch(() => {});

            firestoreDb.collection("users").doc(card.userId)
              .set({
                views: FieldValue.increment(1),
                updatedAt: FieldValue.serverTimestamp()
              }, { merge: true }).catch(() => {});
          }
        }
      } catch (_) {}
    }
  },

  async getCardByUserId(userId) {
    const db = await connectDB();
    return await db.collection("cards").findOne({ userId });
  },

  async createOrUpdateCard(userId, cardData) {
    const db = await connectDB();
    const collection = db.collection("cards");

    const existing = await collection.findOne({ userId });

    const flatSocialUpdates = buildFlatSocialUpdates(cardData);

    const cardDoc = {
      ...cardData,
      ...flatSocialUpdates,
      userId,
      updatedAt: new Date(),
    };

    if (typeof cardDoc.cardSlug === "string" && cardDoc.cardSlug.trim()) {
      cardDoc.cardSlug = cardDoc.cardSlug.trim().toLowerCase();
    }

    Object.keys(cardDoc).forEach((key) => {
      if (cardDoc[key] === undefined) {
        delete cardDoc[key];
      }
    });

    if (existing) {
      await collection.updateOne({ userId }, { $set: cardDoc });
      return { id: existing._id, created: false };
    } else {
      cardDoc.createdAt = new Date();
      const result = await collection.insertOne(cardDoc);
      return { id: result.insertedId, created: true };
    }
  },

  async deleteCard(userId) {
    const db = await connectDB();
    return await db.collection("cards").deleteOne({ userId });
  },

  async cleanupExpiredCards() {
    const db = await connectDB();
    const collection = db.collection("cards");
    const now = new Date();
    const result = await collection.deleteMany({
      isDeleted: true,
      deleteExpiresAt: { $lt: now.toISOString() },
    });
    return result.deletedCount;
  },
};

export default cardService;
