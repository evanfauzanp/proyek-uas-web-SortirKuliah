# SortirKuliah

Web sederhana untuk merapikan foto slide dan papan tulis di galeri menjadi folder
**per mata kuliah dan per minggu perkuliahan**, berdasarkan jadwal kuliah kelas.
Semua proses berjalan di browser. Tidak ada foto yang diunggah ke server.

**Versi dengan fitur AI (revisi mengikuti proposal UTS dan 5 kartu Microsoft AI Cards).** Selain waktu foto,
aplikasi sekarang membaca *isi* foto (teks pada slide/papan tulis) di perangkat pengguna dengan OCR
(Tesseract.js). Hasilnya dipakai untuk topik, caption, dan deteksi anomali. Fitur ini bisa dimatikan
lewat kotak centang **Baca isi foto dengan AI**; bila dimatikan, aplikasi bekerja persis seperti versi awal.

**Panduan untuk pengguna awam.** Setiap web dibuka, muncul pop-up 7 langkah singkat (jadwal, pilih foto, tunggu AI,
periksa hasil, unduh, dan akses per mata kuliah & pertemuan). Ada kotak "Jangan tampilkan lagi saat dibuka", dan panduan bisa dibuka lagi lewat tombol
**Cara pakai** di pojok atas. Teksnya ada di `LANGKAH_PANDUAN` pada `js/app.js`.

## Fitur AI dan pemetaan ke 5 kartu AI

| Kartu AI | Tahap | Yang dilakukan aplikasi | Kode |
|---|---|---|---|
| Extract Information | Input | Waktu foto (EXIF, nama berkas, tanggal berkas) + isi foto: judul slide dan istilah kunci | `js/ai-ocr.js`, `analisisIsi()` di `js/ai-isi.js` |
| Organize Data | Proses | Waktu dicocokkan dengan jadwal dan minggu ke-n, digabung dengan topik; foto tanpa waktu (kiriman WhatsApp) diberi **usulan** mata kuliah dari isinya | `tetapkanTopik()`, `usulanMatkul()` |
| Detect Anomalies | Proses | Foto bukan materi (tanpa teks, tangkapan layar) dan foto yang isinya tidak cocok dengan jam kuliahnya (mis. jam Algoritma, isi Fiqih) masuk **Perlu dicek** | `anomaliFoto()`, `bandingkanDenganMatkul()` |
| Categorize Images | Output | Folder **Mata Kuliah / Minggu / Topik** (tab dan ZIP), laporan CSV | `susunEntriZip()`, `galeriPerTopik()` |
| Create Image Captions | Output | Caption singkat per foto, mis. "Slide: Dekomposisi", **hanya bila teksnya terbaca dengan yakin**. Jika tidak, caption aman dari jadwal ("Computational Thinking, Minggu 6, Senin 07.45") bertanda *isi belum terbaca*. Caption bisa **diedit sendiri**. Kolom pencarian kata kunci pada caption, istilah, dan teks | `susunCaption()`, `buatCaption()`, `captionJadwal()`, `cocokPencarian()` |

**Privasi (kebutuhan F11 pada proposal).** Pembacaan isi foto berjalan di browser. Yang diunduh hanya pustaka
dan data bahasa OCR (±15 MB, sekali saja, dari CDN), tidak pernah foto atau teks hasil bacaan.
Kata kunci tiap bidang studi ada di `LEKSIKON` pada `js/ai-isi.js` (mudah ditambah).

**Catatan.** Pengelompokan tetap bergantung pada jadwal; AI bersifat membantu dan hasilnya selalu bisa
dikoreksi manual. Tulisan tangan yang sulit dibaca atau slide tanpa judul besar akan jatuh ke caption
"Materi: …" atau caption aman dari jadwal bertanda "isi belum terbaca".

### Perbaikan OCR dan caption (revisi 2, gratis dan privat, semua di perangkat)

1. **Pra-pemrosesan gambar sebelum dibaca** (`js/ai-ocr.js`): gambar diubah ke hitam-putih (abu-abu),
   kontrasnya dinaikkan (rentang 1%–99% diregangkan), foto kecil diperbesar hingga sisi terpanjang ±1600 px
   (maks. 3×), dan **versi terbalik (invert)** ikut dicoba untuk judul putih di latar gelap. Bila latar
   foto gelap, versi terbalik dibaca lebih dulu. Bila hasil pertama kurang yakin, versi kedua dibaca dan
   baris yang yakin digabung (mis. pita judul gelap + isi slide terang).
2. **Caption hanya muncul kalau teksnya cukup yakin** (`js/ai-isi.js`): judul dipakai bila keyakinan OCR
   judul ≥ 75% dan kata-katanya wajar (bukan sampah seperti "Wwqx tnrnm"); caption "Materi: …" bila
   keyakinan teks ≥ 70%. Ambangnya ada di `AMBANG`. Bila tidak yakin, tampil caption aman dari jadwal,
   misalnya **"Computational Thinking, Minggu 6, Senin 07.45"**, dengan tanda **isi belum terbaca**.
   Judul yang kurang yakin juga tidak dijadikan nama folder topik.
3. **Pengguna bisa mengedit caption sendiri**: buka foto → *Caption foto* → *Simpan caption*. Caption
   buatan pengguna selalu diutamakan, ikut dicari, dan tercatat di laporan CSV (kolom `sumber_caption`).
   Tombol *Pakai caption otomatis* mengembalikannya.
4. **Batasannya**: tulisan tangan tetap tidak akan terbaca baik oleh Tesseract. Untuk foto papan tulis
   bertulisan tangan, andalkan caption dari jadwal atau tulis caption sendiri.

### Perbaikan pengalaman pengguna awam (revisi 3)

- **Tab mata kuliah kosong (`0`) tetap bisa diklik** untuk melihat keterangannya, tidak lagi diabaikan.
- **Tab "Perlu dicek" diletakkan paling depan** saat ada foto yang butuh pemeriksaan, ditambah **pintasan klik pada angka ringkasan** (*masuk mata kuliah*, *perlu dicek*, *di luar jam kuliah*, *isi perlu dicek*) untuk langsung melompat ke tab terkait.
- **Pencarian kata kunci lebih jelas**: menampilkan jumlah foto yang cocok, tombol **Reset**, serta pesan khusus ketika kata kunci tidak ditemukan (tidak lagi menyalahkan jam kuliah) sementara angka ringkasan utama tetap utuh.
- **Indikator proses baca AI tampil juga di bagian Hasil**, lengkap dengan konfirmasi bila pengguna menekan *Unduh ZIP* saat pembacaan tulisan masih berjalan.
- **Tampilan HP & istilah ramah pengguna awam**: notifikasi (*toast*) dipindah ke atas pada layar kecil dan ruang bawah ditambah agar tidak tertutup lencana hosting, kotak input jam diperlebar untuk format `AM/PM`, pemenggalan nama mata kuliah di grid dirapikan, serta istilah teknis (*EXIF*, *anomali*, persentase *keyakinan baca*) diganti bahasa sehari-hari.

### Fitur tambahan arsip & pilih pertemuan (revisi 4)

- **Arsip foto otomatis di browser (`js/simpan-foto.js` / IndexedDB)**: foto yang diinput beserta pengelompokan, topik, dan caption-nya tersimpan otomatis di perangkat sehingga tetap tersedia saat web dibuka kembali di hari lain. Dilengkapi tombol **Hapus foto ini dari arsip** di pratinjau foto.
- **Pilihan Pertemuan & Tanggal di tiap tab mata kuliah**: saat membuka tab mata kuliah (mis. *Computational Thinking*), tersedia tombol pilih pertemuan beserta tanggalnya (*Semua*, *Pertemuan 6 · Sen, 12 Okt 2026*, *Pertemuan 5 · Sen, 5 Okt 2026*, dst.) tanpa mengubah tampilan bawaan.
- **Konfirmasi ganda saat menghapus jadwal**: menghapus sesi mata kuliah di Langkah 1 selalu meminta konfirmasi terlebih dahulu dan memberi tahu jumlah foto di tab mata kuliah tersebut yang juga akan ikut terhapus dari arsip (foto asli di galeri perangkat tetap aman).

## Cara menjalankan

**Di laptop (paling cepat)**
1. Ekstrak folder `sortir-kuliah`.
2. Klik dua kali `index.html`. Halaman terbuka di Chrome, Edge, atau Firefox.
3. Tidak perlu instalasi dan tidak perlu internet (font sudah disertakan).

**Di HP teman sekelas (untuk uji coba)**

Pilih salah satu:
- **Netlify Drop**: buka https://app.netlify.com/drop, seret folder `sortir-kuliah`, lalu bagikan tautannya.
- **GitHub Pages**: unggah folder ini ke repositori, aktifkan *Settings → Pages*, lalu bagikan tautannya.
- **Satu Wi-Fi**: di laptop jalankan `python -m http.server 8000` dari dalam folder ini,
  lalu buka `http://<IP-laptop>:8000` dari HP yang tersambung ke Wi-Fi yang sama.

## Coba fitur AI (±2 menit)

Fitur AI memerlukan internet saat pertama kali dan harus dibuka lewat `http(s)`, bukan klik dua kali berkas
(contoh: tautan Netlify, atau `python3 -m http.server 8000` lalu buka `http://localhost:8000`).

1. **Pakai contoh jadwal**, lalu pilih semua foto di `contoh-foto-ai/` (10 foto bertulisan).
2. Hasil yang diharapkan (OCR bisa sedikit berbeda antar-perangkat):
   - `IMG_20261012_074510` → Computational Thinking, minggu 6, topik **Dekomposisi**
   - `IMG_20261012_083022` dan `IMG_20261012_090015` → topik **Abstraksi** (foto kedua tanpa judul, mewarisi topik)
   - `IMG_20261012_093500` → Pancasila; `IMG_20261014_103500` → Matematika Dasar;
     `IMG_20261014_133500` → Algoritma dan Pemrograman, topik **Percabangan if else**
   - **Perlu dicek**: selfie tanpa teks, tangkapan layar, `IMG_20261014_141500` (waktu Algoritma tetapi isi Fiqih),
     dan kiriman WhatsApp (dengan usulan *Algoritma dan Pemrograman*)
3. Coba kolom pencarian: ketik `dekomposisi` atau `wudhu`.
4. **Unduh ZIP**: folder `Computational Thinking/Minggu 06/Dekomposisi/…`.

`alat/buat-contoh-foto-ai.py` membuat ulang foto contoh tersebut.

## Coba cepat tanpa AI (±1 menit)

1. Buka `index.html`, tekan **Pakai contoh jadwal**.
2. Di langkah 2, pilih semua foto di folder `contoh-foto/` (24 foto uji buatan, sudah berisi data waktu).
3. Hasil yang benar dengan AI dimatikan: 23 foto dibaca, 20 masuk mata kuliah, 1 perlu dicek (kiriman WhatsApp),
   2 di luar jam kuliah, dan 1 duplikat dilewati. Dengan AI menyala, hasilnya lebih ketat: foto yang kosong atau
   tangkapan layar pindah ke **Perlu dicek**, sehingga angka "masuk mata kuliah" berkurang.

Catatan: tanggal berkas di `contoh-foto` bisa berubah saat diekstrak dari ZIP, jadi foto `scan-papan.jpg`
(yang hanya mengandalkan tanggal berkas) mungkin masuk **Di luar jam kuliah**. Itu perilaku yang benar.

## Cara memakai

1. **Jadwal kuliah**: isi tanggal mulai kuliah, lalu sesi kuliah (mata kuliah, hari, jam).
   Ketua kelas cukup mengisi sekali, tekan **Simpan file jadwal**, lalu bagikan `jadwal-kelas.json`.
   Teman lain tinggal **Impor jadwal kelas**. Jadwal tersimpan otomatis di browser.
   **Simpan gambar jadwal** menyimpan jadwal mingguan sebagai `jadwal-kelas.png` untuk dibagikan atau dijadikan wallpaper
   (hanya untuk dilihat; impor tetap memakai berkas `.json`).
2. **Foto materi**: pilih foto dari galeri (bisa ratusan sekaligus).
3. **Hasil**: foto langsung terkelompok per mata kuliah dan minggu.
   - Buka foto untuk melihat detail, menulis caption sendiri, atau memindahkannya jika salah tempat.
   - **Unduh ZIP** menghasilkan folder `Mata Kuliah/Minggu 06/foto.jpg`.
   - **Unduh daftar foto (CSV)** berisi waktu, sumber waktu, caption, dan hasil tiap foto (bisa dibuka di Excel).

## Cara kerja singkat

| Langkah | Berkas | Isi |
|---|---|---|
| Baca waktu foto | `js/exif.js` | Membaca `DateTimeOriginal` dari metadata EXIF (JPEG, PNG, WebP). |
| Pola nama berkas | `js/waktu.js` | Mengenali pola seperti `IMG_20261020_093512.jpg`, `Screenshot_…`, dan kiriman WhatsApp. |
| Cocokkan jadwal | `js/klasifikasi.js` | Hari + jam foto dibandingkan dengan sesi kuliah (± toleransi), lalu dihitung minggu ke-n. |
| Susun ZIP | `js/zip.js` | Pembuat ZIP tanpa pustaka luar (metode *store*, CRC-32). |
| Baca isi foto (OCR) | `js/ai-ocr.js` | Memuat Tesseract.js (CDN atau `vendor/tesseract/`), membaca teks beserta ukuran dan posisinya. |
| Analisis isi foto | `js/ai-isi.js` | Judul, istilah kunci, caption, topik, anomali, usulan mata kuliah (tanpa DOM, bisa diuji di Node). |
| Antarmuka | `js/app.js`, `css/gaya.css` | Jadwal mingguan, galeri, koreksi manual, unduhan, topik, pencarian. |

Urutan sumber waktu: **EXIF → nama berkas → tanggal berkas (perkiraan)**.
Foto tanpa waktu yang bisa dipercaya (misalnya kiriman WhatsApp) masuk ke **Perlu dicek**.
Foto di luar jam kuliah atau pada tanggal libur masuk ke **Di luar jam kuliah**.

## Format berkas jadwal

```json
{
  "versi": 1,
  "mulaiKuliah": "2026-09-07",
  "toleransiMenit": 10,
  "libur": ["2026-12-25"],
  "sesi": [
    { "matkul": "Computational Thinking", "hari": "Senin", "mulai": "07:30", "selesai": "09:10" }
  ]
}
```

Contoh lengkap ada di `data/contoh-jadwal.json`.

## Pengujian

- Buka `uji.html` di browser, atau
- jalankan `node tests/jalankan-uji.js` (perlu Node.js 18+).

Ada 62 kasus uji: pola nama berkas, pembaca EXIF, perhitungan minggu, validasi jadwal, klasifikasi, CRC-32, 22 kasus analisis isi foto (judul, caption, keyakinan, caption cadangan dari jadwal, caption pengguna, anomali, topik, usulan, pencarian) memakai data OCR buatan, dan 5 kasus pra-pemrosesan gambar OCR (abu-abu, kontras, invert, skala, penggabungan hasil).

## Batasan yang diketahui

- Foto HEIC (iPhone) dibaca waktunya bila EXIF ada di awal berkas; pratinjau HEIC hanya tampil di Safari.
- Kelas pengganti di luar jadwal tetap masuk **Di luar jam kuliah**; pindahkan manual.
- Nama berkas Google Pixel (`PXL_…`) memakai jam UTC, jadi bila EXIF hilang jamnya bisa bergeser.
- ZIP maksimal 4 GB per unduhan.
- AI membaca teks, bukan memahami gambar: foto tanpa tulisan (grafik, gambar tangan) tidak bisa diberi caption bermakna.
- Slide berjudul sama dengan nama mata kuliah tidak dijadikan topik.
- **Tulisan tangan tetap tidak akan terbaca baik**, walau sudah ada pra-pemrosesan. Foto seperti ini mendapat caption dari jadwal bertanda "isi belum terbaca"; tulis caption sendiri bila perlu.
- Foto yang kurang yakin dibaca dua kali (normal + terbalik), jadi proses OCR bisa sedikit lebih lama.
- Mode offline penuh: jalankan `alat/salin-vendor-ai.js` (lihat komentar di dalamnya) agar pustaka OCR tidak diunduh dari CDN.

Font: Plus Jakarta Sans oleh Tokotype, lisensi SIL Open Font License (`css/font/OFL-LICENSE.txt`).
