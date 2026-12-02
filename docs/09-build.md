# 09 · Build Android / iOS (thủ công)

1. Cài Godot 4.4.1 + export templates. `bash tools/sync_client_assets.sh` rồi mở `apps/game-client`.
2. Đặt URL backend: Project Settings → `dctc/api_base_url` (hoặc biến môi trường `DCTC_API_BASE_URL` khi chạy thử).
3. Android: cài Android SDK/JDK 17 trong Editor Settings. Tạo keystore **ngoài repo**:
   `keytool -genkeypair -v -keystore ~/keys/dctc-release.jks -alias dctc -keyalg RSA -keysize 4096 -validity 10000`
   rồi `export GODOT_ANDROID_KEYSTORE_RELEASE_PATH=~/keys/dctc-release.jks GODOT_ANDROID_KEYSTORE_RELEASE_USER=dctc GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD=...`
   - APK: `godot --headless --path apps/game-client --export-release "Android APK" build/android/DaiChienThuCung.apk`
   - AAB (Google Play): Project → Install Android Build Template, rồi `--export-release "Android AAB (Google Play)"`.
4. iOS: trên macOS + Xcode, preset "iOS" xuất project Xcode (`application/export_project_only=true`), nhập Team ID, ký và build trong Xcode.
5. Application ID / Bundle ID: `vn.daichienthucung.game` (đổi trong `export_presets.cfg` nếu cần). Phiên bản: `1.0.0` / code `1` (tăng mỗi lần phát hành). Icon/splash: `assets/brand/`.
6. Không đưa keystore, mật khẩu, provisioning profile vào Git (`.gitignore` đã chặn `*.jks *.keystore *.p12 *.mobileprovision`).
Chưa build thử APK/iOS trong môi trường này (không có Android SDK/Xcode) — chưa báo cáo build thành công.
