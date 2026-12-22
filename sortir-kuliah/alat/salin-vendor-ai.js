#!/usr/bin/env node
/**
 * Opsional: agar fitur AI bisa jalan tanpa CDN (offline setelah data bahasa tersimpan),
 * salin berkas Tesseract.js ke vendor/tesseract/.
 *   npm install tesseract.js@5.1.1 tesseract.js-core@5.1.0
 *   node alat/salin-vendor-ai.js
 * Lalu unduh ind.traineddata dan eng.traineddata ke vendor/tesseract/lang/
 * (tanpa .gz, dari https://github.com/tesseract-ocr/tessdata_fast).
 * Aplikasi otomatis memakai folder ini bila ada; jika tidak, memakai CDN.
 */
const fs = require('fs');
const path = require('path');
const tujuan = path.join(__dirname, '..', 'vendor', 'tesseract');
fs.mkdirSync(path.join(tujuan, 'lang'), { recursive: true });
const salin = (dari, ke) => fs.copyFileSync(path.join(process.cwd(), 'node_modules', dari), path.join(tujuan, ke));
salin('tesseract.js/dist/tesseract.min.js', 'tesseract.min.js');
salin('tesseract.js/dist/worker.min.js', 'worker.min.js');
for (const b of ['tesseract-core.wasm.js', 'tesseract-core-simd.wasm.js', 'tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js']) {
  salin(`tesseract.js-core/${b}`, b);
}
console.log('Selesai. Letakkan ind.traineddata dan eng.traineddata di vendor/tesseract/lang/.');
