/* tamu.js: halaman undangan (#u=) dan tiket (#t=). Memakai GKJ.kirim, GKJ.peta, GKJ.checkIn. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var VIEWS = ['v-muat', 'v-pesan', 'v-siapa', 'v-tidak-konfirm', 'v-tinjau', 'v-tiket', 'v-tunggu', 'v-satu'];
  var POLL_MS = 20000;
  var BATAS_BERSAMA_MS = 25000;
  var TUNGGU = 'Mohon tunggu, ini bisa sampai 15 detik.';
  var PESAN_BELUM = 'Pilihan Anda belum tersimpan. Silakan coba lagi.';

  var S = {
    tok: null,
    data: null,          // balasan getTamu terakhir
    orang: [],
    byKode: {},
    peta: [],
    terisi: [], diblokir: [],
    mine: {},            // kursi milik tamu saat ini: kode -> urutan
    hadir: [],           // urutan yang datang (untuk pilih kursi)
    pilih: {},           // urutan -> kode kursi
    urutPilih: [],
    mode: 'pasangan',    // 'pasangan' | 'terpisah' | 'tunggal'
    versi: 0,            // naik tiap perubahan; balasan lama dibuang
    reqId: 0,            // naik tiap pindah alamat (hash)
    kirimSedang: false,
    petaAktif: false,
    petaBuat: null,
    petaTerpasang: null,
    petaDaftarDibangun: false,
    tiketAktif: 0,
    kodeTiketSatu: null,
    pollId: 0,
    posterCoba: false,
    kabarNanti: null
  };

  // ---------- Tampilan ----------
  function tampil(id) {
    VIEWS.forEach(function (v) { var n = $(v); if (n) n.hidden = (v !== id); });
    $('utama').hidden = false;
    if (id !== 'v-muat') {
      if (S.kabarNanti) { kabar(S.kabarNanti); S.kabarNanti = null; } else { kabar(''); }
    }
    if (window.scrollTo) window.scrollTo(0, 0);
  }
  function kabar(teks, nanti) {
    if (nanti) { S.kabarNanti = teks; return; }
    var k = $('kabar');
    k.textContent = teks || '';
    k.className = 'banner' + (/sudah tercatat/.test(teks || '') ? ' banner-ok' : '');
    if (/halaman petugas/.test(teks || '')) {
      var a = GKJ.el('a', '', ' Masukkan PIN');
      a.setAttribute('href', 'petugas.html');
      k.appendChild(a);
    }
    k.hidden = !teks;
  }
  function setJudulAcara(nama) {
    $('judul-acara').textContent = nama || 'Undangan';
  }
  function setPetugasMode(on) {
    document.body.classList.toggle('gelap', !!on);
    document.querySelector('.kepala').hidden = !!on;   // layar petugas: hanya nama, kursi, dan hasil
  }
  function pesanPenuh(judul, teks, bisaUlang) {
    tutupPeta(false);
    $('pesan-judul').textContent = judul;
    $('pesan-teks').textContent = teks;
    var ulang = $('pesan-ulang');
    ulang.hidden = !bisaUlang;
    ulang.onclick = function () { muatDariHash(); };
    tampil('v-pesan');
  }
  function galat(id, teks) {
    var n = $(id);
    n.textContent = teks || '';
    n.hidden = !teks;
  }
  function kunciBagian(id, kunci) {
    var sec = $(id);
    if (!sec) return;
    Array.prototype.forEach.call(sec.querySelectorAll('button'), function (b) { b.disabled = kunci; });
  }
  function tierTeks(t) {
    return { VVIP: 'VVIP', VIP: 'VIP', REGULER: 'Reguler' }[t] || t || '';
  }
  function statusTeks(s) {
    return { 'TERDAFTAR': 'Terdaftar', 'HADIR': 'Sudah hadir', 'BELUM DAFTAR': 'Belum mendaftar', 'TIDAK HADIR': 'Tidak hadir', 'STANDBY': 'Daftar tunggu' }[s] || s || '';
  }
  function statusKelas(s) {
    return { 'TERDAFTAR': 'status-daftar', 'HADIR': 'status-hadir', 'BELUM DAFTAR': 'status-belum', 'TIDAK HADIR': 'status-tidak', 'STANDBY': 'status-tunggu' }[s] || 'status-belum';
  }
  // Lantai hanya dicetak bila kursi sudah ada
  function lantaiTeks(kode) {
    if (!kode) return '';
    var b = S.byKode[kode];
    if (!b) return '';
    return b[3] === 'atas' ? 'Lantai atas' : 'Lantai bawah';
  }
  function kontakTeks(d) {
    var k = (d && d.acara && d.acara.kontak) || '';
    return k || 'Hubungi panitia registrasi.';
  }
  function sapaan() {
    var nama = S.orang.map(function (o) { return o.nama; });
    if (nama.length === 0) return 'Yth. Bapak/Ibu';
    if (nama.length === 1) return 'Yth. ' + nama[0];
    return 'Yth. ' + nama[0] + ' dan ' + nama[1];
  }
  function namaOrang(u) {
    for (var i = 0; i < S.orang.length; i++) if (S.orang[i].urutan === u) return S.orang[i].nama;
    return 'Tamu ' + u;
  }
  function aktif(o) { return o.status === 'TERDAFTAR' || o.status === 'HADIR'; }
  function mulaiBerikutnya(d) {
    S.byKode = {};
    (d.peta || []).forEach(function (p) { S.byKode[p[0]] = p; });
    S.peta = d.peta || [];
  }
  function setStatusDariData(d) {
    S.orang = d.orang || [];
    S.terisi = d.terisi || [];
    S.diblokir = d.diblokir || [];
    S.mine = {};
    S.orang.forEach(function (o) {
      if (aktif(o) && o.kursi) S.mine[o.kursi] = o.urutan;
    });
  }
  function updateStatus(d) {
    S.data.orang = d.orang;
    S.data.konfirmasi_hadir = d.konfirmasi_hadir;
    if (d.terisi) S.data.terisi = d.terisi;
    if (d.diblokir) S.data.diblokir = d.diblokir;
    setStatusDariData(S.data);
  }

  // ---------- Muat dan arah ----------
  function muatDariHash() {
    var h = GKJ.hashBaca();
    S.reqId += 1;
    S.versi += 1;
    S.kirimSedang = false;
    tutupPeta(false);
    setPetugasMode(false);
    if (!GKJ.apiSiap()) {
      return pesanPenuh('Halaman belum siap', 'Alamat layanan belum diatur. Hubungi panitia.', false);
    }
    if (!h) {
      return pesanPenuh('Tautan belum lengkap', 'Buka tautan undangan yang Anda terima dari panitia.', false);
    }
    if (h.jenis === 'u') return muatTamu(h.nilai);
    return muatTiket(h.nilai);
  }

  function muatTamu(tok) {
    S.tok = tok;
    S.kodeTiketSatu = null;
    var id = S.reqId;
    $('muat-teks').textContent = 'Memuat undangan Anda...';
    tampil('v-muat');
    GKJ.kirim('getTamu', { token: tok }, { baca: true }).then(function (j) {
      if (id !== S.reqId) return;
      if (!j.ok) return gagalTamu(j);
      S.data = j.data;
      terapkanTamu(j.data);
    });
  }

  function gagalTamu(j) {
    if (j.kode === 'STANDBY') {
      return pesanPenuh('Undangan dalam daftar tunggu', 'Undangan Anda masih dalam daftar tunggu. Silakan hubungi panitia registrasi untuk informasi lebih lanjut.', false);
    }
    if (j.kode === 'LINK_SALAH') {
      return pesanPenuh('Tautan tidak dikenali', 'Periksa kembali tautan dari panitia, atau hubungi panitia registrasi.', false);
    }
    return pesanPenuh('Gangguan sementara', GKJ.pesanKode(j.kode, j.pesan), true);
  }

  // Memilih tampilan dari keadaan server. Dipakai setiap kali data tamu datang.
  function terapkanTamu(d) {
    mulaiBerikutnya(d);
    setStatusDariData(d);
    setJudulAcara((d.acara || {}).nama);
    if (d.tier === 'VVIP') return tampilVvip(d);
    if (S.orang.some(aktif)) return tampilTiket(d);
    var semuaTidak = S.orang.length > 0 && S.orang.every(function (o) { return o.status === 'TIDAK HADIR'; });
    if (d.konfirmasi_hadir === 'TIDAK' || semuaTidak) return tampilTiketTidak(d);
    if (!d.bisa_ubah) {
      return pesanPenuh('Pendaftaran sudah ditutup', (d.alasan || 'Pendaftaran sudah ditutup.') + ' ' + kontakTeks(d), false);
    }
    return tampilSiapa(d, null);
  }

  // ---------- Siapa yang hadir ----------
  // terpilih: urutan yang dicentang saat awal (null = semua)
  function tampilSiapa(d, terpilih) {
    tampil('v-siapa');
    var acara = d.acara || {};
    $('siapa-sapaan').textContent = sapaan();
    $('siapa-acara').textContent = [acara.nama, acara.tanggal].filter(Boolean).join(', ');
    $('siapa-tempat').textContent = acara.tempat || '';
    $('siapa-batas').textContent = acara.batas ? 'Batas pendaftaran: ' + acara.batas + '.' : '';
    var daftar = $('siapa-pilihan');
    GKJ.kosongkan(daftar);
    var dua = S.orang.length > 1;
    $('siapa-kotak').hidden = !dua;
    $('siapa-tunggal').hidden = dua;
    if (!dua && S.orang[0]) $('siapa-tunggal').textContent = 'Anda akan memilih kursi untuk ' + S.orang[0].nama + '.';
    var pilihAwal = terpilih || S.orang.map(function (o) { return o.urutan; });
    if (dua) {
      S.orang.forEach(function (o) {
        var kotak = GKJ.el('div', 'pilihan');
        var lab = GKJ.el('label', 'pilihan-label');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.id = 'hadir-' + o.urutan;
        cb.name = 'hadir';
        cb.value = String(o.urutan);
        cb.checked = pilihAwal.indexOf(o.urutan) !== -1;
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(o.nama));
        kotak.appendChild(lab);
        kotak.classList.toggle('dipilih', cb.checked);
        cb.addEventListener('change', function () { kotak.classList.toggle('dipilih', cb.checked); });
        daftar.appendChild(kotak);
      });
    }
    galat('siapa-galat', '');
    posterPasang();
  }

  // Poster opsional (poster.jpg di samping halaman). Tidak tampil bila berkas tidak ada.
  function posterPasang() {
    if (S.posterCoba) return;
    S.posterCoba = true;
    var sec = $('v-siapa');
    var img = document.createElement('img');
    img.className = 'poster';
    img.alt = '';
    img.onload = function () { sec.insertBefore(img, sec.firstChild); };
    img.onerror = function () { };
    img.src = 'poster.jpg';
  }

  $('form-siapa').addEventListener('submit', function (e) {
    e.preventDefault();
    var dua = S.orang.length > 1;
    var hadir = [];
    if (dua) {
      var kotak = document.querySelectorAll('input[name="hadir"]');
      for (var i = 0; i < kotak.length; i++) if (kotak[i].checked) hadir.push(Number(kotak[i].value));
      if (hadir.length === 0) {
        galat('siapa-galat', 'Centang minimal satu nama. Jika tidak bisa hadir, pilih "Tidak bisa hadir" di bawah.');
        return;
      }
    } else {
      hadir = [S.orang[0].urutan];
    }
    galat('siapa-galat', '');
    S.hadir = hadir.sort(function (a, b) { return a - b; });
    // Kursi yang sudah dimiliki orang yang tetap hadir ikut terpilih
    S.pilih = {};
    S.orang.forEach(function (o) {
      if (S.hadir.indexOf(o.urutan) !== -1 && aktif(o) && o.kursi) S.pilih[o.urutan] = o.kursi;
    });
    S.urutPilih = S.hadir.filter(function (u) { return S.pilih[u]; });
    mode(S.hadir.length === 2 ? 'pasangan' : 'tunggal');
    bukaPeta();
  });

  $('siapa-tidak').addEventListener('click', function () {
    $('tidak-teks').textContent = 'Anda tidak bisa hadir: ' + S.orang.map(function (o) { return o.nama; }).join(' dan ') + '.';
    tampil('v-tidak-konfirm');
  });
  $('tidak-batal').addEventListener('click', function () { tampilSiapa(S.data, null); });
  $('tidak-ya').addEventListener('click', function () { batalkan('tidak'); });

  function mode(m) { S.mode = m; }

  // Ganti kursi: pasangan lewat "Siapa yang akan hadir?" lebih dulu (kehadiran bisa diubah)
  function gantiKursi() {
    if (S.orang.length > 1) {
      return tampilSiapa(S.data, S.orang.filter(aktif).map(function (o) { return o.urutan; }));
    }
    S.hadir = S.orang.map(function (o) { return o.urutan; });
    S.pilih = {};
    S.orang.forEach(function (o) { if (aktif(o) && o.kursi) S.pilih[o.urutan] = o.kursi; });
    S.urutPilih = S.hadir.filter(function (u) { return S.pilih[u]; });
    mode('tunggal');
    bukaPeta();
  }

  // ---------- Tiket (banyak orang) ----------
  function tampilTiket(d) {
    tampil('v-tiket');
    var acara = d.acara || {};
    var tutup = $('tiket-tutup');
    tutup.hidden = false;
    if (d.bisa_ubah) {
      tutup.textContent = 'Perubahan kursi atau pembatalan bisa dilakukan sampai ' + (acara.batas || 'batas waktu') + '.';
    } else {
      tutup.textContent = (d.alasan || 'Perubahan sudah ditutup.') + ' ' + kontakTeks(d);
    }
    var daftar = $('tiket-daftar');
    GKJ.kosongkan(daftar);
    var tiketOrang = S.orang.filter(aktif);
    if (S.tiketAktif >= tiketOrang.length) S.tiketAktif = 0;
    if (tiketOrang.length > 1) {
      var tabs = GKJ.el('div', 'tab-tiket');
      tiketOrang.forEach(function (o, i) {
        var b = GKJ.el('button', 'tombol tombol-halus tombol-kecil', 'Tiket ' + o.nama);
        b.type = 'button';
        b.setAttribute('aria-pressed', i === S.tiketAktif ? 'true' : 'false');
        b.addEventListener('click', function () { S.tiketAktif = i; tampilTiket(S.data); });
        tabs.appendChild(b);
      });
      daftar.appendChild(tabs);
    }
    if (tiketOrang.length > 0) daftar.appendChild(kartuTiket(tiketOrang[S.tiketAktif]));
    S.orang.filter(function (o) { return !aktif(o); }).forEach(function (o) {
      var k = GKJ.el('div', 'kartu kartu-orang');
      k.appendChild(GKJ.el('p', 'nama', o.nama));
      k.appendChild(GKJ.el('p', 'teks-kecil', 'Tidak hadir. Tidak ada QR untuk orang ini.'));
      daftar.appendChild(k);
    });
    var aksi = $('tiket-aksi');
    GKJ.kosongkan(aksi);
    var proses = GKJ.el('p', 'teks-kecil');
    proses.id = 'tiket-proses';
    proses.setAttribute('role', 'status');
    proses.hidden = true;
    aksi.appendChild(proses);
    if (d.bisa_ubah && tiketOrang.length > 0) {
      var ganti = GKJ.el('button', 'tombol', 'Ganti kursi');
      ganti.type = 'button';
      ganti.addEventListener('click', gantiKursi);
      aksi.appendChild(ganti);
      var batal = GKJ.el('button', 'tombol tombol-halus', 'Batalkan kehadiran');
      batal.type = 'button';
      var konfirmasiBatal = GKJ.el('div', 'kartu');
      konfirmasiBatal.hidden = true;
      konfirmasiBatal.appendChild(GKJ.el('p', 'teks', 'Batalkan kehadiran ' + tiketOrang.map(function (o) { return o.nama; }).join(' dan ') + '? Kursi akan dilepas.'));
      var ya = GKJ.el('button', 'tombol tombol-utama', 'Ya, batalkan');
      ya.type = 'button';
      var tidak = GKJ.el('button', 'tombol tombol-halus', 'Tidak jadi');
      tidak.type = 'button';
      ya.addEventListener('click', function () { batalkan('tiket'); });
      tidak.addEventListener('click', function () { konfirmasiBatal.hidden = true; batal.hidden = false; });
      konfirmasiBatal.appendChild(ya);
      konfirmasiBatal.appendChild(tidak);
      batal.addEventListener('click', function () { konfirmasiBatal.hidden = false; batal.hidden = true; });
      aksi.appendChild(batal);
      aksi.appendChild(konfirmasiBatal);
    }
  }

  function kartuTiket(o) {
    var k = GKJ.el('div', 'kartu tiket');
    k.appendChild(GKJ.el('p', 'label-kecil', 'Tiket untuk'));
    k.appendChild(GKJ.el('p', 'tiket-judul', o.nama));
    var baris = GKJ.el('div', 'tiket-info');
    baris.appendChild(GKJ.el('p', 'label-kecil', 'Kursi'));
    baris.appendChild(GKJ.el('p', 'tiket-kursi', o.kursi || '-'));
    var rincian = [];
    if (o.kursi) rincian.push(lantaiTeks(o.kursi));
    rincian.push(tierTeks(S.data && S.data.tier));
    baris.appendChild(GKJ.el('p', 'teks', rincian.filter(Boolean).join('  |  ')));
    k.appendChild(baris);
    k.appendChild(GKJ.el('span', 'status ' + statusKelas(o.status), statusTeks(o.status)));
    if (o.kode_tiket) {
      var tautan = GKJ.alamatTiket(o.kode_tiket);
      var qrWadah = GKJ.el('div', 'qr-kotak');
      try {
        qrWadah.appendChild(window.gkjQRSvg(tautan));
      } catch (e) {
        qrWadah.appendChild(GKJ.el('p', 'tiket-tanpa-qr', 'QR belum bisa ditampilkan. Gunakan tautan di bawah.'));
      }
      k.appendChild(qrWadah);
      k.appendChild(GKJ.el('p', 'teks-kecil', 'Simpan tangkapan layar QR ini. Tunjukkan saat masuk.'));
      k.appendChild(GKJ.el('p', 'tiket-tautan', tautan));
      var bar = GKJ.el('div', 'baris-tombol');
      var salin = GKJ.el('button', 'tombol tombol-halus tombol-kecil', 'Salin tautan tiket');
      salin.type = 'button';
      salin.addEventListener('click', function () { salinTeks(tautan, salin); });
      bar.appendChild(salin);
      if (navigator.share) {
        var bagi = GKJ.el('button', 'tombol tombol-halus tombol-kecil', 'Bagikan tiket');
        bagi.type = 'button';
        bagi.addEventListener('click', function () {
          try { navigator.share({ title: 'Tiket ' + o.nama, url: tautan }); } catch (e) { /* dibatalkan */ }
        });
        bar.appendChild(bagi);
      }
      k.appendChild(bar);
    }
    return k;
  }

  function salinTeks(teks, tombol) {
    function berhasil() { tombol.textContent = 'Tautan disalin'; }
    function gagal() { tombol.textContent = 'Tekan lama tautan untuk menyalin'; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(teks).then(berhasil, gagal);
      return;
    }
    gagal();
  }

  function tampilTiketTidak(d) {
    tampil('v-tiket');
    $('tiket-tutup').hidden = true;
    var daftar = $('tiket-daftar');
    GKJ.kosongkan(daftar);
    var k = GKJ.el('div', 'kartu');
    k.appendChild(GKJ.el('h2', 'judul', 'Anda tidak hadir'));
    k.appendChild(GKJ.el('p', 'teks', 'Terima kasih sudah memberi tahu kami. Kursi sudah dilepas.'));
    daftar.appendChild(k);
    var aksi = $('tiket-aksi');
    GKJ.kosongkan(aksi);
    if (d.bisa_ubah) {
      var b = GKJ.el('button', 'tombol tombol-utama', 'Daftar lagi');
      b.type = 'button';
      b.addEventListener('click', function () { tampilSiapa(S.data, null); });
      aksi.appendChild(b);
    } else {
      aksi.appendChild(GKJ.el('p', 'teks-kecil', (d.alasan || 'Perubahan sudah ditutup.') + ' ' + kontakTeks(d)));
    }
  }

  // Batal kehadiran. asal: 'tiket' (dari daftar tiket) atau 'tidak' (dari layar konfirmasi).
  function batalkan(asal) {
    if (S.kirimSedang) return;
    S.kirimSedang = true;
    var id = ++S.versi;
    var tok = S.tok;
    var bagian = asal === 'tiket' ? 'v-tiket' : 'v-tidak-konfirm';
    var progres = asal === 'tiket' ? $('tiket-proses') : $('tidak-proses');
    kunciBagian(bagian, true);
    if (progres) {
      progres.hidden = false;
      progres.textContent = 'Membatalkan kehadiran. ' + TUNGGU;
    }
    GKJ.kirim('batal', { token: tok }, { batasMs: BATAS_BERSAMA_MS }).then(function (j) {
      S.kirimSedang = false;
      if (id !== S.versi) return;
      if (progres) progres.hidden = true;
      kunciBagian(bagian, false);
      if (j.ok) {
        updateStatus(j.data);
        mulaiBerikutnya(S.data);
        return tampilTiketTidak(S.data);
      }
      if (j.kode === 'DITUTUP') {
        kabar('Batas perubahan sudah lewat. Pembatalan tidak bisa dilakukan lagi.', true);
        return muatDariHash();
      }
      // Balasan hilang atau gagal: periksa keadaan sebenarnya
      periksaUlang(
        function (d) { return !d.orang.some(aktif); },
        'Pembatalan belum tersimpan.',
        'Pembatalan sudah tercatat. Pilihan Anda kini tidak hadir.',
        function (teks) { kabar(teks); }
      );
    });
  }

  // Memeriksa keadaan asli setelah balasan hilang atau gagal, tanpa menebak.
  // cocok(data): true bila permintaan sudah tersimpan.
  function periksaUlang(cocok, teksGagal, teksOk, saatPeriksaGagal) {
    var tok = S.tok;
    var id = ++S.versi;
    GKJ.kirim('getTamu', { token: tok }, { baca: true }).then(function (j) {
      if (id !== S.versi) return;
      if (!j.ok) return saatPeriksaGagal(teksGagal + ' Keadaan belum bisa dipastikan. Coba lagi.');
      S.data = j.data;
      var sudah = cocok(j.data);
      terapkanTamu(j.data);
      kabar(sudah ? teksOk : teksGagal);
    });
  }

  // ---------- VVIP ----------
  function tampilVvip(d) {
    tampil('v-tunggu');
    var isi = $('tunggu-isi');
    GKJ.kosongkan(isi);
    var acara = d.acara || {};
    isi.appendChild(GKJ.el('h2', 'judul', sapaan()));
    isi.appendChild(GKJ.el('p', 'teks-kecil', [acara.nama, acara.tanggal].filter(Boolean).join(', ')));
    S.orang.forEach(function (o) {
      var k = GKJ.el('div', 'kartu kartu-orang');
      k.appendChild(GKJ.el('p', 'nama', o.nama));
      k.appendChild(GKJ.el('span', 'label-kecil', 'Kursi'));
      var rincian = o.kursi ? o.kursi + (lantaiTeks(o.kursi) ? '  |  ' + lantaiTeks(o.kursi) : '') : 'Kursi belum ditetapkan';
      k.appendChild(GKJ.el('p', 'nilai-besar', rincian));
      if (o.kursi) k.appendChild(GKJ.el('p', 'teks-kecil', 'Kursi ditetapkan oleh panitia.'));
      if (o.kode_tiket) {
        var tautan = GKJ.alamatTiket(o.kode_tiket);
        var qrWadah = GKJ.el('div', 'qr-kotak');
        try { qrWadah.appendChild(window.gkjQRSvg(tautan)); } catch (e) { /* QR tidak tampil; tautan tetap ada */ }
        k.appendChild(qrWadah);
        k.appendChild(GKJ.el('p', 'teks-kecil', 'Simpan tangkapan layar QR ini. Tunjukkan saat masuk.'));
        k.appendChild(GKJ.el('p', 'tiket-tautan', tautan));
      }
      isi.appendChild(k);
    });
    var status = d.konfirmasi_hadir === 'YA' ? 'Konfirmasi Anda: hadir.'
      : (d.konfirmasi_hadir === 'TIDAK' ? 'Konfirmasi Anda: tidak hadir.' : 'Mohon konfirmasi kehadiran Anda.');
    isi.appendChild(GKJ.el('p', 'teks', status));
    if (!d.bisa_ubah) {
      isi.appendChild(GKJ.el('p', 'teks-kecil', d.alasan || 'Konfirmasi sudah ditutup.'));
      isi.appendChild(GKJ.el('p', 'teks-kecil', kontakTeks(d)));
      return;
    }
    var dua = S.orang.length > 1;
    if (dua) isi.appendChild(GKJ.el('p', 'teks-kecil', 'Jika hanya salah satu yang hadir, mohon hubungi panitia.'));
    var galatVvip = GKJ.el('p', 'banner');
    galatVvip.hidden = true;
    galatVvip.setAttribute('role', 'alert');
    var tombolHadir = GKJ.el('button', 'tombol tombol-utama', dua ? 'Kami berdua akan hadir' : 'Saya akan hadir');
    tombolHadir.type = 'button';
    var tombolTidak = GKJ.el('button', 'tombol tombol-halus', dua ? 'Kami berdua tidak bisa hadir' : 'Saya tidak bisa hadir');
    tombolTidak.type = 'button';
    function gagalTampil(teks) {
      tombolHadir.disabled = false; tombolTidak.disabled = false;
      galatVvip.hidden = false;
      galatVvip.textContent = teks;
    }
    function kirimVvip(hadirArr) {
      if (S.kirimSedang) return;
      S.kirimSedang = true;
      tombolHadir.disabled = true; tombolTidak.disabled = true;
      galatVvip.hidden = true;
      var id = ++S.versi;
      var tok = S.tok;
      var yaTidak = hadirArr.length ? 'YA' : 'TIDAK';
      GKJ.kirim('konfirmasi', { token: tok, hadir: hadirArr, kursi: [] }, { batasMs: BATAS_BERSAMA_MS }).then(function (j) {
        S.kirimSedang = false;
        if (id !== S.versi) return;
        if (j.ok) {
          updateStatus(j.data);
          return tampilVvip(S.data);
        }
        if (j.kode === 'DITUTUP') {
          kabar('Batas konfirmasi sudah lewat. Pilihan Anda tidak bisa diubah lagi.', true);
          return muatDariHash();
        }
        if (j.kode === 'SIBUK' || j.kode === 'TIDAK_SAH') return gagalTampil(GKJ.pesanKode(j.kode, j.pesan));
        periksaUlang(
          function (d) { return d.konfirmasi_hadir === yaTidak; },
          PESAN_BELUM,
          'Konfirmasi Anda sudah tercatat.',
          gagalTampil
        );
      });
    }
    tombolHadir.addEventListener('click', function () {
      kirimVvip(S.orang.map(function (o) { return o.urutan; }));
    });
    tombolTidak.addEventListener('click', function () { kirimVvip([]); });
    isi.appendChild(tombolHadir);
    isi.appendChild(tombolTidak);
    isi.appendChild(galatVvip);
  }

  // ---------- Peta ----------
  function bukaPeta() {
    S.petaAktif = true;
    try { history.pushState({ peta: 1 }, '', window.location.href); } catch (e) { /* abaikan */ }
    $('v-peta').hidden = false;
    if (!S.petaBuat) buatPeta();
    if (S.petaTerpasang !== S.tok) {
      S.petaBuat.setPeta(S.peta);
      S.petaTerpasang = S.tok;
      S.petaDaftarDibangun = false;
      GKJ.kosongkan($('peta-daftar'));
    }
    segarStatusPeta();
    $('peta-daftar-buka').setAttribute('aria-expanded', 'false');
    $('peta-daftar').hidden = true;
    $('bilah-catatan').hidden = true;
    perbaruiBilah();
    aturPetunjuk();
    window.setTimeout(function () {
      if (!S.petaAktif) return;
      S.petaBuat.ukur();
      aturPetunjuk();
    }, 0);
    mulaiPoll();
  }

  function tutupPeta(pakaiRiwayat) {
    if (!S.petaAktif) return;
    S.petaAktif = false;
    var v = $('v-peta');
    if (v) v.hidden = true;
    if (pakaiRiwayat && history.state && history.state.peta) {
      try { history.back(); } catch (e) { /* abaikan */ }
    }
  }

  function buatPeta() {
    S.petaBuat = GKJ.peta($('peta-wadah'), {
      mode: 'pilih',
      zonaSaya: S.data ? S.data.tier : null,
      bisaPilih: bisaPilihKursi,
      onPilih: ketukKursi,
      onInfo: infoKursi,
      onZoom: function () { aturPetunjuk(); }
    });
    GKJ.pasangResize(function () { if (S.petaAktif) { S.petaBuat.ukur(); aturPetunjuk(); } });
    $('ikon-pilih').appendChild(GKJ.ikonSvg('ceklis'));
    $('ikon-terisi').appendChild(GKJ.ikonSvg('silang'));
    $('peta-zoom-keluar').addEventListener('click', function () { S.petaBuat.lihatSemua(); aturPetunjuk(); });
    $('peta-bawah').addEventListener('click', function () { S.petaBuat.lantai('bawah'); });
    $('peta-atas').addEventListener('click', function () { S.petaBuat.lantai('atas'); });
    $('peta-daftar-buka').addEventListener('click', function () {
      var buka = $('peta-daftar').hidden;
      if (buka && !S.petaDaftarDibangun) {
        S.petaBuat.bangunDaftar($('peta-daftar'));
        S.petaDaftarDibangun = true;
      }
      $('peta-daftar').hidden = !buka;
      this.setAttribute('aria-expanded', buka ? 'true' : 'false');
      aturPetunjuk();
    });
    $('peta-kembali').addEventListener('click', function () {
      tutupPeta(true);
      muatUlangSetelahPeta();
    });
    $('bilah-lanjut').addEventListener('click', function () { tinjau(); });
    $('bilah-tukar').addEventListener('click', function () {
      var a = S.pilih[S.hadir[0]], b = S.pilih[S.hadir[1]];
      if (!a || !b) return;
      S.pilih[S.hadir[0]] = b;
      S.pilih[S.hadir[1]] = a;
      segarStatusPeta(); perbaruiBilah();
    });
    $('bilah-terpisah').addEventListener('click', function () {
      mode(S.mode === 'pasangan' ? 'terpisah' : 'pasangan');
      segarStatusPeta(); perbaruiBilah();
    });
    window.addEventListener('popstate', function () {
      if (S.petaAktif) tutupPeta(false);
    });
    $('v-peta').addEventListener('touchmove', function (e) {
      if (e.target.closest && e.target.closest('.daftar-wadah')) return;
      e.preventDefault();
    }, { passive: false });
  }

  function muatUlangSetelahPeta() {
    if (!S.data) return muatDariHash();
    if (S.data.tier === 'VVIP') return tampilVvip(S.data);
    if (S.orang.some(aktif)) return tampilTiket(S.data);
    return tampilSiapa(S.data, S.hadir.length ? S.hadir : null);
  }

  function bisaPilihKursi(kode) {
    var b = S.byKode[kode];
    if (!b || !S.data) return false;
    if (b[5] !== S.data.tier) return false;
    if (S.diblokir.indexOf(kode) !== -1) return false;
    if (S.terisi.indexOf(kode) !== -1 && !S.mine[kode]) return false;
    return true;
  }
  function kursiDiPilih(kode) {
    for (var k in S.pilih) if (S.pilih[k] === kode) return Number(k);
    return 0;
  }
  function segarStatusPeta() {
    if (!S.petaBuat) return;
    S.petaBuat.setStatus({
      terisi: S.terisi,
      diblokir: S.diblokir,
      saya: Object.keys(S.mine),
      pilih: S.pilih,
      zonaSaya: S.data ? S.data.tier : null,
      nama: namaOrang
    });
  }

  function aturPetunjuk() {
    if (!S.petaBuat) return;
    var zoom = S.petaBuat.sudahZoom();
    var p = $('peta-petunjuk');
    p.hidden = !!zoom;
    p.textContent = 'Ketuk denah untuk memperbesar.';
    $('peta-zoom-keluar').hidden = !zoom;
  }

  function infoKursi(kode) {
    var b = S.byKode[kode];
    if (!b || !S.data) return;
    var teks;
    if (S.diblokir.indexOf(kode) !== -1) teks = 'Kursi ' + kode + ' tidak tersedia.';
    else if (S.terisi.indexOf(kode) !== -1 && !S.mine[kode]) teks = 'Kursi ' + kode + ' sudah terisi. Pilih kursi lain.';
    else if (b[5] !== S.data.tier) teks = 'Kursi ini bukan untuk zona ' + tierTeks(S.data.tier) + ' Anda.';
    else teks = 'Kursi ' + kode + ' tidak bisa dipilih.';
    tampilBilahCatatan(teks);
  }

  function tampilBilahCatatan(teks) {
    var c = $('bilah-catatan');
    c.textContent = teks || '';
    c.hidden = !teks;
  }

  // Ketuk kursi. Aturan:
  // - kursi yang sudah dipilih: batal untuk orang itu saja (yang lain tetap)
  // - pasangan kosong berdua: satu ketuk mengisi kursi dan tetangga kosong
  // - satu orang kosong: kursi ini untuk orang itu saja (kursi yang lain tidak berubah)
  // - terpisah: isi yang kosong, bila penuh ganti yang paling lama dipilih
  function ketukKursi(kode) {
    if (!S.petaAktif) return;
    var sudah = kursiDiPilih(kode);
    if (sudah) {
      delete S.pilih[sudah];
      S.urutPilih = S.urutPilih.filter(function (u) { return u !== sudah; });
      tampilBilahCatatan('');
      segarStatusPeta(); perbaruiBilah();
      return;
    }
    if (!bisaPilihKursi(kode)) return infoKursi(kode);

    var kosong = S.hadir.filter(function (u) { return !S.pilih[u]; });

    if (S.hadir.length === 1 || S.mode === 'tunggal') {
      S.pilih[S.hadir[0]] = kode;
      S.urutPilih = [S.hadir[0]];
    } else if (S.mode === 'pasangan') {
      if (kosong.length === 0) {
        return tampilBilahCatatan('Kedua kursi sudah dipilih. Ketuk kursi yang terpilih untuk membatalkan salah satunya.');
      }
      if (kosong.length === 1) {
        // satu orang sudah punya kursi: kursi ini untuk yang belum punya
        S.pilih[kosong[0]] = kode;
        S.urutPilih = S.hadir.filter(function (u) { return S.pilih[u]; });
      } else {
        var tetangga = ((S.byKode[kode] || [])[8] || '').split('|').filter(function (x) { return x; });
        var pasangan = null;
        for (var i = 0; i < tetangga.length; i++) {
          if (bisaPilihKursi(tetangga[i]) && !kursiDiPilih(tetangga[i])) { pasangan = tetangga[i]; break; }
        }
        if (!pasangan) {
          return tampilBilahCatatan('Tidak ada kursi bersebelahan yang kosong di dekat ' + kode + '. Pilih kursi lain, atau pilih terpisah.');
        }
        S.pilih = {};
        S.pilih[S.hadir[0]] = kode;
        S.pilih[S.hadir[1]] = pasangan;
        S.urutPilih = S.hadir.slice();
      }
    } else {
      var isi = kosong.length ? kosong[0] : (S.urutPilih[0] || S.hadir[0]);
      S.pilih[isi] = kode;
      S.urutPilih = S.urutPilih.filter(function (u) { return u !== isi; });
      S.urutPilih.push(isi);
    }
    tampilBilahCatatan('');
    segarStatusPeta(); perbaruiBilah();
  }

  function perbaruiBilah() {
    var daftar = $('bilah-orang');
    GKJ.kosongkan(daftar);
    var semua = true;
    S.hadir.forEach(function (u) {
      var li = GKJ.el('li');
      var kode = S.pilih[u];
      // Kode kursi di depan, supaya nama panjang boleh terpotong tetapi kursi tidak.
      if (!kode) semua = false;
      if (kode) li.appendChild(GKJ.el('span', 'nama', kode));
      li.appendChild(document.createTextNode(kode ? '  ' + namaOrang(u) : namaOrang(u) + ': belum memilih'));
      li.title = namaOrang(u);
      daftar.appendChild(li);
    });
    var dua = S.hadir.length === 2;
    var ada2 = dua && S.pilih[S.hadir[0]] && S.pilih[S.hadir[1]];
    $('bilah-tukar').hidden = !(dua && ada2 && S.mode === 'terpisah');
    $('bilah-terpisah').hidden = !dua;
    $('bilah-terpisah').textContent = S.mode === 'pasangan' ? 'Pilih terpisah' : 'Pilih berdua';
    var lanjut = $('bilah-lanjut');
    lanjut.disabled = !semua;
    lanjut.textContent = semua ? 'Tinjau pilihan' : (dua ? 'Pilih kursi untuk kedua orang' : 'Pilih kursi dulu');
    if (dua && ada2) {
      var a = S.pilih[S.hadir[0]], b = S.pilih[S.hadir[1]];
      var nbA = (S.byKode[a] || [])[8] || '';
      if (nbA.split('|').indexOf(b) === -1) {
        tampilBilahCatatan('Kursi ' + a + ' dan ' + b + ' tidak berdampingan. Pastikan ini yang Anda inginkan.');
      }
    }
    segarStatusPeta();
  }

  function tinjau() {
    var daftar = $('tinjau-daftar');
    GKJ.kosongkan(daftar);
    S.hadir.forEach(function (u) {
      var k = GKJ.el('div', 'baris-info');
      k.appendChild(GKJ.el('span', 'label-kecil', namaOrang(u)));
      var kode = S.pilih[u];
      var rincian = [kode, lantaiTeks(kode), tierTeks(S.data.tier)].filter(Boolean).join('  |  ');
      k.appendChild(GKJ.el('span', 'nilai-besar', rincian));
      daftar.appendChild(k);
    });
    S.orang.filter(function (o) { return S.hadir.indexOf(o.urutan) === -1; }).forEach(function (o) {
      var k = GKJ.el('div', 'baris-info');
      k.appendChild(GKJ.el('span', 'label-kecil', o.nama));
      k.appendChild(GKJ.el('span', 'nilai-besar', 'Tidak hadir'));
      daftar.appendChild(k);
    });
    $('tinjau-persetujuan').textContent = (S.data.acara && S.data.acara.persetujuan) || '';
    galat('tinjau-galat', '');
    $('tinjau-proses').hidden = true;
    $('tinjau-kirim').disabled = false;
    $('tinjau-kirim').textContent = 'Konfirmasi kehadiran';
    tutupPeta(true);
    tampil('v-tinjau');
  }

  $('tinjau-ubah').addEventListener('click', function () { bukaPeta(); });
  $('tinjau-kirim').addEventListener('click', function () { kirimKonfirmasi(); });

  function cocokKonfirmasi(d, hadir, kursi) {
    return hadir.every(function (u, i) {
      var o = (d.orang || []).filter(function (x) { return x.urutan === u; })[0];
      return !!o && aktif(o) && o.kursi === kursi[i];
    });
  }

  function kirimKonfirmasi() {
    if (S.kirimSedang) return;
    var hadir = S.hadir.slice();
    var kursi = hadir.map(function (u) { return S.pilih[u]; });
    if (kursi.some(function (k) { return !k; })) return;
    S.kirimSedang = true;
    var tombol = $('tinjau-kirim');
    tombol.disabled = true;
    $('tinjau-proses').hidden = false;
    $('tinjau-proses-teks').textContent = 'Mengirim pilihan Anda. ' + TUNGGU;
    galat('tinjau-galat', '');
    var id = ++S.versi;
    var tok = S.tok;
    var lama = window.setTimeout(function () {
      if (id !== S.versi) return;
      $('tinjau-proses-teks').textContent = 'Masih diproses. Mohon jangan tutup halaman ini.';
    }, 15000);
    GKJ.kirim('konfirmasi', { token: tok, hadir: hadir, kursi: kursi }, { batasMs: BATAS_BERSAMA_MS }).then(function (j) {
      window.clearTimeout(lama);
      S.kirimSedang = false;
      if (id !== S.versi) return;
      $('tinjau-proses').hidden = true;
      tombol.disabled = false;
      if (j.ok) {
        updateStatus(j.data);
        terapkanTamu(S.data);
        return kabar('Kehadiran Anda sudah tercatat. Simpan QR di bawah.');
      }
      if (j.kode === 'KURSI_DIAMBIL') return kursiDiambil(j);
      if (j.kode === 'DITUTUP') {
        kabar('Batas perubahan sudah lewat. Pilihan Anda belum tersimpan.', true);
        return muatDariHash();
      }
      if (j.kode === 'SIBUK' || j.kode === 'TIDAK_SAH') {
        return galat('tinjau-galat', GKJ.pesanKode(j.kode, j.pesan));
      }
      periksaUlang(
        function (d) { return cocokKonfirmasi(d, hadir, kursi); },
        PESAN_BELUM,
        'Kehadiran Anda sudah tercatat. Simpan QR di bawah.',
        function (teks) {
          $('v-tinjau').hidden = false;
          galat('tinjau-galat', teks);
          tombol.disabled = false;
          tombol.textContent = 'Coba lagi';
        }
      );
    });
  }

  // Kursi diambil tamu lain saat memilih: kursi lain tetap dipilih, peta dibuka lagi
  function kursiDiambil(j) {
    var d = j.data || {};
    var diambil = d.kursi || [];
    if (d.terisi) S.terisi = d.terisi;
    if (d.diblokir) S.diblokir = d.diblokir;
    var hilang = [];
    var namaHilang = [];
    S.hadir.forEach(function (u) {
      if (S.pilih[u] && diambil.indexOf(S.pilih[u]) !== -1) {
        hilang.push(S.pilih[u]);
        namaHilang.push(namaOrang(u));
        delete S.pilih[u];
      }
    });
    S.urutPilih = S.urutPilih.filter(function (u) { return S.pilih[u]; });
    bukaPeta();
    perbaruiBilah();
    tampilBilahCatatan('Kursi ' + (hilang.join(', ') || 'yang Anda pilih') + ' baru saja diambil tamu lain. Pilih kursi lain untuk ' +
      (namaHilang.join(' dan ') || 'yang belum punya kursi') + '. Kursi yang lain tetap dipilih.');
  }

  // Segarkan peta setiap 20 detik saat layar terlihat
  function mulaiPoll() {
    if (S.pollId) return;
    S.pollId = window.setInterval(segarPeta, POLL_MS);
  }
  function segarPeta() {
    if (!S.petaAktif || document.hidden || S.kirimSedang || !S.tok) return;
    var id = S.versi;
    GKJ.kirim('getPeta', { token: S.tok }, { baca: true }).then(function (j) {
      if (!j.ok || id !== S.versi || !S.petaAktif) return;
      S.terisi = j.data.terisi || [];
      S.diblokir = j.data.diblokir || [];
      var hilang = [];
      S.hadir.forEach(function (u) {
        var kode = S.pilih[u];
        if (!kode) return;
        if (S.diblokir.indexOf(kode) !== -1 || (S.terisi.indexOf(kode) !== -1 && !S.mine[kode])) {
          hilang.push(kode);
          delete S.pilih[u];
        }
      });
      segarStatusPeta();
      perbaruiBilah();
      if (hilang.length) tampilBilahCatatan('Kursi ' + hilang.join(', ') + ' baru saja diambil tamu lain. Pilih kursi lain.');
    });
  }

  // ---------- Tiket satu (#t=): tamu, atau tampilan petugas bila ada sesi di HP ini ----------
  function muatTiket(kode) {
    S.kodeTiketSatu = kode;
    S.tok = null;
    S.kirimSedang = false;
    var id = S.reqId;
    var sesi = GKJ.sesiBaca();
    GKJ.kosongkan($('satu-tiket'));
    GKJ.kosongkan($('satu-banner'));
    $('petugas-blok').hidden = true;
    $('satu-catatan').textContent = '';
    setPetugasMode(false);
    $('muat-teks').textContent = 'Memuat tiket...';
    tampil('v-muat');
    var isiKirim = { kode: kode };
    if (sesi) isiKirim.sesi = sesi.sesi;
    GKJ.kirim('getTiket', isiKirim, { baca: true }).then(function (j) {
      if (id !== S.reqId || S.kodeTiketSatu !== kode) return;
      if (!j.ok) {
        if (j.kode === 'LINK_SALAH') return pesanPenuh('Tiket tidak dikenal', 'Tiket ini tidak dikenali. Arahkan tamu ke meja bantuan.', false);
        return pesanPenuh('Gangguan sementara', GKJ.pesanKode(j.kode, j.pesan), true);
      }
      tampilTiketSatu(kode, j.data, sesi);
    });
  }

  function tampilTiketSatu(kode, d, sesi) {
    setJudulAcara((d.acara && d.acara.nama) || 'Tiket');
    var sahSesi = !!sesi && d.sesi_sah !== false;
    if (sahSesi) return tampilPetugasTiket(kode, d, sesi);
    if (sesi && d.sesi_sah === false) {
      GKJ.sesiHapus();
      S.kabarNanti = 'Sesi petugas sudah habis. Masuk lagi di halaman petugas untuk check-in.';
    }
    setPetugasMode(false);
    tampil('v-satu');
    var isi = $('satu-tiket');
    GKJ.kosongkan(isi);
    var k = GKJ.el('div', 'kartu tiket');
    k.appendChild(GKJ.el('p', 'label-kecil', 'Tiket untuk'));
    k.appendChild(GKJ.el('p', 'tiket-judul', d.nama || '-'));
    k.appendChild(GKJ.el('p', 'label-kecil', 'Kursi'));
    k.appendChild(GKJ.el('p', 'tiket-kursi', d.kursi || 'Belum ada kursi'));
    var rincian = [];
    if (d.kursi) rincian.push(d.lantai === 'atas' ? 'Lantai atas' : 'Lantai bawah');
    rincian.push(tierTeks(d.tier));
    k.appendChild(GKJ.el('p', 'teks', rincian.filter(Boolean).join('  |  ')));
    k.appendChild(GKJ.el('span', 'status ' + statusKelas(d.status), statusTeks(d.status)));
    var qrWadah = GKJ.el('div', 'qr-kotak');
    try { qrWadah.appendChild(window.gkjQRSvg(GKJ.alamatTiket(kode))); } catch (e) { /* tautan tetap ada di layar */ }
    k.appendChild(qrWadah);
    k.appendChild(GKJ.el('p', 'teks-kecil', 'Simpan tangkapan layar QR ini. Tunjukkan saat masuk.'));
    isi.appendChild(k);
    $('satu-catatan').textContent = '';
  }

  // Tampilan petugas: menggantikan kartu tamu. Gelap, satu layar.
  function tampilPetugasTiket(kode, d, sesi) {
    setPetugasMode(true);
    tampil('v-satu');
    var isi = $('satu-tiket');
    GKJ.kosongkan(isi);
    var kartu = GKJ.el('div', 'kartu kartu-petugas');
    kartu.appendChild(GKJ.el('p', 'label-kecil', 'Mode petugas' + (sesi.perangkat ? ', ' + sesi.perangkat : '')));
    kartu.appendChild(GKJ.el('p', 'nama-besar', d.nama || '-'));
    if (d.kursi) {
      kartu.appendChild(GKJ.el('p', 'kursi-besar', d.kursi));
      kartu.appendChild(GKJ.el('p', 'teks', tierTeks(d.tier) + '  |  ' + (d.lantai === 'atas' ? 'Lantai atas' : 'Lantai bawah')));
    } else {
      kartu.appendChild(GKJ.el('p', 'teks', 'Belum ada kursi  |  ' + tierTeks(d.tier)));
    }
    var hasil = GKJ.el('div');
    hasil.setAttribute('aria-live', 'assertive');
    if (d.status === 'TERDAFTAR') {
      var tombol = GKJ.el('button', 'tombol tombol-utama tombol-checkin', 'CHECK-IN');
      tombol.type = 'button';
      tombol.addEventListener('click', function () {
        if (tombol.disabled) return;
        tombol.disabled = true;
        tombol.textContent = 'Memproses...';
        var req = S.reqId;
        GKJ.checkIn(kode, sesi.sesi, sesi.perangkat).then(function (r) {
          if (req !== S.reqId || S.kodeTiketSatu !== kode) return;
          if (r.jenis === 'SESI_HABIS') {
            GKJ.sesiHapus();
            S.kabarNanti = 'Sesi petugas habis. Masuk lagi di halaman petugas, lalu check-in ulang.';
            return muatTiket(kode);
          }
          if (r.jenis === 'BERHASIL' || r.jenis === 'SUDAH_MASUK') {
            tombol.hidden = true;
          } else {
            tombol.disabled = false;
            tombol.textContent = 'CHECK-IN';
          }
          GKJ.hasilCheckIn(hasil, r);
        });
      });
      kartu.appendChild(tombol);
      kartu.appendChild(hasil);
    } else if (d.status === 'HADIR') {
      GKJ.hasilCheckIn(hasil, { jenis: 'SUDAH_MASUK', data: { hadir_pada: d.hadir_pada, perangkat: d.perangkat } });
      kartu.appendChild(hasil);
    } else {
      GKJ.hasilCheckIn(hasil, { jenis: 'TIDAK_BERLAKU', data: { status: d.status } });
      kartu.appendChild(hasil);
    }
    isi.appendChild(kartu);
    var cari = GKJ.el('a', 'tombol tombol-halus', 'Cari tamu lain');
    cari.setAttribute('href', 'petugas.html');
    isi.appendChild(cari);
    $('satu-catatan').textContent = '';
  }

  // ---------- Pasang awal ----------
  window.addEventListener('hashchange', function () {
    S.tiketAktif = 0;
    muatDariHash();
  });

  $('v-peta').hidden = true;
  $('kabar').hidden = true;
  muatDariHash();
})();
