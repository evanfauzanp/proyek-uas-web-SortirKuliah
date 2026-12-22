#!/usr/bin/env node
/**
 * Jalankan uji logika inti lewat Node.js:  node tests/jalankan-uji.js
 * (Tanpa Node.js, buka uji.html di browser.)
 */
'use strict';
const path = require('path');
const muat = (f) => require(path.join(__dirname, '..', 'js', f));

const hasil = require('./kasus-uji.js').jalankanUji({
  Exif: muat('exif.js'),
  Waktu: muat('waktu.js'),
  Klasifikasi: muat('klasifikasi.js'),
  Zip: muat('zip.js'),
  Ai: muat('ai-isi.js'),
  Ocr: muat('ai-ocr.js'),
  Simpan: muat('simpan-foto.js'),
});

let gagal = 0;
for (const h of hasil) {
  if (!h.lulus) gagal++;
  console.log(`${h.lulus ? 'LULUS' : 'GAGAL'}  ${h.nama}${h.lulus ? '' : `  → ${h.pesan}`}`);
}
console.log(`\n${hasil.length - gagal} dari ${hasil.length} uji lulus.`);
process.exit(gagal ? 1 : 0);
