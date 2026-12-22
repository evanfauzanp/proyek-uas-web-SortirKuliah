/**
 * waktu.js
 * Menentukan waktu pengambilan foto dari tiga sumber, berurutan dari yang
 * paling bisa dipercaya:
 *   1. EXIF (DateTimeOriginal)        → sumber "exif"
 *   2. Pola nama berkas kamera/ponsel → sumber "nama-file"
 *   3. Tanggal ubah berkas            → sumber "tanggal-file" (perkiraan)
 *
 * Foto kiriman WhatsApp tidak menyimpan jam pengambilan asli, sehingga
 * selalu ditandai "perlu dicek".
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirWaktu = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Selisih minimal agar tanggal berkas dianggap bukan "waktu saat dipilih". */
  const AMBANG_WAKTU_PILIH_MS = 2 * 60 * 1000;

  /** Buat Date lokal; null jika komponen tidak valid (mis. 31 Februari). */
  function buatWaktu(th, bl, tg, j, mn, dt) {
    const a = [th, bl, tg, j || 0, mn || 0, dt || 0].map(Number);
    if (a.some(Number.isNaN)) return null;
    const d = new Date(a[0], a[1] - 1, a[2], a[3], a[4], a[5]);
    const utuh =
      d.getFullYear() === a[0] && d.getMonth() === a[1] - 1 && d.getDate() === a[2] &&
      d.getHours() === a[3] && d.getMinutes() === a[4] && d.getSeconds() === a[5];
    return utuh && a[0] >= 2000 ? d : null;
  }

  /**
   * Kenali pola nama berkas.
   * Mengembalikan { waktu, kiriman, tanggal } atau null jika tidak dikenali.
   */
  function bacaWaktuNamaFile(nama) {
    const n = String(nama || '');
    let m;

    // Kiriman WhatsApp: IMG-20261020-WA0012.jpg
    m = /IMG-(\d{4})(\d{2})(\d{2})-WA\d+/i.exec(n);
    if (m) return { waktu: null, kiriman: true, tanggal: buatWaktu(m[1], m[2], m[3]) };

    // Kiriman WhatsApp (iPhone/desktop): "WhatsApp Image 2026-10-20 at 09.35.12.jpeg"
    m = /WhatsApp Image (\d{4})-(\d{2})-(\d{2})/i.exec(n);
    if (m) return { waktu: null, kiriman: true, tanggal: buatWaktu(m[1], m[2], m[3]) };

    // Tanggal-jam dengan pemisah:
    //   Screenshot_2026-10-20-09-35-12-123_com.app.jpg (Xiaomi)
    //   Screenshot 2026-10-20 at 09.35.12.png           (macOS)
    //   Screen Shot 2026-10-20 at 9.35.12 AM.png        (macOS lama, 12 jam)
    m = /(20\d{2})[-_.](\d{2})[-_.](\d{2})[\sT_-]+(?:at\s+)?(\d{1,2})[-_.:](\d{2})[-_.:](\d{2})(?:\s*([AaPp])\.?[Mm]\b)?/.exec(n);
    if (m) {
      let jam = Number(m[4]);
      if (m[7]) {
        const pm = m[7].toLowerCase() === 'p';
        if (jam === 12) jam = pm ? 12 : 0;
        else if (pm) jam += 12;
      }
      const w = buatWaktu(m[1], m[2], m[3], jam, m[5], m[6]);
      if (w) return { waktu: w, kiriman: false };
    }

    // Tanggal-jam rapat (paling umum di Android):
    //   IMG_20261020_093512.jpg, Screenshot_20261020-093512_Chrome.jpg
    m = /(?:^|\D)(20\d{2})(\d{2})(\d{2})[_\-\s]?(\d{2})(\d{2})(\d{2})/.exec(n);
    if (m) {
      const w = buatWaktu(m[1], m[2], m[3], m[4], m[5], m[6]);
      if (w) return { waktu: w, kiriman: false };
    }
    return null;
  }

  /**
   * Gabungkan semua sumber menjadi satu keputusan waktu.
   * @param {object} info
   * @param {Date|null} info.exif          waktu dari EXIF
   * @param {string}    info.nama          nama berkas
   * @param {number}    info.lastModified  tanggal ubah berkas (ms)
   * @param {number}    info.dipilihPada   waktu pengguna memilih berkas (ms)
   * @param {number}   [info.sekarang]     waktu sekarang (ms), untuk pengujian
   */
  function tentukanWaktu(info) {
    const sekarang = info.sekarang || Date.now();
    const masukAkal = (d) => d && d.getTime() <= sekarang + 24 * 3600 * 1000;

    if (masukAkal(info.exif)) return { waktu: info.exif, sumber: 'exif' };

    const dariNama = bacaWaktuNamaFile(info.nama);
    if (dariNama && dariNama.kiriman) {
      return {
        waktu: null,
        sumber: null,
        kiriman: true,
        tanggal: dariNama.tanggal || null,
        alasan: 'Foto kiriman WhatsApp. Jam pengambilan aslinya tidak tersimpan.',
      };
    }
    if (dariNama && masukAkal(dariNama.waktu)) return { waktu: dariNama.waktu, sumber: 'nama-file' };

    // Tanggal berkas hanya dipakai bila jelas berbeda dari saat berkas dipilih.
    // Beberapa ponsel (mis. iPhone) mengisi tanggal berkas dengan waktu saat dipilih.
    if (info.lastModified) {
      const lm = new Date(info.lastModified);
      const selisih = Math.abs((info.dipilihPada || sekarang) - info.lastModified);
      if (selisih > AMBANG_WAKTU_PILIH_MS && lm.getFullYear() >= 2000 && masukAkal(lm)) {
        return { waktu: lm, sumber: 'tanggal-file' };
      }
    }
    return { waktu: null, sumber: null, alasan: 'Waktu pengambilan foto tidak ditemukan.' };
  }

  return { bacaWaktuNamaFile, tentukanWaktu, buatWaktu };
});
