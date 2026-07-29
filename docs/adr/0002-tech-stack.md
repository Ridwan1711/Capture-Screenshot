# ADR-0002: Tech Stack — TypeScript + React + WXT + Tailwind/shadcn

**Status:** Accepted
**Tanggal:** 2026-07-30

## Konteks

SOT §8 (Q8.1–Q8.3) dan §9.1 minta rekomendasi karena belum ada preferensi kuat dari product owner. Constraint yang sudah fix jadi dasar pertimbangan: proyek open-source ([SOT §1.4](../SOT.md), [§7.1](../SOT.md)) yang terbuka buat kontribusi dev lain ([§10.2](../SOT.md)), roadmap browser Chrome dulu baru Edge & Firefox ([§2.1–2.2](../SOT.md), lihat [ADR-0005](0005-browser-support-roadmap.md)), solo dev tanpa desainer ([§10.2](../SOT.md), [§10.3](../SOT.md)), dan tanpa deadline ([§10.1](../SOT.md)) sehingga ada ruang buat pilih tooling yang tepat jangka panjang, bukan yang tercepat jangka pendek.

## Keputusan

- **Bahasa: TypeScript.** Type safety penting buat message-passing antara background/content-script/popup yang rawan bug runtime kalau plain JS, dan bikin kontribusi dari dev luar lebih aman karena tipe jadi dokumentasi hidup.
- **UI framework: React.** Ekosistem & jumlah kontributor potensial paling besar (relevan karena proyek open-source), library canvas/annotation buat editor screenshot & video trim ([§3.2](../SOT.md), [§4.6](../SOT.md)) paling matang di React (mis. react-konva, fabric.js wrapper).
- **Build tooling: WXT.** Paling pas buat roadmap "Chrome dulu, port ke Edge & Firefox belakangan" karena satu source code di-build ke manifest per-browser secara native, plus DX modern berbasis Vite (auto-import, HMR).
- **Styling/Design system: Tailwind CSS + shadcn/ui.** Solo dev tanpa desainer — pakai komponen open-source yang accessible & rapi by default ketimbang desain custom dari nol, biar effort fokus ke fitur inti (screenshot/recording).

## Alternatif yang Dipertimbangkan

- **Plain JavaScript** — ditolak: proyek open-source dengan banyak state async (recording, message passing antar context) lebih rawan bug tanpa type-checking.
- **Svelte** — dipertimbangkan serius karena bundle size lebih kecil (relevan buat content script yang di-inject ke tiap halaman), tapi kalah di jumlah kontributor potensial & ekosistem library annotation/canvas dibanding React. Bisa direvisit kalau performa content-script jadi masalah nyata.
- **Plasmo** — populer & React-first, tapi dukungan cross-browser-nya nggak se-eksplisit WXT, dan ada laporan komunitas soal kecepatan update yang naik-turun.
- **CRXJS** — ringan & bagus buat Chrome-only, tapi lebih Chrome-sentris; kurang pas buat roadmap multi-browser.
- **Desain custom dari nol / desainer khusus** — ditolak untuk sekarang: nggak ada budget/desainer, Tailwind+shadcn cukup buat MVP yang rapi.

## Konsekuensi

- (+) Satu codebase, build target Chrome/Edge/Firefox tanpa fork terpisah.
- (+) Kontributor luar lebih gampang onboarding (stack populer, well-documented).
- (-) Ada learning curve awal kalau product owner belum familiar TypeScript/React — sepadan karena proyek open-source jangka panjang.
- (-) Bundle size React lebih besar dari vanilla/Svelte — perlu disiplin code-splitting terutama buat content script yang di-inject ke tiap tab.
