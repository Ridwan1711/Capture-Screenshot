# ADR-0008: Trim Video lewat Re-encode Real-Time

**Status:** Accepted
**Tanggal:** 2026-07-30

## Konteks

[SOT §4.6](../SOT.md) meminta "editor sederhana pasca-rekam (trim awal-akhir dll.)". Dua keputusan lain mengunci ruang solusinya:

- [SOT §4.5](../SOT.md): output WebM, **diproses di browser saja** — tidak ada upload ke server buat di-encode.
- [ADR-0004](0004-local-only-storage.md): tidak ada backend sama sekali.

Jadi memotong video harus terjadi sepenuhnya di dalam browser user. Masalahnya, browser tidak menyediakan API "potong file media" — dan `MediaRecorder` menghasilkan WebM tanpa informasi durasi/indeks seek di header, yang bikin file hasil rekaman bahkan tidak langsung bisa di-seek.

## Keputusan

**Dua jalur simpan, dan bedanya dinyatakan terus terang ke user.**

1. **Simpan rekaman utuh** — blob hasil rekaman ditulis apa adanya ke disk. Instan dan lossless. Ini yang dipakai kalau user cuma mau menyimpan.
2. **Simpan hasil potongan** — rentang yang dipilih diputar di `<video>`, output elemennya ditangkap lewat `captureStream()`, lalu direkam ulang dengan `MediaRecorder`. Karena berjalan mengikuti pemutaran, **prosesnya makan waktu sepanjang klipnya** — klip 2 menit butuh sekitar 2 menit.

Konsekuensi durasi ini ditulis eksplisit di UI editor sebelum user menekan tombol (bukan cuma di dokumen ini), lengkap dengan progress bar dan tombol batal.

Dua detail teknis yang menyertai keputusan ini:

- **Durasi:** file dari `MediaRecorder` melaporkan `duration = Infinity`. Editor memaksa browser memindai file (seek ke posisi sangat jauh, lalu balik ke 0) untuk mendapat durasi asli. Angka wall-clock dari perekam disimpan di draft sebagai cadangan.
- **File yang tidak bisa di-seek:** kalau setelah pemindaian browser tetap tidak bisa menentukan durasi (mis. rekaman terpotong karena crash), file itu **tidak mungkin** di-trim. UI mendeteksi kondisi ini, menonaktifkan kontrol trim, dan menjelaskan bahwa rekaman masih bisa disimpan utuh — bukan membiarkan user menekan tombol yang pasti gagal.

## Alternatif yang Dipertimbangkan

- **ffmpeg.wasm** — bisa memotong tanpa re-encode dan jauh lebih cepat dari real-time. Ditolak untuk v0.1.0: menambah ~25–30 MB aset ke sebuah extension yang total build-nya sekarang di bawah 400 KB, dan pemuatan WASM-nya bergesekan dengan Content Security Policy Manifest V3 ([ADR-0003](0003-manifest-v3-implications.md)).
- **WebCodecs (`VideoDecoder`/`VideoEncoder`) + muxer WebM** — jalur tercepat yang benar-benar native dan kandidat terkuat untuk versi berikutnya. Ditolak sekarang karena tetap butuh **demuxer WebM/EBML** yang ditulis sendiri buat memberi makan decoder-nya; itu komponen besar dan rawan bug yang tidak sepadan buat rilis pertama.
- **Memotong di batas chunk `MediaRecorder`** — merekam dengan `timeslice` lalu membuang chunk di ujung. Nyaris gratis, tapi presisinya hanya sebesar chunk, cuma bisa memotong bagian akhir, dan bergantung pada asumsi rapuh soal cluster mana yang berdiri sendiri. Ditolak: hasilnya tidak bisa diprediksi user.
- **Menghapus fitur trim dari MVP** — bertentangan langsung dengan §4.6 yang dijawab "perlu editor sederhana".

## Konsekuensi

- (+) Fitur trim benar-benar ada di v0.1.0, tanpa dependensi berat dan tanpa melanggar batasan client-side ([§4.5](../SOT.md)) maupun tanpa-backend ([ADR-0004](0004-local-only-storage.md)).
- (+) Menyimpan rekaman utuh tetap instan dan lossless, jadi jalur yang paling sering dipakai tidak ikut kena biaya re-encode.
- (-) Memotong klip panjang lambat. Diminimalkan dengan menyatakannya di muka, progress bar, dan tombol batal — bukan dengan progress bar yang diam-diam menggantung.
- (-) Hasil potongan di-encode ulang, jadi ada penurunan kualitas dibanding aslinya (bitrate encoder dipilih untuk menekan ini, bukan menghilangkannya).
- (-) Selama ekspor berjalan, tab editor harus tetap terbuka dan sebaiknya tidak dibiarkan di background — browser bisa mem-throttle pemutaran di tab yang tidak aktif.
- Kalau nanti trim jadi keluhan nyata dari user, langkah berikutnya adalah WebCodecs + demuxer WebM, dan itu perlu ADR baru yang mengevaluasi ulang trade-off ukuran vs kecepatan.
