# ADR-0004: Model Penyimpanan Lokal — Tanpa Backend/Akun

**Status:** Accepted
**Tanggal:** 2026-07-30

## Konteks

[SOT §5.1](../SOT.md) dan [§5.4](../SOT.md) menetapkan semua data disimpan 100% lokal di device user, tanpa akun/login. Ini juga jadi salah satu pembeda utama produk di [§1.3](../SOT.md) ("penyimpanan disimpan ke lokal pengguna bukan cloud gue"). Beberapa pertanyaan turunan (§5.2 backend stack, §6.1 shareable link, §6.2 team/workspace) dibiarkan kosong di kuesioner — didefault di sini karena implikasi langsung dari §5.1/§5.4.

## Keputusan

- **Tidak ada backend server sama sekali** di MVP maupun roadmap dekat (menjawab §5.2: N/A).
- **Tidak ada shareable link ala Loom** (menjawab §6.1) — karena itu butuh server buat hosting file. Sharing dilakukan manual: user export/save file (gambar atau video) lalu share sendiri lewat channel apa pun di luar extension.
- **Tidak ada fitur tim/workspace** (menjawab §6.2) — konsisten dengan model tanpa akun.
- **Storage teknis:** hasil capture/recording final disimpan lewat browser download API ke disk user (bukan disimpan permanen di `chrome.storage`, yang quota-nya kecil). `chrome.storage.local` / IndexedDB dipakai secukupnya buat preferensi/setting extension dan state sementara (mis. draft rekaman sebelum di-save), bukan buat nyimpen file media secara permanen.

## Alternatif yang Dipertimbangkan

- **Backend opsional buat share link** (kayak Loom) — ditolak untuk MVP: bertentangan langsung dengan positioning "privacy-first, local-only" yang jadi pembeda utama produk (§1.3), dan nambah biaya hosting + kompleksitas signifikan yang di luar scope "gratis penuh" (§7.1).
- **Akun opsional (bukan wajib)** — dipertimbangkan buat masa depan (v2+) kalau ternyata user butuh sync antar device, tapi bukan bagian MVP.

## Konsekuensi

- (+) Selaras 100% dengan value proposition privacy-first & gratis penuh.
- (+) Nol biaya infrastruktur/hosting buat product owner.
- (-) Nggak ada fitur share-link/collab yang jadi daya tarik utama tool sejenis (Loom) — trade-off yang disadari dan disengaja demi privacy positioning.
- (-) Kalau nanti user butuh sync/share-link, ini perlu ADR baru yang secara eksplisit mempertimbangkan ulang trade-off privacy-nya (bukan default lagi).
