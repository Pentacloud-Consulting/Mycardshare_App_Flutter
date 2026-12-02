import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/utils/image_url_formatter.dart';
import '../../Cloud Image Upload/cloud_upload_service.dart';
import '../api_service.dart';

/// Central resilient image upload service for profile photos (avatars) and banners.
/// Works seamlessly across Android, iOS, and Flutter Web (including blob: URIs).
class ImageUploadService {
  ImageUploadService._internal();
  static final ImageUploadService instance = ImageUploadService._internal();

  static ({String ext, String contentType}) _detectImageFormat(
    Uint8List bytes,
    String rawPath,
  ) {
    if (bytes.length >= 4 &&
        bytes[0] == 0x89 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x4E &&
        bytes[3] == 0x47) {
      return (ext: 'png', contentType: 'image/png');
    }
    if (bytes.length >= 12 &&
        bytes[0] == 0x52 &&
        bytes[1] == 0x49 &&
        bytes[2] == 0x46 &&
        bytes[3] == 0x46 &&
        bytes[8] == 0x57 &&
        bytes[9] == 0x45 &&
        bytes[10] == 0x42 &&
        bytes[11] == 0x50) {
      return (ext: 'webp', contentType: 'image/webp');
    }
    final rawExt = rawPath.split('?').first.split('.').last.toLowerCase();
    if (rawExt == 'png') return (ext: 'png', contentType: 'image/png');
    if (rawExt == 'webp') return (ext: 'webp', contentType: 'image/webp');
    return (ext: 'jpg', contentType: 'image/jpeg');
  }

  /// Uploads an image at [filePath] (or pre-read [imageBytes]) to persistent cloud storage.
  Future<String> uploadImage({
    required String filePath,
    required String folder,
    required String uid,
    Uint8List? imageBytes,
  }) async {
    final cleanPath = filePath.trim();
    if (cleanPath.isEmpty && (imageBytes == null || imageBytes.isEmpty)) return '';

    // Already persisted remote URL or inline base64 data URI
    if (cleanPath.startsWith('http://') ||
        cleanPath.startsWith('https://') ||
        cleanPath.startsWith('data:image')) {
      return cleanPath;
    }

    Uint8List? bytes = imageBytes;
    if (bytes == null || bytes.isEmpty) {
      try {
        bytes = await XFile(cleanPath).readAsBytes();
      } catch (readErr) {
        debugPrint('[ImageUploadService] Unable to read image bytes from $cleanPath: $readErr');
      }
    }

    if (bytes == null || bytes.isEmpty) {
      return cleanPath.startsWith('blob:') ? '' : cleanPath;
    }

    final format = _detectImageFormat(bytes, cleanPath);
    final timestamp = DateTime.now().millisecondsSinceEpoch;
    final fileName = '${folder}_$timestamp.${format.ext}';
    final category = folder.contains('banner')
        ? 'banner'
        : folder.contains('logo')
            ? 'logo'
            : 'avatar';
    final uploadType = folder.contains('banner') ? 'banner' : 'avatar';

    // ── Tier 1: Next.js API Gateway (/api/user/upload -> GCS / disk / Firestore /api/images) ──
    try {
      final apiUrl = await IndividualApiService.uploadBytes(
        bytes: bytes,
        filename: fileName,
        type: uploadType,
      );
      final formattedApiUrl = ImageUrlFormatter.format(apiUrl);
      if (formattedApiUrl != null &&
          formattedApiUrl.isNotEmpty &&
          formattedApiUrl.startsWith('http')) {
        debugPrint('[ImageUploadService] ✅ API Gateway uploadBytes success: $formattedApiUrl');
        return formattedApiUrl;
      }
    } catch (apiErr) {
      debugPrint('[ImageUploadService] Tier 1 (API Gateway uploadBytes) note: $apiErr');
    }

    // ── Tier 2: Firebase Storage (.putData works on Web, Android, iOS) ─────
    try {
      final storageRef = FirebaseStorage.instance
          .ref()
          .child('users')
          .child(uid)
          .child(folder)
          .child(fileName);

      final uploadTask = await storageRef
          .putData(
            bytes,
            SettableMetadata(contentType: format.contentType),
          )
          .timeout(const Duration(seconds: 20));

      final downloadUrl = await uploadTask.ref.getDownloadURL();
      if (downloadUrl.isNotEmpty && downloadUrl.startsWith('http')) {
        debugPrint('[ImageUploadService] ✅ Firebase Storage upload success: $downloadUrl');
        return downloadUrl;
      }
    } catch (storageErr) {
      debugPrint('[ImageUploadService] Tier 2 (Firebase Storage) note: $storageErr');
    }

    // ── Tier 3a: Cloud Upload Multipart (/api/sync/cloud-upload) ───────────
    try {
      final cloudUrl = await CloudUploadService.uploadImageBytes(
        bytes: bytes,
        filename: fileName,
        category: category,
        mimeType: format.contentType,
      );
      final formatted = ImageUrlFormatter.format(cloudUrl);
      if (formatted != null && formatted.isNotEmpty && formatted.startsWith('http')) {
        debugPrint('[ImageUploadService] ✅ CloudUploadService upload success: $formatted');
        return formatted;
      }
    } catch (cloudErr) {
      debugPrint('[ImageUploadService] Tier 3a (CloudUploadService multipart) note: $cloudErr');
    }

    // ── Tier 3b: Cloud Upload JSON Base64 (/api/sync/cloud-upload) ─────────
    if (bytes.lengthInBytes < 6 * 1024 * 1024) {
      try {
        final dataUri = 'data:${format.contentType};base64,${base64Encode(bytes)}';
        final cloudUrl = await CloudUploadService.uploadBase64Image(
          base64String: dataUri,
          category: category,
        );
        final formatted = ImageUrlFormatter.format(cloudUrl);
        if (formatted != null && formatted.isNotEmpty && formatted.startsWith('http')) {
          debugPrint('[ImageUploadService] ✅ CloudUploadService base64 upload success: $formatted');
          return formatted;
        }
      } catch (b64CloudErr) {
        debugPrint('[ImageUploadService] Tier 3b (CloudUploadService base64) note: $b64CloudErr');
      }
    }

    // ── Tier 4: Inline Base64 Data URL fallback (persists across restarts) ─
    if (bytes.lengthInBytes < 700 * 1024) {
      final dataUrl = 'data:${format.contentType};base64,${base64Encode(bytes)}';
      debugPrint('[ImageUploadService] ✅ Base64 fallback created (${bytes.lengthInBytes} bytes)');
      return dataUrl;
    }

    // Never persist ephemeral browser blob: URLs across restarts
    return cleanPath.startsWith('blob:') ? '' : cleanPath;
  }
}
