# Capture — Screenshot & Perekam Layar

Browser extension untuk screenshot dan rekam layar. **Gratis penuh, open source, dan semua hasilnya disimpan di perangkat kamu sendiri** — tanpa akun, tanpa cloud, tanpa pelacakan.

> **Versi 0.1.0** · Chrome (Manifest V3) · Edge & Firefox menyusul ([ADR-0005](docs/adr/0005-browser-support-roadmap.md))

## Fitur

**Screenshot**

- **Area terlihat** — apa yang tampil di layar sekarang
- **Seluruh halaman** — menggulir dan menyatukan halaman panjang jadi satu gambar
- **Pilih area** — seret untuk memilih bagian mana pun
- **Pilih elemen** — klik satu elemen di halaman, extension yang menghitung batasnya
- **Editor anotasi** — panah, kotak, elips, garis, coretan bebas, teks, sorotan, potong, dan **blur** untuk menyensor info sensitif
- Simpan sebagai **WebP** (bawaan, jauh lebih hemat ruang) atau **PNG**, atau salin langsung ke clipboard

**Rekam layar**

- Rekam **tab ini**, atau **layar / jendela aplikasi / tab lain**
- **Mikrofon** dan **audio tab/sistem**, bisa dua-duanya sekaligus
- Jeda dan lanjutkan di tengah rekaman
- Output **WebM**, diproses sepenuhnya di browser
- Editor pasca-rekam untuk **memotong** bagian awal/akhir

**Lain-lain**

- Pintasan keyboard untuk semua aksi tangkap
- Bahasa: English & Bahasa Indonesia, bisa diganti dari dalam extension
- Mengikuti tema terang/gelap sistem

## Instalasi

Extension ini **tidak** dipublish ke Chrome Web Store maupun Firefox Add-ons — distribusinya lewat GitHub Releases. Alasannya ada di [ADR-0006](docs/adr/0006-distribution-method.md).

### Chrome / Edge / Brave / Opera

1. Unduh `ext-capture-0.1.0-chrome.zip` dari halaman [Releases](../../releases).
2. Ekstrak ZIP-nya ke folder yang **tidak akan kamu hapus** — Chrome memuat extension dari folder itu terus-menerus, bukan menyalinnya.
3. Buka `chrome://extensions` (atau `edge://extensions`).
4. Nyalakan **Developer mode** di pojok kanan atas.
5. Klik **Load unpacked**, lalu pilih folder hasil ekstrak tadi.

Extension tidak punya pembaruan otomatis (konsekuensi distribusi di luar store). Untuk memperbarui: unduh rilis baru, ekstrak menimpa folder yang sama, lalu klik tombol reload di `chrome://extensions`.

### Firefox

Belum tersedia di v0.1.0. Firefox butuh proses signing lewat AMO walau tidak dilisting publik — rencananya di rilis berikutnya, detailnya di [ADR-0006](docs/adr/0006-distribution-method.md).

## Pintasan keyboard

| Aksi | Pintasan bawaan |
| --- | --- |
| Tangkap area terlihat | `Alt` + `Shift` + `V` |
| Tangkap seluruh halaman | `Alt` + `Shift` + `F` |
| Tangkap area pilihan | `Alt` + `Shift` + `R` |
| Mulai / hentikan rekaman | `Alt` + `Shift` + `S` |

Bisa diubah lewat `chrome://extensions/shortcuts`, atau dari **Pengaturan → Umum** di dalam extension.

## Privasi

Tidak ada satu pun hasil tangkapan yang keluar dari komputer kamu. Extension ini **tidak melakukan permintaan jaringan sama sekali**, tidak punya backend, dan tidak minta akun.

Yang paling menonjol dari sisi izin: **tidak ada host permission sama sekali** di manifest. Extension tidak bisa membaca situs mana pun sampai kamu menekan tombol tangkap — saat itu barulah ia mendapat akses sementara ke satu tab lewat `activeTab`.

Rinciannya ada di [PRIVACY.md](PRIVACY.md), dan versi yang bisa dibaca offline ada di **Pengaturan → Privasi** di dalam extension.

## Build dari source

Butuh Node.js 20+ dan [pnpm](https://pnpm.io/).

```bash
pnpm install
```

```bash
pnpm build
```

Hasil build siap-pakai ada di `.output/chrome-mv3/` — folder itu bisa langsung dipakai lewat **Load unpacked**.

Perintah lain:

```bash
pnpm dev
```

```bash
pnpm compile
```

```bash
pnpm zip
```

`dev` menjalankan mode pengembangan dengan hot reload, `compile` mengecek tipe TypeScript, dan `zip` menghasilkan arsip rilis.

## Struktur proyek

```
src/
├── entrypoints/          <- titik masuk extension
│   ├── background.ts     <- service worker: koordinator semua aksi berizin
│   ├── overlay.ts        <- di-inject ke halaman saat menangkap (bukan content script tetap)
│   ├── offscreen/        <- MediaRecorder + blob URL (lihat ADR-0003)
│   ├── popup/            <- UI utama
│   ├── editor/           <- editor anotasi screenshot
│   ├── studio/           <- editor potong rekaman
│   └── options/          <- pengaturan + halaman privasi
├── lib/                  <- logika inti, bebas React
├── ui/                   <- komponen React bersama
├── locales/              <- sumber terjemahan (satu file per bahasa)
└── public/               <- ikon + _locales hasil generate
```

## Dokumentasi & keputusan teknis

Proyek ini memakai **Source of Truth + ADR**. Sebelum menulis kode signifikan, baca dulu:

- **[docs/SOT.md](docs/SOT.md)** — visi produk & scope, rujukan utama semua keputusan
- **[docs/adr/](docs/adr/)** — catatan keputusan arsitektur, satu file per keputusan

| ADR | Keputusan |
| --- | --- |
| [0001](docs/adr/0001-adopt-sot-and-adr-workflow.md) | Pakai alur kerja SOT + ADR |
| [0002](docs/adr/0002-tech-stack.md) | TypeScript + React + WXT + Tailwind |
| [0003](docs/adr/0003-manifest-v3-implications.md) | Manifest V3 & implikasinya (offscreen document, service worker fana) |
| [0004](docs/adr/0004-local-only-storage.md) | Lokal sepenuhnya, tanpa backend/akun |
| [0005](docs/adr/0005-browser-support-roadmap.md) | Chrome dulu, lalu Edge & Firefox |
| [0006](docs/adr/0006-distribution-method.md) | Distribusi lewat GitHub Releases, bukan store |
| [0007](docs/adr/0007-runtime-i18n.md) | i18n runtime supaya bahasa bisa diganti dari dalam aplikasi |
| [0008](docs/adr/0008-video-trimming.md) | Trim video lewat re-encode real-time |

## Kontribusi

Isu dan pull request terbuka.

**Menambahkan bahasa** cukup satu file: salin `src/locales/en.json` jadi `src/locales/<kode-bahasa>.json`, terjemahkan nilainya, lalu daftarkan kodenya di `LOCALES` pada `src/lib/i18n.ts`. TypeScript akan menolak build kalau ada key yang terlewat, jadi tidak ada label kosong yang lolos ke user.

Kalau perubahannya menyangkut keputusan teknis yang belum tercatat, tambahkan ADR baru mengikuti [template](docs/adr/0000-template.md) — jangan mengubah scope di `SOT.md` diam-diam.

## Lisensi

[MIT](LICENSE)
