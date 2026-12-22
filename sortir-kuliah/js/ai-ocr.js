/**
 * ai-ocr.js
 * Pembaca teks pada foto (OCR) yang berjalan SEPENUHNYA di browser.
 * Memakai Tesseract.js. Foto tidak pernah diunggah; yang diunduh hanya
 * pustaka dan data bahasa (dari CDN, atau dari folder vendor/tesseract/ bila ada).
 *
 * Keluaran dibuat seragam agar mudah diuji:
 *   { baris: [{ teks, x, y, lebar, tinggi, yakin }], lebarGambar, tinggiGambar }
 * x, y, lebar, tinggi relatif terhadap ukuran gambar (0 sampai 1).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirOcr = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const VERSI = '5.1.1';
  const CDN = {
    skrip: `https://cdn.jsdelivr.net/npm/tesseract.js@${VERSI}/dist/tesseract.min.js`,
    worker: `https://cdn.jsdelivr.net/npm/tesseract.js@${VERSI}/dist/worker.min.js`,
    core: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0',
    bahasa: 'https://tessdata.projectnaptha.com/4.0.0',
  };
  const LOKAL = {
    skrip: 'vendor/tesseract/tesseract.min.js',
    worker: 'vendor/tesseract/worker.min.js',
    core: 'vendor/tesseract',
    bahasa: 'vendor/tesseract/lang',
  };

  let pekerja = null;
  let janjiSiap = null;
  let sumber = null; // 'lokal' | 'cdn'
  let pendengarStatus = () => {};
  let penyediaTest = null; // hanya untuk pengujian: fungsi (berkas) => Promise<hasil>

  function setStatus(fn) {
    pendengarStatus = typeof fn === 'function' ? fn : () => {};
  }

  /** Untuk pengujian otomatis: ganti mesin OCR dengan fungsi buatan. */
  function pasangPenyedia(fn) {
    penyediaTest = fn;
  }

  function muatSkrip(src) {
    return new Promise((ok, gagal) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => {
        s.remove();
        gagal(new Error(`Gagal memuat ${src}`));
      };
      document.head.appendChild(s);
    });
  }

  async function adaBerkas(url) {
    try {
      const r = await fetch(url, { method: 'HEAD' });
      return r.ok;
    } catch (e) {
      return false;
    }
  }

  /** Normalisasi keluaran Tesseract.js (v5) menjadi daftar baris relatif. */
  function dariHasilTesseract(data, lebar, tinggi) {
    const baris = [];
    const dariBlok = (data.blocks || []).flatMap((b) => (b.paragraphs || []).flatMap((p) => p.lines || []));
    const sumberBaris = dariBlok.length ? dariBlok : data.lines || [];
    for (const l of sumberBaris) {
      const bb = l.bbox || {};
      const teks = String(l.text || '').trim();
      if (!teks) continue;
      baris.push({
        teks,
        x: bb.x0 / lebar,
        y: bb.y0 / tinggi,
        lebar: (bb.x1 - bb.x0) / lebar,
        tinggi: (bb.y1 - bb.y0) / tinggi,
        yakin: l.confidence,
      });
    }
    baris.sort((a, b) => a.y - b.y || a.x - b.x);
    return { baris, lebarGambar: lebar, tinggiGambar: tinggi };
  }

  // ---------------------------------------------------------------------------
  // PRA-PEMROSESAN GAMBAR (murni, tanpa DOM, bisa diuji di Node)
  // Foto slide dari HP sering redup, miring cahayanya, kecil, atau judulnya putih
  // di atas latar gelap. Tesseract jauh lebih akurat pada gambar abu-abu
  // berkontras tinggi dengan teks gelap di atas latar terang.
  // ---------------------------------------------------------------------------

  /** RGBA → abu-abu (luma), satu byte per piksel. */
  function keAbuAbu(rgba) {
    const n = rgba.length >> 2;
    const abu = new Uint8ClampedArray(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      abu[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
    }
    return abu;
  }

  /** Persentil bawah/atas dari histogram abu-abu. */
  function batasKontras(abu, persenBawah, persenAtas) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < abu.length; i++) hist[abu[i]]++;
    const batasB = abu.length * persenBawah;
    const batasA = abu.length * persenAtas;
    let jml = 0;
    let rendah = 0;
    let tinggi = 255;
    for (let v = 0; v < 256; v++) {
      jml += hist[v];
      if (jml <= batasB) rendah = v;
      if (jml >= batasA) {
        tinggi = v;
        break;
      }
    }
    return { rendah, tinggi };
  }

  /** Naikkan kontras: regangkan rentang 1%–99% menjadi 0–255 (di tempat). */
  function regangkanKontras(abu) {
    const { rendah, tinggi } = batasKontras(abu, 0.01, 0.99);
    if (tinggi - rendah < 8) return abu; // gambar polos: biarkan
    const skala = 255 / (tinggi - rendah);
    for (let i = 0; i < abu.length; i++) abu[i] = (abu[i] - rendah) * skala;
    return abu;
  }

  /** Rata-rata kecerahan (0–255). */
  function rataKecerahan(abu) {
    let s = 0;
    for (let i = 0; i < abu.length; i++) s += abu[i];
    return abu.length ? s / abu.length : 255;
  }

  /** Latar gelap (mis. judul putih di slide gelap atau papan hitam) → versi terbalik dicoba lebih dulu. */
  function latarGelap(abu) {
    return rataKecerahan(abu) < 110;
  }

  /** Balik warna: putih ↔ hitam (salinan baru). */
  function balikWarna(abu) {
    const hasil = new Uint8ClampedArray(abu.length);
    for (let i = 0; i < abu.length; i++) hasil[i] = 255 - abu[i];
    return hasil;
  }

  /** Abu-abu → RGBA (untuk digambar kembali ke kanvas). */
  function abuKeRgba(abu, rgba) {
    const out = rgba || new Uint8ClampedArray(abu.length * 4);
    for (let i = 0, j = 0; i < abu.length; i++, j += 4) {
      out[j] = out[j + 1] = out[j + 2] = abu[i];
      out[j + 3] = 255;
    }
    return out;
  }

  /**
   * Skala gambar: foto kecil diperbesar (teks kecil sulit dibaca Tesseract),
   * foto besar diperkecil agar hemat memori.
   */
  function hitungSkala(lebar, tinggi, sisiMin, sisiMaks) {
    const sisi = Math.max(lebar, tinggi);
    if (sisi < sisiMin) return Math.min(3, sisiMin / sisi);
    if (sisi > sisiMaks) return sisiMaks / sisi;
    return 1;
  }

  /**
   * Siapkan gambar untuk OCR: perbesar/perkecil, ubah ke abu-abu, naikkan kontras.
   * Mengembalikan versi normal dan versi terbalik (dibuat hanya bila diminta).
   */
  async function siapkanGambar(berkas, o) {
    let bmp;
    try {
      bmp = await createImageBitmap(berkas, { imageOrientation: 'from-image' });
    } catch (e) {
      bmp = await createImageBitmap(berkas);
    }
    const skala = hitungSkala(bmp.width, bmp.height, o.sisiMin, o.sisiMaks);
    const w = Math.max(1, Math.round(bmp.width * skala));
    const h = Math.max(1, Math.round(bmp.height * skala));
    const kanvas = document.createElement('canvas');
    kanvas.width = w;
    kanvas.height = h;
    const ctx = kanvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();

    const data = ctx.getImageData(0, 0, w, h);
    const abu = regangkanKontras(keAbuAbu(data.data));
    const keBlob = async (piksel) => {
      abuKeRgba(piksel, data.data);
      ctx.putImageData(data, 0, 0);
      return new Promise((ok) => kanvas.toBlob(ok, 'image/png'));
    };
    return {
      lebar: w,
      tinggi: h,
      gelap: latarGelap(abu),
      normal: () => keBlob(abu),
      terbalik: () => keBlob(balikWarna(abu)),
    };
  }

  // ---------------------------------------------------------------------------
  // MEMILIH & MENGGABUNG HASIL BEBERAPA VERSI GAMBAR
  // ---------------------------------------------------------------------------
  const jumlahKata = (t) => String(t || '').split(/\s+/).filter((k) => /[A-Za-z0-9]{2,}/.test(k)).length;

  /** Nilai mutu hasil OCR: banyak kata yang dibaca dengan yakin. */
  function skorHasil(hasil) {
    let s = 0;
    for (const b of hasil.baris) if ((b.yakin ?? 0) >= 50) s += jumlahKata(b.teks) * (b.yakin / 100);
    return s;
  }

  /** Rata-rata keyakinan hasil (berbobot panjang teks), 0–100. */
  function rataYakin(hasil) {
    let s = 0;
    let n = 0;
    for (const b of hasil.baris) {
      const p = b.teks.length;
      s += (b.yakin ?? 0) * p;
      n += p;
    }
    return n ? s / n : 0;
  }

  function tumpang(a, b) {
    const x = Math.max(0, Math.min(a.x + a.lebar, b.x + b.lebar) - Math.max(a.x, b.x));
    const y = Math.max(0, Math.min(a.y + a.tinggi, b.y + b.tinggi) - Math.max(a.y, b.y));
    const luas = Math.min(a.lebar * a.tinggi, b.lebar * b.tinggi) || 1e-9;
    return (x * y) / luas;
  }

  /**
   * Gabungkan hasil versi normal dan terbalik: ambil hasil terbaik, lalu tambahkan
   * baris yakin dari versi lain yang tidak bertumpang tindih. Contoh: slide terang
   * dengan pita judul gelap; isi terbaca di versi normal, judul di versi terbalik.
   */
  function gabungHasil(utama, lain, ambangYakin) {
    const ambang = ambangYakin ?? 75;
    const baris = [...utama.baris];
    for (const b of lain.baris) {
      if ((b.yakin ?? 0) < ambang || jumlahKata(b.teks) < 1) continue;
      const bentrok = baris.findIndex((a) => tumpang(a, b) > 0.3);
      if (bentrok < 0) baris.push(b);
      else if ((baris[bentrok].yakin ?? 0) + 15 < b.yakin) baris[bentrok] = b;
    }
    baris.sort((a, b) => a.y - b.y || a.x - b.x);
    return { ...utama, baris };
  }

  /** Siapkan mesin OCR (sekali saja). Mencoba berkas lokal dahulu, lalu CDN. */
  function siapkan() {
    if (penyediaTest) return Promise.resolve();
    if (janjiSiap) return janjiSiap;
    janjiSiap = (async () => {
      if (typeof root.Tesseract === 'undefined') {
        pendengarStatus({ tahap: 'muat-mesin', pesan: 'Memuat mesin pembaca teks…' });
        if (await adaBerkas(LOKAL.skrip)) {
          await muatSkrip(LOKAL.skrip);
          sumber = 'lokal';
        } else {
          await muatSkrip(CDN.skrip);
          sumber = 'cdn';
        }
      } else if (!sumber) {
        sumber = 'cdn';
      }
      const lokal = sumber === 'lokal';
      const alamat = lokal ? LOKAL : CDN;
      pendengarStatus({ tahap: 'muat-bahasa', pesan: 'Mengunduh data bahasa (sekali saja, ±15 MB)…' });
      pekerja = await root.Tesseract.createWorker('ind+eng', 1, {
        workerPath: alamat.worker,
        corePath: alamat.core,
        langPath: alamat.bahasa,
        gzip: !lokal,
        logger: (m) => {
          if (m && m.status === 'loading language traineddata') {
            pendengarStatus({ tahap: 'muat-bahasa', pesan: 'Mengunduh data bahasa…', kemajuan: m.progress });
          }
        },
      });
      pendengarStatus({ tahap: 'siap', pesan: 'Mesin pembaca teks siap.' });
    })().catch((e) => {
      janjiSiap = null;
      pekerja = null;
      throw e;
    });
    return janjiSiap;
  }

  /**
   * Baca teks dari satu berkas gambar.
   * 1. Gambar dipra-proses (abu-abu, kontras, ukuran).
   * 2. Versi yang paling mungkin dibaca lebih dulu (terbalik bila latarnya gelap).
   * 3. Bila hasil kurang yakin, versi lainnya ikut dibaca lalu digabung.
   */
  async function baca(berkas, opsi) {
    if (penyediaTest) return penyediaTest(berkas);
    const o = Object.assign({ sisiMin: 1600, sisiMaks: 2200, cukupYakin: 80, cobaTerbalik: true }, opsi);
    await siapkan();
    const g = await siapkanGambar(berkas, o);
    const urutan = g.gelap ? ['terbalik', 'normal'] : ['normal', 'terbalik'];
    const bacaVersi = async (versi) => {
      const blob = await g[versi]();
      const { data } = await pekerja.recognize(blob, {}, { blocks: true, text: true });
      const hasil = dariHasilTesseract(data, g.lebar, g.tinggi);
      hasil.versi = versi;
      return hasil;
    };

    let hasil = await bacaVersi(urutan[0]);
    const kurangYakin = rataYakin(hasil) < o.cukupYakin || skorHasil(hasil) < 3;
    if (o.cobaTerbalik && kurangYakin) {
      const kedua = await bacaVersi(urutan[1]);
      const [utama, lain] = skorHasil(kedua) > skorHasil(hasil) ? [kedua, hasil] : [hasil, kedua];
      hasil = gabungHasil(utama, lain);
    }
    hasil.rataYakin = rataYakin(hasil);
    return hasil;
  }

  async function matikan() {
    if (pekerja) {
      try {
        await pekerja.terminate();
      } catch (e) {
        /* abaikan */
      }
    }
    pekerja = null;
    janjiSiap = null;
  }

  return {
    siapkan,
    baca,
    matikan,
    setStatus,
    pasangPenyedia,
    dariHasilTesseract,
    // pra-pemrosesan (diekspor untuk pengujian)
    keAbuAbu,
    regangkanKontras,
    rataKecerahan,
    latarGelap,
    balikWarna,
    abuKeRgba,
    hitungSkala,
    skorHasil,
    rataYakin,
    gabungHasil,
    CDN,
    LOKAL,
    VERSI,
  };
});
