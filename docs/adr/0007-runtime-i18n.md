# ADR-0007: i18n Runtime untuk String UI, `chrome.i18n` untuk String Manifest

**Status:** Accepted
**Tanggal:** 2026-07-30

## Konteks

[SOT §10.4](../SOT.md) merekomendasikan "siapkan struktur i18n dari awal pakai `chrome.i18n` + `messages.json`, default English + Bahasa Indonesia, biar gampang nambah bahasa lain dari kontribusi open-source nanti".

Waktu implementasi, ada satu kendala yang nggak kelihatan pas nulis SOT: **`chrome.i18n` mengunci bahasa ke bahasa UI browser dan tidak menyediakan cara apa pun untuk override dari dalam extension.** `chrome.i18n.getMessage()` selalu membaca locale browser; tidak ada API buat set locale.

Ini masalah nyata buat target user proyek ini ([SOT §1.1](../SOT.md): general user, dan bahasa kedua yang disiapkan adalah Bahasa Indonesia): banyak user Indonesia menjalankan Chrome dengan UI bahasa Inggris. Dengan `chrome.i18n` murni, mereka **tidak punya cara** melihat UI berbahasa Indonesia selain mengganti bahasa seluruh browser.

## Keputusan

Pisahkan berdasarkan siapa yang me-render string:

- **String yang di-render browser** (nama extension, deskripsi, label keyboard shortcut di `chrome://extensions/shortcuts`) tetap lewat `chrome.i18n` + `_locales/<lang>/messages.json`, karena memang cuma itu mekanismenya — browser yang baca file itu, bukan kode kita.
- **String yang di-render extension sendiri** (popup, editor, studio, pengaturan) di-resolve saat runtime dari katalog yang di-bundle, dengan preferensi bahasa disimpan di setting (`auto` / `en` / `id`). Default `auto` = ikut bahasa browser, jadi perilaku bawaannya identik dengan `chrome.i18n`.

**Satu sumber kebenaran:** semua terjemahan ditulis di `src/locales/<lang>.json`. Script `scripts/generate-locales.mjs` memproyeksikan segelintir key yang dibutuhkan manifest ke `src/public/_locales/<lang>/messages.json` saat build. Kontributor yang mau menambah bahasa cukup menambah **satu file** + satu baris di `LOCALES` — sesuai semangat §10.4.

Katalog diketik `Record<MessageKey, string>` sehingga key yang belum diterjemahkan jadi **compile error**, bukan label kosong pas runtime.

## Alternatif yang Dipertimbangkan

- **`chrome.i18n` untuk semua string** (bacaan harfiah §10.4) — ditolak: tidak ada opsi ganti bahasa di dalam aplikasi, yang justru merugikan bahasa kedua yang secara eksplisit disebut di SOT. Selain itu `getMessage()` sinkron dan tidak reaktif, jadi ganti bahasa tanpa reload halaman mustahil.
- **Runtime i18n dengan `fetch` ke `_locales/*.json`** — dipertimbangkan supaya format file 100% sama dengan format Chrome. Ditolak: menambah I/O asinkron di jalur render tiap halaman, dan format Chrome (`{"key": {"message": "..."}}`) jauh lebih berisik untuk diedit manusia dibanding map datar.
- **Library i18n pihak ketiga (i18next dll.)** — ditolak: menambah dependensi + bundle size untuk fitur yang di sini hanya butuh lookup + substitusi `$1`, sementara ADR-0002 sudah menandai bundle size sebagai perhatian.
- **Menulis ulang §10.4 di SOT** — tidak dilakukan: [docs/README.md](../README.md) melarang mengubah scope SOT diam-diam. ADR ini adalah mekanisme yang benar untuk mencatat penyimpangan teknis beserta alasannya.

## Konsekuensi

- (+) User bisa memilih Bahasa Indonesia tanpa mengganti bahasa seluruh browser, dan perubahannya langsung terlihat di semua halaman extension yang sedang terbuka.
- (+) Terjemahan tidak perlu ditulis dua kali; key manifest diturunkan otomatis dari katalog yang sama.
- (+) Terjemahan yang belum lengkap ketahuan saat `tsc`, bukan saat user membuka UI.
- (-) Ada langkah build tambahan (`generate-locales.mjs`); kalau dilewati, `_locales` bisa basi. Dimitigasi dengan menjadikannya bagian dari script `build`/`zip`, dan script-nya gagal keras kalau ada key manifest yang hilang.
- (-) String UI ikut ter-bundle di tiap halaman, bukan dimuat sesuai locale aktif. Untuk dua bahasa berukuran beberapa KB ini tidak signifikan; kalau nanti bahasanya banyak, ini perlu ditinjau ulang (kandidat: dynamic import per locale).
