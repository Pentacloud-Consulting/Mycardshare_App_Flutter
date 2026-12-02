import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../../../backend/individual/profile/individual_profile_store.dart';
import '../../../../backend/employee_join/banner fetch/banner fetch.dart';
import '../../../../backend/employee_join/home/employee_home_backend.dart';
import '../../../../core/utils/image_url_formatter.dart';
import '../../../../core/constants/card_templates.dart';

class ProfileLiveCardPreview extends StatelessWidget {
  final String name;
  final String role;
  final String company;
  final String status;
  final int selectedTemplateIndex;
  final String? profilePhoto;
  final String? bannerPhoto;
  final VoidCallback? onAvatarEditTap;
  final bool showCameraIcon;
  final bool isPublished;

  const ProfileLiveCardPreview({
    super.key,
    required this.name,
    required this.role,
    required this.company,
    required this.status,
    this.selectedTemplateIndex = 0,
    this.profilePhoto,
    this.bannerPhoto,
    this.onAvatarEditTap,
    this.showCameraIcon = false,
    this.isPublished = true,
  });

  List<Color> _getGradientForTemplate(int index) {
    return CardTemplates.getGradient(index);
  }

  static final Map<String, Uint8List> _base64Cache = {};

  static Uint8List _decodeCachedBase64(String dataUri) {
    final cached = _base64Cache[dataUri];
    if (cached != null) return cached;
    final commaIdx = dataUri.indexOf(',');
    final base64Str = commaIdx != -1 ? dataUri.substring(commaIdx + 1) : dataUri;
    final decoded = base64Decode(base64Str.trim());
    if (_base64Cache.length > 16) {
      _base64Cache.remove(_base64Cache.keys.first);
    }
    _base64Cache[dataUri] = decoded;
    return decoded;
  }

  Widget _buildImageWidget(String? photo, {required Widget fallback}) {
    final formatted = ImageUrlFormatter.format(photo);
    if (formatted == null || formatted.trim().isEmpty) return fallback;
    final p = formatted.trim();
    if (p.startsWith('blob:')) return fallback;

    // 1. Data URI / Base64 (cached bytes to avoid rebuild flicker)
    if (p.startsWith('data:image')) {
      try {
        final bytes = _decodeCachedBase64(p);
        return Image.memory(
          bytes,
          fit: BoxFit.cover,
          width: double.infinity,
          height: double.infinity,
          gaplessPlayback: true,
          errorBuilder: (ctx, err, st) => fallback,
        );
      } catch (_) {
        return fallback;
      }
    }

    // 2. Remote Network Image (Firebase Storage / Cloud)
    if (p.startsWith('http://') || p.startsWith('https://')) {
      return Image.network(
        p,
        fit: BoxFit.cover,
        width: double.infinity,
        height: double.infinity,
        gaplessPlayback: true,
        cacheWidth: kIsWeb ? null : 800,
        errorBuilder: (ctx, err, st) => fallback,
      );
    }

    // 3. Asset Image
    if (p.startsWith('assets/') || p.startsWith('asset/')) {
      return Image.asset(
        p,
        fit: BoxFit.cover,
        width: double.infinity,
        height: double.infinity,
        gaplessPlayback: true,
        errorBuilder: (ctx, err, st) => fallback,
      );
    }

    // 4. Local File (ImagePicker result)
    try {
      if (kIsWeb) {
        return Image.network(
          p,
          fit: BoxFit.cover,
          width: double.infinity,
          height: double.infinity,
          gaplessPlayback: true,
          errorBuilder: (ctx, err, st) => fallback,
        );
      }
      final file = File(p);
      if (file.existsSync()) {
        return Image.file(
          file,
          fit: BoxFit.cover,
          width: double.infinity,
          height: double.infinity,
          gaplessPlayback: true,
          errorBuilder: (ctx, err, st) => fallback,
        );
      }
    } catch (_) {}

    return fallback;
  }

  Widget _buildAvatarWidget() {
    final authUser = FirebaseAuth.instance.currentUser;
    final googlePhoto = (authUser?.photoURL != null && authUser!.photoURL!.trim().isNotEmpty)
        ? authUser.photoURL!.trim()
        : null;
    final empAvatar = EmployeeHomeBackendService.instance.avatarUrl;
    final indAvatar = IndividualProfileStore.instance.activeProfile?.profilePhoto;

    final activePhoto = (profilePhoto != null && profilePhoto!.trim().isNotEmpty)
        ? profilePhoto!.trim()
        : ((indAvatar != null && indAvatar.trim().isNotEmpty)
            ? indAvatar.trim()
            : ((empAvatar != null && empAvatar.trim().isNotEmpty)
                ? empAvatar.trim()
                : googlePhoto));
    return _buildImageWidget(activePhoto, fallback: _buildAvatarFallback());
  }

  Widget _buildAvatarFallback() {
    final initial = name.isNotEmpty ? name[0].toUpperCase() : 'U';
    return Container(
      color: const Color(0xFFFAF6F2),
      child: Center(
        child: Text(
          initial,
          style: const TextStyle(
            fontSize: 28,
            fontWeight: FontWeight.bold,
            color: Color(0xFFD4642C),
          ),
        ),
      ),
    );
  }

  Widget _buildBannerImageWidget() {
    final hasExplicitBanner = bannerPhoto != null;
    final rawBanner = hasExplicitBanner ? bannerPhoto! : (IndividualProfileStore.instance.activeProfile?.bannerPhoto ?? '');
    if (hasExplicitBanner && rawBanner.trim().isEmpty && !EmployeeBannerFetchService.instance.isBannerLocked) {
      return const SizedBox.shrink();
    }
    final effectiveBanner = EmployeeBannerFetchService.instance.getEffectiveBanner(rawBanner)
        ?? (hasExplicitBanner ? bannerPhoto : null);
    return _buildImageWidget(effectiveBanner, fallback: const SizedBox.shrink());
  }

  @override
  Widget build(BuildContext context) {
    final gradientColors = _getGradientForTemplate(selectedTemplateIndex);

    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFF1F5F9), width: 1.0),
        boxShadow: const [
          BoxShadow(
            color: Color(0x08000000),
            blurRadius: 10,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        children: [
          // Banner & Avatar Container with Full Hit-Test Coverage
          SizedBox(
            height: 148,
            width: double.infinity,
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                // Top Banner Box (height 110)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  height: 110,
                  child: Container(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        colors: gradientColors,
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: const BorderRadius.only(
                        topLeft: Radius.circular(20),
                        topRight: Radius.circular(20),
                      ),
                    ),
                    child: ClipRRect(
                      borderRadius: const BorderRadius.only(
                        topLeft: Radius.circular(20),
                        topRight: Radius.circular(20),
                      ),
                      child: _buildBannerImageWidget(),
                    ),
                  ),
                ),

                // Overlapping Avatar with Camera Edit Badge - Positioned inside SizedBox
                Positioned(
                  bottom: 0,
                  left: 0,
                  right: 0,
                  child: Center(
                    child: GestureDetector(
                      onTap: onAvatarEditTap ??
                          () {
                            // No-op: avatar edit handled by parent screen
                          },
                      behavior: HitTestBehavior.opaque,
                      child: Stack(
                        clipBehavior: Clip.none,
                        children: [
                          Container(
                            width: 76,
                            height: 76,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white, width: 3),
                              boxShadow: const [
                                BoxShadow(
                                  color: Color(0x15000000),
                                  blurRadius: 8,
                                  offset: Offset(0, 3),
                                ),
                              ],
                            ),
                            child: ClipOval(
                              child: _buildAvatarWidget(),
                            ),
                          ),
                          if (showCameraIcon)
                            Positioned(
                              bottom: 0,
                              right: 0,
                              child: Container(
                                width: 26,
                                height: 26,
                                decoration: BoxDecoration(
                                  color: const Color(0xFFD4642C),
                                  shape: BoxShape.circle,
                                  border: Border.all(color: Colors.white, width: 2),
                                ),
                                child: const Icon(
                                  Icons.camera_alt_rounded,
                                  color: Colors.white,
                                  size: 13,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 12),

          // User Info & Status Tag
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(
              children: [
                Text(
                  name,
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF0F172A),
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  role,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFFD4642C),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  company,
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF64748B),
                  ),
                ),
                const SizedBox(height: 8),

                // Status Badge
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: isPublished ? const Color(0xFFDCFCE7) : const Color(0xFFFEF9C3),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: isPublished ? const Color(0xFF22C55E) : const Color(0xFFEAB308),
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      Text(
                        isPublished ? status.toUpperCase() : "INACTIVE",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.bold,
                          color: isPublished ? const Color(0xFF15803D) : const Color(0xFFA16207),
                          letterSpacing: 0.5,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
