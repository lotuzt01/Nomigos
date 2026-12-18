# SuaraFrame Studio (PWA & Android APK)

Studio kreatif gratis untuk **Storyboard AI**, **Audio-to-Video**, **AI Text-to-Voice**, **Image-to-Video Generator**, **AI Video Enhancer**, dan **Integrasi Media Sosial**.

## Mengunduh File `.apk` Langsung dari GitHub

Setiap kali kode disinkronkan ke branch `main`, **GitHub Actions** otomatis mem-build **PWA** dan file **Android APK (`SuaraFrame-Studio.apk`)** lalu menerbitkannya ke halaman **Releases**:

1. Buka repository GitHub Anda → klik tab **Releases** (di sisi kanan halaman repo).
2. Unduh file **`SuaraFrame-Studio.apk`** langsung di HP Android (tidak berbentuk `.tar` atau `.zip`) lalu pasang.
3. **Penting agar fitur AI aktif di dalam APK:** Publikasikan aplikasi terlebih dahulu untuk mendapatkan URL HTTPS aktif, lalu simpan URL tersebut di GitHub **Settings → Secrets and variables → Actions → Variables** dengan nama **`PWA_APP_URL`**, kemudian jalankan ulang workflow di tab **Actions**.

## Menjalankan Secara Lokal

```bash
npm install
# Isi GEMINI_API_KEY di file .env
npm run dev
```
