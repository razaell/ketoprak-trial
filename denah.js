/* denah.js: denah hanya lihat untuk panitia. Tanpa nama, tanpa kode tiket. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var PERIODE_MS = 20000;
  var ZONA = ['VVIP', 'VIP', 'REGULER'];
  var ZONA_NAMA = { VVIP: 'VVIP', VIP: 'VIP', REGULER: 'Reguler' };

  var kunci = null;
  var peta = null;
  var dataPeta = [];
  var terisi = [], diblokir = [];
  var sedang = false;
  var terakhirSukses = 0;
  var timer = 0;

  function bacaKunci() {
    var h = String(window.location.hash || '').replace(/^#/, '');
    var m = /(?:^|&)k=([^&]+)/.exec(h);
    if (!m) return null;
    var v;
    try { v = decodeURIComponent(m[1]); } catch (e) { return null; }
    return /^[A-Za-z0-9_\-]{4,200}$/.test(v) ? v : null;
  }

  function galat(teks) {
    var n = $('denah-galat');
    n.textContent = teks || '';
    n.hidden = !teks;
  }

  function jamTeks(jam) {
    if (jam) return 'Diperbarui pukul ' + String(jam).slice(0, 8) + ' (jam server)';
    var t = new Date();
    return 'Diperbarui pukul ' + (t.getHours() < 10 ? '0' : '') + t.getHours() + '.' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes() + ' (jam perangkat)';
  }

  function hitungZona() {
    var isi = $('tabel-zona-isi');
    while (isi.firstChild) isi.removeChild(isi.firstChild);
    var total = { total: 0, terisi: 0, blok: 0, kosong: 0 };
    var terisiSet = {}, blokSet = {};
    terisi.forEach(function (k) { terisiSet[k] = true; });
    diblokir.forEach(function (k) { blokSet[k] = true; });
    ZONA.concat(['']).forEach(function (z) {
      var h = { total: 0, terisi: 0, blok: 0, kosong: 0 };
      dataPeta.forEach(function (p) {
        if (z && p[5] !== z) return;
        h.total += 1;
        if (blokSet[p[0]]) h.blok += 1;
        else if (terisiSet[p[0]]) h.terisi += 1;
        else h.kosong += 1;
      });
      if (!z) {
        // baris total
        total = h;
      }
      var tr = document.createElement('tr');
      var nama = z ? ZONA_NAMA[z] : 'Semua';
      var sel = [nama, h.total, h.terisi, h.blok, h.kosong];
      sel.forEach(function (v, i) {
        var td = document.createElement(i === 0 ? 'th' : 'td');
        if (i === 0) td.setAttribute('scope', 'row');
        td.textContent = String(v);
        if (!z) td.className = 'sel-total';
        tr.appendChild(td);
      });
      isi.appendChild(tr);
    });
  }

  function terapkan(d) {
    terisi = d.terisi || [];
    diblokir = d.diblokir || [];
    hitungZona();
    if (peta) peta.setStatus({ terisi: terisi, diblokir: diblokir });
    $('denah-jam').textContent = jamTeks(d.jam);
    terakhirSukses = Date.now();
  }

  function pasangPeta() {
    if (peta) return;
    peta = GKJ.peta($('denah-wadah'), { mode: 'lihat' });
    var ikon = $('ikon-terisi-denah');
    if (ikon) ikon.appendChild(GKJ.ikonSvg('silang'));
    GKJ.pasangResize(function () { if (peta) peta.ukur(); });
  }

  function muatPenuh() {
    if (!GKJ.apiSiap()) {
      $('denah-muat').textContent = '';
      $('v-muat-denah').hidden = true;
      galat('Alamat layanan belum diatur. Hubungi admin.');
      return;
    }
    kunci = bacaKunci();
    if (!kunci) {
      $('v-muat-denah').hidden = true;
      galat('Tautan denah belum lengkap. Buka tautan denah yang diberikan admin.');
      return;
    }
    sedang = true;
    GKJ.kirim('getPeta', { kunci: kunci, lengkap: true }, { baca: true }).then(function (j) {
      sedang = false;
      if (!j.ok) {
        $('v-muat-denah').hidden = true;
        galat(j.kode === 'LINK_SALAH' ? 'Kunci denah tidak dikenali. Minta tautan baru kepada admin.' : GKJ.pesanKode(j.kode, j.pesan));
        return;
      }
      var d = j.data;
      if (d.acara && d.acara.nama) $('denah-judul').textContent = d.acara.nama;
      dataPeta = d.peta || [];
      pasangPeta();
      peta.setPeta(dataPeta);
      $('v-muat-denah').hidden = true;
      $('denah-isi').hidden = false;
      terapkan(d);
      peta.ukur();
      mulaiPeriode();
    });
  }

  function segar() {
    if (sedang || !kunci || !peta) return;
    if (document.visibilityState === 'hidden') return;
    sedang = true;
    GKJ.kirim('getPeta', { kunci: kunci }, { baca: true }).then(function (j) {
      sedang = false;
      if (!j.ok) {
        if (j.kode === 'LINK_SALAH') galat('Kunci denah tidak dikenali. Minta tautan baru kepada admin.');
        else galat('Gagal memperbarui. Akan dicoba lagi otomatis. ' + GKJ.pesanKode(j.kode, j.pesan));
        return;
      }
      galat('');
      terapkan(j.data);
    });
  }

  function mulaiPeriode() {
    if (timer) return;
    timer = window.setInterval(segar, PERIODE_MS);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && Date.now() - terakhirSukses > PERIODE_MS) segar();
    });
  }

  $('denah-segar').addEventListener('click', function () { segar(); });
  window.addEventListener('hashchange', function () {
    if (!peta) muatPenuh();
  });

  muatPenuh();
})();
