/**
 * contoh-jadwal.js
 * Salinan data/contoh-jadwal.json yang ditanam di kode, karena browser
 * melarang membaca berkas JSON lokal saat index.html dibuka langsung (file://).
 */
(function (root) {
  root.SORTIR_CONTOH_JADWAL = {
    versi: 1,
    nama: 'Contoh jadwal kelas (ganti dengan jadwal kelasmu)',
    mulaiKuliah: '2026-09-07',
    toleransiMenit: 10,
    libur: ['2026-12-25'],
    sesi: [
      { matkul: 'Kalkulus I', hari: 'Selasa', mulai: '09:30', selesai: '12:00' },
      { matkul: 'Arabic for Scientific Sources', hari: 'Selasa', mulai: '14:20', selesai: '16:00' },
      { matkul: 'Olah Raga', hari: 'Rabu', mulai: '08:40', selesai: '10:20' },
      { matkul: 'Pengenalan Informatika', hari: 'Rabu', mulai: '14:20', selesai: '16:00' },
      { matkul: 'Computational Thinking', hari: 'Kamis', mulai: '09:30', selesai: '12:00' },
      { matkul: 'English for Science and Technology', hari: 'Kamis', mulai: '12:40', selesai: '14:20' },
      { matkul: 'Dasar Pemrograman', hari: 'Jumat', mulai: '07:00', selesai: '09:30' },
      { matkul: 'PAI Integratif', hari: 'Jumat', mulai: '09:30', selesai: '11:00' },
      { matkul: 'Fiqih Dalam Kajian Sains dan Teknologi', hari: 'Jumat', mulai: '14:20', selesai: '16:00' },
    ],
  };
})(typeof self !== 'undefined' ? self : this);
