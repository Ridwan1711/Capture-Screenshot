# ADR-0003: Manifest V3 & Implikasi Arsitektur

**Status:** Accepted
**Tanggal:** 2026-07-30

## Konteks

[SOT §8.4](../SOT.md) mengonfirmasi proyek mengikuti requirement Manifest V3 ("lanjut sebagaimana diwajibkannya"). Pertanyaan awal membingkai ini sebagai kebijakan Chrome Web Store, tapi [SOT §7.2](../SOT.md)/[ADR-0006](0006-distribution-method.md) belakangan memutuskan proyek ini tidak didistribusikan lewat Web Store sama sekali — ini tidak mengubah keputusan MV3, karena Chrome (browser-nya sendiri, bukan cuma policy store) sudah menonaktifkan extension MV2 secara bertahap sejak 2024 terlepas dari sumber instalasinya. MV3 tetap wajib buat extension yang mau jalan di Chrome modern, sideloaded atau tidak. MV3 sendiri punya beberapa keterbatasan dibanding MV2 yang berdampak langsung ke fitur screen recording yang diminta di [§4.1](../SOT.md) ("semua opsi": tab/desktop/window).

## Keputusan

Proyek dibangun di atas Manifest V3, dengan implikasi teknis berikut jadi acuan implementasi:

1. **Background = service worker**, bukan persistent background page. Service worker bisa mati kapan saja saat idle → state recording yang sedang berjalan tidak boleh cuma disimpan di memory service worker; harus di-persist (mis. `chrome.storage.session` atau state di offscreen document) supaya rekaman nggak korup kalau service worker di-restart di tengah proses.
2. **Screen/window capture** (`getDisplayMedia`, bagian dari "semua opsi" di §4.1) butuh dijalankan dari konteks dokumen yang visible — service worker nggak bisa langsung panggil ini. Pakai **`chrome.offscreen` API** untuk handle `getDisplayMedia` + `MediaRecorder`.
3. **Tab-only capture** (bagian dari §4.1) lebih simpel, pakai `chrome.tabCapture` yang lebih native buat extension context.
4. Permission model MV3 lebih granular (`activeTab`, host permissions spesifik) — selaras sama [§5.3](../SOT.md) (privacy jadi prioritas): minta permission seminim mungkin, dan jelasin ke user kenapa tiap permission dibutuhkan. Walau Chrome/Edge nggak lewat review store sama sekali (distribusi GitHub-only, [ADR-0006](0006-distribution-method.md)), Firefox tetap lewat proses signing AMO yang mengecek permission — dan permission minimal tetap best practice buat trust user yang install manual dari GitHub.

## Alternatif yang Dipertimbangkan

- **Manifest V2** — sudah dinonaktifkan Chrome secara bertahap sejak 2024 di level browser (bukan cuma diblokir dari Web Store); ditolak, bukan pilihan viable buat proyek baru terlepas dari metode distribusi.

## Konsekuensi

- (+) Extension tetap bisa jalan di Chrome/Edge modern (MV2 dinonaktifkan di level browser) — independen dari soal distribusi/store ([ADR-0006](0006-distribution-method.md)).
- (+) Model permission lebih privacy-friendly, selaras sama positioning "local-first, privacy-focused" ([§1.3](../SOT.md)).
- (-) Kompleksitas tambahan: butuh offscreen document buat desktop/window recording, dan state management ekstra hati-hati karena service worker bisa mati sewaktu-waktu.
- (-) Beberapa API/library pihak ketiga yang berasumsi ada persistent background page perlu disesuaikan.
