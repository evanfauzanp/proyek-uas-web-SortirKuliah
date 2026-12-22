/**
 * klasifikasi.js
 * Inti algoritma SortirKuliah: mencocokkan waktu foto dengan jadwal kuliah.
 *
 * Aturan:
 *  1. Tanpa waktu valid                       → "perlu-dicek"
 *  2. Tanggal libur / sebelum kuliah dimulai  → "lainnya"
 *  3. Hari & jam masuk slot jadwal (± toleransi) → "cocok" (mata kuliah + minggu ke-n)
 *  4. Selain itu                              → "lainnya"
 *
 * Minggu ke-n = selisih minggu (Senin–Minggu) antara tanggal foto dan
 * tanggal mulai perkuliahan, ditambah 1.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirKlasifikasi = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const HARI_MS = 24 * 3600 * 1000;

  /** "08:30" → 510 (menit sejak tengah malam); null jika format salah. */
  function keMenit(jam) {
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(jam || '').trim());
    if (!m) return null;
    const h = Number(m[1]);
    const mn = Number(m[2]);
    return h < 24 && mn < 60 ? h * 60 + mn : null;
  }

  /** Date → "2026-10-20" (waktu lokal). */
  function keTanggalIso(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  /** "2026-10-20" → nomor hari (UTC) agar perhitungan selisih bebas zona waktu. */
  function nomorHari(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / HARI_MS);
  }

  /** Nomor hari Senin pada minggu yang sama (Senin sebagai awal minggu). */
  function nomorSenin(iso) {
    const n = nomorHari(iso);
    if (n === null) return null;
    const hari = new Date(n * HARI_MS).getUTCDay(); // 0 = Minggu
    return n - ((hari + 6) % 7);
  }

  /** Minggu perkuliahan ke-n untuk tanggal foto. */
  function mingguKe(tanggalIso, mulaiKuliahIso) {
    const a = nomorSenin(tanggalIso);
    const b = nomorSenin(mulaiKuliahIso);
    if (a === null || b === null) return null;
    return Math.floor((a - b) / 7) + 1;
  }

  /** Rentang tanggal Senin–Sabtu untuk minggu ke-n (untuk label tampilan). */
  function rentangMinggu(n, mulaiKuliahIso) {
    const b = nomorSenin(mulaiKuliahIso);
    if (b === null) return null;
    const senin = new Date((b + (n - 1) * 7) * HARI_MS);
    const sabtu = new Date((b + (n - 1) * 7 + 5) * HARI_MS);
    return { senin, sabtu }; // dibaca dengan getUTC*
  }

  /** Rapikan teks nama mata kuliah: hilangkan spasi ganda/di tepi. */
  function rapikanNama(nama) {
    return String(nama || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * Validasi dan normalisasi daftar sesi jadwal.
   * Mengembalikan { sesi: [...valid], masalah: [{index, pesan}] }.
   */
  function siapkanJadwal(sesiMentah) {
    const sesi = [];
    const masalah = [];
    (sesiMentah || []).forEach((s, index) => {
      const matkul = rapikanNama(s.matkul);
      const hari = Number(s.hari);
      const mulai = keMenit(s.mulai);
      const selesai = keMenit(s.selesai);
      if (!matkul) return masalah.push({ index, pesan: 'Nama mata kuliah masih kosong.' });
      if (!(hari >= 0 && hari <= 6)) return masalah.push({ index, pesan: 'Hari belum dipilih.' });
      if (mulai === null || selesai === null) return masalah.push({ index, pesan: 'Jam belum lengkap.' });
      if (selesai <= mulai) return masalah.push({ index, pesan: 'Jam selesai harus setelah jam mulai.' });
      sesi.push({ id: s.id, matkul, hari, mulai, selesai, index });
    });
    // Peringatan bentrok: dua sesi berbeda pada hari dan jam yang beririsan.
    for (let i = 0; i < sesi.length; i++) {
      for (let j = i + 1; j < sesi.length; j++) {
        const a = sesi[i];
        const b = sesi[j];
        if (a.hari === b.hari && a.mulai < b.selesai && b.mulai < a.selesai) {
          masalah.push({ index: b.index, pesan: `Jamnya bertabrakan dengan ${a.matkul}.`, ringan: true });
        }
      }
    }
    return { sesi, masalah };
  }

  /**
   * Klasifikasikan satu foto.
   * @param {Date|null} waktu  waktu pengambilan foto
   * @param {Array} sesi       hasil siapkanJadwal().sesi
   * @param {object} atur      { mulaiKuliah: "YYYY-MM-DD", toleransiMenit, libur: ["YYYY-MM-DD"] }
   */
  function klasifikasiFoto(waktu, sesi, atur) {
    if (!(waktu instanceof Date) || Number.isNaN(waktu.getTime())) {
      return { status: 'perlu-dicek', alasan: 'Waktu pengambilan foto tidak ditemukan.' };
    }
    const tanggal = keTanggalIso(waktu);
    const libur = new Set(atur.libur || []);
    if (libur.has(tanggal)) return { status: 'lainnya', alasan: 'Diambil pada tanggal libur.' };
    if (atur.mulaiKuliah && nomorHari(tanggal) < nomorHari(atur.mulaiKuliah)) {
      return { status: 'lainnya', alasan: 'Diambil sebelum perkuliahan dimulai.' };
    }

    const hari = waktu.getDay();
    const menit = waktu.getHours() * 60 + waktu.getMinutes();
    const tol = Math.max(0, Number(atur.toleransiMenit) || 0);

    // Jarak menit ke rentang sesi (0 jika tepat di dalam jam kuliah).
    const jarak = (s) => (menit < s.mulai ? s.mulai - menit : menit > s.selesai ? menit - s.selesai : 0);
    const kandidat = sesi
      .filter((s) => s.hari === hari && menit >= s.mulai - tol && menit <= s.selesai + tol)
      .sort((a, b) => jarak(a) - jarak(b) || a.mulai - b.mulai);

    if (!kandidat.length) {
      return { status: 'lainnya', alasan: `Di luar jam kuliah (${NAMA_HARI[hari]}).` };
    }
    const s = kandidat[0];
    return {
      status: 'cocok',
      matkul: s.matkul,
      sesiId: s.id,
      minggu: atur.mulaiKuliah ? mingguKe(tanggal, atur.mulaiKuliah) : null,
      alasan: jarak(s) === 0 ? 'Tepat di jam kuliah.' : `Masih dalam toleransi ${tol} menit.`,
    };
  }

  return {
    NAMA_HARI,
    keMenit,
    keTanggalIso,
    mingguKe,
    rentangMinggu,
    rapikanNama,
    siapkanJadwal,
    klasifikasiFoto,
  };
});
