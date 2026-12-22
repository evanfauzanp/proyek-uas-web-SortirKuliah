/**
 * ai-isi.js
 * Otak "analisis isi foto" SortirKuliah. Modul ini murni (tanpa DOM) sehingga
 * bisa diuji di Node.js. Masukannya adalah hasil OCR (baris teks + ukuran),
 * keluarannya keputusan: judul, istilah kunci, caption, topik, dan anomali.
 *
 * Pemetaan ke 5 kartu Microsoft AI Cards:
 *  - Extract information  → analisisIsi()          judul dan istilah kunci dari teks pada foto
 *  - Organize data        → tetapkanTopik(), usulanMatkul()   gabung waktu + jadwal + topik isi
 *  - Detect anomalies     → anomaliFoto()          bukan materi, tanpa teks, isi tidak cocok jadwal
 *  - Categorize images    → kategori isi + namaTopik()        dasar folder Mata Kuliah/Minggu/Topik
 *  - Create image captions→ susunCaption()         "Slide: definisi dekomposisi" hanya bila teks cukup yakin;
 *                                                    jika tidak, caption aman dari jadwal + tanda "isi belum terbaca";
 *                                                    caption yang diedit pengguna selalu diutamakan
 *
 * Semua berjalan di perangkat pengguna. Tidak ada foto atau teks yang dikirim ke server.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SortirAi = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // NORMALISASI TEKS
  // ---------------------------------------------------------------------------
  /** Huruf kecil, tanpa aksen/tanda baca; spasi tunggal. Dipakai untuk semua pencocokan. */
  function normal(s) {
    return String(s ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/['’`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const BERISI = (norm, kata) => ` ${norm} `.includes(` ${kata} `);

  const KATA_UMUM = new Set(
    normal(
      'yang dan di ke dari untuk pada dengan adalah ini itu atau dalam akan dapat juga oleh sebagai karena serta para tidak bisa ' +
        'lebih antara hal saat setiap sebuah suatu dll dst yaitu yakni agar sehingga maka bahwa jika bila ketika setelah sebelum ' +
        'the and for are with that this from have has can will you your not but all any our was were been into than then they ' +
        'materi pertemuan minggu slide halaman bab universitas mata kuliah dosen semester contoh berikut sebagai macam jenis'
    ).split(' ')
  );

  // ---------------------------------------------------------------------------
  // LEKSIKON TOPIK (kamus kata kunci per rumpun mata kuliah)
  // ---------------------------------------------------------------------------
  // alias : kata pada NAMA mata kuliah yang menandakan rumpunnya
  // kata  : istilah yang lazim muncul pada slide/papan tulis rumpun itu
  const LEKSIKON_MENTAH = [
    {
      id: 'informatika',
      nama: 'Informatika / Pemrograman',
      alias: ['pemrograman', 'programming', 'algoritma', 'komputasi', 'computational', 'informatika', 'komputer', 'basis data', 'database', 'jaringan', 'struktur data', 'perangkat lunak', 'software', 'aplikasi', 'applications', 'productivity', 'sistem informasi', 'kecerdasan buatan', 'coding', 'web'],
      kata: ['algoritma', 'pemrograman', 'program', 'variabel', 'tipe data', 'integer', 'string', 'boolean', 'array', 'loop', 'perulangan', 'percabangan', 'kondisi', 'if else', 'fungsi', 'prosedur', 'rekursi', 'kompilasi', 'compiler', 'sintaks', 'syntax', 'debug', 'kode', 'source code', 'pseudocode', 'flowchart', 'diagram alir', 'dekomposisi', 'abstraksi', 'pengenalan pola', 'decomposition', 'abstraction', 'pattern recognition', 'computational thinking', 'berpikir komputasional', 'python', 'java', 'javascript', 'c++', 'html', 'css', 'basis data', 'database', 'sql', 'query', 'jaringan', 'router', 'protokol', 'ip address', 'sistem operasi', 'cpu', 'biner', 'bit', 'byte', 'kecerdasan buatan', 'machine learning', 'internet', 'server', 'browser', 'aplikasi', 'software', 'hardware', 'perangkat keras', 'perangkat lunak', 'canva', 'spreadsheet', 'excel', 'komputer', 'struktur data', 'stack', 'queue', 'pointer', 'class', 'objek', 'function', 'variable', 'looping', 'condition'],
    },
    {
      id: 'matematika',
      nama: 'Matematika',
      alias: ['matematika', 'kalkulus', 'aljabar', 'statistika', 'statistik', 'logika', 'diskrit', 'geometri', 'trigonometri', 'probabilitas'],
      kata: ['himpunan', 'fungsi', 'limit', 'turunan', 'integral', 'diferensial', 'matriks', 'determinan', 'vektor', 'persamaan', 'pertidaksamaan', 'kuadrat', 'polinomial', 'logaritma', 'eksponen', 'trigonometri', 'sinus', 'cosinus', 'tangen', 'barisan', 'deret', 'peluang', 'probabilitas', 'statistika', 'mean', 'median', 'modus', 'varians', 'aljabar', 'geometri', 'bilangan real', 'bilangan', 'kalkulus', 'teorema', 'pembuktian', 'himpunan bagian', 'relasi', 'domain', 'range', 'grafik fungsi', 'akar', 'pangkat', 'faktorial', 'kombinatorika', 'permutasi', 'kombinasi', 'logika proposisi', 'tabel kebenaran', 'implikasi', 'konjungsi', 'disjungsi', 'negasi'],
    },
    {
      id: 'bahasa-indonesia',
      nama: 'Bahasa Indonesia',
      alias: ['bahasa indonesia'],
      kata: ['ejaan', 'puebi', 'kalimat', 'kalimat efektif', 'paragraf', 'kata baku', 'tidak baku', 'diksi', 'kalimat majemuk', 'subjek', 'predikat', 'objek', 'tanda baca', 'huruf kapital', 'imbuhan', 'afiks', 'karya ilmiah', 'makalah', 'kutipan', 'daftar pustaka', 'paragraf deduktif', 'paragraf induktif', 'ide pokok', 'kalimat utama', 'kalimat penjelas', 'resensi', 'surat resmi', 'abstrak', 'sinonim', 'antonim', 'morfologi', 'sintaksis', 'wacana', 'eyd'],
    },
    {
      id: 'bahasa-inggris',
      nama: 'Bahasa Inggris',
      alias: ['bahasa inggris', 'english', 'inggris'],
      kata: ['grammar', 'tense', 'present', 'past', 'future', 'perfect', 'continuous', 'verb', 'noun', 'adjective', 'adverb', 'preposition', 'conjunction', 'vocabulary', 'sentence', 'passive voice', 'active voice', 'conditional', 'modal', 'article', 'pronoun', 'reading', 'listening', 'speaking', 'writing', 'essay', 'comprehension', 'simple present', 'past tense', 'gerund', 'infinitive', 'clause'],
    },
    {
      id: 'bahasa-arab',
      nama: 'Bahasa Arab',
      alias: ['arab', 'arabic', 'bahasa arab'],
      kata: ['mufrodat', 'mufradat', 'nahwu', 'shorof', 'sharaf', 'isim', 'fiil', 'harf', 'mubtada', 'khabar', 'fail', 'maful', 'jumlah ismiyah', 'jumlah filiyah', 'irab', 'nakirah', 'makrifat', 'mudzakkar', 'muannats', 'dhamir', 'mufrad', 'jamak', 'mutsanna', 'arabic', 'scientific sources', 'sumber ilmiah'],
    },
    {
      id: 'agama-islam',
      nama: 'Studi Islam / Fiqih',
      alias: ['islam', 'agama', 'fiqih', 'fikih', 'akidah', 'aqidah', 'tauhid', 'syariah', 'pai', 'ibadah', 'quran', 'hadis', 'tafsir'],
      kata: ['fiqih', 'fikih', 'ibadah', 'thaharah', 'wudhu', 'wudu', 'tayamum', 'najis', 'hadas', 'shalat', 'salat', 'puasa', 'zakat', 'haji', 'umrah', 'akidah', 'aqidah', 'tauhid', 'syirik', 'iman', 'rukun iman', 'rukun islam', 'syariah', 'syariat', 'hukum islam', 'halal', 'haram', 'makruh', 'mubah', 'sunnah', 'wajib', 'quran', 'al quran', 'ayat', 'surah', 'hadis', 'hadits', 'tafsir', 'ushul fiqh', 'ijtihad', 'ijma', 'qiyas', 'mazhab', 'nabi', 'rasulullah', 'sahabat', 'akhlak', 'tasawuf', 'dakwah', 'maqashid', 'fatwa', 'muamalah', 'riba', 'nikah', 'waris', 'jenazah', 'sujud'],
    },
    {
      id: 'pancasila',
      nama: 'Pancasila / Kewarganegaraan',
      alias: ['pancasila', 'kewarganegaraan', 'pkn', 'bela negara'],
      kata: ['pancasila', 'sila', 'ideologi', 'uud 1945', 'undang undang dasar', 'konstitusi', 'kewarganegaraan', 'warga negara', 'demokrasi', 'hak asasi manusia', 'ham', 'bhinneka tunggal ika', 'nkri', 'wawasan nusantara', 'ketahanan nasional', 'geopolitik', 'bpupki', 'ppki', 'proklamasi', 'otonomi daerah', 'negara hukum', 'nasionalisme', 'gotong royong', 'persatuan indonesia', 'kerakyatan', 'keadilan sosial', 'ketuhanan yang maha esa', 'kemanusiaan yang adil dan beradab'],
    },
    {
      id: 'olahraga',
      nama: 'Olahraga / Kebugaran',
      alias: ['olahraga', 'olah raga', 'penjas', 'jasmani', 'kebugaran', 'pertandingan', 'renang', 'sepak bola', 'futsal', 'atletik', 'kesehatan'],
      kata: ['kebugaran', 'kesehatan', 'jasmani', 'olahraga', 'latihan', 'pemanasan', 'pendinginan', 'vo2max', 'denyut nadi', 'frekuensi', 'intensitas', 'durasi', 'kardio', 'otot', 'daya tahan', 'kelincahan', 'kelentukan', 'keseimbangan', 'peraturan', 'pertandingan', 'wasit', 'turnamen', 'klasemen', 'sistem gugur', 'round robin', 'kompetisi', 'atlet', 'cabang olahraga', 'renang', 'gaya bebas', 'lintasan', 'asian games', 'nutrisi', 'gizi', 'hidrasi', 'cedera', 'rockport', 'balke'],
    },
    {
      id: 'fisika',
      nama: 'Fisika',
      alias: ['fisika'],
      kata: ['gaya', 'massa', 'percepatan', 'newton', 'energi kinetik', 'energi potensial', 'usaha', 'momentum', 'impuls', 'gerak lurus', 'gerak parabola', 'gravitasi', 'tekanan', 'fluida', 'suhu', 'kalor', 'listrik', 'arus listrik', 'tegangan', 'hambatan', 'medan magnet', 'gelombang', 'optik', 'lensa', 'cahaya', 'termodinamika', 'hukum newton'],
    },
    {
      id: 'kimia',
      nama: 'Kimia',
      alias: ['kimia'],
      kata: ['atom', 'molekul', 'unsur', 'senyawa', 'reaksi', 'ikatan kovalen', 'ikatan ion', 'tabel periodik', 'asam', 'basa', 'larutan', 'mol', 'stoikiometri', 'oksidasi', 'reduksi', 'elektron', 'proton', 'neutron', 'isotop'],
    },
    {
      id: 'biologi',
      nama: 'Biologi',
      alias: ['biologi'],
      kata: ['sel', 'jaringan', 'organ', 'dna', 'rna', 'gen', 'kromosom', 'mitosis', 'meiosis', 'fotosintesis', 'respirasi', 'ekosistem', 'evolusi', 'taksonomi', 'enzim', 'protein', 'mitokondria', 'kloroplas', 'organisme'],
    },
    {
      id: 'ekonomi',
      nama: 'Ekonomi / Manajemen',
      alias: ['ekonomi', 'manajemen', 'akuntansi', 'bisnis', 'kewirausahaan'],
      kata: ['permintaan', 'penawaran', 'harga', 'pasar', 'inflasi', 'pdb', 'laba', 'rugi', 'aset', 'kewajiban', 'modal', 'neraca', 'jurnal', 'biaya', 'anggaran', 'strategi', 'swot', 'marketing', 'kepemimpinan', 'efisiensi', 'akuntansi', 'manajemen', 'kewirausahaan'],
    },
  ];

  const LEKSIKON = LEKSIKON_MENTAH.map((k) => ({
    id: k.id,
    nama: k.nama,
    alias: k.alias.map(normal),
    kata: [...new Set(k.kata.map(normal))],
  }));

  // ---------------------------------------------------------------------------
  // JENIS BERKAS
  // ---------------------------------------------------------------------------
  /** 'tangkapan-layar' | 'kiriman-wa' | 'kamera' berdasarkan nama berkas. */
  function jenisBerkas(nama) {
    const n = String(nama || '');
    if (/(^|[\s_-])(screenshot|screen[\s_-]?shot|tangkapan[\s_-]?layar|scr[\s_-]?\d)/i.test(n)) return 'tangkapan-layar';
    if (/IMG-\d{8}-WA\d+|WhatsApp (Image|Video)/i.test(n)) return 'kiriman-wa';
    return 'kamera';
  }

  // ---------------------------------------------------------------------------
  // KATEGORI MATA KULIAH & ISI
  // ---------------------------------------------------------------------------
  /** Rumpun (id kategori) yang cocok untuk sebuah nama mata kuliah. */
  function kategoriMatkul(nama) {
    const nn = normal(nama);
    return LEKSIKON.filter((k) => k.alias.some((a) => BERISI(nn, a))).map((k) => k.id);
  }

  const KATA_NAMA_UMUM = new Set(['dasar', 'pengantar', 'dan', 'studi', 'for', 'the', 'and', 'introduction', 'basic', 'exploring', 'mata', 'kuliah', 'ilmu', 'teori', 'praktikum']);
  /** Kata bermakna dari nama mata kuliah (dipakai sebagai kata kunci otomatis). */
  function tokenNamaMatkul(nama) {
    return normal(nama)
      .split(' ')
      .filter((t) => t.length >= 5 && !KATA_NAMA_UMUM.has(t) && !KATA_UMUM.has(t));
  }

  /** Hitung kecocokan teks dengan tiap kategori. judulNorm membuat kata di judul bernilai 2. */
  function hitungKategori(teksNorm, judulNorm) {
    const hasil = [];
    for (const k of LEKSIKON) {
      let skor = 0;
      const kata = [];
      for (const kw of k.kata) {
        if (!BERISI(teksNorm, kw)) continue;
        kata.push(kw);
        skor += judulNorm && BERISI(judulNorm, kw) ? 2 : 1;
      }
      if (skor > 0) hasil.push({ id: k.id, nama: k.nama, skor, kata });
    }
    return hasil.sort((a, b) => b.skor - a.skor);
  }

  // ---------------------------------------------------------------------------
  // EKSTRAKSI INFORMASI DARI HASIL OCR  (kartu: Extract information)
  // ---------------------------------------------------------------------------
  function bersihBaris(t) {
    return String(t ?? '')
      .replace(/[\u0000-\u001f]+/g, ' ')
      .replace(/^[\s|_~`'"“”‘’.,;:!\-–—•·*#>@©®«»]+/, '')
      .replace(/^[eo]\s+(?=[A-Z])/, '')
      .replace(/[\s|_~`]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Baris dianggap layak jika cukup yakin dan sebagian besar berisi huruf/angka. */
  function barisLayak(b, ambangYakin) {
    if (!b.teks || b.teks.length < 2) return false;
    if ((b.yakin ?? 100) < ambangYakin) return false;
    const tanpaSpasi = b.teks.replace(/\s/g, '');
    const huruf = (tanpaSpasi.match(/[A-Za-z0-9À-ɏ]/g) || []).length;
    return huruf / tanpaSpasi.length >= 0.55;
  }

  const median = (arr) => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  /** Hapus awalan "Pertemuan 6:", "Bab 2 -", nomor butir; rapikan huruf kapital semua. */
  function rapikanJudul(mentah) {
    let j = bersihBaris(mentah);
    j = j.replace(/^(pertemuan|minggu|week|bab|chapter|materi|topik|slide|sesi)\s*(ke)?[-\s]*\d+\s*[:.\-–—)]*\s*/i, '');
    j = j.replace(/^\(?\d+[.)]\s+/, '');
    j = j.replace(/[:\-–—\s]+$/, '').trim();
    const huruf = j.replace(/[^A-Za-z]/g, '');
    if (huruf.length > 4 && huruf === huruf.toUpperCase()) j = j.charAt(0) + j.slice(1).toLowerCase();
    return j.length > 80 ? `${j.slice(0, 77).trim()}…` : j;
  }

  /**
   * Cari judul slide: baris dengan tulisan terbesar di bagian atas gambar.
   * Judul dua baris (tinggi hampir sama dan berdekatan) digabung.
   */
  function cariJudul(baris) {
    const j = cariBarisJudul(baris);
    return j ? j.map((b) => b.teks).join(' ') : null;
  }

  /** Seperti cariJudul(), tetapi mengembalikan baris-baris judul (untuk menghitung keyakinannya). */
  function cariBarisJudul(baris) {
    if (!baris.length) return null;
    const adaGeometri = baris.every((b) => Number.isFinite(b.tinggi) && b.tinggi > 0 && Number.isFinite(b.y));
    if (!adaGeometri) return [baris[0]];
    if (baris.length === 1) return [baris[0]];

    const hMed = median(baris.map((b) => b.tinggi));
    const kandidat = baris.filter((b) => b.y <= 0.5);
    if (!kandidat.length) return null;
    const hMaks = Math.max(...kandidat.map((b) => b.tinggi));
    if (hMaks < hMed * 1.2) return null; // semua baris sama besar: tidak ada judul yang menonjol

    const i = baris.indexOf(kandidat.find((b) => b.tinggi >= hMaks * 0.95));
    const bagian = [baris[i]];
    for (let k = i + 1; k < baris.length; k++) {
      const a = baris[k - 1];
      const b = baris[k];
      const dekat = b.y - (a.y + a.tinggi) <= hMaks * 1.2;
      if (b.tinggi >= hMaks * 0.85 && dekat) bagian.push(b);
      else break;
    }
    return bagian;
  }

  /** Rata-rata keyakinan OCR berbobot panjang teks (0–100). Baris tanpa nilai dianggap 100. */
  function rataYakin(baris) {
    let s = 0;
    let n = 0;
    for (const b of baris) {
      const p = Math.max(1, b.teks.length);
      s += (b.yakin ?? 100) * p;
      n += p;
    }
    return n ? s / n : 0;
  }

  /**
   * Porsi kata yang "wajar" (bukan sampah OCR seperti "lI1|", "Wwqx", "tnrnm").
   * Kata wajar: punya huruf vokal, tidak lebih dari 4 konsonan berturut-turut,
   * dan tidak bercampur angka-huruf secara acak.
   */
  function rasioKataWajar(teks) {
    const kata = String(teks || '').split(/\s+/).map((k) => k.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter((k) => k.length >= 2);
    if (!kata.length) return 0;
    const wajar = kata.filter((k) => {
      if (/^\d+([.,:]\d+)*$/.test(k)) return true; // angka
      if (!/[A-Za-z]/.test(k)) return /\p{L}/u.test(k); // aksara lain (mis. Arab)
      if (/\d/.test(k) && /[A-Za-z]/.test(k) && !/^[A-Za-z]+\d{1,4}$/.test(k)) return false;
      const h = k.toLowerCase();
      if (!/[aeiouy]/.test(h)) return h.length <= 3 && /^[A-Z]+$/.test(k); // singkatan pendek: SQL, CPU
      if (/[bcdfghjklmnpqrstvwxz]{5,}/.test(h)) return false;
      if (/(.)\1\1/.test(h)) return false;
      return true;
    });
    return wajar.length / kata.length;
  }

  function cariIstilah(teksNorm, judulNorm, kategori, maks) {
    const frek = new Map();
    for (const t of teksNorm.split(' ')) {
      if (t.length < 4 || /^\d+$/.test(t) || KATA_UMUM.has(t)) continue;
      frek.set(t, (frek.get(t) || 0) + 1);
    }
    const kataLeksikon = new Set(kategori.flatMap((c) => c.kata));
    const skor = [];
    for (const [t, n] of frek) {
      let s = n;
      if (kataLeksikon.has(t) || [...kataLeksikon].some((k) => k.includes(' ') && k.split(' ').includes(t) && BERISI(teksNorm, k))) s += 3;
      if (judulNorm && BERISI(judulNorm, t)) s += 2;
      skor.push([t, s]);
    }
    // frasa leksikon (dua kata atau lebih) yang ditemukan juga jadi istilah
    for (const k of kataLeksikon) if (k.includes(' ')) skor.push([k, 5]);
    skor.sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
    const hasil = [];
    for (const [t] of skor) {
      if (hasil.some((h) => h === t || h.includes(t) || t.includes(h))) continue;
      hasil.push(t);
      if (hasil.length >= maks) break;
    }
    return hasil;
  }

  /**
   * Analisis isi foto dari hasil OCR.
   * @param {{baris: Array<{teks:string, y?:number, tinggi?:number, yakin?:number}>}} ocr
   *        y dan tinggi relatif terhadap tinggi gambar (0 sampai 1)
   */
  function analisisIsi(ocr, opsi) {
    const o = Object.assign({ minKata: 3, ambangYakin: 45, maksIstilah: 5 }, opsi);
    const mentah = ((ocr && ocr.baris) || []).map((b) => ({
      teks: bersihBaris(b.teks),
      y: b.y,
      tinggi: b.tinggi,
      yakin: b.yakin,
    }));
    const baris = mentah.filter((b) => barisLayak(b, o.ambangYakin));
    const teks = baris.map((b) => b.teks).join('\n');
    const teksNorm = normal(teks);
    const jumlahKata = teksNorm ? teksNorm.split(' ').filter((t) => t.length >= 2).length : 0;

    const judulMentah = cariJudul(baris);
    const barisJudul = cariBarisJudul(baris) || [];
    const judul = judulMentah ? rapikanJudul(judulMentah) : null;
    const judulNorm = normal(judulMentah || '');
    const kategoriSemua = hitungKategori(teksNorm, judulNorm);
    const bulat = (n) => Math.round(n * 10) / 10;

    return {
      jumlahKata,
      terbaca: jumlahKata >= o.minKata,
      judul: judul || null,
      judulMentah: judulMentah || null,
      istilah: cariIstilah(teksNorm, judulNorm, kategoriSemua, o.maksIstilah),
      kategoriSemua,
      // ukuran keyakinan: dipakai untuk memutuskan apakah caption dari isi foto boleh ditampilkan
      yakin: baris.length ? bulat(rataYakin(baris)) : 0,
      rasioWajar: bulat(rasioKataWajar(teks) * 100) / 100,
      judulYakin: barisJudul.length ? bulat(rataYakin(barisJudul)) : null,
      judulWajar: judulMentah ? bulat(rasioKataWajar(judulMentah) * 100) / 100 : null,
      teks: teks.length > 1500 ? teks.slice(0, 1500) : teks,
      teksNorm: teksNorm.length > 2000 ? teksNorm.slice(0, 2000) : teksNorm,
    };
  }

  // ---------------------------------------------------------------------------
  // CAPTION & TOPIK  (kartu: Create image captions, Categorize images)
  // ---------------------------------------------------------------------------
  /** Ambang keyakinan. Di bawah ini, caption dari isi foto tidak ditampilkan. */
  const AMBANG = { judulYakin: 75, judulWajar: 0.75, teksYakin: 70, teksWajar: 0.7 };

  /** Judul slide cukup yakin untuk dipakai sebagai caption/topik? (data lama tanpa nilai dianggap yakin) */
  function judulCukupYakin(ai) {
    if (!ai || !ai.judul) return false;
    if (ai.judulYakin === null || ai.judulYakin === undefined) return true;
    return ai.judulYakin >= AMBANG.judulYakin && (ai.judulWajar ?? 1) >= AMBANG.judulWajar;
  }

  /** Teks secara umum cukup yakin untuk caption "Materi: …"? */
  function teksCukupYakin(ai) {
    if (!ai || !ai.terbaca) return false;
    return (ai.yakin ?? 100) >= AMBANG.teksYakin && (ai.rasioWajar ?? 1) >= AMBANG.teksWajar;
  }

  /**
   * Caption dari isi foto, mis. "Slide: Dekomposisi masalah".
   * Mengembalikan null bila teksnya tidak cukup yakin; pemanggil lalu memakai
   * caption aman dari jadwal (lihat susunCaption()).
   */
  function buatCaption(ai) {
    if (!ai || !ai.terbaca) return null;
    if (judulCukupYakin(ai)) return `Slide: ${ai.judul}`;
    if (teksCukupYakin(ai) && ai.istilah && ai.istilah.length) return `Materi: ${ai.istilah.slice(0, 3).join(', ')}`;
    return null;
  }

  const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const dua = (n) => String(n).padStart(2, '0');

  /**
   * Caption aman dari jadwal, tanpa menebak isi foto.
   * Contoh: "Computational Thinking, Minggu 6, Senin 07.45".
   * Tanpa mata kuliah: "Senin, 12 Okt 2026 07.45".
   */
  function captionJadwal(f) {
    const w = f && f.waktu instanceof Date && !isNaN(f.waktu) ? f.waktu : null;
    const bagian = [];
    if (f && f.matkul) {
      bagian.push(f.matkul);
      if (f.minggu) bagian.push(`Minggu ${f.minggu}`);
      if (w) bagian.push(`${NAMA_HARI[w.getDay()]} ${dua(w.getHours())}.${dua(w.getMinutes())}`);
    } else if (w) {
      bagian.push(NAMA_HARI[w.getDay()], `${w.getDate()} ${NAMA_BULAN[w.getMonth()]} ${w.getFullYear()} ${dua(w.getHours())}.${dua(w.getMinutes())}`);
    }
    return bagian.length ? bagian.join(', ') : 'Foto tanpa keterangan waktu';
  }

  /**
   * Caption akhir sebuah foto.
   * Urutan: caption yang diedit pengguna → caption dari isi foto (bila cukup yakin)
   * → caption aman dari jadwal dengan tanda "isi belum terbaca".
   * @returns {{teks: string, sumber: 'pengguna'|'ai'|'jadwal', belumTerbaca: boolean}}
   */
  function susunCaption(f) {
    const sendiri = f && typeof f.captionPengguna === 'string' ? f.captionPengguna.trim() : '';
    if (sendiri) return { teks: sendiri, sumber: 'pengguna', belumTerbaca: false };
    const dariAi = f && f.ai ? buatCaption(f.ai) : null;
    if (dariAi) return { teks: dariAi, sumber: 'ai', belumTerbaca: false };
    return { teks: captionJadwal(f), sumber: 'jadwal', belumTerbaca: true };
  }

  /** Nama topik untuk folder; null jika judul kosong, kurang yakin, atau hanya mengulang nama mata kuliah. */
  function namaTopik(ai, namaMatkul) {
    if (!ai || !ai.judul || !judulCukupYakin(ai)) return null;
    const j = normal(ai.judul);
    if (!j || j.length < 3) return null;
    const m = normal(namaMatkul);
    if (m && (j === m || m.includes(j) || j.includes(m)) && j.split(' ').length <= m.split(' ').length + 1) return null;
    return ai.judul.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Tetapkan topik tiap foto yang sudah masuk mata kuliah (kartu: Organize data).
   * Foto tanpa judul sendiri mewarisi topik foto sebelumnya pada sesi yang sama
   * bila selisih waktunya tidak jauh (slide lanjutan).
   * @returns {Map<string, {topik: string|null, sumber: 'judul'|'lanjutan'|null}>}
   */
  function tetapkanTopik(daftar, opsi) {
    const jeda = ((opsi && opsi.jedaMenit) || 45) * 60000;
    const hasil = new Map();
    const sesi = new Map();
    for (const f of daftar) {
      if (f.status !== 'cocok' || !f.matkul || !(f.waktu instanceof Date)) continue;
      const kunci = `${f.matkul.toLowerCase()}|${f.waktu.getFullYear()}-${f.waktu.getMonth()}-${f.waktu.getDate()}`;
      if (!sesi.has(kunci)) sesi.set(kunci, []);
      sesi.get(kunci).push(f);
    }
    for (const foto of sesi.values()) {
      foto.sort((a, b) => a.waktu - b.waktu);
      let topikTerakhir = null;
      let waktuTerakhir = 0;
      for (const f of foto) {
        const sendiri = namaTopik(f.ai, f.matkul);
        if (sendiri) {
          hasil.set(f.id, { topik: sendiri, sumber: 'judul' });
          topikTerakhir = sendiri;
        } else if (topikTerakhir && f.ai && f.waktu - waktuTerakhir <= jeda) {
          hasil.set(f.id, { topik: topikTerakhir, sumber: 'lanjutan' });
        } else {
          hasil.set(f.id, { topik: null, sumber: null });
          if (f.ai && f.ai.terbaca) topikTerakhir = null;
        }
        waktuTerakhir = f.waktu.getTime();
      }
    }
    return hasil;
  }

  // ---------------------------------------------------------------------------
  // PERBANDINGAN ISI DENGAN MATA KULIAH  (kartu: Detect anomalies, Organize data)
  // ---------------------------------------------------------------------------
  function kunciPengguna(ctx, matkul) {
    const peta = (ctx && ctx.kataKunci) || {};
    const daftar = peta[String(matkul || '').toLowerCase()] || peta[matkul] || [];
    return daftar.map(normal).filter(Boolean);
  }

  /** Kata/frasa pada isi foto yang mendukung mata kuliah tertentu. */
  function kataPendukung(ai, matkul, ctx) {
    const kat = kategoriMatkul(matkul);
    const teksNorm = ai.teksNorm || '';
    const hit = new Set();
    for (const c of ai.kategoriSemua || []) if (kat.includes(c.id)) c.kata.forEach((k) => hit.add(k));
    for (const k of kunciPengguna(ctx, matkul)) if (BERISI(teksNorm, k)) hit.add(k);
    for (const t of tokenNamaMatkul(matkul)) if (BERISI(teksNorm, t)) hit.add(t);
    const nm = normal(matkul);
    if (nm && BERISI(teksNorm, nm)) hit.add(nm);
    return hit;
  }

  /** Judul foto menyebut nama mata kuliah LAIN di jadwal? */
  function matkulLainDisebut(ai, matkul, ctx) {
    const judul = normal(ai.judulMentah || '');
    if (!judul) return [];
    const nm = normal(matkul);
    return ((ctx && ctx.semuaMatkul) || []).filter((m) => {
      const n = normal(m);
      return n && n !== nm && n.length >= 6 && BERISI(judul, n);
    });
  }

  /**
   * Apakah isi foto sesuai dengan mata kuliah hasil pencocokan waktu?
   * @returns {{nilai: 'cocok'|'tidak-cocok'|'tidak-dinilai'|'tidak-terbaca', alasan?: string, kategori?: string, kata?: string[]}}
   */
  function bandingkanDenganMatkul(ai, matkul, ctx) {
    if (!ai || !ai.terbaca) return { nilai: 'tidak-terbaca' };
    const kat = kategoriMatkul(matkul);
    const bisaDinilai = kat.length || kunciPengguna(ctx, matkul).length || tokenNamaMatkul(matkul).length;
    const sendiri = kataPendukung(ai, matkul, ctx).size;
    const lainDisebut = matkulLainDisebut(ai, matkul, ctx);

    if (lainDisebut.length && sendiri === 0) {
      return {
        nilai: 'tidak-cocok',
        kategori: lainDisebut[0],
        kata: [],
        alasan: `Waktu foto cocok dengan ${matkul}, tetapi judul foto menyebut ${lainDisebut[0]}.`,
      };
    }
    if (!bisaDinilai) return { nilai: 'tidak-dinilai' };

    const lain = (ai.kategoriSemua || []).find((c) => !kat.includes(c.id));
    const tidakCocok = lain && ((lain.skor >= 3 && sendiri === 0) || (lain.skor >= 4 && lain.skor >= 2 * sendiri + 2));
    if (tidakCocok) {
      const kata = lain.kata.slice(0, 4);
      return {
        nilai: 'tidak-cocok',
        kategori: lain.nama,
        kata,
        alasan: `Waktu foto cocok dengan ${matkul}, tetapi isinya tampak tentang ${lain.nama} (kata: ${kata.join(', ')}).`,
      };
    }
    return { nilai: 'cocok' };
  }

  /**
   * Usul mata kuliah dari isi foto, untuk foto yang waktunya tidak diketahui
   * (mis. kiriman WhatsApp). Mengembalikan null jika tidak yakin.
   */
  function usulanMatkul(ai, daftarMatkul, ctx) {
    if (!ai || !ai.terbaca) return null;
    const nilai = daftarMatkul
      .map((m) => {
        const kata = kataPendukung(ai, m, ctx);
        const disebut = BERISI(normal(ai.judulMentah || ''), normal(m)) ? 2 : 0;
        // kata dari nama mata kuliah sendiri (mis. "algoritma") menjadi pembeda saat rumpunnya sama
        const namaSendiri = tokenNamaMatkul(m).filter((t) => BERISI(ai.teksNorm || '', t)).length;
        return { matkul: m, skor: kata.size + disebut + namaSendiri, kata: [...kata].slice(0, 4) };
      })
      .filter((x) => x.skor >= 2)
      .sort((a, b) => b.skor - a.skor);
    if (!nilai.length) return null;
    if (nilai[1] && nilai[1].skor === nilai[0].skor) return null; // seri: tidak yakin
    return nilai[0];
  }

  /**
   * Kumpulkan anomali pada foto yang sudah cocok jadwal.
   * @returns {Array<{kode: string, pesan: string}>}
   */
  function anomaliFoto(f, ctx, opsi) {
    const o = Object.assign({ tandaiTanpaTeks: true, tandaiTangkapanLayar: true }, opsi);
    const daftar = [];
    if (o.tandaiTangkapanLayar && jenisBerkas(f.nama) === 'tangkapan-layar') {
      daftar.push({ kode: 'tangkapan-layar', pesan: 'Berkas ini tampaknya tangkapan layar, bukan foto slide atau papan tulis dari kamera.' });
    }
    if (f.ai) {
      if (!f.ai.terbaca) {
        if (o.tandaiTanpaTeks) {
          daftar.push({ kode: 'tanpa-teks', pesan: 'Tidak ada teks yang terbaca. Mungkin bukan materi (misalnya selfie atau foto lain) atau tulisan tangan yang sulit dibaca.' });
        }
      } else if (f.matkul) {
        const cmp = bandingkanDenganMatkul(f.ai, f.matkul, ctx);
        if (cmp.nilai === 'tidak-cocok') daftar.push({ kode: 'isi-tak-cocok', pesan: cmp.alasan });
      }
    }
    return daftar;
  }

  // ---------------------------------------------------------------------------
  // PENCARIAN KATA KUNCI
  // ---------------------------------------------------------------------------
  /** Semua kata pada kueri harus ada pada caption, topik, istilah, teks, nama, atau mata kuliah. */
  function cocokPencarian(f, kueri) {
    const kata = normal(kueri).split(' ').filter(Boolean);
    if (!kata.length) return true;
    const ai = f.ai || {};
    const jerami = normal(
      [f.nama, f.matkul, f.caption, f.topik, ai.judul, (ai.istilah || []).join(' '), ai.teks].filter(Boolean).join(' ')
    );
    return kata.every((k) => jerami.includes(k));
  }

  return {
    normal,
    LEKSIKON,
    jenisBerkas,
    kategoriMatkul,
    tokenNamaMatkul,
    hitungKategori,
    rapikanJudul,
    cariJudul,
    analisisIsi,
    rasioKataWajar,
    AMBANG,
    judulCukupYakin,
    teksCukupYakin,
    buatCaption,
    captionJadwal,
    susunCaption,
    namaTopik,
    tetapkanTopik,
    kataPendukung,
    bandingkanDenganMatkul,
    usulanMatkul,
    anomaliFoto,
    cocokPencarian,
  };
});
