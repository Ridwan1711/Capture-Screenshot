# ADR-0005: Roadmap Dukungan Browser

**Status:** Accepted — bagian "cara publish" di bawah sudah digantikan oleh [ADR-0006](0006-distribution-method.md)
**Tanggal:** 2026-07-30

> **Update 2026-07-30:** SOT §7.2 diubah — proyek ini TIDAK akan dipublish/listed ke Chrome Web Store, Edge Add-ons, atau Firefox Add-ons publik. Urutan prioritas browser di bawah (Chrome → Edge → Firefox, Safari out) **masih berlaku**; yang berubah cuma mekanisme distribusinya, didetailkan di [ADR-0006](0006-distribution-method.md).

## Konteks

[SOT §2](../SOT.md) menetapkan prioritas Chrome > Edge > Firefox, dengan Chrome-only untuk MVP (§2.2), dan Safari eksplisit di luar scope (§2.3).

## Keputusan

- **MVP: Chrome-only** — build dan rilis penuh buat Chrome dulu sebelum port ke browser lain. ~~publish ke Chrome Web Store~~ → lihat [ADR-0006](0006-distribution-method.md) untuk mekanisme distribusi yang berlaku.
- **Setelah MVP stabil:** port ke **Edge** (effort minim karena Chromium-based — extension Chrome MV3 pada dasarnya jalan langsung), lalu **Firefox** (effort lebih besar — beberapa API MV3 berbeda, terutama seputar `chrome.offscreen`/`tabCapture` yang perlu dicek availability-nya di Firefox, plus Firefox butuh proses signing Mozilla yang beda total dari Chrome/Edge — lihat [ADR-0006](0006-distribution-method.md)).
- **Safari eksplisit di luar scope** (§2.3) — tidak perlu Xcode/Apple Developer Program.
- **Brave & Opera** tidak masuk prioritas eksplisit tapi otomatis dapat dukungan begitu versi Chrome jadi (keduanya Chromium-based, menerima extension dari Chrome Web Store langsung/hampir langsung) — jadi tidak perlu kerjaan tambahan.

## Alternatif yang Dipertimbangkan

- **Multi-browser sejak hari pertama** — ditolak eksplisit oleh product owner (§2.2): fokus Chrome dulu supaya tidak kena beban maintain 3 target sekaligus sebelum fitur inti (screenshot + recording) matang.

## Konsekuensi

- (+) Fokus lebih tajam di MVP, tidak kena overhead testing 3 browser sekaligus dari awal.
- (+) WXT ([ADR-0002](0002-tech-stack.md)) sudah menyiapkan arsitektur untuk multi-target build, jadi port ke Edge/Firefox nanti tidak perlu rewrite besar.
- (-) Fitur yang kebetulan pakai API Chrome-spesifik berisiko perlu di-refactor saat port ke Firefox — perlu awareness dari awal supaya tidak terlalu Chrome-spesifik tanpa alasan kuat.
