# ADR-0006: Metode Distribusi — GitHub Releases, Tanpa Listing di Store

**Status:** Accepted
**Tanggal:** 2026-07-30

## Konteks

[SOT §7.2](../SOT.md) memutuskan proyek ini TIDAK akan dipublish/listed di Chrome Web Store, Edge Add-ons, maupun Firefox Add-ons (AMO) publik. Distribusi dilakukan lewat GitHub — user download package extension dari GitHub Releases lalu install manual. Ini menggantikan asumsi soal publishing yang sebelumnya tertulis di [ADR-0005](0005-browser-support-roadmap.md) (lihat catatan update di file tersebut); urutan prioritas browser (Chrome → Edge → Firefox) dari ADR-0005 tetap berlaku.

Constraint teknis kunci yang membedakan tiap browser: Chrome & Edge (Chromium-based) mendukung instalasi extension unpacked lewat Developer Mode tanpa app pihak manapun. Firefox TIDAK punya jalur setara — Mozilla mewajibkan semua extension di-sign sebelum bisa jalan di Firefox rilis reguler (release/beta), termasuk yang self-distributed. Product owner mengonfirmasi approach "submit unlisted ke AMO" (bukan drop Firefox, bukan Dev/Nightly-only) buat menjembatani ini.

## Keputusan

### Chrome, Edge & Chromium lain (Brave, Opera)
- Package extension jadi **file `.zip`** (bukan `.crx` — Chrome sudah lama memblokir instalasi `.crx` langsung dari luar Web Store demi keamanan) berisi folder extension siap pakai, di-attach ke tiap GitHub Release.
- Instruksi instalasi di README: extract ZIP → buka `chrome://extensions` (atau `edge://extensions`, dst.) → aktifkan **Developer mode** → **Load unpacked** → pilih folder hasil extract.

### Firefox
- Tiap rilis di-submit ke AMO lewat jalur **"unlisted"** — Mozilla tetap sign file-nya secara otomatis, tapi extension TIDAK muncul di pencarian/listing publik addons.mozilla.org.
- File `.xpi` hasil sign dari AMO ikut di-attach ke GitHub Release yang sama, sejajar dengan ZIP Chrome/Edge.
- Instalasi: download `.xpi` dari GitHub Release → buka `about:addons` di Firefox → "Install Add-on From File".
- Konsekuensi praktis: tetap butuh 1 akun developer AMO (gratis) buat submit — tapi ini murni proses signing/teknis, bukan listing publik di store.

### Format arsip
- **ZIP, bukan RAR.** ZIP didukung native di Windows/macOS/Linux tanpa software tambahan; RAR butuh 3rd-party unarchiver di macOS/Linux (dan versi Windows lama). Satu format yang sama di semua rilis juga lebih simpel buat dokumentasi & CI packaging.

### Update mechanism
- Tidak ada auto-update (Web Store maupun AMO listed punya ini built-in; self-hosted/unlisted distribution tidak). Extension menampilkan versi lokal vs versi rilis terbaru di GitHub (lewat GitHub Releases API, read-only, tanpa tracking) sebagai notifikasi ringan "update tersedia" di dalam popup — user tetap update manual dengan download ulang.

## Alternatif yang Dipertimbangkan

- **Publish listed ke Chrome Web Store / Edge Add-ons / Firefox AMO** — ditolak eksplisit oleh product owner (§7.2), kemungkinan buat menghindari proses review store, kebijakan yang lebih ketat, dan/atau delay rilis dari review manual.
- **Drop Firefox dari roadmap sepenuhnya** — cara paling "murni GitHub-only", tapi ditolak: Firefox tetap prioritas #3 di [§2.1](../SOT.md), dan submit-unlisted masih menjaga semangat "gak nongol di store" tanpa mengorbankan browser yang sudah dijanjikan.
- **Firefox Developer Edition/Nightly only (unsigned)** — ditolak karena audience jadi terlalu sempit untuk target "general user" ([§1.1](../SOT.md)).
- **Self-hosted `update_url` (mekanisme self-update native Chrome)** — dipertimbangkan tapi ditolak: Chrome sekarang membatasi extension self-update di luar Web Store untuk non-enterprise (butuh policy khusus), jadi tidak reliable untuk distribusi konsumer biasa.

## Konsekuensi

- (+) Tidak ada proses review/policy store yang bisa menunda atau menolak rilis.
- (+) Kontrol penuh atas kapan & bagaimana rilis keluar.
- (-) Instalasi lebih ribet buat end user dibanding one-click store install (perlu Developer Mode di Chrome/Edge, extract & load manual) — README harus punya instruksi jelas, idealnya dilengkapi screenshot/GIF.
- (-) Tidak ada auto-update built-in — user bisa ketinggalan versi lama/rawan bug kalau tidak proaktif cek update sendiri (dimitigasi dengan notifikasi ringan in-extension).
- (-) Firefox tetap butuh satu kali proses submission ke AMO tiap rilis (walau unlisted) — ada dependency kecil ke Mozilla yang tidak bisa dihindari sepenuhnya.
- (-) Sebagian user makin skeptis install extension "dari GitHub" dibanding dari store resmi (soal trust) — repo publik open-source ([§1.4](../SOT.md)) dengan source code yang bisa diaudit publik membantu mitigasi ini.
