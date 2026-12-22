/**
 * app.js
 * Antarmuka SortirKuliah: mengatur jadwal, membaca foto, menampilkan hasil,
 * koreksi manual, dan unduhan ZIP/CSV. Logika inti ada di klasifikasi.js,
 * waktu.js, exif.js, dan zip.js agar mudah diuji terpisah.
 */
(function () {
  'use strict';

  const K = window.SortirKlasifikasi;
  const { tentukanWaktu } = window.SortirWaktu;
  const { bacaWaktuExif } = window.SortirExif;
  const { buatZip, namaAman } = window.SortirZip;
  const AI = window.SortirAi; // analisis isi foto (ai-isi.js)
  const OCR = window.SortirOcr; // pembaca teks di perangkat (ai-ocr.js)
  const SIMPAN = window.SortirSimpan; // arsip foto lokal di browser (simpan-foto.js)

  const KUNCI_SIMPAN = 'sortirkuliah:jadwal:v1';
  const KUNCI_AI = 'sortirkuliah:ai:v1';
  const WARNA = ['#FFE27A', '#A8E6C1', '#FFC4D2', '#FFD2A3', '#B9DBFF', '#D8C9FF', '#A6E4DF', '#E3EAA6'];
  const URUT_HARI = [1, 2, 3, 4, 5, 6, 0]; // Senin … Minggu
  const SINGKAT_HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const TINGGI_JAM = 52; // piksel per jam pada grid jadwal (samakan dengan --jam di CSS)
  const ID_DICEK = '__dicek';
  const ID_LAINNYA = '__lainnya';
  const LABEL_SUMBER = {
    exif: 'Info tanggal kamera',
    'nama-file': 'Nama file',
    'tanggal-file': 'Tanggal file (perkiraan)',
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    mulai: $('input-mulai'),
    toleransi: $('input-toleransi'),
    libur: $('input-libur'),
    daftarLibur: $('daftar-libur'),
    grid: $('jadwal-grid'),
    daftarSesi: $('daftar-sesi'),
    namaMatkul: $('nama-matkul'),
    inputFoto: $('input-foto'),
    zona: $('zona-foto'),
    proses: $('proses'),
    prosesTeks: $('proses-teks'),
    prosesIsi: $('proses-isi'),
    prosesHasil: $('proses-hasil'),
    prosesHasilTeks: $('proses-hasil-teks'),
    prosesHasilIsi: $('proses-hasil-isi'),
    hasilKosong: $('hasil-kosong'),
    hasilIsi: $('hasil-isi'),
    aksiHasil: $('aksi-hasil'),
    arsipInfo: $('arsip-info'),
    keMatkul: $('tombol-ke-matkul'),
    ringkasan: $('ringkasan'),
    cariWadah: $('cari-wadah'),
    opsiZip: $('opsi-zip'),
    tab: $('map-tab'),
    isi: $('map-isi'),
    dialog: $('pratinjau'),
    toast: $('toast'),
    aiAktif: $('opsi-ai'),
    cari: $('cari-kata'),
    cariHapus: $('cari-hapus'),
    cariInfo: $('cari-info'),
    opsiTopik: $('opsi-topik'),
  };

  // ---------------------------------------------------------------------------
  // STATE
  // ---------------------------------------------------------------------------
  const state = {
    sesi: [], // { id, matkul, hari, mulai, selesai }
    atur: { mulaiKuliah: '', toleransiMenit: 10, libur: [] },
    foto: [], // lihat buatDataFoto()
    tabAktif: null,
    tabManual: false, // true bila pengguna mengklik tab tertentu secara langsung
    pertemuanAktif: {}, // peta tabId -> kunci pertemuan/tanggal terpilih (null = semua)
    fotoDibuka: null,
    statistik: { duplikat: 0, bukanGambar: 0 },
    aiAktif: true, // baca isi foto (OCR di perangkat)
    kueri: '', // kata kunci pencarian pada hasil
  };
  let idBerikut = 1;
  const idBaru = () => `s${idBerikut++}`;

  // ---------------------------------------------------------------------------
  // UTILITAS
  // ---------------------------------------------------------------------------
  const fmtTanggal = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtTanggalPendek = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const fmtTanggalPendekTahun = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const pad2 = (n) => String(n).padStart(2, '0');
  const jamTeks = (d) => `${pad2(d.getHours())}.${pad2(d.getMinutes())}`;
  const menitKeJam = (m) => `${pad2(Math.floor(m / 60))}.${pad2(m % 60)}`;

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function tampilkanToast(pesan) {
    el.toast.textContent = pesan;
    el.toast.classList.add('tampil');
    clearTimeout(tampilkanToast.t);
    tampilkanToast.t = setTimeout(() => el.toast.classList.remove('tampil'), 3200);
  }

  function unduh(blob, namaBerkas) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = namaBerkas;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /** Jalankan fungsi async untuk tiap item dengan jumlah proses paralel terbatas. */
  async function petaBerbatas(items, batas, fn) {
    let i = 0;
    const pekerja = Array.from({ length: Math.min(batas, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        await fn(items[k], k);
      }
    });
    await Promise.all(pekerja);
  }

  /** Daftar nama mata kuliah unik sesuai urutan di jadwal, beserta warnanya. */
  function daftarMatkul() {
    const peta = new Map();
    for (const s of state.sesi) {
      const nama = K.rapikanNama(s.matkul);
      if (nama && !peta.has(nama.toLowerCase())) peta.set(nama.toLowerCase(), nama);
    }
    return [...peta.values()].map((nama, i) => ({ nama, warna: WARNA[i % WARNA.length] }));
  }
  function warnaMatkul(nama) {
    const m = daftarMatkul().find((x) => x.nama.toLowerCase() === String(nama || '').toLowerCase());
    return m ? m.warna : '#E6E9EF';
  }

  // ---------------------------------------------------------------------------
  // SIMPAN, MUAT, IMPOR, EKSPOR JADWAL
  // ---------------------------------------------------------------------------
  function simpan() {
    try {
      localStorage.setItem(KUNCI_SIMPAN, JSON.stringify(keFormatBerkas()));
    } catch (e) {
      /* penyimpanan tidak tersedia (mode privat); aplikasi tetap jalan */
    }
  }

  function keFormatBerkas() {
    return {
      versi: 1,
      nama: 'Jadwal kelas',
      mulaiKuliah: state.atur.mulaiKuliah,
      toleransiMenit: state.atur.toleransiMenit,
      libur: state.atur.libur,
      sesi: state.sesi.map((s) => ({
        matkul: s.matkul,
        hari: K.NAMA_HARI[s.hari] ?? '',
        mulai: s.mulai,
        selesai: s.selesai,
      })),
    };
  }

  /** Terima data jadwal dari berkas JSON (hari boleh berupa nama atau angka). */
  function dariFormatBerkas(data) {
    if (!data || !Array.isArray(data.sesi)) throw new Error('Berkas ini bukan jadwal SortirKuliah.');
    const indeksHari = {};
    K.NAMA_HARI.forEach((n, i) => (indeksHari[n.toLowerCase()] = i));
    indeksHari["jum'at"] = 5;
    const keHari = (h) => (typeof h === 'number' ? h : indeksHari[String(h || '').trim().toLowerCase()]);
    const keJam = (j) => String(j || '').replace('.', ':').padStart(5, '0');

    state.sesi = data.sesi.map((s) => ({
      id: idBaru(),
      matkul: K.rapikanNama(s.matkul),
      hari: keHari(s.hari) ?? '',
      mulai: keJam(s.mulai),
      selesai: keJam(s.selesai),
    }));
    state.atur = {
      mulaiKuliah: /^\d{4}-\d{2}-\d{2}$/.test(data.mulaiKuliah || '') ? data.mulaiKuliah : '',
      toleransiMenit: Number.isFinite(+data.toleransiMenit) ? +data.toleransiMenit : 10,
      libur: (data.libur || []).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t)).sort(),
    };
  }

  function muat() {
    try {
      const teks = localStorage.getItem(KUNCI_SIMPAN);
      if (teks) dariFormatBerkas(JSON.parse(teks));
    } catch (e) {
      /* data simpanan rusak: mulai dari kosong */
    }
    if (!state.sesi.length) state.sesi.push({ id: idBaru(), matkul: '', hari: 1, mulai: '07:30', selesai: '09:10' });
  }

  // ---------------------------------------------------------------------------
  // RENDER: PENGATURAN & DAFTAR SESI
  // ---------------------------------------------------------------------------
  function renderPengaturan() {
    el.mulai.value = state.atur.mulaiKuliah || '';
    el.toleransi.value = String(state.atur.toleransiMenit);
    el.daftarLibur.innerHTML = state.atur.libur
      .map((t) => {
        const label = fmtTanggalPendekTahun.format(new Date(`${t}T00:00:00Z`));
        return `<li><span>${label}</span><button type="button" data-hapus-libur="${t}" aria-label="Hapus libur ${label}">×</button></li>`;
      })
      .join('');
  }

  function opsiHari(pilihan) {
    return URUT_HARI.map((h) => `<option value="${h}"${+pilihan === h && pilihan !== '' ? ' selected' : ''}>${K.NAMA_HARI[h]}</option>`).join('');
  }

  function renderSesi() {
    el.daftarSesi.innerHTML = state.sesi
      .map(
        (s, i) => `
      <div class="sesi-baris" data-id="${s.id}">
        <span class="sesi-warna" style="background:${warnaMatkul(s.matkul)}" aria-hidden="true"></span>
        <input class="sesi-nama" data-kolom="matkul" list="nama-matkul" value="${escapeHtml(s.matkul)}" placeholder="Nama mata kuliah" aria-label="Mata kuliah sesi ${i + 1}">
        <select data-kolom="hari" aria-label="Hari sesi ${i + 1}"><option value="" disabled${s.hari === '' ? ' selected' : ''}>Hari</option>${opsiHari(s.hari)}</select>
        <input type="time" data-kolom="mulai" value="${escapeHtml(s.mulai)}" aria-label="Jam mulai sesi ${i + 1}">
        <input type="time" data-kolom="selesai" value="${escapeHtml(s.selesai)}" aria-label="Jam selesai sesi ${i + 1}">
        <button type="button" class="tombol-hapus" data-hapus-sesi="${s.id}" aria-label="Hapus sesi ${i + 1}">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
        <p class="sesi-pesan" data-pesan></p>
      </div>`
      )
      .join('');
    perbaruiPesanSesi();
    perbaruiDatalist();
  }

  function perbaruiDatalist() {
    el.namaMatkul.innerHTML = daftarMatkul().map((m) => `<option value="${escapeHtml(m.nama)}"></option>`).join('');
  }

  /** Tampilkan pesan validasi per baris tanpa merender ulang input (fokus tidak hilang). */
  function perbaruiPesanSesi() {
    const { masalah } = K.siapkanJadwal(state.sesi);
    const baris = el.daftarSesi.querySelectorAll('.sesi-baris');
    baris.forEach((b, i) => {
      const s = state.sesi[i];
      const m = masalah.find((x) => x.index === i);
      // Baris yang benar-benar kosong (baru ditambah) tidak perlu diberi pesan.
      const kosong = !K.rapikanNama(s.matkul);
      const p = b.querySelector('[data-pesan]');
      p.textContent = m && !kosong ? m.pesan : '';
      p.classList.toggle('ringan', !!(m && m.ringan));
      b.querySelector('.sesi-warna').style.background = warnaMatkul(s.matkul);
    });
  }

  // ---------------------------------------------------------------------------
  // RENDER: JADWAL MINGGUAN (tampilan grid)
  // ---------------------------------------------------------------------------
  function renderGrid() {
    const { sesi } = K.siapkanJadwal(state.sesi);
    const pakaiMinggu = sesi.some((s) => s.hari === 0);
    const hari = URUT_HARI.filter((h) => h !== 0 || pakaiMinggu);

    let awal = 7 * 60;
    let akhir = 17 * 60;
    if (sesi.length) {
      awal = Math.floor(Math.min(...sesi.map((s) => s.mulai)) / 60) * 60;
      akhir = Math.ceil(Math.max(...sesi.map((s) => s.selesai)) / 60) * 60;
    }
    const rentang = Math.max(akhir - awal, 60);
    const jamLabel = [];
    for (let m = awal; m <= akhir; m += 60) jamLabel.push(m);

    // Hitung jumlah foto per sesi untuk ditampilkan di blok jadwal.
    const jumlah = {};
    for (const f of state.foto) if (f.status === 'cocok' && f.sesiId) jumlah[f.sesiId] = (jumlah[f.sesiId] || 0) + 1;

    const kolom = hari
      .map((h) => {
        const blok = sesi
          .filter((s) => s.hari === h)
          .map((s) => {
            const atas = ((s.mulai - awal) / rentang) * 100;
            const tinggi = ((s.selesai - s.mulai) / rentang) * 100;
            const n = jumlah[s.id] || 0;
            return `<button type="button" class="blok" data-fokus-sesi="${s.id}"
                title="${escapeHtml(s.matkul)} (${K.NAMA_HARI[h]} ${menitKeJam(s.mulai)}–${menitKeJam(s.selesai)})"
                style="top:${atas}%;height:${tinggi}%;--warna:${warnaMatkul(s.matkul)}"
                aria-label="${escapeHtml(s.matkul)}, ${K.NAMA_HARI[h]} ${menitKeJam(s.mulai)} sampai ${menitKeJam(s.selesai)}${n ? `, ${n} foto` : ''}">
                <span class="blok-nama">${escapeHtml(s.matkul)}</span>
                <span class="blok-jam">${menitKeJam(s.mulai)}<span class="jam-selesai">–${menitKeJam(s.selesai)}</span></span>
                ${n ? `<span class="blok-jumlah">${n} foto</span>` : ''}
              </button>`;
          })
          .join('');
        return `<div class="grid-kolom"><div class="grid-hari">${SINGKAT_HARI[h]}</div><div class="grid-badan">${blok}</div></div>`;
      })
      .join('');

    const garis = jamLabel
      .map((m) => `<span class="grid-jam" style="top:${((m - awal) / rentang) * 100}%">${pad2(m / 60)}</span>`)
      .join('');

    el.grid.style.setProperty('--jumlah-hari', hari.length);
    el.grid.style.setProperty('--tinggi-badan', `${Math.max(rentang / 60, 4) * TINGGI_JAM}px`);
    el.grid.innerHTML = `<div class="grid-sumbu"><div class="grid-hari"></div><div class="grid-badan">${garis}</div></div>${kolom}`;
  }

  // ---------------------------------------------------------------------------
  // KLASIFIKASI
  // ---------------------------------------------------------------------------
  function klasifikasiSemua() {
    const { sesi } = K.siapkanJadwal(state.sesi);
    for (const f of state.foto) {
      if (f.manual) continue;
      const h = f.waktu
        ? K.klasifikasiFoto(f.waktu, sesi, state.atur)
        : { status: 'perlu-dicek', alasan: f.alasanWaktu || 'Waktu pengambilan foto tidak ditemukan.' };
      f.status = h.status;
      f.matkul = h.matkul || null;
      f.sesiId = h.sesiId || null;
      f.minggu = h.minggu ?? null;
      f.alasan = h.alasan;
      f.usulan = null;
      f.anomali = [];
    }
    terapkanAi();
  }

  /** Konteks untuk analisis isi: nama semua mata kuliah di jadwal. */
  function konteksAi() {
    return { semuaMatkul: daftarMatkul().map((m) => m.nama), kataKunci: {} };
  }

  /**
   * Lapisan AI di atas hasil pencocokan waktu:
   * - Extract information  : f.ai (judul, istilah) dari OCR
   * - Organize data        : topik per foto, usulan mata kuliah untuk foto tanpa waktu
   * - Detect anomalies     : bukan materi / isi tidak cocok dengan jadwal → Perlu dicek
   * - Create image captions: f.caption
   * - Categorize images    : f.topik dipakai sebagai folder & tab
   */
  function terapkanAi() {
    const ctx = konteksAi();
    const nama = ctx.semuaMatkul;
    for (const f of state.foto) {
      f.topik = null;
      f.topikSumber = null;
      if (!state.aiAktif) continue;
      if (f.status === 'perlu-dicek' && !f.waktu && f.ai && !f.manual) {
        const u = AI.usulanMatkul(f.ai, nama, ctx);
        if (u) {
          f.usulan = u;
          f.alasan = `${f.alasan} Isi foto mengarah ke ${u.matkul} (kata: ${u.kata.join(', ')}). Buka foto untuk memindahkan.`;
        }
      }
      if (f.status === 'cocok' && !f.manual) {
        f.anomali = AI.anomaliFoto(f, ctx);
        if (f.anomali.length) {
          f.statusSebelumAi = { matkul: f.matkul, minggu: f.minggu };
          f.status = 'perlu-dicek';
          f.sesiId = null;
          f.alasan = f.anomali.map((a) => a.pesan).join(' ');
          f.matkul = null;
          f.minggu = null;
        }
      }
    }
    if (state.aiAktif) {
      const topik = AI.tetapkanTopik(state.foto);
      for (const f of state.foto) {
        const t = topik.get(f.id);
        if (t) {
          f.topik = t.topik;
          f.topikSumber = t.sumber;
        }
      }
    }
    for (const f of state.foto) terapkanCaption(f);
  }

  /**
   * Caption akhir (kartu: Create image captions).
   * - Caption yang diedit pengguna selalu dipakai.
   * - Caption dari isi foto hanya bila teksnya cukup yakin.
   * - Selain itu caption aman dari jadwal, ditandai "isi belum terbaca".
   */
  function terapkanCaption(f) {
    const sudahDibaca = state.aiAktif && (f.ai || f.aiStatus === 'gagal');
    if (!f.captionPengguna && !sudahDibaca) {
      f.caption = null;
      f.captionSumber = null;
      f.captionBelumTerbaca = false;
      return;
    }
    const c = AI.susunCaption(f);
    f.caption = c.teks;
    f.captionSumber = c.sumber;
    f.captionBelumTerbaca = c.belumTerbaca;
  }

  let jedaSegarkan;
  /** Klasifikasi ulang + render setelah jadwal berubah (diberi jeda agar ringan saat mengetik). */
  function segarkan(segera) {
    clearTimeout(jedaSegarkan);
    const jalan = () => {
      klasifikasiSemua();
      renderGrid();
      renderHasil();
    };
    if (segera) jalan();
    else jedaSegarkan = setTimeout(jalan, 250);
  }

  // ---------------------------------------------------------------------------
  // MEMBACA FOTO
  // ---------------------------------------------------------------------------
  function adalahGambar(file) {
    return (file.type && file.type.startsWith('image/')) || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name);
  }

  async function tambahFoto(fileList) {
    const semua = [...fileList];
    const berkas = semua.filter(adalahGambar);
    state.statistik.bukanGambar += semua.length - berkas.length;
    if (!berkas.length) {
      tampilkanToast('Tidak ada berkas gambar yang dipilih.');
      return;
    }

    const dipilihPada = Date.now();
    const kunciAda = new Set(state.foto.map((f) => f.kunci));
    let selesai = 0;
    el.proses.hidden = false;
    const perbaruiProses = () => {
      el.prosesTeks.textContent = `Membaca ${selesai} dari ${berkas.length} foto`;
      el.prosesIsi.style.width = `${(selesai / berkas.length) * 100}%`;
    };
    perbaruiProses();

    await petaBerbatas(berkas, 4, async (file) => {
      const exif = await bacaWaktuExif(file);
      const w = tentukanWaktu({ exif, nama: file.name, lastModified: file.lastModified, dipilihPada });
      // Kunci duplikat: ukuran + waktu (atau nama jika waktu tidak ada).
      const kunci = `${file.size}|${w.waktu ? w.waktu.getTime() : file.name}`;
      if (kunciAda.has(kunci)) {
        state.statistik.duplikat++;
      } else {
        kunciAda.add(kunci);
        state.foto.push({
          id: `f${state.foto.length + 1}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          nama: file.name,
          kunci,
          waktu: w.waktu,
          sumber: w.sumber,
          kiriman: !!w.kiriman,
          alasanWaktu: w.alasan || '',
          tanggalKiriman: w.tanggal || null,
          ditambahPada: dipilihPada,
          status: null,
          matkul: null,
          minggu: null,
          manual: false,
          thumb: null,
          ai: null,
          aiStatus: null,
          caption: null,
          captionSumber: null,
          captionBelumTerbaca: false,
          captionPengguna: null,
          topik: null,
          anomali: [],
          usulan: null,
        });
      }
      selesai++;
      if (selesai % 5 === 0 || selesai === berkas.length) perbaruiProses();
    });

    state.foto.sort((a, b) => (a.waktu?.getTime() ?? Infinity) - (b.waktu?.getTime() ?? Infinity));
    // Tahap 1 selesai: tampilkan hasil berdasarkan waktu dulu, lalu isi foto menyusul.
    state.tabAktif = null;
    state.tabManual = false;
    segarkan(true);
    if (SIMPAN) SIMPAN.simpanBanyak(state.foto);
    $('panel-hasil').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    if (state.aiAktif) await bacaIsiFoto(state.foto.filter((f) => f.aiStatus === null));
    el.prosesTeks.textContent = `${berkas.length} foto selesai dibaca.`;
    setTimeout(() => (el.proses.hidden = true), 1500);
    segarkan(true);
    if (SIMPAN) SIMPAN.simpanBanyak(state.foto);
  }

  // ---------------------------------------------------------------------------
  // MEMBACA ISI FOTO (AI di perangkat)
  // ---------------------------------------------------------------------------
  let sedangOcr = false;
  function tampilProsesAi(teks, persen) {
    el.proses.hidden = false;
    el.prosesTeks.textContent = teks;
    if (typeof persen === 'number') el.prosesIsi.style.width = `${persen}%`;
    if (el.prosesHasil) {
      el.prosesHasil.hidden = false;
      el.prosesHasilTeks.textContent = teks;
      if (typeof persen === 'number') el.prosesHasilIsi.style.width = `${persen}%`;
    }
  }

  function sembunyiProsesAi(jedaMs) {
    setTimeout(() => {
      if (sedangOcr) return;
      el.proses.hidden = true;
      if (el.prosesHasil) el.prosesHasil.hidden = true;
    }, jedaMs);
  }

  async function bacaIsiFoto(daftar) {
    if (!daftar.length || sedangOcr) return;
    sedangOcr = true;
    tampilProsesAi('Menyiapkan pembaca tulisan pada foto…', 5);
    OCR.setStatus((s) => {
      const persen = s.kemajuan ? Math.round(s.kemajuan * 100) : null;
      tampilProsesAi(
        s.pesan + (persen ? ` ${persen}%` : ''),
        persen !== null ? Math.max(8, Math.round(persen * 0.35)) : undefined
      );
    });
    try {
      await OCR.siapkan();
    } catch (e) {
      sedangOcr = false;
      for (const f of daftar) f.aiStatus = 'gagal';
      sembunyiProsesAi(400);
      tampilkanToast('Pembaca isi foto tidak bisa dimuat (perlu internet sekali). Pengelompokan tetap memakai waktu foto.');
      return;
    }
    let n = 0;
    const baruSegarkan = () => {
      klasifikasiSemua();
      renderGrid();
      renderHasil();
    };
    for (const f of daftar) {
      tampilProsesAi(
        `Sedang membaca tulisan pada foto ${n + 1} dari ${daftar.length}… Hasil diperbarui otomatis.`,
        Math.round((n / daftar.length) * 100)
      );
      try {
        const ocr = await OCR.baca(f.file);
        f.ai = AI.analisisIsi(ocr);
        f.aiStatus = 'selesai';
      } catch (e) {
        f.aiStatus = 'gagal';
      }
      n++;
      if (n % 3 === 0 || n === daftar.length) baruSegarkan();
      if (SIMPAN) SIMPAN.simpanSatu(f);
    }
    tampilProsesAi(`Selesai membaca tulisan pada ${daftar.length} foto.`, 100);
    sedangOcr = false;
    sembunyiProsesAi(1800);
    if (SIMPAN) SIMPAN.simpanBanyak(state.foto);
  }

  // ---------------------------------------------------------------------------
  // RENDER: HASIL (tab map + galeri)
  // ---------------------------------------------------------------------------
  function kelompokHasil() {
    const map = new Map();
    for (const m of daftarMatkul()) map.set(m.nama.toLowerCase(), { id: m.nama.toLowerCase(), label: m.nama, warna: m.warna, foto: [] });
    const dicek = { id: ID_DICEK, label: 'Perlu dicek', warna: null, foto: [] };
    const lainnya = { id: ID_LAINNYA, label: 'Di luar jam kuliah', warna: null, foto: [] };
    for (const f of state.foto) {
      if (state.kueri && !AI.cocokPencarian(f, state.kueri)) continue;
      if (f.status === 'cocok' && f.matkul) {
        const k = f.matkul.toLowerCase();
        if (!map.has(k)) map.set(k, { id: k, label: f.matkul, warna: warnaMatkul(f.matkul), foto: [] });
        map.get(k).foto.push(f);
      } else if (f.status === 'lainnya') lainnya.foto.push(f);
      else dicek.foto.push(f);
    }
    // Letakkan "Perlu dicek" di urutan paling depan bila ada isinya agar tidak tersembunyi di ujung kanan.
    return dicek.foto.length ? [dicek, ...map.values(), lainnya] : [...map.values(), dicek, lainnya];
  }

  function renderHasil() {
    const adaFoto = state.foto.length > 0;
    const adaMatkul = daftarMatkul().length > 0;
    const tampilTab = adaFoto || adaMatkul;

    el.hasilKosong.hidden = tampilTab;
    el.hasilIsi.hidden = !tampilTab;
    el.aksiHasil.hidden = !adaFoto;
    el.ringkasan.hidden = !adaFoto;
    if (el.cariWadah) el.cariWadah.hidden = !adaFoto;
    if (el.opsiZip) el.opsiZip.hidden = !adaFoto;
    if (el.arsipInfo) el.arsipInfo.hidden = !adaFoto || !(SIMPAN && SIMPAN.didukung());
    if (el.keMatkul) {
      el.keMatkul.hidden = !tampilTab;
      el.keMatkul.textContent = adaFoto ? `Mata kuliah (${state.foto.length})` : 'Mata kuliah';
    }
    if (!tampilTab) return;

    const grup = kelompokHasil();
    if (adaFoto) {
      const cocokTotal = state.foto.filter((f) => f.status === 'cocok').length;
      const lainnyaTotal = state.foto.filter((f) => f.status === 'lainnya').length;
      const dicekTotal = state.foto.length - cocokTotal - lainnyaTotal;
      const matkulPertamaBerisi = state.foto.find((f) => f.status === 'cocok' && f.matkul)?.matkul.toLowerCase() || '';

      const stat = [
        { n: state.foto.length, label: 'foto dibaca', tab: '' },
        { n: cocokTotal, label: 'masuk mata kuliah', tab: cocokTotal ? matkulPertamaBerisi : '' },
        { n: dicekTotal, label: 'perlu dicek', tab: dicekTotal ? ID_DICEK : '' },
        { n: lainnyaTotal, label: 'di luar jam kuliah', tab: lainnyaTotal ? ID_LAINNYA : '' },
      ];
      const anomali = state.foto.filter((f) => f.anomali && f.anomali.length).length;
      if (state.aiAktif) {
        const dibaca = state.foto.filter((f) => f.ai && f.ai.terbaca).length;
        stat.push({ n: dibaca, label: 'isi foto terbaca', tab: '' });
        if (anomali) stat.push({ n: anomali, label: 'isi perlu dicek', tab: dicekTotal ? ID_DICEK : '' });
      }
      if (state.statistik.duplikat) stat.push({ n: state.statistik.duplikat, label: 'duplikat dilewati', tab: '' });
      el.ringkasan.innerHTML = stat
        .map((s) =>
          s.tab
            ? `<button type="button" class="stat stat-tautan" data-lompat-tab="${escapeHtml(s.tab)}" title="Buka tab ${escapeHtml(s.label)}"><strong>${s.n}</strong><span>${s.label}</span></button>`
            : `<div class="stat"><strong>${s.n}</strong><span>${s.label}</span></div>`
        )
        .join('');
    } else {
      el.ringkasan.innerHTML = '';
    }

    // Status pencarian kata kunci
    const totalCocokCari = grup.reduce((jml, g) => jml + g.foto.length, 0);
    if (el.cariHapus) el.cariHapus.hidden = !state.kueri && !el.cari.value;
    if (el.cariInfo) {
      if (adaFoto && state.kueri) {
        el.cariInfo.hidden = false;
        el.cariInfo.textContent = totalCocokCari
          ? `Menampilkan ${totalCocokCari} dari ${state.foto.length} foto untuk pencarian “${state.kueri}”.`
          : `Tidak ditemukan foto untuk pencarian “${state.kueri}”.`;
      } else {
        el.cariInfo.hidden = true;
        el.cariInfo.textContent = '';
      }
    }

    const tabTampil = grup.filter((g) => g.foto.length || (g.id !== ID_DICEK && g.id !== ID_LAINNYA));
    const pilihTabOtomatis = () =>
      tabTampil.find((g) => g.foto.length && g.id !== ID_DICEK && g.id !== ID_LAINNYA) ||
      tabTampil.find((g) => g.foto.length) ||
      tabTampil[0] ||
      grup[0];

    const tabSekarang = tabTampil.find((g) => g.id === state.tabAktif);
    if (!tabSekarang) {
      state.tabAktif = pilihTabOtomatis().id;
      state.tabManual = false;
    } else if (!state.tabManual && !tabSekarang.foto.length && tabTampil.some((g) => g.foto.length)) {
      state.tabAktif = pilihTabOtomatis().id;
    }

    el.tab.innerHTML = tabTampil
      .map((g) => {
        const aktif = g.id === state.tabAktif;
        const kelas = g.id === ID_DICEK ? ' tab-dicek' : g.id === ID_LAINNYA ? ' tab-lainnya' : '';
        return `<button type="button" role="tab" class="tab${kelas}" data-tab="${escapeHtml(g.id)}"
            aria-selected="${aktif}" tabindex="${aktif ? 0 : -1}" ${g.warna ? `style="--warna:${g.warna}"` : ''}>
            <span class="tab-label">${escapeHtml(g.label)}</span><span class="tab-jumlah">${g.foto.length}</span>
          </button>`;
      })
      .join('');

    renderIsiTab(grup.find((g) => g.id === state.tabAktif), totalCocokCari);
  }

  function labelMinggu(n) {
    if (n === null || n === undefined) return { judul: 'Minggu belum diketahui', sub: 'Tanggal mulai kuliah belum diisi' };
    const r = K.rentangMinggu(n, state.atur.mulaiKuliah);
    const sub = r ? `${fmtTanggalPendek.format(r.senin)} sampai ${fmtTanggalPendekTahun.format(r.sabtu)}` : '';
    return { judul: n < 1 ? 'Sebelum minggu pertama' : `Minggu ke-${n}`, sub };
  }

  /** Kelompokkan foto di satu mata kuliah berdasarkan pertemuan (minggu) dan tanggalnya. */
  function susunPertemuan(daftarFoto) {
    const peta = new Map();
    for (const f of daftarFoto) {
      const m = f.minggu ?? null;
      const w = f.waktu instanceof Date && !isNaN(f.waktu) ? f.waktu : null;
      const tglIso = w ? K.keTanggalIso(w) : '';
      const kunci = `${m ?? 'x'}|${tglIso}`;
      if (!peta.has(kunci)) {
        const tglTeks = w ? `${SINGKAT_HARI[w.getDay()]}, ${fmtTanggalPendekTahun.format(new Date(`${tglIso}T00:00:00Z`))}` : '';
        const infoMinggu = labelMinggu(m);
        const labelPil =
          m && m > 0
            ? (tglTeks ? `Pertemuan ${m} · ${tglTeks}` : `Pertemuan ${m}`)
            : (tglTeks || infoMinggu.judul);
        peta.set(kunci, {
          kunci,
          minggu: m,
          tglIso,
          labelPil,
          judul: m && m > 0 ? `Pertemuan ke-${m}` : infoMinggu.judul,
          sub: tglTeks || infoMinggu.sub,
          foto: [],
        });
      }
      peta.get(kunci).foto.push(f);
    }
    return [...peta.values()].sort((a, b) => {
      const ma = a.minggu ?? -1;
      const mb = b.minggu ?? -1;
      if (mb !== ma) return mb - ma;
      return b.tglIso.localeCompare(a.tglIso);
    });
  }

  function renderIsiTab(g, totalCocokCari) {
    pengamat.disconnect();
    if (!g) {
      el.isi.innerHTML = '';
      return;
    }
    el.isi.style.setProperty('--warna', g.warna || 'var(--garis)');
    el.isi.dataset.jenis = g.id === ID_DICEK ? 'dicek' : g.id === ID_LAINNYA ? 'lainnya' : 'matkul';

    if (!g.foto.length) {
      if (state.kueri) {
        const pesanCari =
          totalCocokCari > 0
            ? `Tidak ada foto di <strong>${escapeHtml(g.label)}</strong> yang cocok dengan kata kunci <strong>“${escapeHtml(state.kueri)}”</strong>. Ada ${totalCocokCari} foto yang cocok di tab lain.`
            : `Tidak ada foto yang cocok dengan kata kunci <strong>“${escapeHtml(state.kueri)}”</strong>. Coba kata lain atau tampilkan kembali semua foto.`;
        el.isi.innerHTML = `<div class="isi-kosong-kotak"><p class="isi-kosong">${pesanCari}</p><button type="button" class="tombol tombol-tipis" data-reset-cari>Reset pencarian</button></div>`;
      } else {
        el.isi.innerHTML = `<p class="isi-kosong">Belum ada foto untuk <strong>${escapeHtml(g.label)}</strong>. Pilih foto di Langkah 2 — foto pada jam kuliah ini akan otomatis masuk ke sini dan bisa dipilih per pertemuan beserta tanggalnya.</p>`;
      }
      return;
    }

    let bilahPertemuan = '';
    let bagian = [];
    if (g.id === ID_DICEK || g.id === ID_LAINNYA) {
      const keterangan =
        g.id === ID_DICEK
          ? 'Foto di sini perlu kamu periksa (misalnya kiriman WhatsApp tanpa jam asli, foto tanpa tulisan materi, atau isi yang tidak sesuai jadwal). Klik fotonya untuk memeriksa atau memindahkan ke mata kuliah yang benar.'
          : 'Foto ini diambil di luar jam kuliah atau pada tanggal libur. Biasanya bukan materi, tetapi tetap bisa dipindahkan.';
      bagian.push({ judul: null, keterangan, foto: g.foto });
    } else {
      const daftarPertemuan = susunPertemuan(g.foto);
      let pilih = state.pertemuanAktif[g.id] || null;
      if (pilih && !daftarPertemuan.some((p) => p.kunci === pilih)) {
        pilih = null;
        delete state.pertemuanAktif[g.id];
      }
      bilahPertemuan = `<div class="pertemuan-baris" role="group" aria-label="Pilih pertemuan ${escapeHtml(g.label)}">
        <span class="pertemuan-label">Pertemuan:</span>
        <button type="button" class="pertemuan-pil" data-pertemuan="" aria-pressed="${!pilih}">Semua<span class="pertemuan-pil-jumlah">${g.foto.length}</span></button>
        ${daftarPertemuan
          .map(
            (p) =>
              `<button type="button" class="pertemuan-pil" data-pertemuan="${escapeHtml(p.kunci)}" aria-pressed="${pilih === p.kunci}">${escapeHtml(p.labelPil)}<span class="pertemuan-pil-jumlah">${p.foto.length}</span></button>`
          )
          .join('')}
      </div>`;
      bagian = pilih ? daftarPertemuan.filter((p) => p.kunci === pilih) : daftarPertemuan;
    }

    el.isi.innerHTML =
      bilahPertemuan +
      bagian
        .map(
          (b) => `
      <section class="kelompok">
        ${b.judul ? `<header class="kelompok-kepala"><h3>${escapeHtml(b.judul)}</h3><span>${escapeHtml(b.sub)}</span><span class="kelompok-jumlah">${b.foto.length} foto</span></header>` : ''}
        ${b.keterangan ? `<p class="kelompok-keterangan">${escapeHtml(b.keterangan)}</p>` : ''}
        ${galeriPerTopik(b.foto)}
      </section>`
        )
        .join('');

    el.isi.querySelectorAll('[data-thumb]').forEach((n) => pengamat.observe(n));
  }

  /** Dalam satu minggu, kelompokkan foto per topik (judul slide) bila AI menemukannya. */
  function galeriPerTopik(foto) {
    if (!foto.some((f) => f.topik)) return `<div class="galeri">${foto.map(kartuFoto).join('')}</div>`;
    const peta = new Map();
    for (const f of foto) {
      const k = f.topik || '';
      if (!peta.has(k)) peta.set(k, []);
      peta.get(k).push(f);
    }
    return [...peta.entries()]
      .map(
        ([topik, isi]) => `
        <div class="topik">
          <h4 class="topik-judul">${topik ? `<span class="topik-ikon" aria-hidden="true">#</span>${escapeHtml(topik)}` : 'Topik belum terbaca'}<span class="topik-jumlah">${isi.length}</span></h4>
          <div class="galeri">${isi.map(kartuFoto).join('')}</div>
        </div>`
      )
      .join('');
  }

  function kartuFoto(f) {
    const waktu = f.waktu ? `${SINGKAT_HARI[f.waktu.getDay()]} ${jamTeks(f.waktu)}` : 'Tanpa waktu';
    const tanda = f.manual ? '<span class="tanda">dipindah</span>' : f.sumber === 'tanggal-file' ? '<span class="tanda">perkiraan</span>' : '';
    return `<button type="button" class="foto" data-buka="${f.id}" aria-label="Buka ${escapeHtml(f.nama)}">
        <span class="foto-gambar" data-thumb="${f.id}">${f.thumb && f.thumb !== 'gagal' ? `<img src="${f.thumb}" alt="">` : ''}</span>
        <span class="foto-ket"><span>${waktu}</span>${tanda}</span>
        ${kartuCaption(f)}
        ${f.anomali && f.anomali.length ? '<span class="tanda tanda-anomali">isi perlu dicek</span>' : ''}
        ${f.usulan ? `<span class="tanda tanda-usulan">usulan: ${escapeHtml(f.usulan.matkul)}</span>` : ''}
      </button>`;
  }

  /** Caption di kartu foto + tanda sumbernya. */
  function kartuCaption(f) {
    if (!f.caption) return '';
    const kelas = f.captionBelumTerbaca ? ' redup' : '';
    const tanda = f.captionBelumTerbaca
      ? '<span class="tanda tanda-belum">isi belum terbaca</span>'
      : f.captionSumber === 'pengguna'
        ? '<span class="tanda tanda-edit">caption diedit</span>'
        : '';
    return `<span class="foto-caption${kelas}">${escapeHtml(f.caption)}</span>${tanda}`;
  }

  // ---------------------------------------------------------------------------
  // THUMBNAIL: dibuat saat kartu terlihat, maksimal 3 sekaligus
  // ---------------------------------------------------------------------------
  const antreanThumb = [];
  let thumbAktif = 0;
  const pengamat = new IntersectionObserver(
    (entri) => {
      for (const e of entri) {
        if (!e.isIntersecting) continue;
        pengamat.unobserve(e.target);
        antreanThumb.push(e.target.dataset.thumb);
      }
      jalankanThumb();
    },
    { rootMargin: '400px' }
  );

  function jalankanThumb() {
    while (thumbAktif < 3 && antreanThumb.length) {
      const id = antreanThumb.shift();
      const f = state.foto.find((x) => x.id === id);
      if (!f) continue;
      thumbAktif++;
      buatThumb(f).finally(() => {
        thumbAktif--;
        pasangThumb(f);
        jalankanThumb();
      });
    }
  }

  async function buatThumb(f) {
    if (f.thumb) return;
    try {
      let bmp;
      try {
        bmp = await createImageBitmap(f.file, { resizeWidth: 360, resizeQuality: 'medium', imageOrientation: 'from-image' });
      } catch (e) {
        bmp = await createImageBitmap(f.file);
      }
      const skala = Math.min(1, 360 / bmp.width);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * skala));
      c.height = Math.max(1, Math.round(bmp.height * skala));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
      f.thumb = blob ? URL.createObjectURL(blob) : 'gagal';
    } catch (e) {
      f.thumb = 'gagal'; // mis. HEIC di browser yang belum mendukung
    }
  }

  function pasangThumb(f) {
    const wadah = el.isi.querySelector(`[data-thumb="${f.id}"]`);
    if (!wadah) return;
    if (f.thumb && f.thumb !== 'gagal') wadah.innerHTML = `<img src="${f.thumb}" alt="">`;
    else wadah.innerHTML = `<span class="foto-gagal">${escapeHtml((f.nama.split('.').pop() || '').toUpperCase())}</span>`;
  }

  // ---------------------------------------------------------------------------
  // PRATINJAU & KOREKSI MANUAL
  // ---------------------------------------------------------------------------
  let urlPratinjau = null;

  function bukaPratinjau(id) {
    const f = state.foto.find((x) => x.id === id);
    if (!f) return;
    state.fotoDibuka = f;
    if (urlPratinjau) URL.revokeObjectURL(urlPratinjau);
    urlPratinjau = URL.createObjectURL(f.file);
    const img = $('pratinjau-img');
    img.src = urlPratinjau;
    img.alt = `Foto ${f.nama}`;
    $('pratinjau-judul').textContent = f.nama;

    const lokasi =
      f.status === 'cocok'
        ? `${f.matkul}${f.minggu ? `, minggu ke-${f.minggu}` : ''}`
        : f.status === 'lainnya'
          ? 'Di luar jam kuliah'
          : 'Perlu dicek';
    const diambil = f.waktu
      ? `${fmtTanggal.format(f.waktu)}, pukul ${jamTeks(f.waktu)}`
      : f.tanggalKiriman
        ? `Tidak diketahui (diterima ${fmtTanggal.format(f.tanggalKiriman)})`
        : 'Tidak diketahui';
    const baris = [
      ['Diambil', diambil],
      ['Sumber waktu', f.sumber ? LABEL_SUMBER[f.sumber] : f.kiriman ? 'Kiriman WhatsApp' : 'Tidak ada'],
      ['Masuk ke', lokasi],
      ['Alasan', f.alasan || '-'],
    ];
    if (state.aiAktif) {
      const ketSumber =
        f.captionSumber === 'pengguna'
          ? 'Diedit sendiri'
          : f.captionSumber === 'ai'
            ? 'Dibaca otomatis dari tulisan di foto'
            : f.captionSumber === 'jadwal'
              ? f.aiStatus === 'gagal'
                ? 'Dari jadwal (pembaca tulisan belum termuat)'
                : 'Dari jadwal (tulisan di foto belum terbaca jelas)'
              : 'Tulisan di foto belum selesai dibaca';
      baris.push(['Sumber caption', ketSumber]);
      if (f.ai && f.ai.terbaca) {
        const statusBaca =
          f.captionSumber === 'ai'
            ? 'Terbaca jelas'
            : 'Terbaca sebagian (kurang jelas untuk judul otomatis)';
        baris.push(['Hasil baca tulisan', statusBaca]);
      }
      if (f.topik) baris.push(['Topik', f.topik + (f.topikSumber === 'lanjutan' ? ' (lanjutan slide sebelumnya)' : '')]);
      if (f.ai && f.ai.istilah.length) baris.push(['Kata penting terdeteksi', f.ai.istilah.join(', ')]);
      if (f.anomali && f.anomali.length && f.alasan !== f.anomali.map((a) => a.pesan).join(' ')) baris.push(['Catatan pemeriksaan', f.anomali.map((a) => a.pesan).join(' ')]);
      if (f.usulan) baris.push(['Usulan mata kuliah', `${f.usulan.matkul} (kata: ${f.usulan.kata.join(', ')})`]);
    }
    $('pratinjau-data').innerHTML = baris.map(([a, b]) => `<div><dt>${a}</dt><dd>${escapeHtml(b)}</dd></div>`).join('');

    // Caption yang bisa diedit sendiri: cara paling pasti agar hasilnya benar.
    const isian = $('caption-isian');
    isian.value = f.caption || '';
    isian.placeholder = AI.captionJadwal(f);
    $('caption-tanda').hidden = !f.captionBelumTerbaca;
    $('tombol-caption-otomatis').hidden = !f.captionPengguna;

    const tujuan = $('pindah-tujuan');
    tujuan.innerHTML =
      daftarMatkul().map((m) => `<option value="m:${escapeHtml(m.nama)}">${escapeHtml(m.nama)}</option>`).join('') +
      `<option value="lainnya">Di luar jam kuliah</option>`;
    if (f.status === 'cocok' && f.matkul) tujuan.value = `m:${f.matkul}`;
    else if (f.status === 'lainnya') tujuan.value = 'lainnya';
    else if (f.usulan) tujuan.value = `m:${f.usulan.matkul}`;

    // Usulan minggu: dari waktu foto, atau dari tanggal kiriman WhatsApp bila hanya itu yang ada.
    const acuan = f.waktu || f.tanggalKiriman;
    const mingguOtomatis = acuan && state.atur.mulaiKuliah ? K.mingguKe(K.keTanggalIso(acuan), state.atur.mulaiKuliah) : null;
    $('pindah-minggu').value = f.minggu || (mingguOtomatis > 0 ? mingguOtomatis : 1);
    aturInputMinggu();
    $('tombol-otomatis').hidden = !f.manual;
    el.dialog.showModal();
  }

  function aturInputMinggu() {
    $('pindah-minggu-wadah').hidden = $('pindah-tujuan').value === 'lainnya';
  }

  function tutupPratinjau() {
    if (el.dialog.open) el.dialog.close();
  }

  // ---------------------------------------------------------------------------
  // UNDUH ZIP & CSV
  // ---------------------------------------------------------------------------
  function susunEntriZip() {
    const ikutDicek = $('opsi-dicek').checked;
    const ikutLainnya = $('opsi-lainnya').checked;
    const dipakai = new Set();
    const entri = [];
    const jalurUnik = (folder, nama) => {
      let jalur = `${folder}/${nama}`;
      let k = 2;
      while (dipakai.has(jalur.toLowerCase())) {
        const titik = nama.lastIndexOf('.');
        const dasar = titik > 0 ? nama.slice(0, titik) : nama;
        const ekst = titik > 0 ? nama.slice(titik) : '';
        jalur = `${folder}/${dasar} (${k++})${ekst}`;
      }
      dipakai.add(jalur.toLowerCase());
      return jalur;
    };
    for (const f of state.foto) {
      let folder;
      if (f.status === 'cocok') {
        const minggu = f.minggu ? `Minggu ${pad2(f.minggu)}` : 'Minggu belum diketahui';
        folder = `${namaAman(f.matkul)}/${minggu}`;
        if (f.topik && el.opsiTopik.checked) folder += `/${namaAman(f.topik)}`;
      } else if (f.status === 'lainnya') {
        if (!ikutLainnya) continue;
        folder = '_Di luar jam kuliah';
      } else {
        if (!ikutDicek) continue;
        folder = '_Perlu dicek';
      }
      entri.push({ path: jalurUnik(folder, namaAman(f.nama)), file: f.file, waktu: f.waktu });
    }
    return entri;
  }

  async function unduhZip() {
    if (sedangOcr && !confirm('Pembacaan tulisan pada foto masih berjalan, sehingga topik folder mungkin belum lengkap. Tetap unduh ZIP sekarang?')) {
      return;
    }
    const entri = susunEntriZip();
    if (!entri.length) return tampilkanToast('Tidak ada foto untuk diunduh dengan pilihan ini.');
    const tombol = $('tombol-zip');
    tombol.disabled = true;
    try {
      const blob = await buatZip(entri, (n, total) => (tombol.textContent = `Menyusun ${n}/${total}`));
      unduh(blob, `SortirKuliah-${K.keTanggalIso(new Date())}.zip`);
      tampilkanToast(`${entri.length} foto disiapkan dalam ZIP.`);
    } catch (e) {
      tampilkanToast(e.message || 'ZIP gagal dibuat.');
    } finally {
      tombol.disabled = false;
      tombol.textContent = 'Unduh ZIP';
    }
  }

  function unduhCsv() {
    const sel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const kepala = ['nama_file', 'waktu_foto', 'sumber_waktu', 'status', 'mata_kuliah', 'minggu', 'alasan', 'koreksi_manual', 'caption', 'sumber_caption', 'topik', 'istilah_kunci', 'anomali'];
    const baris = state.foto.map((f) =>
      [
        f.nama,
        f.waktu ? `${K.keTanggalIso(f.waktu)} ${jamTeks(f.waktu).replace('.', ':')}` : '',
        f.sumber || (f.kiriman ? 'kiriman-wa' : ''),
        f.status,
        f.matkul || '',
        f.minggu ?? '',
        f.alasan || '',
        f.manual ? 'ya' : 'tidak',
        f.caption || '',
        f.captionSumber ? (f.captionBelumTerbaca ? 'jadwal (isi belum terbaca)' : f.captionSumber) : '',
        f.topik || '',
        f.ai ? f.ai.istilah.join('; ') : '',
        (f.anomali || []).map((a) => a.kode).join('; '),
      ]
        .map(sel)
        .join(',')
    );
    const csv = '﻿' + [kepala.join(','), ...baris].join('\r\n');
    unduh(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `laporan-SortirKuliah-${K.keTanggalIso(new Date())}.csv`);
    tampilkanToast('Daftar foto (CSV) berhasil diunduh.');
  }

  // ---------------------------------------------------------------------------
  // EVENT
  // ---------------------------------------------------------------------------
  function resetPencarian(fokusInput) {
    state.kueri = '';
    el.cari.value = '';
    state.tabManual = false;
    renderHasil();
    if (fokusInput) el.cari.focus();
  }

  function pasangEvent() {
    if (el.keMatkul) {
      el.keMatkul.addEventListener('click', () => {
        $('panel-hasil').scrollIntoView({
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          block: 'start',
        });
      });
    }
    // Pengaturan
    el.mulai.addEventListener('change', () => {
      state.atur.mulaiKuliah = el.mulai.value;
      simpan();
      segarkan(true);
    });
    el.toleransi.addEventListener('change', () => {
      state.atur.toleransiMenit = Number(el.toleransi.value);
      simpan();
      segarkan(true);
    });
    $('tombol-libur').addEventListener('click', () => {
      const t = el.libur.value;
      if (!t) return tampilkanToast('Pilih tanggalnya dulu.');
      if (!state.atur.libur.includes(t)) state.atur.libur = [...state.atur.libur, t].sort();
      el.libur.value = '';
      simpan();
      renderPengaturan();
      segarkan(true);
    });
    el.daftarLibur.addEventListener('click', (e) => {
      const t = e.target.closest('[data-hapus-libur]');
      if (!t) return;
      state.atur.libur = state.atur.libur.filter((x) => x !== t.dataset.hapusLibur);
      simpan();
      renderPengaturan();
      segarkan(true);
    });

    // Daftar sesi: ubah nilai tanpa merender ulang baris
    const ubahSesi = (e) => {
      const kolom = e.target.dataset.kolom;
      const baris = e.target.closest('.sesi-baris');
      if (!kolom || !baris) return;
      const s = state.sesi.find((x) => x.id === baris.dataset.id);
      s[kolom] = kolom === 'hari' ? Number(e.target.value) : e.target.value;
      simpan();
      perbaruiPesanSesi();
      if (kolom === 'matkul' && e.type === 'change') perbaruiDatalist();
      segarkan(false);
    };
    el.daftarSesi.addEventListener('input', ubahSesi);
    el.daftarSesi.addEventListener('change', ubahSesi);
    el.daftarSesi.addEventListener('click', (e) => {
      const t = e.target.closest('[data-hapus-sesi]');
      if (!t) return;
      const sesi = state.sesi.find((s) => s.id === t.dataset.hapusSesi);
      if (!sesi) return;
      const nama = K.rapikanNama(sesi.matkul);
      const kunciNama = nama.toLowerCase();
      const adaSesiLain = !!nama && state.sesi.some((s) => s.id !== sesi.id && K.rapikanNama(s.matkul).toLowerCase() === kunciNama);
      const fotoTerkait = nama
        ? state.foto.filter((f) =>
            adaSesiLain
              ? f.sesiId === sesi.id
              : f.status === 'cocok' && (f.matkul || '').toLowerCase() === kunciNama
          )
        : [];
      const hariTeks = K.NAMA_HARI[sesi.hari] || '';
      const jamSesi = sesi.mulai && sesi.selesai ? ` (${hariTeks ? `${hariTeks} ` : ''}${sesi.mulai}–${sesi.selesai})` : '';

      let pesan;
      if (!nama) {
        pesan = 'Yakin ingin menghapus baris jadwal ini?';
      } else if (!adaSesiLain && fotoTerkait.length) {
        pesan =
          `Yakin ingin menghapus mata kuliah "${nama}" dari jadwal?\n\n` +
          `Tab "${nama}" beserta ${fotoTerkait.length} foto di dalamnya juga akan ikut terhapus dari arsip (foto asli di galerimu tetap aman).`;
      } else if (!adaSesiLain) {
        pesan = `Yakin ingin menghapus mata kuliah "${nama}" dari jadwal?\n\nTab "${nama}" juga akan dihapus.`;
      } else if (fotoTerkait.length) {
        pesan =
          `Yakin ingin menghapus sesi "${nama}"${jamSesi} dari jadwal?\n\n` +
          `${fotoTerkait.length} foto yang masuk di sesi ini juga akan ikut terhapus dari arsip (foto asli di galerimu tetap aman).`;
      } else {
        pesan = `Yakin ingin menghapus sesi "${nama}"${jamSesi} dari jadwal?`;
      }
      if (!confirm(pesan)) return;

      state.sesi = state.sesi.filter((s) => s.id !== sesi.id);
      if (fotoTerkait.length) {
        const idsHapus = new Set(fotoTerkait.map((f) => f.id));
        for (const f of fotoTerkait) {
          if (f.thumb && f.thumb !== 'gagal') URL.revokeObjectURL(f.thumb);
        }
        state.foto = state.foto.filter((f) => !idsHapus.has(f.id));
        if (SIMPAN) SIMPAN.hapusBanyak([...idsHapus]);
      }
      if (!adaSesiLain && kunciNama) {
        delete state.pertemuanAktif[kunciNama];
        if (state.tabAktif === kunciNama) {
          state.tabAktif = null;
          state.tabManual = false;
        }
      }
      simpan();
      renderSesi();
      segarkan(true);
      if (nama) {
        tampilkanToast(
          fotoTerkait.length
            ? `Mata kuliah ${nama} dan ${fotoTerkait.length} fotonya dihapus dari arsip.`
            : `Sesi ${nama} dihapus dari jadwal.`
        );
      }
    });
    $('tombol-tambah-sesi').addEventListener('click', () => {
      const terakhir = state.sesi[state.sesi.length - 1];
      state.sesi.push({ id: idBaru(), matkul: '', hari: terakhir ? terakhir.hari : 1, mulai: '', selesai: '' });
      renderSesi();
      const baris = el.daftarSesi.lastElementChild;
      if (baris) baris.querySelector('input').focus();
    });
    $('tombol-contoh').addEventListener('click', () => {
      const adaIsi = state.sesi.some((s) => K.rapikanNama(s.matkul));
      if (adaIsi && !confirm('Ganti jadwal sekarang dengan contoh jadwal?')) return;
      dariFormatBerkas(window.SORTIR_CONTOH_JADWAL);
      simpan();
      renderSemuaJadwal();
      tampilkanToast('Contoh jadwal dipakai. Ganti dengan jadwal kelasmu.');
    });

    // Klik blok di grid → fokus ke baris sesi yang sesuai
    el.grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fokus-sesi]');
      if (!b) return;
      const baris = el.daftarSesi.querySelector(`[data-id="${b.dataset.fokusSesi}"]`);
      if (!baris) return;
      baris.scrollIntoView({ block: 'center', behavior: 'smooth' });
      baris.querySelector('input').focus({ preventScroll: true });
      baris.classList.remove('sorot');
      void baris.offsetWidth;
      baris.classList.add('sorot');
    });

    // Impor & ekspor jadwal
    $('input-impor').addEventListener('change', async (e) => {
      const berkas = e.target.files[0];
      e.target.value = '';
      if (!berkas) return;
      try {
        dariFormatBerkas(JSON.parse(await berkas.text()));
        simpan();
        renderSemuaJadwal();
        tampilkanToast(`Jadwal diimpor: ${state.sesi.length} sesi kuliah.`);
      } catch (err) {
        tampilkanToast(err.message.includes('JSON') ? 'Berkas tidak bisa dibaca. Pastikan berformat .json.' : err.message);
      }
    });
    $('tombol-ekspor').addEventListener('click', () => {
      const teks = JSON.stringify(keFormatBerkas(), null, 2);
      unduh(new Blob([teks], { type: 'application/json' }), 'jadwal-kelas.json');
      tampilkanToast('File jadwal disimpan. Bagikan ke teman sekelas untuk diimpor.');
    });

    $('tombol-ekspor-gambar').addEventListener('click', eksporGambar);

    // Pengaturan AI & pencarian
    el.aiAktif.addEventListener('change', () => {
      state.aiAktif = el.aiAktif.checked;
      try {
        localStorage.setItem(KUNCI_AI, state.aiAktif ? '1' : '0');
      } catch (e) {
        /* abaikan */
      }
      if (state.aiAktif) bacaIsiFoto(state.foto.filter((f) => f.aiStatus === null || f.aiStatus === 'gagal').map((f) => ((f.aiStatus = null), f)));
      segarkan(true);
    });
    let jedaCari;
    el.cari.addEventListener('input', () => {
      if (el.cariHapus) el.cariHapus.hidden = !el.cari.value;
      clearTimeout(jedaCari);
      jedaCari = setTimeout(() => {
        state.kueri = el.cari.value.trim();
        state.tabManual = false;
        renderHasil();
      }, 200);
    });
    if (el.cariHapus) {
      el.cariHapus.addEventListener('click', () => resetPencarian(true));
    }

    // Pilih & tarik foto
    el.inputFoto.addEventListener('change', (e) => {
      const files = e.target.files;
      if (files && files.length) tambahFoto(files).finally(() => (e.target.value = ''));
    });
    ['dragenter', 'dragover'].forEach((ev) =>
      el.zona.addEventListener(ev, (e) => {
        e.preventDefault();
        el.zona.classList.add('aktif');
      })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      el.zona.addEventListener(ev, (e) => {
        e.preventDefault();
        el.zona.classList.remove('aktif');
      })
    );
    el.zona.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files.length) tambahFoto(e.dataTransfer.files);
    });

    // Pintasan klik pada angka ringkasan → lompat langsung ke tab terkait
    el.ringkasan.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lompat-tab]');
      if (!b || !b.dataset.lompatTab) return;
      if (state.kueri) {
        state.kueri = '';
        el.cari.value = '';
      }
      state.tabAktif = b.dataset.lompatTab;
      state.tabManual = true;
      renderHasil();
      const tombolTab = el.tab.querySelector(`[data-tab="${CSS.escape(state.tabAktif)}"]`);
      if (tombolTab) {
        tombolTab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        tombolTab.focus({ preventScroll: true });
      }
    });

    // Tab map: klik & navigasi panah
    el.tab.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]');
      if (!t) return;
      state.tabAktif = t.dataset.tab;
      state.tabManual = true;
      renderHasil();
      const tombolTab = el.tab.querySelector(`[data-tab="${CSS.escape(state.tabAktif)}"]`);
      if (tombolTab) {
        tombolTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        tombolTab.focus({ preventScroll: true });
      }
    });
    el.tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tab = [...el.tab.querySelectorAll('[data-tab]')];
      const i = tab.findIndex((t) => t.dataset.tab === state.tabAktif);
      const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + tab.length) % tab.length;
      tab[j].click();
    });

    // Galeri → pilih pertemuan, reset pencarian, atau buka pratinjau
    el.isi.addEventListener('click', (e) => {
      const p = e.target.closest('[data-pertemuan]');
      if (p) {
        state.pertemuanAktif[state.tabAktif] = p.dataset.pertemuan || null;
        renderHasil();
        return;
      }
      if (e.target.closest('[data-reset-cari]')) {
        resetPencarian(true);
        return;
      }
      const k = e.target.closest('[data-buka]');
      if (k) bukaPratinjau(k.dataset.buka);
    });
    $('tombol-tutup').addEventListener('click', tutupPratinjau);
    el.dialog.addEventListener('click', (e) => {
      if (e.target === el.dialog) tutupPratinjau(); // klik di luar kotak
    });
    el.dialog.addEventListener('close', () => {
      if (urlPratinjau) URL.revokeObjectURL(urlPratinjau);
      urlPratinjau = null;
      $('pratinjau-img').removeAttribute('src');
    });
    $('pindah-tujuan').addEventListener('change', aturInputMinggu);
    $('form-pindah').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = state.fotoDibuka;
      if (!f) return;
      const dariDicek = state.tabAktif === ID_DICEK;
      const nilai = $('pindah-tujuan').value;
      f.manual = true;
      f.sesiId = null;
      f.anomali = [];
      f.usulan = null;
      let tabTujuan;
      if (nilai === 'lainnya') {
        Object.assign(f, { status: 'lainnya', matkul: null, minggu: null, alasan: 'Dipindahkan manual.' });
        tabTujuan = ID_LAINNYA;
      } else {
        const matkulTujuan = nilai.slice(2);
        const minggu = Math.max(1, Math.round(Number($('pindah-minggu').value) || 1));
        Object.assign(f, { status: 'cocok', matkul: matkulTujuan, minggu, alasan: 'Dipindahkan manual.' });
        tabTujuan = matkulTujuan.toLowerCase();
      }
      const masihAdaDicek = state.foto.some((x) => x.id !== f.id && x.status !== 'cocok' && x.status !== 'lainnya');
      state.tabAktif = dariDicek && masihAdaDicek ? ID_DICEK : tabTujuan;
      state.tabManual = true;
      tutupPratinjau();
      segarkan(true);
      if (SIMPAN) SIMPAN.simpanSatu(f);
      tampilkanToast(nilai === 'lainnya' ? 'Foto dipindahkan ke Di luar jam kuliah.' : `Foto dipindahkan ke ${nilai.slice(2)}.`);
    });
    $('tombol-otomatis').addEventListener('click', () => {
      const f = state.fotoDibuka;
      if (!f) return;
      f.manual = false;
      tutupPratinjau();
      segarkan(true);
      if (SIMPAN) SIMPAN.simpanSatu(f);
      tampilkanToast('Foto dikembalikan ke hasil otomatis.');
    });

    // Edit caption sendiri
    $('form-caption').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = state.fotoDibuka;
      if (!f) return;
      const teks = $('caption-isian').value.replace(/\s+/g, ' ').trim();
      const otomatis = AI.susunCaption({ ...f, captionPengguna: null }).teks;
      // Kosong atau sama dengan caption otomatis: tidak dianggap diedit.
      f.captionPengguna = teks && teks !== otomatis ? teks.slice(0, 140) : null;
      terapkanCaption(f);
      tutupPratinjau();
      renderHasil();
      if (SIMPAN) SIMPAN.simpanSatu(f);
      tampilkanToast(f.captionPengguna ? 'Caption disimpan.' : 'Caption memakai hasil otomatis.');
    });
    $('tombol-caption-otomatis').addEventListener('click', () => {
      const f = state.fotoDibuka;
      if (!f) return;
      f.captionPengguna = null;
      terapkanCaption(f);
      tutupPratinjau();
      renderHasil();
      if (SIMPAN) SIMPAN.simpanSatu(f);
      tampilkanToast('Caption dikembalikan ke hasil otomatis.');
    });
    const tombolHapusFoto = $('tombol-hapus-foto');
    if (tombolHapusFoto) {
      tombolHapusFoto.addEventListener('click', () => {
        const f = state.fotoDibuka;
        if (!f) return;
        if (!confirm(`Yakin ingin menghapus "${f.nama}" dari arsip? Foto asli di galerimu tidak ikut terhapus.`)) return;
        if (f.thumb && f.thumb !== 'gagal') URL.revokeObjectURL(f.thumb);
        state.foto = state.foto.filter((x) => x.id !== f.id);
        state.fotoDibuka = null;
        if (SIMPAN) SIMPAN.hapusSatu(f.id);
        tutupPratinjau();
        segarkan(true);
        tampilkanToast('Foto dihapus dari arsip.');
      });
    }

    // Unduhan & reset
    $('tombol-zip').addEventListener('click', unduhZip);
    $('tombol-csv').addEventListener('click', unduhCsv);
    $('tombol-kosongkan').addEventListener('click', () => {
      if (!confirm('Hapus semua foto dari daftar dan arsip browser? Foto asli di galerimu tidak ikut terhapus.')) return;
      for (const f of state.foto) if (f.thumb && f.thumb !== 'gagal') URL.revokeObjectURL(f.thumb);
      state.foto = [];
      state.kueri = '';
      state.tabAktif = null;
      state.tabManual = false;
      state.pertemuanAktif = {};
      el.cari.value = '';
      state.statistik = { duplikat: 0, bukanGambar: 0 };
      if (SIMPAN) SIMPAN.kosongkan();
      segarkan(true);
      tampilkanToast('Semua foto dihapus dari arsip.');
    });
  }

  function renderSemuaJadwal() {
    renderPengaturan();
    renderSesi();
    segarkan(true);
  }

  // ---------------------------------------------------------------------------
  // EKSPOR JADWAL SEBAGAI GAMBAR (PNG)
  // ---------------------------------------------------------------------------
  function bungkusTeks(ctx, teks, lebarMaks, maksBaris) {
    const kata = String(teks).split(/\s+/);
    const baris = [];
    let cur = '';
    for (const k of kata) {
      const uji = cur ? `${cur} ${k}` : k;
      if (cur && ctx.measureText(uji).width > lebarMaks) {
        baris.push(cur);
        cur = k;
      } else cur = uji;
    }
    if (cur) baris.push(cur);
    if (baris.length > maksBaris) {
      baris.length = maksBaris;
      let akhir = baris[maksBaris - 1];
      while (akhir.length > 1 && ctx.measureText(`${akhir}…`).width > lebarMaks) akhir = akhir.slice(0, -1);
      baris[maksBaris - 1] = `${akhir}…`;
    }
    return baris;
  }

  async function eksporGambar() {
    const { sesi } = K.siapkanJadwal(state.sesi);
    if (!sesi.length) return tampilkanToast('Isi jadwal dulu sebelum disimpan sebagai gambar.');
    try {
      await Promise.all([document.fonts.load('700 16px "Plus Jakarta Sans"'), document.fonts.load('500 16px "Plus Jakarta Sans"')]);
    } catch (e) {
      /* pakai font cadangan */
    }
    const FONT = '"Plus Jakarta Sans", system-ui, "Segoe UI", Arial, sans-serif';
    const pakaiMinggu = sesi.some((s) => s.hari === 0);
    const hari = URUT_HARI.filter((x) => x !== 0 || pakaiMinggu);
    const awal = Math.floor(Math.min(...sesi.map((s) => s.mulai)) / 60) * 60;
    const akhir = Math.ceil(Math.max(...sesi.map((s) => s.selesai)) / 60) * 60;
    const jam = Math.max((akhir - awal) / 60, 1);
    const TJ = 84; // tinggi satu jam
    const lebarSumbu = 64;
    const lebarKolom = Math.max(150, Math.floor((1400 - 2 * 48 - lebarSumbu) / hari.length));
    const lebar = 2 * 48 + lebarSumbu + lebarKolom * hari.length;
    const atasGrid = 150;
    const tinggiGrid = 44 + jam * TJ;
    const tinggi = atasGrid + tinggiGrid + 100;
    const skala = 2;
    const c = document.createElement('canvas');
    c.width = lebar * skala;
    c.height = tinggi * skala;
    const g = c.getContext('2d');
    g.scale(skala, skala);
    g.fillStyle = '#F5F6F8';
    g.fillRect(0, 0, lebar, tinggi);
    g.fillStyle = '#FFFFFF';
    g.fillRect(24, 24, lebar - 48, tinggi - 48);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#1B2A57';
    g.font = `800 36px ${FONT}`;
    g.fillText('Jadwal kuliah', 48, 82);
    g.fillStyle = '#55607D';
    g.font = `500 18px ${FONT}`;
    const mulai = state.atur.mulaiKuliah ? `Kuliah dimulai ${fmtTanggalPendekTahun.format(new Date(`${state.atur.mulaiKuliah}T00:00:00Z`))}` : 'Tanggal mulai kuliah belum diisi';
    g.fillText(`${mulai}  |  Toleransi ${state.atur.toleransiMenit} menit`, 48, 114);

    const x0 = 48 + lebarSumbu;
    const y0 = atasGrid + 44;
    g.strokeStyle = '#ECEFF4';
    g.lineWidth = 1;
    g.fillStyle = '#687190';
    g.font = `500 15px ${FONT}`;
    g.textAlign = 'right';
    for (let m = awal; m <= akhir; m += 60) {
      const y = y0 + ((m - awal) / 60) * TJ;
      g.beginPath();
      g.moveTo(x0, y);
      g.lineTo(x0 + lebarKolom * hari.length, y);
      g.stroke();
      g.fillText(`${pad2(m / 60)}.00`, x0 - 10, y + 5);
    }
    g.textAlign = 'center';
    g.fillStyle = '#1B2A57';
    g.font = `700 17px ${FONT}`;
    hari.forEach((h, i) => {
      g.fillText(K.NAMA_HARI[h], x0 + i * lebarKolom + lebarKolom / 2, atasGrid + 28);
      if (i) {
        g.beginPath();
        g.moveTo(x0 + i * lebarKolom, y0);
        g.lineTo(x0 + i * lebarKolom, y0 + jam * TJ);
        g.stroke();
      }
    });
    g.textAlign = 'left';
    for (const s of sesi) {
      const i = hari.indexOf(s.hari);
      if (i < 0) continue;
      const x = x0 + i * lebarKolom + 6;
      const y = y0 + ((s.mulai - awal) / 60) * TJ + 2;
      const w = lebarKolom - 12;
      const t = Math.max(((s.selesai - s.mulai) / 60) * TJ - 4, 30);
      g.fillStyle = warnaMatkul(s.matkul);
      g.beginPath();
      g.roundRect(x, y, w, t, 10);
      g.fill();
      g.fillStyle = '#1B2A57';
      g.font = `700 16px ${FONT}`;
      const maksBaris = Math.max(1, Math.min(3, Math.floor((t - 34) / 20)));
      const baris = bungkusTeks(g, s.matkul, w - 20, maksBaris);
      baris.forEach((b, k) => g.fillText(b, x + 10, y + 24 + k * 20));
      g.fillStyle = '#3A4668';
      g.font = `500 14px ${FONT}`;
      g.fillText(`${menitKeJam(s.mulai)} - ${menitKeJam(s.selesai)}`, x + 10, y + 26 + baris.length * 20);
    }
    g.fillStyle = '#687190';
    g.font = `500 14px ${FONT}`;
    g.fillText('Dibuat dengan SortirKuliah', 48, tinggi - 40);

    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    if (!blob) return tampilkanToast('Gambar gagal dibuat.');
    unduh(blob, 'jadwal-kelas.png');
    tampilkanToast('Jadwal disimpan sebagai gambar.');
  }


  // ---------------------------------------------------------------------------
  // PANDUAN LANGKAH UNTUK PENGGUNA BARU
  // ---------------------------------------------------------------------------
  const KUNCI_PANDUAN = 'sortirkuliah:panduan:diam';
  const LANGKAH_PANDUAN = [
    {
      judul: 'Selamat datang di SortirKuliah',
      teks: 'Web ini merapikan foto slide dan papan tulis di galerimu menjadi folder per mata kuliah, minggu, dan topik. Cukup 4 langkah, sekitar 2 menit.',
      tips: 'Semua diproses di HP atau laptopmu sendiri. Tidak ada foto yang diunggah.',
    },
    {
      judul: 'Langkah 1: Isi jadwal kuliah',
      teks: 'Isi tanggal mulai kuliah, lalu mata kuliah beserta hari dan jamnya. Ini dipakai untuk mencocokkan foto dengan mata kuliah yang tepat.',
      tips: 'Ingin mencoba dulu? Tekan "Pakai contoh jadwal". Punya file jadwal dari ketua kelas? Masukkan lewat "Impor jadwal kelas", atau bagikan jadwalmu lewat "Simpan file jadwal".',
    },
    {
      judul: 'Langkah 2: Pilih foto materi',
      teks: 'Tekan "Pilih foto dari galeri" lalu pilih foto slide atau papan tulis. Boleh ratusan sekaligus. Foto kiriman WhatsApp juga bisa.',
      tips: 'Biarkan kotak "Baca isi foto dengan AI" tercentang agar tiap foto dapat topik dan caption.',
    },
    {
      judul: 'Tunggu pembacaan tulisan selesai',
      teks: 'Sistem membaca tulisan pada tiap foto untuk mencari judul dan kata penting. Pertama kali ada unduhan sekitar 15 MB, jadi sambungkan internet dan tunggu sampai tanda pembacaan selesai.',
      tips: 'Foto tidak keluar dari perangkatmu. Yang diunduh hanya pembaca teks otomatisnya.',
    },
    {
      judul: 'Langkah 3: Periksa hasilnya',
      teks: 'Foto terkelompok per mata kuliah, minggu, dan topik. Foto yang perlu diperiksa (seperti kiriman WhatsApp atau tanpa tulisan) muncul di tab "Perlu dicek" paling depan.',
      tips: 'Salah tempat atau caption kurang tepat? Klik fotonya: pindahkan ke mata kuliah yang benar, atau tulis caption sendiri. Kamu juga bisa mengklik angka ringkasan untuk langsung berpindah tab.',
    },
    {
      judul: 'Langkah 4: Unduh hasilnya',
      teks: 'Tekan "Unduh ZIP" untuk mendapat folder yang sudah rapi. "Unduh daftar foto (CSV)" menyimpan tabel daftar foto beserta caption yang bisa dibuka di Excel.',
      tips: 'Kamu bisa memilih apakah foto "Perlu dicek" dan "Di luar jam kuliah" ikut dimasukkan ke dalam ZIP.',
    },
    {
      judul: 'Akses foto per mata kuliah & pertemuan',
      teks: 'Arsip foto tersimpan otomatis di browser ini. Begitu jadwal terisi, kamu bisa menekan tombol "Mata kuliah" di bagian atas atau langsung klik tab mata kuliah di Langkah 3, lalu pilih pertemuan beserta tanggalnya untuk membuka foto dari hari sebelumnya.',
      tips: 'Menghapus mata kuliah di jadwal dilengkapi konfirmasi ganda karena tab dan foto di dalamnya juga ikut terhapus dari arsip (foto asli di galerimu tetap aman). Panduan ini bisa dibuka lagi kapan saja lewat tombol "Cara pakai".',
    },
  ];
  let langkahPanduan = 0;

  function renderPanduan() {
    const l = LANGKAH_PANDUAN[langkahPanduan];
    const akhir = langkahPanduan === LANGKAH_PANDUAN.length - 1;
    $('panduan-langkah').textContent = `${langkahPanduan + 1} dari ${LANGKAH_PANDUAN.length}`;
    $('panduan-judul').textContent = l.judul;
    $('panduan-teks').textContent = l.teks;
    $('panduan-tips').textContent = l.tips;
    $('panduan-titik').innerHTML = LANGKAH_PANDUAN.map((_, i) => `<span class="${i === langkahPanduan ? 'aktif' : ''}"></span>`).join('');
    $('panduan-mundur').hidden = langkahPanduan === 0;
    $('panduan-lewati').hidden = akhir;
    $('panduan-maju').textContent = akhir ? 'Mulai pakai' : 'Lanjut';
  }

  function bukaPanduan() {
    langkahPanduan = 0;
    renderPanduan();
    const d = $('panduan');
    if (!d.open) d.showModal();
  }

  function pasangPanduan() {
    const d = $('panduan');
    const tutup = () => {
      try {
        if ($('panduan-diam').checked) localStorage.setItem(KUNCI_PANDUAN, '1');
        else localStorage.removeItem(KUNCI_PANDUAN);
      } catch (e) {
        /* abaikan */
      }
      if (d.open) d.close();
    };
    $('panduan-maju').addEventListener('click', () => {
      if (langkahPanduan >= LANGKAH_PANDUAN.length - 1) return tutup();
      langkahPanduan++;
      renderPanduan();
    });
    $('panduan-mundur').addEventListener('click', () => {
      if (langkahPanduan > 0) langkahPanduan--;
      renderPanduan();
    });
    $('panduan-lewati').addEventListener('click', tutup);
    d.addEventListener('cancel', () => {
      /* tombol Esc: tutup biasa, pilihan "jangan tampilkan lagi" tetap dihormati */
      try {
        if ($('panduan-diam').checked) localStorage.setItem(KUNCI_PANDUAN, '1');
      } catch (e) {
        /* abaikan */
      }
    });
    $('tombol-bantuan').addEventListener('click', bukaPanduan);
    const bantuanKaki = $('tombol-bantuan-kaki');
    if (bantuanKaki) bantuanKaki.addEventListener('click', bukaPanduan);
    let diam = false;
    try {
      diam = localStorage.getItem(KUNCI_PANDUAN) === '1';
    } catch (e) {
      /* tampilkan saja */
    }
    $('panduan-diam').checked = diam;
    if (!diam) bukaPanduan();
  }

  // ---------------------------------------------------------------------------
  // MULAI
  // ---------------------------------------------------------------------------
  muat();
  try {
    state.aiAktif = localStorage.getItem(KUNCI_AI) !== '0';
  } catch (e) {
    /* tetap aktif */
  }
  el.aiAktif.checked = state.aiAktif;
  pasangEvent();
  renderSemuaJadwal();
  pasangPanduan();

  async function muatArsipFoto() {
    if (!SIMPAN || !SIMPAN.didukung()) return;
    const tersimpan = await SIMPAN.muatSemua();
    if (!tersimpan.length) return;
    state.foto = tersimpan;
    state.foto.sort((a, b) => (a.waktu?.getTime() ?? Infinity) - (b.waktu?.getTime() ?? Infinity));
    segarkan(true);
  }
  muatArsipFoto();

  // Akses untuk pengujian otomatis (lihat uji.html / tests/)
  window.SortirApp = { state, tambahFoto, klasifikasiSemua, susunEntriZip, bacaIsiFoto, terapkanAi, bukaPanduan, muatArsipFoto };
})();
