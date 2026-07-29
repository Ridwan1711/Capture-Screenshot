# ADR-0001: Adopsi Alur Kerja SOT + ADR untuk Dokumentasi Proyek

**Status:** Accepted
**Tanggal:** 2026-07-30

## Konteks

Proyek ini akan dikembangkan dengan bantuan berbagai AI assistant lintas sesi/waktu. Tanpa dokumentasi terpusat, tiap sesi AI harus menebak ulang konteks produk & teknis, yang berisiko menghasilkan keputusan yang tidak konsisten antar sesi.

## Keputusan

Menggunakan struktur `docs/` dengan dua komponen utama:

1. `docs/SOT.md` — dokumen hidup berisi visi produk, scope, dan keputusan teknis inti. Dimulai sebagai kuesioner berstatus `DRAFT`, naik status ke `ACTIVE` setelah bagian wajib diisi oleh product owner.
2. `docs/adr/` — catatan keputusan arsitektur individual untuk keputusan teknis spesifik berikutnya, mengikuti format Architecture Decision Record standar (`adr/0000-template.md`).

Semua AI assistant yang mengerjakan proyek ini wajib membaca `docs/SOT.md` sebelum mengusulkan perubahan arsitektur atau menulis kode signifikan.

## Alternatif yang Dipertimbangkan

- **Tanpa dokumentasi terpusat**, mengandalkan riwayat percakapan tiap sesi — ditolak karena tidak scalable dan rawan inkonsistensi antar sesi/AI tool.
- **Satu file monolitik tanpa struktur ADR** — ditolak karena akan sulit melacak kapan dan kenapa suatu keputusan teknis diambil seiring proyek berkembang.

## Konsekuensi

- (+) AI assistant atau kontributor baru bisa onboarding cepat dengan baca `docs/`.
- (+) Keputusan teknis punya jejak audit (siapa/kapan/kenapa/alternatif apa yang ditolak).
- (-) Perlu didisiplinkan untuk selalu update `docs/` saat ada keputusan baru — kalau tidak, dokumen jadi stale dan kehilangan gunanya sebagai SOT.
