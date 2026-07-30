# Dokumentasi Proyek

Folder ini adalah pusat dokumentasi & **single source of truth (SOT)** untuk proyek ini. Semua AI assistant (Claude, atau tools lain kedepannya) dan kontributor human wajib baca folder ini sebelum mengusulkan arsitektur atau menulis kode signifikan.

## Struktur

```
docs/
├── README.md                 <- file ini, penjelasan alur kerja
├── SOT.md                    <- dokumen inti: visi produk + keputusan teknis (mulai sbg kuesioner DRAFT)
└── adr/
    ├── 0000-template.md      <- template buat ADR baru
    └── 0001-...              <- ADR individual, satu file per keputusan
```

## Daftar ADR

| # | Keputusan | Status |
|---|---|---|
| [0001](adr/0001-adopt-sot-and-adr-workflow.md) | Pakai alur kerja SOT + ADR | Accepted |
| [0002](adr/0002-tech-stack.md) | TypeScript + React + WXT + Tailwind/shadcn | Accepted |
| [0003](adr/0003-manifest-v3-implications.md) | Manifest V3 & implikasi arsitekturnya | Accepted |
| [0004](adr/0004-local-only-storage.md) | Penyimpanan lokal, tanpa backend/akun | Accepted |
| [0005](adr/0005-browser-support-roadmap.md) | Roadmap browser: Chrome → Edge → Firefox | Accepted (bagian distribusi digantikan 0006) |
| [0006](adr/0006-distribution-method.md) | Distribusi lewat GitHub Releases, bukan store | Accepted |
| [0007](adr/0007-runtime-i18n.md) | i18n runtime untuk string UI, `chrome.i18n` untuk manifest | Accepted |
| [0008](adr/0008-video-trimming.md) | Trim video lewat re-encode real-time | Accepted |

## Alur kerja

1. **[`SOT.md`](SOT.md)** — Dokumen hidup (living document). Saat ini berstatus `DRAFT` karena masih berupa daftar pertanyaan yang perlu dijawab product owner. Begitu bagian wajib (🔴) terisi, status naik jadi `ACTIVE (SOURCE OF TRUTH)` dan dokumen ini jadi rujukan utama untuk scope produk & arah teknis.
2. **[`adr/`](adr/)** — Architecture Decision Record. Setiap keputusan teknis penting berikutnya (pilih framework, struktur permission, dll.) dicatat sebagai file baru di sini mengikuti `adr/0000-template.md`, supaya ada jejak: keputusan apa, kenapa, dan alternatif apa yang ditolak.

## Aturan untuk AI Assistant

- Baca `SOT.md` dulu sebelum mengusulkan arsitektur, memilih stack, atau menulis kode.
- Kalau `SOT.md` masih `DRAFT` (ada pertanyaan 🔴 yang belum dijawab) — jangan mulai implementasi. Tanya balik ke user atau minta dilengkapi dulu.
- Kalau perlu membuat keputusan teknis yang tidak tercakup di SOT, buat ADR baru di `adr/` — jangan diam-diam menambah scope di SOT tanpa sepengetahuan user.
- Dokumen lain (roadmap, changelog, dst.) bisa ditambah belakangan mengikuti pola yang sama kalau dibutuhkan.
