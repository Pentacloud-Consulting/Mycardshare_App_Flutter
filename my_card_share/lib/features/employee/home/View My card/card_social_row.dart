import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import '../../../../backend/individual/profile/individual_profile_store.dart';
import '../../../../backend/individual/social_redirect/social_redirect_service.dart';

class CardSocialRow extends StatelessWidget {
  final List<SocialLinkItem>? links;
  final VoidCallback? onLinkedInTap;
  final VoidCallback? onInstagramTap;
  final VoidCallback? onWhatsAppTap;
  final VoidCallback? onWebsiteTap;
  final VoidCallback? onGitHubTap;

  const CardSocialRow({
    super.key,
    this.links,
    this.onLinkedInTap,
    this.onInstagramTap,
    this.onWhatsAppTap,
    this.onWebsiteTap,
    this.onGitHubTap,
  });

  @override
  Widget build(BuildContext context) {
    final rawLinks = links ?? IndividualProfileStore.instance.activeProfile?.socialLinks ?? [];
    final activeLinks = rawLinks.where((l) => l.url.trim().isNotEmpty).toList();

    if (activeLinks.isEmpty) {
      return const SizedBox.shrink();
    }

    final List<Widget> iconButtons = activeLinks.map((item) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6.0),
        child: _buildSocialIconButton(
          child: _buildPlatformIconWidget(item.platform),
          onTap: () {
            SocialRedirectService.launchSocialPlatform(
              platform: item.platform,
              rawInput: item.url,
              context: context,
            );
          },
        ),
      );
    }).toList();

    final List<List<Widget>> iconRows = [];
    for (var i = 0; i < iconButtons.length; i += 4) {
      iconRows.add(iconButtons.sublist(i, (i + 4 > iconButtons.length) ? iconButtons.length : i + 4));
    }

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: iconRows.map((rowItems) {
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 4.0),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: rowItems,
          ),
        );
      }).toList(),
    );
  }

  Widget _buildAssetCircle(String path) {
    return ClipOval(
      child: Image.asset(
        path,
        width: 32,
        height: 32,
        fit: BoxFit.cover,
      ),
    );
  }

  Widget _buildPlatformIconWidget(String platform) {
    final p = platform.toLowerCase();
    if (p.contains('linkedin')) {
      return _buildAssetCircle('assets/icons/icons_png/linkedin.png');
    } else if (p.contains('instagram')) {
      return _buildAssetCircle('assets/icons/icons_png/instagram.png');
    } else if (p.contains('whatsapp')) {
      return _buildAssetCircle('assets/icons/icons_png/whatsapp.png');
    } else if (p.contains('github')) {
      return _buildAssetCircle('assets/icons/icons_png/github.png');
    } else if (p.contains('twitter') || p.contains('x')) {
      return _buildAssetCircle('assets/icons/icons_png/x_twitter.png');
    } else if (p.contains('youtube')) {
      return _buildAssetCircle('assets/icons/icons_png/youtube.png');
    } else if (p.contains('facebook')) {
      return _buildAssetCircle('assets/icons/icons_png/facebook.png');
    } else if (p.contains('calendly')) {
      return _buildAssetCircle('assets/icons/icons_png/calendly.png');
    } else if (p.contains('pinterest')) {
      return const FaIcon(FontAwesomeIcons.pinterest, color: Color(0xFFBD081C), size: 20);
    } else if (p.contains('telegram')) {
      return const FaIcon(FontAwesomeIcons.telegram, color: Color(0xFF26A5E4), size: 20);
    } else if (p.contains('portfolio')) {
      return const Icon(Icons.folder_shared_rounded, color: Color(0xFF8B5CF6), size: 22);
    } else {
      return _buildAssetCircle('assets/icons/icons_png/website.png');
    }
  }

  Widget _buildSocialIconButton({
    required Widget child,
    required VoidCallback onTap,
  }) {
    return Container(
      width: 48,
      height: 48,
      decoration: BoxDecoration(
        color: Colors.white,
        shape: BoxShape.circle,
        border: Border.all(color: const Color(0xFFF1F5F9), width: 1.2),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0F0F172A),
            blurRadius: 10,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: onTap,
        child: Center(child: child),
      ),
    );
  }
}


