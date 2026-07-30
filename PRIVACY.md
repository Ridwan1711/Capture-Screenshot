# Kebijakan Privasi — Capture

**Berlaku sejak:** 2026-07-30 · **Versi extension:** 0.1.0

Singkatnya: **tidak ada satu pun hasil tangkapan yang keluar dari komputer kamu.** Tidak ada akun, tidak ada server, tidak ada analitik.

Dokumen ini juga tersedia di dalam extension (**Pengaturan → Privasi**) dalam Bahasa Indonesia dan English, jadi bisa dibaca tanpa koneksi internet.

## Data yang dikumpulkan

**Tidak ada.** Pengembang extension ini tidak menerima data apa pun dari kamu — tidak ada gambar, video, riwayat penjelajahan, identitas perangkat, maupun statistik penggunaan.

Extension ini tidak memiliki backend. Tidak ada tempat untuk mengirim data ([ADR-0004](docs/adr/0004-local-only-storage.md)).

## Akses jaringan

Extension ini **tidak melakukan permintaan jaringan sama sekali**. Tidak ada pemanggilan API, tidak ada CDN, tidak ada font atau skrip eksternal — semua aset di-bundle di dalam paket extension.

Klaim ini bisa diverifikasi sendiri: buka DevTools → tab Network pada halaman extension, atau baca kode sumbernya.

## Data yang diproses secara lokal

| Data | Disimpan di mana | Berapa lama |
| --- | --- | --- |
| Screenshot & rekaman yang sedang diedit | IndexedDB browser (`capture-drafts`) | Sampai kamu menyimpannya, atau maksimal 24 jam, mana yang lebih dulu |
| Berkas hasil akhir | Folder unduhan kamu | Selamanya — sepenuhnya milik kamu |
| Pengaturan (format, bahasa, dll.) | `chrome.storage.local` | Sampai extension dihapus |
| Status rekaman yang sedang berjalan | `chrome.storage.session` | Hilang saat browser ditutup |

Draft yang belum sempat disimpan dibersihkan otomatis 24 jam setelah dibuat. Menghapus extension menghapus semuanya.

## Peringatan penting soal rekaman layar

**Rekaman layar menangkap apa pun yang tampil di layar** — kata sandi yang sedang diketik, pesan pribadi, email, dokumen yang terbuka, notifikasi yang muncul tiba-tiba.

Extension ini tidak bisa membedakan mana yang sensitif dan mana yang tidak. Sebelum mulai merekam, periksa dulu apa yang terlihat, dan pertimbangkan menutup aplikasi atau tab yang tidak perlu ikut terekam.

Untuk screenshot, gunakan **alat blur** di editor sebelum membagikan gambar ke siapa pun.

Karena semua berkas tersimpan di perangkat kamu, tanggung jawab menjaganya juga ada di kamu — extension ini tidak punya salinan apa pun untuk dihapus atau dipulihkan.

## Izin yang diminta dan alasannya

| Izin | Untuk apa |
| --- | --- |
| `activeTab` | Membaca halaman yang sedang dibuka, **hanya pada saat kamu menekan tombol tangkap**. Bukan akses tetap. |
| `scripting` | Menyuntikkan overlay pemilih area ke halaman, sesaat, saat menangkap |
| `tabCapture` | Merekam tab yang sedang aktif |
| `desktopCapture` | Merekam layar atau jendela aplikasi setelah kamu memilihnya di dialog bawaan browser |
| `offscreen` | Menjalankan perekam di halaman tersembunyi — service worker Manifest V3 tidak bisa merekam sendiri ([ADR-0003](docs/adr/0003-manifest-v3-implications.md)) |
| `downloads` | Menulis berkas jadi ke folder unduhan kamu |
| `storage` | Mengingat pengaturan, dan menjaga rekaman tetap utuh kalau browser me-restart extension |
| `clipboardWrite` | Menyalin screenshot sebagai gambar |

**Yang sengaja tidak diminta:** extension ini **tidak punya host permission** (`<all_urls>` dan sejenisnya) di manifest-nya. Itu sebabnya browser tidak menampilkan peringatan "dapat membaca dan mengubah semua data Anda di situs web yang Anda kunjungi". Extension baru bisa menyentuh sebuah halaman setelah kamu secara sadar menekan tombol tangkap, dan aksesnya berakhir setelah itu.

## Layanan pihak ketiga

Tidak ada. Extension tidak memuat SDK, analitik, pelacak error, iklan, maupun kode pihak ketiga saat berjalan.

## Anak-anak

Extension ini tidak mengumpulkan data dari siapa pun, termasuk anak-anak.

## Perubahan kebijakan

Kalau kebijakan ini berubah, perubahannya akan tercatat di riwayat commit repositori ini dan disebutkan di catatan rilis. Karena tidak ada data yang dikumpulkan, tidak ada perubahan yang bisa berlaku surut terhadap data lama.

## Kontak

Ada pertanyaan atau menemukan sesuatu yang tidak sesuai dengan dokumen ini? Buka issue di repositori GitHub proyek ini.
