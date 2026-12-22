/**
 * simpan-foto.js
 * Penyimpanan arsip foto lokal di browser memakai IndexedDB.
 * Foto dan hasil pengelompokannya tetap tersedia saat halaman dibuka lagi
 * di hari lain (mis. foto yang diinput tanggal 8 Oktober tetap ada bulan depan).
 * Semua tersimpan hanya di perangkat pengguna, tidak pernah diunggah ke server.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirSimpan = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NAMA_DB = 'sortirkuliah-arsip';
  const VERSI_DB = 1;
  const TOKO = 'foto';

  let janjiDb = null;

  function didukung() {
    return typeof indexedDB !== 'undefined';
  }

  function bukaDb() {
    if (!didukung()) return Promise.resolve(null);
    if (janjiDb) return janjiDb;
    janjiDb = new Promise((ok) => {
      try {
        const req = indexedDB.open(NAMA_DB, VERSI_DB);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(TOKO)) {
            db.createObjectStore(TOKO, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => ok(req.result);
        req.onerror = () => ok(null);
      } catch (e) {
        ok(null);
      }
    });
    return janjiDb;
  }

  /** Ubah objek foto di state menjadi rekaman siap simpan di IndexedDB. */
  function keRekaman(f) {
    return {
      id: f.id,
      file: f.file,
      nama: f.nama,
      kunci: f.kunci,
      waktu: f.waktu instanceof Date && !isNaN(f.waktu) ? f.waktu.getTime() : null,
      sumber: f.sumber || null,
      kiriman: !!f.kiriman,
      alasanWaktu: f.alasanWaktu || '',
      tanggalKiriman: f.tanggalKiriman instanceof Date && !isNaN(f.tanggalKiriman) ? f.tanggalKiriman.getTime() : null,
      ditambahPada: f.ditambahPada || Date.now(),
      status: f.status || null,
      matkul: f.matkul || null,
      sesiId: f.sesiId || null,
      minggu: f.minggu ?? null,
      alasan: f.alasan || '',
      manual: !!f.manual,
      ai: f.ai || null,
      aiStatus: f.aiStatus || null,
      caption: f.caption || null,
      captionSumber: f.captionSumber || null,
      captionBelumTerbaca: !!f.captionBelumTerbaca,
      captionPengguna: f.captionPengguna || null,
      topik: f.topik || null,
      topikSumber: f.topikSumber || null,
      anomali: Array.isArray(f.anomali) ? f.anomali : [],
      usulan: f.usulan || null,
    };
  }

  /** Pulihkan rekaman IndexedDB menjadi objek foto di state. */
  function dariRekaman(r) {
    return {
      id: r.id,
      file: r.file,
      nama: r.nama,
      kunci: r.kunci,
      waktu: typeof r.waktu === 'number' ? new Date(r.waktu) : null,
      sumber: r.sumber || null,
      kiriman: !!r.kiriman,
      alasanWaktu: r.alasanWaktu || '',
      tanggalKiriman: typeof r.tanggalKiriman === 'number' ? new Date(r.tanggalKiriman) : null,
      ditambahPada: r.ditambahPada || Date.now(),
      status: r.status || null,
      matkul: r.matkul || null,
      sesiId: r.sesiId || null,
      minggu: r.minggu ?? null,
      alasan: r.alasan || '',
      manual: !!r.manual,
      thumb: null,
      ai: r.ai || null,
      aiStatus: r.aiStatus || null,
      caption: r.caption || null,
      captionSumber: r.captionSumber || null,
      captionBelumTerbaca: !!r.captionBelumTerbaca,
      captionPengguna: r.captionPengguna || null,
      topik: r.topik || null,
      topikSumber: r.topikSumber || null,
      anomali: Array.isArray(r.anomali) ? r.anomali : [],
      usulan: r.usulan || null,
    };
  }

  async function muatSemua() {
    const db = await bukaDb();
    if (!db) return [];
    return new Promise((ok) => {
      try {
        const tx = db.transaction(TOKO, 'readonly');
        const req = tx.objectStore(TOKO).getAll();
        req.onsuccess = () => ok((req.result || []).filter((r) => r && r.id && r.file).map(dariRekaman));
        req.onerror = () => ok([]);
      } catch (e) {
        ok([]);
      }
    });
  }

  async function simpanBanyak(daftar) {
    if (!daftar || !daftar.length) return false;
    const db = await bukaDb();
    if (!db) return false;
    return new Promise((ok) => {
      try {
        const tx = db.transaction(TOKO, 'readwrite');
        const store = tx.objectStore(TOKO);
        for (const f of daftar) store.put(keRekaman(f));
        tx.oncomplete = () => ok(true);
        tx.onerror = () => ok(false);
        tx.onabort = () => ok(false);
      } catch (e) {
        ok(false);
      }
    });
  }

  async function simpanSatu(f) {
    return simpanBanyak([f]);
  }

  async function hapusBanyak(ids) {
    if (!ids || !ids.length) return false;
    const db = await bukaDb();
    if (!db) return false;
    return new Promise((ok) => {
      try {
        const tx = db.transaction(TOKO, 'readwrite');
        const store = tx.objectStore(TOKO);
        for (const id of ids) store.delete(id);
        tx.oncomplete = () => ok(true);
        tx.onerror = () => ok(false);
        tx.onabort = () => ok(false);
      } catch (e) {
        ok(false);
      }
    });
  }

  async function hapusSatu(id) {
    return hapusBanyak([id]);
  }

  async function kosongkan() {
    const db = await bukaDb();
    if (!db) return false;
    return new Promise((ok) => {
      try {
        const tx = db.transaction(TOKO, 'readwrite');
        tx.objectStore(TOKO).clear();
        tx.oncomplete = () => ok(true);
        tx.onerror = () => ok(false);
        tx.onabort = () => ok(false);
      } catch (e) {
        ok(false);
      }
    });
  }

  return {
    didukung,
    muatSemua,
    simpanSatu,
    simpanBanyak,
    hapusSatu,
    hapusBanyak,
    kosongkan,
    keRekaman,
    dariRekaman,
  };
});
