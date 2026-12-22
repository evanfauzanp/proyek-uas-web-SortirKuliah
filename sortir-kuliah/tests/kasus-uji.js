/**
 * kasus-uji.js
 * Kumpulan kasus uji untuk logika inti SortirKuliah.
 * Dipakai oleh uji.html (browser) dan tests/jalankan-uji.js (Node.js).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirKasusUji = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Susun JPEG mini berisi EXIF DateTimeOriginal (untuk menguji pembaca EXIF). */
  function jpegDenganExif(teksWaktu, bigEndian) {
    const le = !bigEndian;
    const ascii = teksWaktu + '\0'; // 20 byte
    // Tata letak TIFF: header(8) | IFD0(2+12+4=18) | ExifIFD(2+12+4=18) | string(20)
    const tiff = new ArrayBuffer(8 + 18 + 18 + 20);
    const v = new DataView(tiff);
    v.setUint16(0, le ? 0x4949 : 0x4d4d);
    v.setUint16(2, 42, le);
    v.setUint32(4, 8, le); // IFD0 di offset 8
    // IFD0: 1 entri → pointer Exif IFD
    v.setUint16(8, 1, le);
    v.setUint16(10, 0x8769, le);
    v.setUint16(12, 4, le); // LONG
    v.setUint32(14, 1, le);
    v.setUint32(18, 26, le); // Exif IFD di offset 26
    v.setUint32(22, 0, le);
    // Exif IFD: 1 entri → DateTimeOriginal
    v.setUint16(26, 1, le);
    v.setUint16(28, 0x9003, le);
    v.setUint16(30, 2, le); // ASCII
    v.setUint32(32, 20, le);
    v.setUint32(36, 44, le); // string di offset 44
    v.setUint32(40, 0, le);
    for (let i = 0; i < 20; i++) v.setUint8(44 + i, ascii.charCodeAt(i));

    const isiApp1 = 2 + 6 + tiff.byteLength; // panjang segmen termasuk 2 byte panjang
    const out = new Uint8Array(2 + 2 + isiApp1 + 2);
    const o = new DataView(out.buffer);
    out.set([0xff, 0xd8, 0xff, 0xe1]);
    o.setUint16(4, isiApp1);
    out.set([0x45, 0x78, 0x69, 0x66, 0, 0], 6);
    out.set(new Uint8Array(tiff), 12);
    out.set([0xff, 0xd9], 12 + tiff.byteLength);
    return out.buffer;
  }

  function jalankanUji(api) {
    const { Exif, Waktu, Klasifikasi, Zip } = api;
    const hasil = [];
    const uji = (nama, fn) => {
      try {
        const pesan = fn();
        hasil.push({ nama, lulus: pesan === true, pesan: pesan === true ? '' : String(pesan) });
      } catch (e) {
        hasil.push({ nama, lulus: false, pesan: e.message });
      }
    };
    const sama = (a, b) => (a === b ? true : `diharapkan ${JSON.stringify(b)}, didapat ${JSON.stringify(a)}`);
    const iso = (d) => (d ? `${Klasifikasi.keTanggalIso(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}` : null);

    // ---------- Pola nama berkas ----------
    const kasusNama = [
      ['IMG_20261020_093512.jpg', '2026-10-20 09:35:12'],
      ['Screenshot_20261020-093512_Chrome.jpg', '2026-10-20 09:35:12'],
      ['Screenshot_2026-10-20-09-35-12-123_com.miui.home.jpg', '2026-10-20 09:35:12'],
      ['Screenshot 2026-10-20 at 09.35.12.png', '2026-10-20 09:35:12'],
      ['Screen Shot 2026-10-20 at 9.35.12 PM.png', '2026-10-20 21:35:12'],
      ['PXL_20261020_093512345.jpg', '2026-10-20 09:35:12'],
      ['IMG_20261340_093512.jpg', null], // bulan 13: tidak valid
      ['catatan kuliah.jpg', null],
    ];
    for (const [nama, harap] of kasusNama) {
      uji(`Nama berkas "${nama}"`, () => {
        const h = Waktu.bacaWaktuNamaFile(nama);
        return sama(h && h.waktu ? iso(h.waktu) : null, harap);
      });
    }
    uji('Kiriman WhatsApp "IMG-20261020-WA0012.jpg" ditandai kiriman', () => sama(Waktu.bacaWaktuNamaFile('IMG-20261020-WA0012.jpg').kiriman, true));
    uji('Kiriman WhatsApp "WhatsApp Image 2026-10-20 at 09.35.12.jpeg" ditandai kiriman', () =>
      sama(Waktu.bacaWaktuNamaFile('WhatsApp Image 2026-10-20 at 09.35.12.jpeg').kiriman, true)
    );

    // ---------- Keputusan sumber waktu ----------
    const sekarang = new Date(2026, 9, 20, 18, 0, 0).getTime();
    uji('EXIF diutamakan daripada nama berkas', () => {
      const exif = new Date(2026, 9, 19, 8, 0, 0);
      const h = Waktu.tentukanWaktu({ exif, nama: 'IMG_20261020_093512.jpg', lastModified: 0, dipilihPada: sekarang, sekarang });
      return sama(`${h.sumber} ${iso(h.waktu)}`, 'exif 2026-10-19 08:00:00');
    });
    uji('Tanggal berkas = saat dipilih → tidak dipakai', () => {
      const h = Waktu.tentukanWaktu({ exif: null, nama: 'image.jpg', lastModified: sekarang - 5000, dipilihPada: sekarang, sekarang });
      return sama(h.waktu, null);
    });
    uji('Tanggal berkas lama dipakai sebagai perkiraan', () => {
      const lm = new Date(2026, 9, 19, 8, 5, 0).getTime();
      const h = Waktu.tentukanWaktu({ exif: null, nama: 'image.jpg', lastModified: lm, dipilihPada: sekarang, sekarang });
      return sama(h.sumber, 'tanggal-file');
    });
    uji('Foto kiriman WA tanpa EXIF → tanpa waktu', () => {
      const h = Waktu.tentukanWaktu({ exif: null, nama: 'IMG-20261019-WA0003.jpg', lastModified: new Date(2026, 9, 19, 8, 5).getTime(), dipilihPada: sekarang, sekarang });
      return sama(`${h.waktu}|${h.kiriman}`, 'null|true');
    });

    // ---------- Pembaca EXIF ----------
    uji('EXIF little-endian (II) terbaca', () => sama(iso(Exif.dariBuffer(jpegDenganExif('2026:10:19 08:15:30'))), '2026-10-19 08:15:30'));
    uji('EXIF big-endian (MM) terbaca', () => sama(iso(Exif.dariBuffer(jpegDenganExif('2026:10:19 08:15:30', true))), '2026-10-19 08:15:30'));
    uji('EXIF kosong "0000:00:00 00:00:00" ditolak', () => sama(Exif.dariBuffer(jpegDenganExif('0000:00:00 00:00:00')), null));
    uji('Berkas bukan gambar tidak membuat error', () => sama(Exif.dariBuffer(new Uint8Array([1, 2, 3, 4, 5]).buffer), null));

    // ---------- Minggu ke-n ----------
    uji('Minggu pertama = minggu tanggal mulai', () => sama(Klasifikasi.mingguKe('2026-09-07', '2026-09-07'), 1));
    uji('Hari Minggu masih minggu yang sama', () => sama(Klasifikasi.mingguKe('2026-09-13', '2026-09-07'), 1));
    uji('Senin berikutnya = minggu ke-2', () => sama(Klasifikasi.mingguKe('2026-09-14', '2026-09-07'), 2));
    uji('Mulai hari Rabu tetap dihitung per Senin', () => sama(Klasifikasi.mingguKe('2026-09-14', '2026-09-09'), 2));
    uji('19 Oktober 2026 = minggu ke-7', () => sama(Klasifikasi.mingguKe('2026-10-19', '2026-09-07'), 7));

    // ---------- Validasi jadwal ----------
    uji('Jam selesai sebelum jam mulai ditolak', () =>
      sama(Klasifikasi.siapkanJadwal([{ matkul: 'A', hari: 1, mulai: '10:00', selesai: '09:00' }]).sesi.length, 0)
    );
    uji('Nama mata kuliah dirapikan', () =>
      sama(Klasifikasi.siapkanJadwal([{ matkul: '  Bahasa   Inggris ', hari: 4, mulai: '13:00', selesai: '14:40' }]).sesi[0].matkul, 'Bahasa Inggris')
    );
    uji('Jadwal bertabrakan diberi peringatan', () => {
      const r = Klasifikasi.siapkanJadwal([
        { matkul: 'A', hari: 1, mulai: '08:00', selesai: '10:00' },
        { matkul: 'B', hari: 1, mulai: '09:00', selesai: '11:00' },
      ]);
      return sama(r.masalah.length, 1);
    });

    // ---------- Klasifikasi ----------
    const { sesi } = Klasifikasi.siapkanJadwal([
      { id: 'ct', matkul: 'Computational Thinking', hari: 1, mulai: '07:30', selesai: '09:10' },
      { id: 'pc', matkul: 'Pancasila', hari: 1, mulai: '09:20', selesai: '11:00' },
    ]);
    const atur = { mulaiKuliah: '2026-09-07', toleransiMenit: 10, libur: ['2026-10-26'] };
    const kls = (d) => Klasifikasi.klasifikasiFoto(d, sesi, atur);
    uji('Senin 08.00 → Computational Thinking minggu 7', () => {
      const h = kls(new Date(2026, 9, 19, 8, 0));
      return sama(`${h.status}|${h.matkul}|${h.minggu}`, 'cocok|Computational Thinking|7');
    });
    uji('Senin 09.13 (toleransi) → Computational Thinking', () => sama(kls(new Date(2026, 9, 19, 9, 13)).matkul, 'Computational Thinking'));
    uji('Senin 09.18 (toleransi) → Pancasila', () => sama(kls(new Date(2026, 9, 19, 9, 18)).matkul, 'Pancasila'));
    uji('Senin 11.30 → di luar jam kuliah', () => sama(kls(new Date(2026, 9, 19, 11, 30)).status, 'lainnya'));
    uji('Selasa 08.00 (tidak ada jadwal) → di luar jam kuliah', () => sama(kls(new Date(2026, 9, 20, 8, 0)).status, 'lainnya'));
    uji('Tanggal libur → di luar jam kuliah', () => sama(kls(new Date(2026, 9, 26, 8, 0)).status, 'lainnya'));
    uji('Sebelum kuliah dimulai → di luar jam kuliah', () => sama(kls(new Date(2026, 7, 31, 8, 0)).status, 'lainnya'));
    uji('Tanpa waktu → perlu dicek', () => sama(kls(null).status, 'perlu-dicek'));

    // ---------- ZIP ----------
    uji('CRC-32 standar ("123456789" = CBF43926)', () => {
      const u8 = new Uint8Array([...'123456789'].map((c) => c.charCodeAt(0)));
      return sama(Zip.crc32(u8).toString(16).toUpperCase(), 'CBF43926');
    });
    uji('Nama folder dibersihkan dari karakter terlarang', () => sama(Zip.namaAman('Kalkulus I/II: "Dasar"'), 'Kalkulus I-II- -Dasar-'));


    // ---------- AI: ANALISIS ISI FOTO (data OCR buatan, tanpa mesin OCR) ----------
    if (api.Ai) {
      const AI = api.Ai;
      const L = (teks, y, tinggi, yakin) => ({ teks, y, tinggi, yakin: yakin ?? 90 });
      const slide = (judul, ...isi) => ({
        baris: [L(judul, 0.05, 0.09), ...isi.map((t, i) => L(t, 0.3 + i * 0.1, 0.04))],
      });
      const matkul = ['Computational Thinking', 'Pancasila', 'Matematika Dasar', 'Algoritma dan Pemrograman', 'Pengantar Studi Islam'];
      const ctx = { semuaMatkul: matkul, kataKunci: {} };

      uji('AI Extract: judul diambil dari tulisan terbesar, awalan "Pertemuan 6:" dibuang', () => {
        const a = AI.analisisIsi(slide('Pertemuan 6: Dekomposisi Masalah', 'Memecah masalah besar menjadi bagian kecil', 'Setiap bagian lebih mudah diselesaikan'));
        return sama(a.judul, 'Dekomposisi Masalah');
      });
      uji('AI Extract: teks sedikit atau tidak yakin → tidak terbaca', () => {
        const a = AI.analisisIsi({ baris: [L('xx', 0.1, 0.05, 20), L('~', 0.5, 0.05, 30)] });
        return sama(a.terbaca, false) === true && sama(AI.buatCaption(a), null);
      });
      uji('AI Caption: format "Slide: judul"', () => sama(AI.buatCaption(AI.analisisIsi(slide('Abstraksi', 'Fokus pada informasi penting', 'Abaikan detail'))), 'Slide: Abstraksi'));
      uji('AI Caption: tanpa judul → "Materi: istilah"', () => {
        const a = AI.analisisIsi({ baris: [L('Variabel dan tipe data integer', 0.3, 0.04), L('Perulangan memakai loop', 0.4, 0.04), L('Percabangan if else', 0.5, 0.04)] });
        return a.judul === null && /^Materi: /.test(AI.buatCaption(a));
      });
      uji('AI Anomali: isi Fiqih pada jam Algoritma → tidak cocok', () => {
        const a = AI.analisisIsi(slide('Thaharah: Wudhu dan Tayamum', 'Rukun wudhu dan hadas', 'Hukum fiqih ibadah shalat'));
        return sama(AI.bandingkanDenganMatkul(a, 'Algoritma dan Pemrograman', ctx).nilai, 'tidak-cocok');
      });
      uji('AI Anomali: isi pemrograman pada jam Algoritma → cocok', () => {
        const a = AI.analisisIsi(slide('Percabangan if else', 'Variabel dan tipe data', 'Kondisi menentukan alur program'));
        return sama(AI.bandingkanDenganMatkul(a, 'Algoritma dan Pemrograman', ctx).nilai, 'cocok');
      });
      uji('AI Anomali: judul menyebut mata kuliah lain → tidak cocok', () => {
        const a = AI.analisisIsi(slide('Pancasila', 'Materi hari ini', 'Diskusi kelompok'));
        return sama(AI.bandingkanDenganMatkul(a, 'Matematika Dasar', ctx).nilai, 'tidak-cocok');
      });
      uji('AI Anomali: foto tanpa teks ditandai, tangkapan layar ditandai', () => {
        const kosong = { nama: 'IMG_1.jpg', ai: AI.analisisIsi({ baris: [] }), matkul: 'Pancasila' };
        const ss = { nama: 'Screenshot_20261012-083512_Chrome.png', ai: AI.analisisIsi(slide('Pola', 'Mencari kesamaan pola', 'Pola dipakai ulang')), matkul: 'Computational Thinking' };
        return sama(AI.anomaliFoto(kosong, ctx)[0].kode, 'tanpa-teks') && sama(AI.anomaliFoto(ss, ctx)[0].kode, 'tangkapan-layar');
      });
      uji('AI Anomali: slide biasa tidak dianggap anomali', () => {
        const f = { nama: 'IMG_2.jpg', ai: AI.analisisIsi(slide('Dekomposisi', 'Memecah masalah besar', 'Algoritma dan pemrograman')), matkul: 'Computational Thinking' };
        return sama(AI.anomaliFoto(f, ctx).length, 0);
      });
      uji('AI Organize: foto tanpa waktu diusulkan ke mata kuliah dari isinya', () => {
        const a = AI.analisisIsi(slide('Perulangan for dan while', 'Loop mengulang perintah program', 'Algoritma dan pemrograman dasar'));
        const u = AI.usulanMatkul(a, matkul, ctx);
        return !!u && sama(u.matkul, 'Algoritma dan Pemrograman');
      });
      uji('AI Organize: isi tidak jelas → tidak ada usulan', () => sama(AI.usulanMatkul(AI.analisisIsi(slide('Catatan', 'Beli buku', 'Fotokopi')), matkul, ctx), null));
      uji('AI Categorize: topik lanjutan mewarisi judul slide sebelumnya', () => {
        const mk = (id, jam, ai) => ({ id, status: 'cocok', matkul: 'Computational Thinking', waktu: new Date(2026, 9, 12, 8, jam), ai });
        const a = AI.analisisIsi(slide('Abstraksi', 'Fokus pada informasi penting', 'Abaikan detail'));
        const lanjut = AI.analisisIsi({ baris: [L('Contoh peta jalur bus', 0.3, 0.04), L('Hanya halte dan rute', 0.4, 0.04), L('Tanpa gambar gedung', 0.5, 0.04)] });
        const t = AI.tetapkanTopik([mk('a', 0, a), mk('b', 10, lanjut), mk('c', 59, lanjut)]);
        return sama(t.get('a').topik, 'Abstraksi') && sama(t.get('b').sumber, 'lanjutan') && sama(t.get('c').topik, null);
      });
      uji('AI Categorize: judul yang hanya mengulang nama mata kuliah bukan topik', () => sama(AI.namaTopik({ judul: 'Pancasila' }, 'Pancasila'), null));
      uji('AI Caption: pencarian kata kunci pada caption/istilah/teks', () => {
        const f = { nama: 'a.jpg', matkul: 'Computational Thinking', caption: 'Slide: Dekomposisi', ai: AI.analisisIsi(slide('Dekomposisi', 'Memecah masalah besar')) };
        return AI.cocokPencarian(f, 'dekomposisi') && AI.cocokPencarian(f, 'memecah besar') && !AI.cocokPencarian(f, 'wudhu');
      });
      uji('AI Caption: judul kurang yakin → tidak dijadikan caption maupun topik', () => {
        const a = AI.analisisIsi({ baris: [L('Dekomposisi Masalah', 0.05, 0.09, 52), L('Memecah masalah besar menjadi kecil', 0.3, 0.04, 58), L('Setiap bagian lebih mudah', 0.4, 0.04, 55)] });
        return sama(a.judul, 'Dekomposisi Masalah') && sama(AI.buatCaption(a), null) && sama(AI.namaTopik(a, 'Computational Thinking'), null);
      });
      uji('AI Caption: teks sampah OCR (yakin tinggi tapi tidak wajar) → tidak dijadikan caption', () => {
        const a = AI.analisisIsi({ baris: [L('Wwqx tnrnm lllk', 0.05, 0.09, 88), L('Bcdfg hjklm rrrr', 0.3, 0.04, 85), L('Zxcvb nmqwr', 0.4, 0.04, 82)] });
        return sama(AI.buatCaption(a), null);
      });
      uji('AI Caption: tidak yakin → caption aman dari jadwal + tanda "isi belum terbaca"', () => {
        const ai = AI.analisisIsi({ baris: [L('xx', 0.1, 0.05, 20)] });
        const c = AI.susunCaption({ ai, matkul: 'Computational Thinking', minggu: 6, waktu: new Date(2026, 9, 12, 7, 45) });
        return sama(c.teks, 'Computational Thinking, Minggu 6, Senin 07.45') && sama(c.sumber, 'jadwal') && sama(c.belumTerbaca, true);
      });
      uji('AI Caption: caption aman tanpa mata kuliah memakai tanggal', () =>
        sama(AI.captionJadwal({ waktu: new Date(2026, 9, 12, 7, 45) }), 'Senin, 12 Okt 2026 07.45') && sama(AI.captionJadwal({}), 'Foto tanpa keterangan waktu'));
      uji('AI Caption: caption yang diedit pengguna selalu diutamakan', () => {
        const ai = AI.analisisIsi(slide('Abstraksi', 'Fokus pada informasi penting', 'Abaikan detail'));
        const c = AI.susunCaption({ ai, captionPengguna: '  Abstraksi: contoh peta bus ', matkul: 'Computational Thinking' });
        return sama(c.teks, 'Abstraksi: contoh peta bus') && sama(c.sumber, 'pengguna') && sama(c.belumTerbaca, false)
          && sama(AI.susunCaption({ ai, matkul: 'Computational Thinking' }).sumber, 'ai');
      });
      uji('AI: rasio kata wajar membedakan teks asli dan sampah OCR', () =>
        AI.rasioKataWajar('Variabel dan tipe data SQL') === 1 && AI.rasioKataWajar('Wwqx tnrnm lllk 3a9Z') < 0.3);
      uji('AI: jenis berkas (kamera, WhatsApp, tangkapan layar)', () =>
        sama([AI.jenisBerkas('IMG_20261012_074510.jpg'), AI.jenisBerkas('IMG-20261015-WA0007.jpg'), AI.jenisBerkas('Screenshot_20261012-083512_Chrome.png')].join('|'), 'kamera|kiriman-wa|tangkapan-layar'));
    }
    if (api.Ocr) {
      const O = api.Ocr;
      uji('OCR Pra-proses: RGBA → abu-abu (hitam-putih)', () => {
        const abu = O.keAbuAbu(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]));
        return sama([...abu].join(','), '255,0,76');
      });
      uji('OCR Pra-proses: kontras dinaikkan (rentang redup diregangkan ke 0–255)', () => {
        const abu = new Uint8ClampedArray(200);
        for (let i = 0; i < 200; i++) abu[i] = i < 100 ? 100 : 160;
        O.regangkanKontras(abu);
        return sama(abu[0], 0) && sama(abu[199], 255);
      });
      uji('OCR Pra-proses: latar gelap terdeteksi dan versi terbalik dibuat', () => {
        const gelap = new Uint8ClampedArray(100).fill(30);
        const terang = new Uint8ClampedArray(100).fill(230);
        return O.latarGelap(gelap) && !O.latarGelap(terang) && sama(O.balikWarna(gelap)[0], 225);
      });
      uji('OCR Pra-proses: foto kecil diperbesar, foto besar diperkecil', () =>
        sama(O.hitungSkala(800, 600, 1600, 2200), 2) && sama(O.hitungSkala(400, 300, 1600, 2200), 3) && sama(O.hitungSkala(4400, 3300, 1600, 2200), 0.5) && sama(O.hitungSkala(1800, 1200, 1600, 2200), 1));
      uji('OCR Gabung: judul putih (versi terbalik) + isi (versi normal) digabung', () => {
        const B = (teks, y, yakin) => ({ teks, x: 0.1, y, lebar: 0.8, tinggi: 0.06, yakin });
        const normal = { baris: [B('Memecah masalah besar', 0.4, 88), B('Bagian kecil lebih mudah', 0.5, 86)] };
        const terbalik = { baris: [B('Dekomposisi', 0.05, 91), B('M3m3c4h', 0.4, 30)] };
        const g = O.gabungHasil(normal, terbalik);
        return sama(g.baris.map((b) => b.teks).join('|'), 'Dekomposisi|Memecah masalah besar|Bagian kecil lebih mudah');
      });
    }
    if (api.Simpan) {
      const S = api.Simpan;
      uji('Arsip Foto: keRekaman → dariRekaman mempertahankan waktu, caption, dan status manual', () => {
        const w = new Date(2026, 9, 8, 7, 45);
        const asli = {
          id: 'f1-abc',
          file: { name: 'IMG_20261008_074500.jpg', size: 1234 },
          nama: 'IMG_20261008_074500.jpg',
          kunci: '1234|1',
          waktu: w,
          sumber: 'nama-file',
          kiriman: false,
          alasanWaktu: '',
          tanggalKiriman: null,
          ditambahPada: 1760000000000,
          status: 'cocok',
          matkul: 'Computational Thinking',
          sesiId: 's1',
          minggu: 5,
          alasan: 'Tepat di jam kuliah.',
          manual: true,
          captionPengguna: 'Catatan pertemuan 5',
          caption: 'Catatan pertemuan 5',
          captionSumber: 'pengguna',
          captionBelumTerbaca: false,
          topik: 'Dekomposisi',
          topikSumber: 'judul',
          anomali: [],
          usulan: null,
        };
        const rec = S.keRekaman(asli);
        const pulih = S.dariRekaman(rec);
        return sama(typeof rec.waktu, 'number')
          && pulih.waktu instanceof Date
          && sama(pulih.waktu.getTime(), w.getTime())
          && sama(pulih.matkul, 'Computational Thinking')
          && sama(pulih.captionPengguna, 'Catatan pertemuan 5')
          && sama(pulih.manual, true)
          && sama(pulih.thumb, null);
      });
    }
    return hasil;
  }

  return { jalankanUji, jpegDenganExif };
});
