import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
// ignore: depend_on_referenced_packages
import 'package:http_parser/http_parser.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../individual/api_service.dart';

/// Cloud Upload Service for uploading avatars, cover banners, and company logos
/// to the Next.js cloud sync endpoint (/api/sync/cloud-upload) with Firebase Storage
/// and MongoDB automatic synchronization.
class CloudUploadService {
  CloudUploadService._internal();
  static final CloudUploadService instance = CloudUploadService._internal();

  static String get baseUrl => IndividualApiService.baseUrl;

  static Future<Map<String, String>> _getHeaders() async {
    final user = FirebaseAuth.instance.currentUser;
    final token = user != null ? await user.getIdToken() : "";
    return {
      if (token != null && token.isNotEmpty) "Authorization": "Bearer $token",
    };
  }

  /// Backward-compatible File upload wrapper delegating to [uploadImageBytes].
  static Future<String?> uploadImageFile({
    required File imageFile,
    required String category, // "avatar" | "banner" | "logo"
  }) async {
    try {
      final bytes = await imageFile.readAsBytes();
      final name = imageFile.path.split(RegExp(r'[/\\]')).last;
      final ext = name.split('.').last.toLowerCase();
      final mimeType = ext == 'png'
          ? 'image/png'
          : ext == 'webp'
              ? 'image/webp'
              : 'image/jpeg';
      return await uploadImageBytes(
        bytes: bytes,
        filename: name.isNotEmpty ? name : '${category}_${DateTime.now().millisecondsSinceEpoch}.jpg',
        category: category,
        mimeType: mimeType,
      );
    } catch (e) {
      debugPrint('[CloudUploadService] uploadImageFile error: $e');
      return null;
    }
  }

  /// 1. UPLOAD IMAGE BYTES (Works across Web, Android, and iOS)
  static Future<String?> uploadImageBytes({
    required Uint8List bytes,
    required String filename,
    required String category, // "avatar" | "banner" | "logo"
    String mimeType = "image/jpeg",
  }) async {
    try {
      final headers = await _getHeaders();
      final uri = Uri.parse("$baseUrl/api/sync/cloud-upload");
      var request = http.MultipartRequest("POST", uri);
      request.headers.addAll(headers);
      request.fields["category"] = category;
      request.files.add(
        http.MultipartFile.fromBytes(
          "file",
          bytes,
          filename: filename,
          contentType: MediaType.parse(mimeType),
        ),
      );

      var streamedResponse = await request.send().timeout(const Duration(seconds: 20));
      var response = await http.Response.fromStream(streamedResponse).timeout(const Duration(seconds: 20));

      if (response.statusCode == 200) {
        final json = jsonDecode(response.body);
        final publicUrl = json["data"]?["url"] ?? json["data"]?["publicUrl"] ?? json["url"];
        debugPrint("[CloudUploadService] Successfully uploaded bytes to Cloud: $publicUrl");
        return publicUrl as String?;
      } else {
        debugPrint("[CloudUploadService] Server returned status ${response.statusCode}: ${response.body}");
      }
    } catch (e) {
      debugPrint("[CloudUploadService] Image bytes upload error: $e");
    }
    return null;
  }

  /// 2. UPLOAD BASE64 (e.g. from Web, Image Cropper or Camera Snapshot)
  static Future<String?> uploadBase64Image({
    required String base64String,
    required String category, // "avatar" | "banner" | "logo"
  }) async {
    try {
      final headers = await _getHeaders();
      headers["Content-Type"] = "application/json";

      final cleanBase64 = base64String.contains(",")
          ? base64String.split(",").last
          : base64String;

      final response = await http.post(
        Uri.parse("$baseUrl/api/sync/cloud-upload"),
        headers: headers,
        body: jsonEncode({
          "imageBase64": cleanBase64,
          "category": category,
        }),
      );

      if (response.statusCode == 200) {
        final json = jsonDecode(response.body);
        final publicUrl = json["data"]?["url"] ?? json["data"]?["publicUrl"] ?? json["url"];
        debugPrint("[CloudUploadService] Base64 image uploaded: $publicUrl");
        return publicUrl as String?;
      } else {
        debugPrint("[CloudUploadService] Base64 upload failed: ${response.statusCode} - ${response.body}");
      }
    } catch (e) {
      debugPrint("[CloudUploadService] Base64 Upload Error: $e");
    }
    return null;
  }
}
