# SuaraFrame Studio (PWA & Android APK Ready)

Studio kreatif gratis untuk **Storyboard AI**, **Audio-to-Video**, **AI Text-to-Voice**, **Image-to-Video Generator**, **AI Video Enhancer**, dan **Integrasi Media Sosial**.

Aplikasi ini sudah terintegrasi penuh dengan **Progressive Web App (PWA)** dan **GitHub Actions** untuk verifikasi PWA otomatis serta pembuatan **Android APK**.

## Menjalankan Secara Lokal

```bash
npm install
# Isi GEMINI_API_KEY di file .env
npm run dev
```

Build produksi:

```bash
npm run build
npm start
```

## Sinkronisasi GitHub, PWA & Otomatis Buat APK

1. **Sinkronkan ke GitHub:** Hubungkan proyek ke repository GitHub (Public direkomendasikan agar GitHub Actions gratis tanpa batas menit; `.env` tidak akan terunggah).
2. **Publikasikan Aplikasi (HTTPS Aktif):** Klik **Publish** untuk mendapatkan URL HTTPS aktif agar backend AI (`server.ts`) dan PWA berjalan online.
3. **Buat APK Android Otomatis:**
   - **Lewat GitHub Actions (Otomatis):** Buka tab **Actions → Build PWA & Android APK → Run workflow**, lalu masukkan URL HTTPS aplikasi Anda di kolom `app_url` (atau simpan sekali di **Settings → Secrets and variables → Actions → Variables → `PWA_APP_URL`** agar APK otomatis di-build setiap kali push ke `main`). Unduh file `.apk` dari bagian **Artifacts**.
   - **Lewat PWABuilder (Tanpa CLI):** Buka [pwabuilder.com](https://www.pwabuilder.com), tempel URL HTTPS aplikasi Anda, lalu pilih **Package for Stores → Android**.
