/**
 * zip.js
 * Pembuat berkas ZIP sederhana tanpa pustaka luar.
 *
 * Metode "store" (tanpa kompresi) dipakai karena foto JPEG/PNG sudah
 * terkompresi; mengompres ulang hanya memperlambat tanpa menghemat ruang.
 * Isi berkas tidak disalin ke memori: Blob hasil akhir hanya mereferensikan
 * objek File asli, sehingga ratusan foto tetap ringan.
 *
 * Batas: maksimal 65.535 berkas dan total 4 GB (tanpa ZIP64).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirZip = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BATAS_UKURAN = 0xffffffff;
  const BATAS_JUMLAH = 0xffff;

  const TABEL_CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  /** CRC-32 standar ZIP. */
  function crc32(u8) {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = TABEL_CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** Format waktu DOS yang dipakai ZIP (resolusi 2 detik). */
  function waktuDos(d) {
    const w = d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
    const th = Math.min(Math.max(w.getFullYear(), 1980), 2107);
    return {
      jam: (w.getHours() << 11) | (w.getMinutes() << 5) | (w.getSeconds() >> 1),
      tgl: ((th - 1980) << 9) | ((w.getMonth() + 1) << 5) | w.getDate(),
    };
  }

  const enc = new TextEncoder();

  function headerLokal(namaU8, crc, ukuran, dos) {
    const b = new ArrayBuffer(30);
    const v = new DataView(b);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true); // versi minimum
    v.setUint16(6, 0x0800, true); // flag: nama berkas UTF-8
    v.setUint16(8, 0, true); // metode: store
    v.setUint16(10, dos.jam, true);
    v.setUint16(12, dos.tgl, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, ukuran, true);
    v.setUint32(22, ukuran, true);
    v.setUint16(26, namaU8.length, true);
    v.setUint16(28, 0, true);
    return new Uint8Array(b);
  }

  function headerPusat(namaU8, crc, ukuran, dos, offset) {
    const b = new ArrayBuffer(46);
    const v = new DataView(b);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 20, true);
    v.setUint16(8, 0x0800, true);
    v.setUint16(10, 0, true);
    v.setUint16(12, dos.jam, true);
    v.setUint16(14, dos.tgl, true);
    v.setUint32(16, crc, true);
    v.setUint32(20, ukuran, true);
    v.setUint32(24, ukuran, true);
    v.setUint16(28, namaU8.length, true);
    // extra, komentar, disk, atribut internal & eksternal = 0
    v.setUint32(42, offset, true);
    return new Uint8Array(b);
  }

  function akhirDirektori(jumlah, ukuranPusat, offsetPusat) {
    const b = new ArrayBuffer(22);
    const v = new DataView(b);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, jumlah, true);
    v.setUint16(10, jumlah, true);
    v.setUint32(12, ukuranPusat, true);
    v.setUint32(16, offsetPusat, true);
    return new Uint8Array(b);
  }

  /**
   * Susun ZIP dari daftar entri.
   * @param {Array<{path:string, file:Blob, waktu?:Date}>} entri
   * @param {(selesai:number, total:number)=>void} [onProgress]
   * @returns {Promise<Blob>}
   */
  async function buatZip(entri, onProgress) {
    if (entri.length > BATAS_JUMLAH) throw new Error('Terlalu banyak berkas untuk satu ZIP (maks. 65.535).');
    const bagian = [];
    const pusat = [];
    let offset = 0;

    for (let i = 0; i < entri.length; i++) {
      const { path, file, waktu } = entri[i];
      const nama = enc.encode(path);
      const isi = new Uint8Array(await file.arrayBuffer()); // dibaca sementara untuk CRC
      const crc = crc32(isi);
      const dos = waktuDos(waktu);
      const lokal = headerLokal(nama, crc, file.size, dos);

      if (offset + lokal.length + nama.length + file.size > BATAS_UKURAN) {
        throw new Error('Total ukuran foto melebihi 4 GB. Unduh per mata kuliah.');
      }
      pusat.push(headerPusat(nama, crc, file.size, dos, offset), nama);
      bagian.push(lokal, nama, file); // referensi File asli, bukan salinan
      offset += lokal.length + nama.length + file.size;
      if (onProgress) onProgress(i + 1, entri.length);
    }

    const ukuranPusat = pusat.reduce((n, p) => n + p.length, 0);
    bagian.push(...pusat, akhirDirektori(entri.length, ukuranPusat, offset));
    return new Blob(bagian, { type: 'application/zip' });
  }

  /** Bersihkan nama folder/berkas dari karakter yang dilarang sistem operasi. */
  function namaAman(s) {
    return String(s || 'Tanpa nama')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 80) || 'Tanpa nama';
  }

  return { buatZip, crc32, namaAman };
});
