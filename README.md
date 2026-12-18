# SuaraFrame Studio (PWA)

Studio kreatif gratis untuk **Audio-to-Video**, **AI Text-to-Voice**, **Image-to-Video Generator**, **AI Video Enhancer**, dan **Integrasi Media Sosial**. Aplikasi ini sudah dikonfigurasi penuh sebagai **Progressive Web App (PWA)** sehingga dapat diinstal langsung di Android/iOS/Desktop atau dikemas menjadi file **Android APK**.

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

## Cara Mengubah Menjadi Android APK

Setelah aplikasi ini disimpan ke GitHub dan dipublikasikan (HTTPS aktif):

### Opsi 1: PWABuilder (Paling Cepat & Tanpa Android Studio)
1. Buka [pwabuilder.com](https://www.pwabuilder.com).
2. Masukkan URL HTTPS aplikasi SuaraFrame Studio Anda yang sudah live.
3. PWABuilder akan memverifikasi Web App Manifest (`manifest.webmanifest`), Service Worker, dan ikon PNG (`192x192`, `512x512`, dan `maskable`).
4. Pilih **Package for Stores → Android** untuk mengunduh file `.apk` / `.aab` (Trusted Web Activity) yang siap dipasang di HP Android atau diunggah ke Google Play Store.

### Opsi 2: Bubblewrap CLI (Google TWA)
```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest https://URL-APP-ANDA/manifest.webmanifest
bubblewrap build
```
Perintah di atas menghasilkan file `app-release-signed.apk` secara otomatis.
