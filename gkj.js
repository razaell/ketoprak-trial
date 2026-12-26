/* gkj.js: fungsi bersama untuk halaman undangan, petugas, dan denah.
 * Tidak ada librari luar. Tidak ada innerHTML dengan data dari server.
 */
(function (w) {
  'use strict';

  var GKJ = {};
  w.GKJ = GKJ;

  // ---------- Dasar DOM ----------
  GKJ.el = function (tag, cls, teks) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (teks !== undefined && teks !== null) n.textContent = String(teks);
    return n;
  };
  GKJ.kosongkan = function (n) {
    while (n && n.firstChild) n.removeChild(n.firstChild);
  };
  GKJ.ikonSvg = function (jenis) {
    var NS = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.setAttribute('class', 'ikon');
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2.2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    var d = {
      ceklis: 'M5 12.5l4.5 4.5L19 7.5',
      silang: 'M6 6l12 12M18 6L6 18',
      sukses: 'M5 12.5l4.5 4.5L19 7.5',
      peringatan: 'M12 4l9 16H3zM12 10v4.5M12 17.5v.5',
      info: 'M12 11v6M12 7.5v.5M12 3a9 9 0 100 18 9 9 0 000-18z',
      jam: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z'
    }[jenis] || 'M5 12h14';
    p.setAttribute('d', d);
    s.appendChild(p);
    return s;
  };

  // ---------- Penyimpanan lokal (aman bila diblokir) ----------
  var memori = {};
  GKJ.simpanan = {
    ambil: function (k) {
      try { return w.localStorage.getItem(k); } catch (e) { return memori.hasOwnProperty(k) ? memori[k] : null; }
    },
    tulis: function (k, v) {
      try { w.localStorage.setItem(k, v); } catch (e) { memori[k] = v; }
    },
    hapus: function (k) {
      try { w.localStorage.removeItem(k); } catch (e) { delete memori[k]; }
    }
  };

  var KUNCI_SESI = 'gkj_sesi';
  GKJ.sesiBaca = function () {
    var raw = GKJ.simpanan.ambil(KUNCI_SESI);
    if (!raw) return null;
    try {
      var s = JSON.parse(raw);
      if (!s || !s.sesi || (s.berlaku_sampai && Date.now() > Number(s.berlaku_sampai))) {
        GKJ.sesiHapus();
        return null;
      }
      return s;
    } catch (e) {
      GKJ.sesiHapus();
      return null;
    }
  };
  GKJ.sesiSimpan = function (s) {
    GKJ.simpanan.tulis(KUNCI_SESI, JSON.stringify({ sesi: s.sesi, perangkat: s.perangkat, berlaku_sampai: s.berlaku_sampai }));
  };
  GKJ.sesiHapus = function () {
    GKJ.simpanan.hapus(KUNCI_SESI);
  };

  // ---------- Waktu (WIB, UTC+7) ----------
  GKJ.menitWIB = function (ms) {
    var t = new Date((ms === undefined ? Date.now() : ms) + 7 * 3600 * 1000);
    return t.getUTCHours() * 60 + t.getUTCMinutes();
  };
  // "HH.mm" dari server -> menit dalam hari, atau -1 bila tidak terbaca.
  GKJ.menitDariTeks = function (teks) {
    var m = /^(\d{1,2})[.:](\d{2})/.exec(String(teks || ''));
    if (!m) return -1;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  GKJ.formatJam = function (teks) {
    var m = GKJ.menitDariTeks(teks);
    if (m < 0) return '';
    var h = Math.floor(m / 60), n = m % 60;
    return (h < 10 ? '0' : '') + h + '.' + (n < 10 ? '0' : '') + n;
  };
  // Jam tiket dalam dua menit dari sekarang (pakai WIB, tepat sampai menit)
  GKJ.jamBaruSaja = function (teks) {
    var m = GKJ.menitDariTeks(teks);
    if (m < 0) return false;
    var selisih = ((GKJ.menitWIB() - m) % 1440 + 1440) % 1440;
    return selisih <= 2 || selisih >= 1438;
  };

  // ---------- Alamat dan hash ----------
  GKJ.hashBaca = function () {
    var h = String(w.location.hash || '').replace(/^#/, '');
    var m = /^(u|t)=([^&]+)/.exec(h);
    if (!m) return null;
    var nilai;
    try { nilai = decodeURIComponent(m[2]); } catch (e) { return null; }
    if (!/^[A-Za-z0-9_\-]{4,200}$/.test(nilai)) return null;
    return { jenis: m[1], nilai: nilai };
  };
  GKJ.alamatTiket = function (kode) {
    return w.location.href.split('#')[0] + '#t=' + encodeURIComponent(kode);
  };

  // ---------- Layanan: satu fungsi untuk semua panggilan server ----------
  var BATAS_TULIS_MS = 25000;
  var BATAS_BACA_MS = 15000;

  GKJ.apiSiap = function () {
    return typeof w.API === 'string' && w.API.length > 0 && w.API.indexOf('TEMPEL_ALAMAT_EXEC_DI_SINI') === -1;
  };

  var PESAN_STANDAR = {
    GALAT: 'Ada gangguan sementara. Coba lagi.',
    SIBUK: 'Sistem sedang sibuk. Coba lagi sebentar.',
    SESI_HABIS: 'Sesi petugas sudah habis. Masukkan PIN lagi.',
    PIN_SALAH: 'PIN belum sesuai. Coba lagi.',
    LINK_SALAH: 'Tautan ini tidak dikenali.',
    DITUTUP: 'Perubahan sudah ditutup. Hubungi panitia.',
    BELUM_SIAP: 'Alamat layanan belum diatur. Hubungi panitia.'
  };
  GKJ.pesanKode = function (kode, pesan) {
    return pesan || PESAN_STANDAR[kode] || PESAN_STANDAR.GALAT;
  };

  function satuPanggilan(aksi, isi, batasMs) {
    var body = { aksi: aksi };
    Object.keys(isi || {}).forEach(function (k) { body[k] = isi[k]; });
    var ctrl = typeof w.AbortController === 'function' ? new w.AbortController() : null;
    var waktu = w.setTimeout(function () { if (ctrl) ctrl.abort(); }, batasMs);
    var init = { method: 'POST', credentials: 'omit', body: JSON.stringify(body), cache: 'no-store', redirect: 'follow' };
    if (ctrl) init.signal = ctrl.signal;
    return w.fetch(w.API, init).then(function (r) {
      return r.text();
    }).then(function (teks) {
      w.clearTimeout(waktu);
      var j = null;
      try { j = JSON.parse(teks); } catch (e) { j = null; }
      if (!j || typeof j.ok !== 'boolean') {
        return { ok: false, kode: 'GALAT', pesan: PESAN_STANDAR.GALAT, sebab: 'balasan' };
      }
      if (!j.ok && !j.kode) j.kode = 'GALAT';
      return j;
    }, function (err) {
      w.clearTimeout(waktu);
      var waktuHabis = !!(err && err.name === 'AbortError');
      return { ok: false, kode: 'GALAT', pesan: PESAN_STANDAR.GALAT, sebab: waktuHabis ? 'waktu' : 'jaringan' };
    });
  }

  // GKJ.kirim(aksi, isi, opsi): satu-satunya jalan ke server.
  // opsi.baca = true: bacaan, diulang otomatis bila GALAT (acak 0.6-1.8 detik).
  // Tulisan tidak diulang otomatis; pemanggil yang memutuskan.
  GKJ.kirim = function (aksi, isi, opsi) {
    opsi = opsi || {};
    if (!GKJ.apiSiap()) {
      return Promise.resolve({ ok: false, kode: 'BELUM_SIAP', pesan: PESAN_STANDAR.BELUM_SIAP, sebab: 'konfigurasi' });
    }
    var batas = opsi.batasMs || (opsi.baca ? BATAS_BACA_MS : BATAS_TULIS_MS);
    var sisa = opsi.baca ? 2 : 0;
    function coba() {
      return satuPanggilan(aksi, isi, batas).then(function (j) {
        if (!j.ok && j.kode === 'GALAT' && sisa > 0) {
          sisa -= 1;
          var jeda = 600 + Math.floor(Math.random() * 1200);
          return new Promise(function (ok) { w.setTimeout(ok, jeda); }).then(coba);
        }
        return j;
      });
    }
    return coba();
  };

  // ---------- Check-in bersama (tamu dan petugas) ----------
  // Hasil: { jenis: 'BERHASIL'|'SUDAH_MASUK'|'TIDAK_BERLAKU'|'TIDAK_DIKENAL'|'SESI_HABIS'|'BELUM', data }
  // Balasan yang hilang diperiksa lewat getTiket, tidak ditebak.
  GKJ.checkIn = function (kode, sesi, perangkat) {
    return GKJ.kirim('checkIn', { kode: kode, sesi: sesi }, { batasMs: BATAS_TULIS_MS }).then(function (j) {
      if (j.ok) {
        var d = j.data || {};
        return { jenis: d.hasil || 'BELUM', data: d };
      }
      if (j.kode === 'SESI_HABIS' || j.kode === 'PIN_SALAH') return { jenis: 'SESI_HABIS', data: {} };
      if (j.kode === 'LINK_SALAH') return { jenis: 'TIDAK_DIKENAL', data: {} };
      return GKJ.kirim('getTiket', { kode: kode, sesi: sesi }, { baca: true }).then(function (g) {
        if (!g.ok) return { jenis: g.kode === 'SESI_HABIS' ? 'SESI_HABIS' : 'BELUM', data: {} };
        var d = g.data || {};
        if (d.status === 'HADIR' && d.hadir_pada) {
          if (d.perangkat === perangkat && GKJ.jamBaruSaja(d.hadir_pada)) {
            return { jenis: 'BERHASIL', data: { hadir_pada: d.hadir_pada, perangkat: d.perangkat, lewatBalasan: true } };
          }
          return { jenis: 'SUDAH_MASUK', data: { hadir_pada: d.hadir_pada, perangkat: d.perangkat } };
        }
        if (d.status === 'TERDAFTAR') return { jenis: 'BELUM', data: {} };
        return { jenis: 'TIDAK_BERLAKU', data: { status: d.status || '' } };
      });
    });
  };

  // Menampilkan hasil check-in dengan warna penuh, kata, dan ikon. Mengembalikan elemen hasil.
  GKJ.hasilCheckIn = function (wadah, r) {
    GKJ.kosongkan(wadah);
    var k;
    if (r.jenis === 'BERHASIL') {
      k = wadahHasil(wadah, 'hasil-ok', 'sukses', 'Berhasil', 'Tiket sah. Tamu boleh masuk.');
    } else if (r.jenis === 'SUDAH_MASUK') {
      var jam = GKJ.formatJam(r.data.hadir_pada) || '-';
      k = wadahHasil(wadah, 'hasil-sudah', 'info', 'Sudah masuk pukul ' + jam,
        'Jangan check-in lagi.' + (r.data.perangkat ? ' Tercatat di perangkat ' + r.data.perangkat + '.' : '') +
        ' Jika ragu, arahkan ke meja bantuan.');
    } else if (r.jenis === 'TIDAK_BERLAKU') {
      var st = r.data.status;
      var alasan = st === 'TIDAK HADIR' ? 'Tiket ini sudah dibatalkan. Arahkan tamu ke meja bantuan.'
        : (st === 'STANDBY' ? 'Tamu masih dalam daftar tunggu. Arahkan ke meja bantuan.'
        : 'Tamu belum mendaftar kursi. Arahkan ke meja bantuan.');
      k = wadahHasil(wadah, 'hasil-tidak', 'peringatan', 'Tidak berlaku', alasan);
    } else if (r.jenis === 'TIDAK_DIKENAL') {
      k = wadahHasil(wadah, 'hasil-tolak', 'peringatan', 'Tiket tidak dikenal', 'Arahkan tamu ke meja bantuan.');
    } else if (r.jenis === 'SESI_HABIS') {
      k = wadahHasil(wadah, 'hasil-tolak', 'peringatan', 'Sesi petugas habis', 'Masuk lagi dengan PIN. Tiket belum tercatat.');
    } else {
      k = wadahHasil(wadah, 'banner', 'peringatan', 'Belum tercatat', 'Tekan CHECK-IN lagi.');
    }
    return k;
  };
  function wadahHasil(wadah, kelas, ikon, judul, teks) {
    var k = GKJ.el('div', 'hasil ' + kelas);
    k.setAttribute('role', 'status');
    k.appendChild(GKJ.ikonSvg(ikon));
    k.appendChild(GKJ.el('p', 'hasil-judul', judul));
    k.appendChild(GKJ.el('p', 'hasil-teks', teks));
    wadah.appendChild(k);
    return k;
  }

  // ---------- Peta kursi (komponen bersama) ----------
  // wadah: elemen pembungkus. opsi: { mode: 'pilih'|'lihat', zonaSaya, bisaPilih(kode), onPilih(kode), onInfo(kode), onZoom(bool) }
  // Data kursi: peta = [[kode, baris, nomor, lantai, sisi, zona, x, y, tetangga], ...]
  var LEBAR = 905, TINGGI = 1280;
  var PPU_PILIH = 2.0;      // px per satuan minimal agar kursi bisa dipilih (target >= 44 px)
  var RADIUS_KETUK = 22;    // px
  var nomorPeta = 0;

  GKJ.peta = function (wadah, opsi) {
    opsi = opsi || {};
    nomorPeta += 1;
    var NS = 'http://www.w3.org/2000/svg';
    var api = {};
    var seats = {};          // kode -> { g, data, status }
    var daftarTombol = {};   // kode -> button (daftar non-pointer)
    var dataPeta = [];
    // kotak isi: seluruh kursi dan panggung (diisi ulang saat data datang)
    var isi = { x0: 60, y0: 110, x1: 850, y1: 1250 };
    var kamera = { cx: 455, cy: 680, ppu: 1 };
    var fit = 0.4;
    var W = 300, H = 400;
    var bergerak = false;
    var pointers = {};
    var pinch = null;
    var drag = null;
    var animId = 0;
    var lantaiBox = {};
    var reduceMotion = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var zonaSaya = opsi.zonaSaya || null;
    var terisiSet = {}, diblokirSet = {}, sayaSet = {}, pilihMap = {};
    var namaDari = null;
    var bisaPilih = opsi.bisaPilih || function () { return false; };
    var zoomAkhir = null;

    // Kanvas SVG
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + LEBAR + ' ' + TINGGI);
    svg.setAttribute('class', 'denah-svg ' + (opsi.mode === 'lihat' ? 'lihat' : 'pilih'));
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'Denah kursi. Gunakan daftar kursi untuk memilih tanpa layar sentuh.');
    var defs = document.createElementNS(NS, 'defs');
    var pola = document.createElementNS(NS, 'pattern');
    var hatchId = 'gkj-hatch-' + nomorPeta;
    pola.setAttribute('id', hatchId);
    pola.setAttribute('width', '6');
    pola.setAttribute('height', '6');
    pola.setAttribute('patternUnits', 'userSpaceOnUse');
    pola.setAttribute('patternTransform', 'rotate(45)');
    var latar = document.createElementNS(NS, 'rect');
    latar.setAttribute('width', '6'); latar.setAttribute('height', '6'); latar.setAttribute('fill', '#3c3733');
    var garis = document.createElementNS(NS, 'line');
    garis.setAttribute('x1', '0'); garis.setAttribute('y1', '0'); garis.setAttribute('x2', '0'); garis.setAttribute('y2', '6');
    garis.setAttribute('stroke', '#a39a90'); garis.setAttribute('stroke-width', '2');
    pola.appendChild(latar); pola.appendChild(garis);
    defs.appendChild(pola);
    svg.appendChild(defs);

    var gPanggung = document.createElementNS(NS, 'g');
    var gLantai = document.createElementNS(NS, 'g');
    var gBaris = document.createElementNS(NS, 'g');
    var gKursi = document.createElementNS(NS, 'g');
    svg.appendChild(gPanggung);
    svg.appendChild(gLantai);
    svg.appendChild(gBaris);
    svg.appendChild(gKursi);

    // Panggung (digambar sebagai layar di atas deret kursi)
    var panggung = document.createElementNS(NS, 'path');
    panggung.setAttribute('d', 'M160 120 H745 V205 Q452 232 160 205 Z');
    panggung.setAttribute('class', 'panggung');
    gPanggung.appendChild(panggung);
    var teksPanggung = document.createElementNS(NS, 'text');
    teksPanggung.setAttribute('x', '452.5'); teksPanggung.setAttribute('y', '170');
    teksPanggung.setAttribute('text-anchor', 'middle');
    teksPanggung.setAttribute('class', 'label-panggung');
    teksPanggung.textContent = 'PANGGUNG';
    gPanggung.appendChild(teksPanggung);

    function teksSvg(x, y, teks, kelas, anchor) {
      var t = document.createElementNS(NS, 'text');
      t.setAttribute('x', String(x));
      t.setAttribute('y', String(y));
      t.setAttribute('text-anchor', anchor || 'middle');
      t.setAttribute('class', kelas);
      t.textContent = teks;
      return t;
    }
    gLantai.appendChild(teksSvg(452.5, 258, 'LANTAI BAWAH', 'label-lantai'));
    // Lantai atas = dua baris belakang (AA, BB) dan kolom samping kiri-kanan (CC)
    gLantai.appendChild(teksSvg(452.5, 1086, 'LANTAI ATAS', 'label-lantai'));
    gLantai.appendChild(teksSvg(95, 336, 'ATAS', 'label-lantai'));
    gLantai.appendChild(teksSvg(810.5, 336, 'ATAS', 'label-lantai'));

    // Kursi: kode lengkap tampak saat zoom (C-12), nomor saja tidak cukup
    function buatKursi(p) {
      var kode = p[0], x = Number(p[6]), y = Number(p[7]);
      var g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'kursi zona-' + String(p[5]).toLowerCase());
      g.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      g.setAttribute('data-kode', kode);
      var r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', '-9.5'); r.setAttribute('y', '-8.5');
      r.setAttribute('width', '19'); r.setAttribute('height', '17');
      r.setAttribute('rx', '4');
      g.appendChild(r);
      var t = document.createElementNS(NS, 'text');
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('dy', '0.35em');
      t.setAttribute('class', 'nomor-kursi huruf-' + kode.length);
      t.textContent = kode;
      g.appendChild(t);
      var ceklis = document.createElementNS(NS, 'path');
      ceklis.setAttribute('d', 'M-5 0.5 L-1.8 3.8 L5 -3.6');
      ceklis.setAttribute('class', 'tanda tanda-ceklis');
      var silang = document.createElementNS(NS, 'path');
      silang.setAttribute('d', 'M-4 -4 L4 4 M4 -4 L-4 4');
      silang.setAttribute('class', 'tanda tanda-silang');
      g.appendChild(ceklis);
      g.appendChild(silang);
      gKursi.appendChild(g);
      return { g: g, data: p, status: '' };
    }

    // Bangun ulang dari daftar peta (dipanggil saat data kursi datang)
    api.setPeta = function (peta) {
      dataPeta = peta || [];
      GKJ.kosongkan(gKursi);
      GKJ.kosongkan(gBaris);
      seats = {};
      daftarTombol = {};
      var minBaris = {};
      lantaiBox = {};
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      dataPeta.forEach(function (p) {
        var s = buatKursi(p);
        seats[p[0]] = s;
        var x = Number(p[6]), y = Number(p[7]);
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        var b = minBaris[p[1]];
        if (!b || x < b.x) minBaris[p[1]] = { x: x, y: y };
        var lt = lantaiBox[p[3]] || (lantaiBox[p[3]] = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
        if (x < lt.x0) lt.x0 = x; if (x > lt.x1) lt.x1 = x;
        if (y < lt.y0) lt.y0 = y; if (y > lt.y1) lt.y1 = y;
      });
      if (dataPeta.length) {
        isi = { x0: Math.min(x0 - 22, 120), y0: 110, x1: Math.max(x1 + 22, 790), y1: Math.max(y1 + 22, 1250) };
      }
      Object.keys(minBaris).forEach(function (k) {
        var t = teksSvg(minBaris[k].x - 17, minBaris[k].y, k, 'label-baris', 'end');
        t.setAttribute('dy', '0.35em');
        gBaris.appendChild(t);
      });
      kamera.cx = (isi.x0 + isi.x1) / 2;
      kamera.cy = (isi.y0 + isi.y1) / 2;
      api.segarKelas();
      api.bangunDaftar();
    };

    // Status: { terisi:[], diblokir:[], saya:[], pilih:{urutan: kode}, zonaSaya, nama(urutan) }
    api.setStatus = function (st) {
      st = st || {};
      terisiSet = {}; diblokirSet = {}; sayaSet = {}; pilihMap = {};
      (st.terisi || []).forEach(function (k) { terisiSet[k] = true; });
      (st.diblokir || []).forEach(function (k) { diblokirSet[k] = true; });
      (st.saya || []).forEach(function (k) { sayaSet[k] = true; });
      var p = st.pilih || {};
      Object.keys(p).forEach(function (u) { if (p[u]) pilihMap[p[u]] = u; });
      if (st.zonaSaya !== undefined) zonaSaya = st.zonaSaya;
      if (st.nama) namaDari = st.nama;
      api.segarKelas();
    };

    function statusSeat(kode, p) {
      if (pilihMap[kode]) return 'pilih';
      if (diblokirSet[kode]) return 'blok';
      if (terisiSet[kode] && !sayaSet[kode]) return 'terisi';
      if (opsi.mode === 'lihat') return terisiSet[kode] ? 'terisi' : 'kosong';
      if (zonaSaya && p[5] !== zonaSaya) return 'lain';
      if (bisaPilih(kode)) return 'bisa';
      return 'kosong';
    }

    api.segarKelas = function () {
      dataPeta.forEach(function (p) {
        var s = seats[p[0]];
        if (!s) return;
        var st = statusSeat(p[0], p);
        if (st !== s.status) {
          if (s.status) s.g.classList.remove(s.status);
          s.g.classList.add(st);
          s.status = st;
        }
      });
      Object.keys(daftarTombol).forEach(function (k) {
        var b = daftarTombol[k];
        var st = seats[k] ? seats[k].status : '';
        var teks = { pilih: 'dipilih, tekan untuk batalkan', blok: 'diblokir', terisi: 'sudah terisi', bisa: 'tersedia', kosong: 'tidak tersedia', lain: 'zona lain' }[st] || '';
        if (pilihMap[k]) teks = 'dipilih untuk ' + (namaDari ? namaDari(pilihMap[k]) : 'Tamu ' + pilihMap[k]) + ', tekan untuk batalkan';
        b.setAttribute('aria-label', k + ', ' + teks);
        b.setAttribute('data-status', st);
        b.disabled = !(st === 'bisa' || st === 'pilih') || opsi.mode === 'lihat';
      });
    };

    // Daftar non-pointer, per baris (dibuat saat dibuka)
    api.bangunDaftar = function (wadahDaftar) {
      if (!wadahDaftar) return;
      GKJ.kosongkan(wadahDaftar);
      var baris = {}, urut = [];
      dataPeta.forEach(function (p) {
        if (zonaSaya && p[5] !== zonaSaya && !terisiSet[p[0]] && !pilihMap[p[0]]) return;
        if (!baris[p[1]]) { baris[p[1]] = []; urut.push(p[1]); }
        baris[p[1]].push(p);
      });
      urut.forEach(function (k) {
        var blok = GKJ.el('div', 'daftar-baris');
        blok.appendChild(GKJ.el('h3', 'daftar-judul', 'Baris ' + k));
        var kumpulan = GKJ.el('div', 'daftar-kursi');
        baris[k].sort(function (a, b) { return Number(a[2]) - Number(b[2]); });
        baris[k].forEach(function (p) {
          var b = GKJ.el('button', 'daftar-tombol', p[0]);
          b.type = 'button';
          b.setAttribute('data-kode', p[0]);
          b.addEventListener('click', function () {
            if (opsi.onPilih) opsi.onPilih(p[0]);
          });
          daftarTombol[p[0]] = b;
          kumpulan.appendChild(b);
        });
        blok.appendChild(kumpulan);
        wadahDaftar.appendChild(blok);
      });
      api.segarKelas();
    };

    // ---------- Kamera ----------
    // Petunjuk menempel di bawah denah: sisakan ruang supaya tidak menutup baris terakhir.
    function ruangBawah() { return opsi.mode === 'pilih' && H > 200 ? 54 : 0; }
    function pusatY(ppu) { return (isi.y0 + isi.y1) / 2 + ruangBawah() / 2 / ppu; }
    function hitungFit() {
      var lebarIsi = isi.x1 - isi.x0, tinggiIsi = isi.y1 - isi.y0;
      return Math.min(W / lebarIsi, Math.max(60, H - ruangBawah()) / tinggiIsi);
    }
    function terapkan() {
      var ppu = kamera.ppu;
      var vw = W / ppu, vh = H / ppu;
      svg.setAttribute('viewBox', [kamera.cx - vw / 2, kamera.cy - vh / 2, vw, vh].join(' '));
      var zoom = ppu >= PPU_PILIH;
      svg.classList.toggle('zoom', zoom);
      if (api.onZoom && zoom !== zoomAkhir) { zoomAkhir = zoom; api.onZoom(zoom); }
    }
    function batasKamera() {
      var vw = W / kamera.ppu, vh = H / kamera.ppu;
      if (vw >= LEBAR) kamera.cx = (isi.x0 + isi.x1) / 2; else kamera.cx = Math.min(isi.x1 + 40, Math.max(isi.x0 - 40, kamera.cx));
      if (vh >= TINGGI) kamera.cy = pusatY(kamera.ppu); else kamera.cy = Math.min(isi.y1 + 40, Math.max(isi.y0 - 40, kamera.cy));
    }
    function kePetaPx(px, py) {
      return { x: kamera.cx + (px - W / 2) / kamera.ppu, y: kamera.cy + (py - H / 2) / kamera.ppu };
    }
    function animasiKe(tujuan, durasi) {
      var id = ++animId;
      var awal = { cx: kamera.cx, cy: kamera.cy, ppu: kamera.ppu };
      if (reduceMotion || !w.requestAnimationFrame) {
        kamera.cx = tujuan.cx; kamera.cy = tujuan.cy; kamera.ppu = tujuan.ppu;
        bergerak = false;
        batasKamera(); terapkan();
        return;
      }
      bergerak = true;
      var mulai = null;
      function langkah(t) {
        if (id !== animId) return;
        if (mulai === null) mulai = t;
        var k = Math.min(1, (t - mulai) / durasi);
        var e = 1 - Math.pow(1 - k, 3);
        kamera.cx = awal.cx + (tujuan.cx - awal.cx) * e;
        kamera.cy = awal.cy + (tujuan.cy - awal.cy) * e;
        kamera.ppu = awal.ppu + (tujuan.ppu - awal.ppu) * e;
        terapkan();
        if (k < 1) {
          w.requestAnimationFrame(langkah);
        } else {
          bergerak = false;
          batasKamera(); terapkan();
        }
      }
      w.requestAnimationFrame(langkah);
    }
    function batasPpu(v) {
      return Math.max(fit * 0.95, Math.min(fit * 12, v));
    }
    var PPU_ZOOM = 2.6;
    function ppuZoom() { return Math.max(PPU_ZOOM, fit * 4); }

    api.lihatSemua = function () {
      animasiKe({ cx: (isi.x0 + isi.x1) / 2, cy: pusatY(fit), ppu: fit }, 320);
    };
    api.lantai = function (nama) {
      var box = lantaiBox[nama];
      if (!box) return;
      // Bila ada kursi yang bisa dipilih di lantai ini, langsung perbesar ke sana.
      var tx = LEBAR / 2, ty = nama === 'atas' ? 1140 : (box.y0 + box.y1) / 2, dekat = null, jd = 1e9;
      dataPeta.forEach(function (p) {
        if (p[3] !== nama || !seats[p[0]] || seats[p[0]].status !== 'bisa') return;
        var j = Math.hypot(Number(p[6]) - tx, Number(p[7]) - ty);
        if (j < jd) { jd = j; dekat = p[0]; }
      });
      if (dekat) return api.zoomKe(dekat);
      var bw = box.x1 - box.x0 + 90, bh = box.y1 - box.y0 + 90;
      var ppu = Math.min(W / bw, H / bh);
      ppu = Math.max(fit * 0.95, Math.min(fit * 12, ppu));
      animasiKe({ cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, ppu: ppu }, 380);
    };
    api.zoomKe = function (kode) {
      var s = seats[kode];
      if (!s) return;
      animasiKe({ cx: Number(s.data[6]), cy: Number(s.data[7]), ppu: ppuZoom() }, 360);
    };
    api.sudahZoom = function () { return kamera.ppu >= PPU_PILIH; };
    api.sedangBergerak = function () { return bergerak; };

    function zoomDiTitik(px, py, ppuBaru) {
      var titik = kePetaPx(px, py);
      kamera.ppu = batasPpu(ppuBaru);
      kamera.cx = titik.x - (px - W / 2) / kamera.ppu;
      kamera.cy = titik.y - (py - H / 2) / kamera.ppu;
      batasKamera();
      terapkan();
    }

    // ---------- Ketuk, geser, cubit ----------
    // Koordinat layar (clientX/Y) diubah ke koordinat dalam kotak peta
    function kotakLokal(clientX, clientY) {
      var r = wadah.getBoundingClientRect();
      return { x: clientX - r.left, y: clientY - r.top };
    }
    function kursiTerdekat(px, py) {
      var p = kePetaPx(px, py), best = null, bestD = 1e9;
      for (var i = 0; i < dataPeta.length; i++) {
        var d = dataPeta[i];
        var dx = Number(d[6]) - p.x, dy = Number(d[7]) - p.y;
        var jarak = Math.sqrt(dx * dx + dy * dy) * kamera.ppu;
        if (jarak < bestD) { bestD = jarak; best = d; }
      }
      return bestD <= RADIUS_KETUK ? best : null;
    }
    function ketuk(clientX, clientY) {
      if (bergerak) return;
      var lokal = kotakLokal(clientX, clientY);
      if (!api.sudahZoom()) {
        var t = kePetaPx(lokal.x, lokal.y);
        animasiKe({ cx: t.x, cy: t.y, ppu: ppuZoom() }, 360);
        return;
      }
      var k = kursiTerdekat(lokal.x, lokal.y);
      if (!k) return;
      if (bisaPilih(k[0]) || pilihMap[k[0]]) {
        if (opsi.onPilih) opsi.onPilih(k[0]);
      } else if (opsi.onInfo) {
        opsi.onInfo(k[0]);
      }
    }

    svg.addEventListener('pointerdown', function (e) {
      if (Object.keys(pointers).length >= 2) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
      var ids = Object.keys(pointers);
      if (ids.length === 1) {
        drag = { x: e.clientX, y: e.clientY, awal: { x: e.clientX, y: e.clientY }, waktu: Date.now(), jauh: 0 };
        pinch = null;
      } else if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var jarak = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        pinch = { jarak: jarak, ppu: kamera.ppu };
        drag = null;
      }
    });
    svg.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2 && pinch) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var jarak = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        if (!bergerak) {
          var lm = kotakLokal((a.x + b.x) / 2, (a.y + b.y) / 2);
          zoomDiTitik(lm.x, lm.y, pinch.ppu * (jarak / pinch.jarak));
        }
        e.preventDefault();
        return;
      }
      if (ids.length === 1 && drag && !bergerak) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.jauh = Math.max(drag.jauh, Math.hypot(e.clientX - drag.awal.x, e.clientY - drag.awal.y));
        if (drag.jauh > 8) {
          kamera.cx -= dx / kamera.ppu;
          kamera.cy -= dy / kamera.ppu;
          batasKamera();
          terapkan();
        }
        drag.x = e.clientX; drag.y = e.clientY;
        e.preventDefault();
      }
    });
    function selesai(e) {
      if (!pointers[e.pointerId]) return;
      var ids = Object.keys(pointers);
      delete pointers[e.pointerId];
      if (ids.length === 1 && drag) {
        var cepat = Date.now() - drag.waktu < 450;
        if (drag.jauh <= 8 && cepat && !pinch) ketuk(e.clientX, e.clientY);
        drag = null;
      }
      if (Object.keys(pointers).length === 0) {
        pinch = null;
        drag = null;
      } else if (Object.keys(pointers).length === 1) {
        pinch = null;
        var sisaId = Object.keys(pointers)[0];
        drag = { x: pointers[sisaId].x, y: pointers[sisaId].y, awal: { x: pointers[sisaId].x, y: pointers[sisaId].y }, waktu: Date.now(), jauh: 99 };
      }
    }
    svg.addEventListener('pointerup', selesai);
    svg.addEventListener('pointercancel', selesai);

    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var lokal = kotakLokal(e.clientX, e.clientY);
      var faktor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      zoomDiTitik(lokal.x, lokal.y, kamera.ppu * faktor);
    }, { passive: false });

    // Ukuran
    api.ukur = function () {
      var r = wadah.getBoundingClientRect();
      var lebarNyata = r.width || wadah.clientWidth, tinggiNyata = r.height || wadah.clientHeight;
      if (!lebarNyata || !tinggiNyata) return;   // layar tersembunyi: ukur lagi nanti
      W = lebarNyata;
      H = tinggiNyata;
      var lamaFit = fit;
      fit = hitungFit();
      if (!lamaFit || kamera.ppu < PPU_PILIH) {
        kamera.ppu = fit;
        kamera.cx = (isi.x0 + isi.x1) / 2; kamera.cy = pusatY(fit);
      } else {
        kamera.ppu = batasPpu(kamera.ppu * (fit / lamaFit));
      }
      batasKamera();
      terapkan();
    };

    wadah.appendChild(svg);
    wadah.classList.add('peta-wadah');
    api.svg = svg;
    api.onZoom = opsi.onZoom || null;
    if (w.ResizeObserver) {
      new w.ResizeObserver(function () { api.ukur(); }).observe(wadah);
    }
    api.kode = function () { return Object.keys(seats); };
    api.dataKursi = function (kode) { return seats[kode] ? seats[kode].data : null; };
    svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    api.hatchId = hatchId;
    return api;
  };

  // Menghitung ulang ukuran saat layar berubah
  GKJ.pasangResize = function (fungsi) {
    var t = null;
    w.addEventListener('resize', function () {
      w.clearTimeout(t);
      t = w.setTimeout(fungsi, 120);
    });
    w.addEventListener('orientationchange', function () { w.setTimeout(fungsi, 250); });
  };
})(window);
