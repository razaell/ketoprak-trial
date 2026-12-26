/* petugas.js: masuk PIN, cari tamu, check-in. Check-in hanya lewat tombol. Memakai GKJ.checkIn bersama halaman tamu. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var BATAS_MS = 25000;
  var sesi = null;
  var tamuAktif = null;   // { kode, nama, ... } untuk satu tamu yang sedang dibuka
  var reqTamu = 0;        // naik tiap buka tamu atau kembali: balasan lama dibuang

  function tampilSatu(id) {
    ['v-masuk', 'v-cari', 'v-tamu'].forEach(function (v) { $(v).hidden = (v !== id); });
  }
  function galat(id, teks) {
    var n = $(id);
    n.textContent = teks || '';
    n.hidden = !teks;
  }
  function tierTeks(t) {
    return { VVIP: 'VVIP', VIP: 'VIP', REGULER: 'Reguler' }[t] || t || '';
  }
  function statusTeks(s) {
    return { 'TERDAFTAR': 'Terdaftar', 'HADIR': 'Sudah hadir', 'BELUM DAFTAR': 'Belum mendaftar', 'TIDAK HADIR': 'Tidak hadir', 'STANDBY': 'Daftar tunggu' }[s] || s || '';
  }
  function kelasStatus(s) {
    return { 'TERDAFTAR': 'status-daftar', 'HADIR': 'status-hadir', 'BELUM DAFTAR': 'status-belum', 'TIDAK HADIR': 'status-tidak', 'STANDBY': 'status-tunggu' }[s] || 'status-belum';
  }

  // Sesi habis: kembali ke PIN dengan pesan jelas
  function sesiHabis(pesan) {
    GKJ.sesiHapus();
    sesi = null;
    tamuAktif = null;
    reqTamu += 1;
    galat('masuk-galat', pesan || 'Sesi petugas sudah habis. Masukkan PIN lagi.');
    tampilSatu('v-masuk');
    $('petugas-kecil').textContent = 'Petugas pintu';
  }

  function bukaCari() {
    sesi = GKJ.sesiBaca();
    if (!sesi) return tampilMasuk();
    tamuAktif = null;
    reqTamu += 1;
    $('cari-jalur').textContent = 'Jalur: ' + (sesi.perangkat || '-');
    tampilSatu('v-cari');
    if ($('teks-cari').focus) $('teks-cari').focus();
  }

  function tampilMasuk() {
    sesi = null;
    tampilSatu('v-masuk');
  }

  // ---------- Masuk ----------
  $('form-masuk').addEventListener('submit', function (e) {
    e.preventDefault();
    var pin = $('pin').value;
    var perangkat = $('perangkat').value.replace(/^\s+|\s+$/g, '');
    galat('masuk-galat', '');
    if (!GKJ.apiSiap()) return galat('masuk-galat', 'Alamat layanan belum diatur. Hubungi panitia.');
    if (pin.length < 8) return galat('masuk-galat', 'PIN minimal 8 karakter.');
    if (!perangkat) return galat('masuk-galat', 'Isi nama jalur atau HP ini, misalnya Jalur 1.');
    var tombol = $('masuk-kirim');
    tombol.disabled = true;
    GKJ.kirim('loginPetugas', { pin: pin, perangkat: perangkat }, { batasMs: BATAS_MS }).then(function (j) {
      tombol.disabled = false;
      if (j.ok) {
        GKJ.sesiSimpan({ sesi: j.data.sesi, perangkat: j.data.perangkat || perangkat, berlaku_sampai: j.data.berlaku_sampai });
        $('pin').value = '';
        bukaCari();
        return;
      }
      galat('masuk-galat', GKJ.pesanKode(j.kode, j.pesan));
    });
  });

  $('keluar').addEventListener('click', function () {
    GKJ.sesiHapus();
    $('pin').value = '';
    $('teks-cari').value = '';
    $('hasil-cari').textContent = '';
    galat('masuk-galat', 'Anda sudah keluar. Masukkan PIN untuk masuk lagi.');
    tampilMasuk();
  });

  // ---------- Cari ----------
  $('form-cari').addEventListener('submit', function (e) {
    e.preventDefault();
    cari();
  });

  function cari() {
    var teks = $('teks-cari').value.replace(/^\s+|\s+$/g, '');
    galat('cari-galat', '');
    $('cari-info').hidden = true;
    if (teks.length < 3) return galat('cari-galat', 'Ketik minimal 3 huruf atau angka.');
    sesi = GKJ.sesiBaca();
    if (!sesi) return sesiHabis();
    var tombol = $('tombol-cari');
    tombol.disabled = true;
    GKJ.kirim('cariTamu', { teks: teks, sesi: sesi.sesi }, { baca: true }).then(function (j) {
      tombol.disabled = false;
      if (!j.ok) {
        if (j.kode === 'SESI_HABIS') return sesiHabis();
        return galat('cari-galat', GKJ.pesanKode(j.kode, j.pesan));
      }
      tampilHasil(j.data);
    });
  }

  function tampilHasil(d) {
    var daftar = $('hasil-cari');
    GKJ.kosongkan(daftar);
    var hasil = d.hasil || [];
    if (hasil.length === 0) {
      $('cari-info').hidden = false;
      $('cari-info').textContent = 'Tidak ada tamu yang cocok. Coba ketik nama lain atau 4 angka terakhir nomor HP.';
      return;
    }
    if (d.terpotong) {
      $('cari-info').hidden = false;
      $('cari-info').textContent = 'Hanya 20 hasil pertama. Ketik lebih lengkap untuk mempersempit.';
    }
    hasil.forEach(function (h) {
      var li = GKJ.el('li');
      var b = GKJ.el('button', 'kartu-cari');
      b.type = 'button';
      b.appendChild(GKJ.el('span', 'nama', h.nama));
      var info = [];
      if (h.kursi) info.push('Kursi ' + h.kursi);
      info.push(tierTeks(h.tier));
      info.push(statusTeks(h.status));
      if (h.hp4) info.push('HP ... ' + h.hp4);
      b.appendChild(GKJ.el('span', 'sub', info.join('  |  ')));
      if (h.pasangan) b.appendChild(GKJ.el('span', 'sub', 'Bersama ' + h.pasangan));
      b.addEventListener('click', function () { bukaTamu(h); });
      li.appendChild(b);
      daftar.appendChild(li);
    });
  }

  // ---------- Satu tamu ----------
  function bukaTamu(h) {
    reqTamu += 1;
    tamuAktif = { kode: h.kode_tiket, nama: h.nama };
    $('tamu-nama').textContent = h.nama || '';
    $('tamu-kursi').textContent = h.kursi || 'Belum ada kursi';
    $('tamu-info').textContent = h.kursi ? tierTeks(h.tier) : tierTeks(h.tier) + '  |  belum ada kursi';
    $('tamu-hp').textContent = h.hp4 ? 'HP berakhiran ' + h.hp4 : '';
    var st = $('tamu-status');
    GKJ.kosongkan(st);
    st.appendChild(GKJ.el('span', 'status ' + kelasStatus(h.status), statusTeks(h.status)));
    var tombol = $('tombol-checkin');
    GKJ.kosongkan($('tamu-hasil'));
    tombol.hidden = false;
    tombol.disabled = false;
    tombol.textContent = 'CHECK-IN';
    if (h.status === 'TERDAFTAR') {
      // Siap check-in: tombol di bawah
    } else {
      // Status lain: langsung tampilkan hasilnya tanpa perlu menekan tombol
      tombol.hidden = true;
      tombol.disabled = true;
      GKJ.hasilCheckIn($('tamu-hasil'), h.status === 'HADIR'
        ? { jenis: 'SUDAH_MASUK', data: { hadir_pada: h.hadir_pada, perangkat: h.perangkat || '' } }
        : { jenis: 'TIDAK_BERLAKU', data: { status: h.status } });
    }
    galat('cari-galat', '');
    tampilSatu('v-tamu');
  }

  $('kembali-cari').addEventListener('click', function () {
    // Kosongkan status tamu sebelumnya, supaya tidak tampil lagi
    tamuAktif = null;
    reqTamu += 1;
    GKJ.kosongkan($('tamu-status'));
    GKJ.kosongkan($('tamu-hasil'));
    $('tombol-checkin').hidden = false;
    $('tombol-checkin').disabled = false;
    $('tombol-checkin').textContent = 'CHECK-IN';
    bukaCari();
  });

  $('tombol-checkin').addEventListener('click', function () {
    var tombol = $('tombol-checkin');
    if (!tamuAktif || tombol.disabled) return;
    sesi = GKJ.sesiBaca();
    if (!sesi) return sesiHabis();
    tombol.disabled = true;
    tombol.textContent = 'Memproses...';
    var kode = tamuAktif.kode;
    var req = reqTamu;
    GKJ.checkIn(kode, sesi.sesi, sesi.perangkat).then(function (r) {
      if (req !== reqTamu || !tamuAktif || tamuAktif.kode !== kode) return;
      if (r.jenis === 'SESI_HABIS') return sesiHabis();
      if (r.jenis === 'BERHASIL' || r.jenis === 'SUDAH_MASUK') {
        tombol.hidden = true;
      } else {
        tombol.disabled = false;
        tombol.textContent = 'CHECK-IN';
      }
      GKJ.hasilCheckIn($('tamu-hasil'), r);
    });
  });

  // Awal
  if (!GKJ.apiSiap()) {
    galat('masuk-galat', 'Alamat layanan belum diatur. Hubungi panitia.');
    tampilSatu('v-masuk');
  } else if (GKJ.sesiBaca()) {
    bukaCari();
  } else {
    tampilMasuk();
  }
})();
