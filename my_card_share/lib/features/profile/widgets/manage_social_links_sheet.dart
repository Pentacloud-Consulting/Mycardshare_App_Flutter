import 'package:flutter/material.dart';
import '../../../backend/individual/profile/individual_profile_store.dart';

/// Shared bottom sheet for adding, editing, and removing social links cleanly.
class ManageSocialLinksSheet extends StatefulWidget {
  final List<SocialLinkItem> initialLinks;
  final ValueChanged<List<SocialLinkItem>> onLinksUpdated;

  const ManageSocialLinksSheet({
    super.key,
    required this.initialLinks,
    required this.onLinksUpdated,
  });

  static Future<void> show(
    BuildContext context, {
    required List<SocialLinkItem> links,
    required ValueChanged<List<SocialLinkItem>> onLinksUpdated,
  }) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.85,
      ),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => ManageSocialLinksSheet(
        initialLinks: links,
        onLinksUpdated: onLinksUpdated,
      ),
    );
  }

  @override
  State<ManageSocialLinksSheet> createState() => _ManageSocialLinksSheetState();
}

class _SocialRowEntry {
  final int keyId;
  String platform;
  final TextEditingController controller;

  _SocialRowEntry({
    required this.keyId,
    required this.platform,
    required String url,
  }) : controller = TextEditingController(text: url);
}

class _ManageSocialLinksSheetState extends State<ManageSocialLinksSheet> {
  static const List<String> _platforms = [
    'LinkedIn',
    'Instagram',
    'WhatsApp',
    'GitHub',
    'X (Twitter)',
    'YouTube',
    'Facebook',
    'Website',
    'Calendly',
    'Pinterest',
    'Telegram',
  ];

  final ScrollController _scrollController = ScrollController();
  final List<_SocialRowEntry> _rows = [];
  int _nextRowId = 1;

  @override
  void initState() {
    super.initState();
    for (final item in widget.initialLinks) {
      _rows.add(
        _SocialRowEntry(
          keyId: _nextRowId++,
          platform: _normalizeDropdownPlatform(item.platform),
          url: item.url,
        ),
      );
    }
  }

  @override
  void dispose() {
    _scrollController.dispose();
    for (final row in _rows) {
      row.controller.dispose();
    }
    super.dispose();
  }

  static String _normalizeDropdownPlatform(String raw) {
    if (_platforms.contains(raw)) return raw;
    final lower = raw.trim().toLowerCase();
    if (lower.contains('twitter') || lower == 'x') return 'X (Twitter)';
    if (lower.contains('linkedin')) return 'LinkedIn';
    if (lower.contains('instagram') || lower.contains('insta')) return 'Instagram';
    if (lower.contains('whatsapp')) return 'WhatsApp';
    if (lower.contains('github')) return 'GitHub';
    if (lower.contains('youtube')) return 'YouTube';
    if (lower.contains('facebook')) return 'Facebook';
    if (lower.contains('calendly')) return 'Calendly';
    if (lower.contains('pinterest')) return 'Pinterest';
    if (lower.contains('telegram')) return 'Telegram';
    if (lower.contains('website') || lower.contains('web')) return 'Website';
    return _platforms.first;
  }

  String _pickNextDefaultPlatform() {
    final used = _rows.map((r) => r.platform.toLowerCase()).toSet();
    for (final platform in _platforms) {
      if (!used.contains(platform.toLowerCase())) {
        return platform;
      }
    }
    return _platforms.first;
  }

  void _emitCurrentLinks() {
    final updated = _rows
        .map(
          (row) => SocialLinkItem(
            platform: row.platform,
            url: row.controller.text,
          ),
        )
        .toList();
    widget.onLinksUpdated(updated);
  }

  void _addRow() {
    setState(() {
      _rows.add(
        _SocialRowEntry(
          keyId: _nextRowId++,
          platform: _pickNextDefaultPlatform(),
          url: '',
        ),
      );
    });
    _emitCurrentLinks();

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _removeRow(int index) {
    final removed = _rows.removeAt(index);
    setState(() {});
    removed.controller.dispose();
    _emitCurrentLinks();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 20,
        right: 20,
        top: 16,
        bottom: MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: const Color(0xFFCBD5E1),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                "Manage Social Links",
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF0F172A),
                ),
              ),
              TextButton(
                onPressed: () {
                  _emitCurrentLinks();
                  Navigator.pop(context);
                },
                child: const Text(
                  "Done",
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: Color(0xFFD4642C),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Flexible(
            child: SingleChildScrollView(
              controller: _scrollController,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_rows.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16.0),
                      child: Center(
                        child: Text("No links added yet. Tap below to add one!"),
                      ),
                    ),
                  for (int i = 0; i < _rows.length; i++)
                    Container(
                      key: ValueKey(_rows[i].keyId),
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF8FAFC),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: Row(
                        children: [
                          DropdownButtonHideUnderline(
                            child: DropdownButton<String>(
                              value: _rows[i].platform,
                              dropdownColor: Colors.white,
                              borderRadius: BorderRadius.circular(14),
                              icon: const Icon(
                                Icons.arrow_drop_down_rounded,
                                color: Color(0xFFD4642C),
                              ),
                              items: _platforms.map((p) {
                                return DropdownMenuItem<String>(
                                  value: p,
                                  child: Text(
                                    p,
                                    style: const TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                );
                              }).toList(),
                              onChanged: (val) {
                                if (val != null) {
                                  setState(() => _rows[i].platform = val);
                                  _emitCurrentLinks();
                                }
                              },
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              controller: _rows[i].controller,
                              onChanged: (_) => _emitCurrentLinks(),
                              style: const TextStyle(
                                fontSize: 13.5,
                                color: Color(0xFF0F172A),
                              ),
                              decoration: InputDecoration(
                                hintText: _rows[i].platform == 'WhatsApp'
                                    ? 'phone with country code...'
                                    : 'handle or URL...',
                                hintStyle: const TextStyle(
                                  fontSize: 13,
                                  color: Color(0xFF94A3B8),
                                ),
                                border: InputBorder.none,
                                isDense: true,
                                contentPadding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 8,
                                ),
                              ),
                            ),
                          ),
                          IconButton(
                            icon: const Icon(
                              Icons.delete_outline_rounded,
                              color: Colors.redAccent,
                              size: 20,
                            ),
                            onPressed: () => _removeRow(i),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _addRow,
            icon: const Icon(
              Icons.add_circle_outline_rounded,
              size: 18,
              color: Color(0xFFD4642C),
            ),
            label: const Text(
              'Add Another Link',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: Color(0xFFD4642C),
              ),
            ),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(double.infinity, 46),
              side: const BorderSide(color: Color(0xFFD4642C), width: 1.5),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
