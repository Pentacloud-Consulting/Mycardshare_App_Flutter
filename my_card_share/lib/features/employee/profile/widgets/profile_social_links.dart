import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import '../../../../backend/individual/profile/individual_profile_store.dart';
import '../../../../backend/individual/social_redirect/social_redirect_service.dart';

class ProfileSocialLinks extends StatelessWidget {
  final List<SocialLinkItem>? links;
  final VoidCallback? onManageTap;
  final VoidCallback? onAddMoreTap;
  final Function(SocialLinkItem)? onItemTap;
  final Function(int)? onDeleteItem;
  final bool isEditable;

  const ProfileSocialLinks({
    super.key,
    this.links,
    this.onManageTap,
    this.onAddMoreTap,
    this.onItemTap,
    this.onDeleteItem,
    this.isEditable = false,
  });

  @override
  Widget build(BuildContext context) {
    final rawLinks = links ?? IndividualProfileStore.instance.activeProfile?.socialLinks ?? [];
    final activeLinks = isEditable
        ? rawLinks
        : rawLinks.where((l) => l.url.trim().isNotEmpty).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              "Social Links",
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Color(0xFF0F172A),
              ),
            ),
            if (onManageTap != null)
              GestureDetector(
                onTap: onManageTap,
                child: const Text(
                  "Manage",
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFFD4642C),
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 12),

        if (activeLinks.isEmpty)
          GestureDetector(
            onTap: onAddMoreTap ?? onManageTap,
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFE2E8F0), width: 1.2),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: const [
                  Icon(Icons.add_circle_outline_rounded, color: Color(0xFFD4642C), size: 20),
                  SizedBox(width: 8),
                  Text(
                    "Add Your Social Links",
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFFD4642C),
                    ),
                  ),
                ],
              ),
            ),
          )
        else Builder(
          builder: (context) {
            final List<Widget> allTiles = [
              ...activeLinks.asMap().entries.map((entry) {
                final index = entry.key;
                final item = entry.value;
                return _buildSocialTile(
                  context: context,
                  item: item,
                  onTap: () {
                    if (onItemTap != null) {
                      onItemTap!(item);
                    } else {
                      _handleTileTap(context, item);
                    }
                  },
                  onDelete: isEditable && onDeleteItem != null
                      ? () => onDeleteItem!(index)
                      : null,
                );
              }),
              if (onAddMoreTap != null)
                GestureDetector(
                  onTap: onAddMoreTap,
                  child: Container(
                    width: 68,
                    height: 68,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: const Color(0xFFE2E8F0), width: 1.2),
                      boxShadow: const [
                        BoxShadow(
                          color: Color(0x05000000),
                          blurRadius: 6,
                          offset: Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: const [
                        Icon(Icons.add_rounded, color: Color(0xFF94A3B8), size: 22),
                        SizedBox(height: 2),
                        Text(
                          "Add More",
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF94A3B8),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ];

            final List<List<Widget>> tileRows = [];
            for (var i = 0; i < allTiles.length; i += 4) {
              tileRows.add(allTiles.sublist(i, (i + 4 > allTiles.length) ? allTiles.length : i + 4));
            }

            return Column(
              children: tileRows.map((rowWidgets) {
                return Padding(
                  padding: const EdgeInsets.only(bottom: 12.0),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: rowWidgets.map((tile) {
                      return Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 5.0),
                        child: tile,
                      );
                    }).toList(),
                  ),
                );
              }).toList(),
            );
          },
        ),
      ],
    );
  }

  void _handleTileTap(BuildContext context, SocialLinkItem item) {
    SocialRedirectService.launchSocialPlatform(
      platform: item.platform,
      rawInput: item.url,
      context: context,
    );
  }

  Widget _buildSocialTile({
    required BuildContext context,
    required SocialLinkItem item,
    required VoidCallback onTap,
    VoidCallback? onDelete,
  }) {
    final platform = item.platform;
    final info = _getPlatformStyle(platform);

    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 68,
        height: 68,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFF1F5F9), width: 1.2),
          boxShadow: const [
            BoxShadow(
              color: Color(0x06000000),
              blurRadius: 6,
              offset: Offset(0, 2),
            ),
          ],
        ),
        child: Stack(
          children: [
            Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (info.assetPath != null)
                    ClipOval(
                      child: Image.asset(
                        info.assetPath!,
                        width: 34,
                        height: 34,
                        fit: BoxFit.cover,
                      ),
                    )
                  else
                    Container(
                      width: 32,
                      height: 32,
                      decoration: BoxDecoration(
                        color: info.backgroundColor,
                        shape: BoxShape.circle,
                      ),
                      child: Center(child: info.icon),
                    ),
                  const SizedBox(height: 4),
                  Text(
                    platform,
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF475569),
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            if (onDelete != null)
              Positioned(
                top: 2,
                right: 2,
                child: GestureDetector(
                  onTap: onDelete,
                  child: Container(
                    padding: const EdgeInsets.all(2),
                    decoration: const BoxDecoration(
                      color: Colors.redAccent,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.close_rounded, color: Colors.white, size: 10),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  _PlatformStyle _getPlatformStyle(String platform) {
    final p = platform.toLowerCase();
    if (p.contains('linkedin')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/linkedin.png');
    } else if (p.contains('instagram')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/instagram.png');
    } else if (p.contains('whatsapp')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/whatsapp.png');
    } else if (p.contains('github')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/github.png');
    } else if (p.contains('twitter') || p.contains('x')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/x_twitter.png');
    } else if (p.contains('youtube')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/youtube.png');
    } else if (p.contains('facebook')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/facebook.png');
    } else if (p.contains('calendly')) {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/calendly.png');
    } else if (p.contains('pinterest')) {
      return _PlatformStyle(
        icon: const FaIcon(FontAwesomeIcons.pinterest, color: Colors.white, size: 15),
        backgroundColor: const Color(0xFFBD081C),
      );
    } else if (p.contains('telegram')) {
      return _PlatformStyle(
        icon: const FaIcon(FontAwesomeIcons.telegram, color: Colors.white, size: 15),
        backgroundColor: const Color(0xFF26A5E4),
      );
    } else if (p.contains('portfolio')) {
      return _PlatformStyle(
        icon: const Icon(Icons.folder_shared_rounded, color: Colors.white, size: 16),
        backgroundColor: const Color(0xFF8B5CF6),
      );
    } else {
      return _PlatformStyle(assetPath: 'assets/icons/icons_png/website.png');
    }
  }
}

class _PlatformStyle {
  final String? assetPath;
  final Widget? icon;
  final Color? backgroundColor;

  _PlatformStyle({
    this.assetPath,
    this.icon,
    this.backgroundColor,
  });
}



