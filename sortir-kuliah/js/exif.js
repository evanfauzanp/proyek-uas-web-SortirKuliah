/**
 * exif.js
 * Membaca waktu pengambilan foto (DateTimeOriginal) dari metadata EXIF.
 *
 * Mendukung:
 *  - JPEG  : segmen APP1 berisi "Exif\0\0" + struktur TIFF
 *  - PNG   : chunk "eXIf" berisi struktur TIFF langsung
 *  - WebP / HEIC : dicari lewat penanda "Exif\0\0" (jika ada di awal berkas)
 *
 * Hanya 256 KB pertama berkas yang dibaca, karena metadata EXIF selalu
 * berada di bagian awal. Ini membuat pembacaan ratusan foto tetap cepat.
 *
 * Referensi tag: CIPA DC-008 (Exif 2.32)
 *   0x0132 DateTime, 0x8769 pointer Exif IFD,
 *   0x9003 DateTimeOriginal, 0x9004 DateTimeDigitized
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirExif = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BATAS_BACA = 256 * 1024;
  const TAG = {
    DATETIME: 0x0132,
    EXIF_IFD: 0x8769,
    DT_ORIGINAL: 0x9003,
    DT_DIGITIZED: 0x9004,
  };
  const PENANDA_EXIF = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
  const PENANDA_PNG = [0x65, 0x58, 0x49, 0x66]; // "eXIf"

  /** Cari urutan byte `pola` di dalam `u8`. Mengembalikan indeks atau -1. */
  function cariBytes(u8, pola, mulai) {
    const akhir = u8.length - pola.length;
    outer: for (let i = mulai || 0; i <= akhir; i++) {
      for (let j = 0; j < pola.length; j++) {
        if (u8[i + j] !== pola[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  function cocokDi(u8, posisi, pola) {
    for (let j = 0; j < pola.length; j++) {
      if (u8[posisi + j] !== pola[j]) return false;
    }
    return true;
  }

  /** Tentukan posisi awal struktur TIFF di dalam buffer, atau -1. */
  function cariAwalTiff(u8, view) {
    // JPEG: telusuri marker satu per satu sampai menemukan APP1 Exif.
    if (u8[0] === 0xff && u8[1] === 0xd8) {
      let off = 2;
      while (off + 4 <= u8.length) {
        if (u8[off] !== 0xff) break;
        const marker = u8[off + 1];
        if (marker === 0xd9 || marker === 0xda) break; // akhir gambar / data gambar
        const panjang = view.getUint16(off + 2);
        if (marker === 0xe1 && cocokDi(u8, off + 4, PENANDA_EXIF)) return off + 10;
        off += 2 + panjang;
      }
    }
    // Format lain: cari penanda "Exif\0\0" lalu chunk "eXIf" milik PNG.
    const i = cariBytes(u8, PENANDA_EXIF, 0);
    if (i >= 0) return i + PENANDA_EXIF.length;
    const j = cariBytes(u8, PENANDA_PNG, 0);
    if (j >= 0) return j + PENANDA_PNG.length;
    return -1;
  }

  /** Baca teks tanggal dari struktur TIFF mulai posisi `awal`. */
  function bacaTiff(view, awal) {
    const urutan = view.getUint16(awal);
    let le;
    if (urutan === 0x4949) le = true; // "II" little-endian
    else if (urutan === 0x4d4d) le = false; // "MM" big-endian
    else return null;

    const panjang = view.byteLength;
    const u16 = (o) => view.getUint16(awal + o, le);
    const u32 = (o) => view.getUint32(awal + o, le);
    if (u16(2) !== 42) return null;

    // Nilai ASCII > 4 byte disimpan di offset lain (relatif terhadap awal TIFF).
    function bacaAscii(entri) {
      const jumlah = u32(entri + 4);
      const posisi = jumlah > 4 ? u32(entri + 8) : entri + 8;
      if (awal + posisi + jumlah > panjang) return null;
      let s = '';
      for (let k = 0; k < jumlah - 1; k++) s += String.fromCharCode(view.getUint8(awal + posisi + k));
      return s;
    }

    function telusuriIfd(offset, cb) {
      if (!offset || awal + offset + 2 > panjang) return;
      const n = u16(offset);
      for (let i = 0; i < n; i++) {
        const e = offset + 2 + i * 12;
        if (awal + e + 12 > panjang) break;
        cb(u16(e), e);
      }
    }

    const hasil = {};
    let ifdExif = 0;
    telusuriIfd(u32(4), (tag, e) => {
      if (tag === TAG.DATETIME) hasil.datetime = bacaAscii(e);
      if (tag === TAG.EXIF_IFD) ifdExif = u32(e + 8);
    });
    telusuriIfd(ifdExif, (tag, e) => {
      if (tag === TAG.DT_ORIGINAL) hasil.original = bacaAscii(e);
      if (tag === TAG.DT_DIGITIZED) hasil.digitized = bacaAscii(e);
    });
    return hasil;
  }

  /**
   * Ubah teks EXIF "YYYY:MM:DD HH:MM:SS" menjadi Date (waktu lokal).
   * Nilai kosong seperti "0000:00:00 00:00:00" atau tanggal mustahil → null.
   */
  function teksKeTanggal(teks) {
    const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(teks || '');
    if (!m) return null;
    const [th, bl, tg, j, mn, dt] = m.slice(1).map(Number);
    const d = new Date(th, bl - 1, tg, j, mn, dt);
    const utuh =
      d.getFullYear() === th && d.getMonth() === bl - 1 && d.getDate() === tg &&
      d.getHours() === j && d.getMinutes() === mn;
    return utuh && th >= 2000 ? d : null;
  }

  /** Ambil waktu pengambilan dari ArrayBuffer awal berkas. */
  function dariBuffer(buffer) {
    try {
      const u8 = new Uint8Array(buffer);
      const view = new DataView(buffer);
      const awal = cariAwalTiff(u8, view);
      if (awal < 0) return null;
      const t = bacaTiff(view, awal);
      if (!t) return null;
      return teksKeTanggal(t.original) || teksKeTanggal(t.digitized) || teksKeTanggal(t.datetime);
    } catch (e) {
      return null; // berkas rusak atau terpotong: anggap tidak ada EXIF
    }
  }

  /** Baca waktu EXIF dari objek File/Blob di browser. */
  async function bacaWaktuExif(file) {
    try {
      const buffer = await file.slice(0, BATAS_BACA).arrayBuffer();
      return dariBuffer(buffer);
    } catch (e) {
      return null;
    }
  }

  return { bacaWaktuExif, dariBuffer, teksKeTanggal };
});
