# SOT — Browser Extension: Screenshot & Screen Recorder

> **Status dokumen:** ✅ `ACTIVE (SOURCE OF TRUTH)` — 2026-07-30.
> Semua pertanyaan 🔴 sudah terjawab. Pertanyaan 🟡 yang dibiarkan kosong diisi dengan default/rekomendasi (ditandai *(default — ...)* di bawah), didetailkan di `adr/0002` s/d `adr/0005`. Dokumen ini adalah rujukan utama untuk semua keputusan produk & teknis di proyek ini — AI assistant/kontributor baru WAJIB baca ini duluan sebelum menulis kode.

## Yang sudah diketahui (dari brief awal)

- **Bentuk produk:** Browser extension — minimal Chrome, kemungkinan cross-browser (lihat §2).
- **Fitur inti pertama:** (1) Web screenshot, (2) Screen recorder.
- Semua hal lain di bawah masih terbuka dan perlu diputuskan.

## Cara mengisi dokumen ini

- Jawab langsung di baris `> Jawaban:` di bawah tiap pertanyaan.
- 🔴 = sebaiknya dijawab dulu sebelum mulai coding (menentukan arsitektur dasar/scope MVP).
- 🟡 = boleh dilewati atau diisi `TBD` — kalau kosong, nanti diusulkan default/rekomendasi terpisah (lewat ADR) pas mulai implementasi.
- Nggak tahu jawabannya? Tulis aja `terserah, kasih rekomendasi` — nanti diusulkan opsi + trade-off-nya.

---

## 1. Visi & Ruang Lingkup

**Q1.1** 🔴 Target user utama siapa? (developer/QA, tim support, content creator, general user, internal tool buat tim sendiri, dll.)
> Jawaban: general user

**Q1.2** 🟡 Ada kompetitor/referensi acuan? (mis. Loom, Nimbus Screenshot, Awesome Screenshot, GoFullPage, Screencastify, Fireshot, ShareX)
> Jawaban: Awesome Screenshot

**Q1.3** 🔴 Apa pembeda utama dibanding tool yang udah ada? Kenapa orang bakal pakai ini, bukan yang lain?
> Jawaban: Full Gratis dan Penyimpanan disimpan ke Lokal pengguna bukan Cloud gue

**Q1.4** 🔴 Ini proyek personal/portfolio, open-source, atau produk komersial (mau dimonetisasi)?
> Jawaban: Open-source dan tentunya portofolio gue juga di github sekaligus

---

## 2. Dukungan Browser

**Q2.1** 🔴 Urutkan prioritas browser yang mau didukung:
- [1] Chrome
- [2] Edge
- [3] Firefox
- [] Brave
- [] Opera
- [] Safari
> Jawaban: Chrome, Edge dan Firefox

**Q2.2** 🔴 MVP: Chrome-only dulu baru di-port ke browser lain, atau harus jalan multi-browser sejak hari pertama?
> Jawaban: Chrome-only dulu

**Q2.3** 🟡 Safari butuh proses berbeda (convert lewat Xcode + Apple Developer Program, $99/tahun). Masuk scope, atau nanti aja?
> Jawaban: gak perlu

---

## 3. Fitur Screenshot

**Q3.1** 🔴 Mode capture apa aja yang dibutuhkan?
- [ ] Visible area (yang kelihatan di layar)
- [ ] Full page (scroll capture — seluruh halaman meski panjang)
- [ ] Area/selection manual (drag buat pilih area)
- [ ] Elemen spesifik (klik satu elemen buat di-capture)
> Jawaban: semua itu

**Q3.2** 🟡 Perlu tools anotasi built-in? (panah, teks, blur/redact info sensitif, highlight, crop, kotak/garis)
> Jawaban: ya perlu

**Q3.3** 🟡 Format output: PNG / JPG / WebP / PDF?
> Jawaban: WebP supaya penyimpanan pengguna aman (default) tapi bisa juga export PNG
> *Catatan implementasi: browser Clipboard API paling reliable pakai `image/png` — jadi copy-to-clipboard (§3.4) tetap pakai PNG di belakang layar walau file yang di-save ke disk default-nya WebP.*

**Q3.4** 🔴 Hasil capture ujungnya ke mana: copy ke clipboard, save ke disk lokal, upload ke cloud (share link), atau kombinasi?
> Jawaban: bisa copy clipboard sebagai gambar dan Disk Lokal Pengguna

**Q3.5** 🟡 Perlu capture multi-tab/batch sekaligus?
> Jawaban: *(default — tidak di MVP, bisa ditambah nanti kalau dibutuhkan)*

---

## 4. Fitur Screen Recording

**Q4.1** 🔴 Cakupan rekam: tab browser aja, seluruh layar desktop, window aplikasi lain juga, atau semua opsi?
> Jawaban: semua opsi
> *Catatan implementasi: tab-capture pakai `chrome.tabCapture` (simpel). Desktop/window capture (`getDisplayMedia`) butuh offscreen document karena keterbatasan service worker MV3 — detail di [ADR-0003](adr/0003-manifest-v3-implications.md).*

**Q4.2** 🔴 Audio: rekam mic, rekam audio tab/sistem, dua-duanya, atau tanpa audio dulu di MVP?
> Jawaban: keduanya

**Q4.3** 🟡 Perlu webcam overlay (bubble kamera di pojok layar, kayak Loom)?
> Jawaban: *(default — tidak di MVP v1, masuk nice-to-have buat versi berikutnya karena nambah kompleksitas compositing video di luar core scope)*

**Q4.4** 🟡 Ada batasan durasi rekaman di MVP (mis. maks 5/15/30 menit)?
> Jawaban: *(default — tidak ada hard limit, tapi UI kasih warning di sekitar 30 menit karena rekaman ditahan di memory browser dulu sebelum di-save, konsekuensi dari local-only processing)*

**Q4.5** 🔴 Format output rekaman: WebM / MP4? Diproses di browser (client-side) atau upload mentah ke server buat di-encode?
> Jawaban: WebM diproses di browser aja

**Q4.6** 🟡 Perlu editor sederhana pasca-rekam (trim awal-akhir dll.), atau save apa adanya dulu di MVP?
> Jawaban: perlu editor sederhana

---

## 5. Penyimpanan, Cloud & Privasi

**Q5.1** 🔴 Semua data 100% lokal di device user, atau butuh backend buat simpan file & generate shareable link (kayak Loom)?
> Jawaban: 100% Lokal di user

**Q5.2** 🟡 Kalau butuh backend: ada preferensi stack/hosting? (Ada akses Hostinger yang kedetect tersambung ke sesi ini — apakah rencana hosting di situ?)
> Jawaban: *(N/A — tidak ada backend di scope, lihat [ADR-0004](adr/0004-local-only-storage.md))*

**Q5.3** 🔴 Rekaman layar berpotensi capture data sensitif (password, info pribadi, dll.) — perlu privacy policy & disclosure khusus supaya lolos review Chrome Web Store / Firefox AMO. OK masuk scope?
> Jawaban: Masuk dan memang sangat perlu

**Q5.4** 🟡 Perlu akun/login user, atau tanpa akun dulu (anonymous/lokal semua)?
> Jawaban: lokal semua

---

## 6. Share & Kolaborasi

**Q6.1** 🟡 Perlu generate shareable link (hosted page kayak Loom), atau cukup export file manual?
> Jawaban: *(default — tidak ada di MVP, konsisten sama keputusan local-only di §5.1/§5.4. Share dilakukan manual lewat file yang di-export. Detail: [ADR-0004](adr/0004-local-only-storage.md))*

**Q6.2** 🟡 Ada rencana fitur tim/workspace (multi-user dalam satu organisasi)?
> Jawaban: *(default — tidak di scope, konsisten sama model tanpa akun di §5.4)*

---

## 7. Monetisasi & Distribusi

**Q7.1** 🔴 Model bisnis: gratis penuh, open-source, freemium, atau berbayar?
> Jawaban: gratis penuh dan open source

**Q7.2** 🟡 Rencana publish ke Chrome Web Store / Firefox Add-ons / Edge Add-ons? Sudah punya developer account di masing-masing?
> Jawaban: di Share digithub aja bro jangan di Chrome Web Store / Firefox Add-ons
> *Catatan implementasi: Chrome & Edge bisa 100% GitHub-only (ZIP, install via Developer Mode → Load unpacked, zero akun pihak manapun). Firefox tetap butuh 1x proses signing lewat AMO submission mode "unlisted" (nggak dipublish/nggak nongol di pencarian publik) — cuma numpang proses sign, file `.xpi` hasilnya tetap didistribusikan lewat GitHub. Detail lengkap: [ADR-0006](adr/0006-distribution-method.md).*

---

## 8. Arsitektur Teknis

*(Boleh jawab "terserah, kasih rekomendasi" untuk semua bagian ini kalau belum ada preferensi.)*

**Q8.1** 🟡 Bahasa: plain JavaScript atau TypeScript?
> Jawaban: *(rekomendasi — TypeScript. Detail & alasan: [ADR-0002](adr/0002-tech-stack.md))*

**Q8.2** 🟡 Framework UI buat popup/options page: vanilla JS, React, Vue, Svelte, lainnya?
> Jawaban: *(rekomendasi — React. Detail & alasan: [ADR-0002](adr/0002-tech-stack.md))*

**Q8.3** 🟡 Tooling build cross-browser: manual (Webpack/Vite custom config) atau framework extension khusus (WXT, Plasmo, CRXJS)?
> Jawaban: *(rekomendasi — WXT. Detail & alasan: [ADR-0002](adr/0002-tech-stack.md))*

**Q8.4** 🔴 Chrome Web Store sekarang mewajibkan Manifest V3 (service worker, bukan background page persisten, yang punya keterbatasan tersendiri buat recording). Ini jadi constraint dasar — lanjut aja atau ada concern?
> Jawaban: lanjut sebagaimana diwajibkannya
> *Catatan: walau proyek ini nggak lewat Chrome Web Store ([§7.2](#7-monetisasi--distribusi)), MV3 tetap wajib — Chrome browser sendiri (bukan cuma policy store) udah nonaktifin extension MV2 secara bertahap sejak 2024, apapun sumber instalasinya. Detail: [ADR-0003](adr/0003-manifest-v3-implications.md).*

---

## 9. Desain/UX

**Q9.1** 🟡 Ada mockup/referensi visual (Figma dll.), atau minta dibantu desain dari nol?
> Jawaban: rekomendasikan yang paling bagus
> *Rekomendasi: Tailwind CSS + shadcn/ui (komponen open-source yang udah accessible & rapi by default) — pragmatis buat solo dev tanpa desainer. Detail & alasan: [ADR-0002](adr/0002-tech-stack.md).*

**Q9.2** 🟡 Perlu keyboard shortcut buat trigger capture/record cepat?
> Jawaban: boleh

---

## 10. Constraint Lain

**Q10.1** 🟡 Ada target/deadline rilis?
> Jawaban: gak ada hanya memanfaatkan waktu aja

**Q10.2** 🟡 Kerja solo atau ada kontributor lain (desainer, dev lain)?
> Jawaban: solo dan bisa dikontribusi dev lain

**Q10.3** 🟡 Ada budget buat layanan berbayar (cloud storage, hosting, Apple Developer account, dll.)?
> Jawaban: 0

**Q10.4** 🟡 Perlu dukungan multi-bahasa (i18n) di UI extension — minimal Bahasa Indonesia + English?
> Jawaban: *(rekomendasi — siapkan struktur i18n dari awal pakai `chrome.i18n` + `messages.json`, default English + Bahasa Indonesia, biar gampang nambah bahasa lain dari kontribusi open-source nanti)*

---

## Log Perubahan Status

| Tanggal | Status | Catatan |
|---|---|---|
| 2026-07-30 | 🟡 DRAFT | Dokumen dibuat, menunggu jawaban |
| 2026-07-30 | ✅ ACTIVE | Semua pertanyaan 🔴 terjawab; 🟡 yang kosong diisi default/rekomendasi (lihat ADR-0002 s/d 0005) |
| 2026-07-30 | ✅ ACTIVE | §7.2 diubah: distribusi lewat GitHub Releases, bukan Chrome Web Store/Firefox Add-ons/Edge Add-ons. Firefox tetap lewat AMO submission "unlisted" (signing-only). Detail: [ADR-0006](adr/0006-distribution-method.md) |
