// Kayıt önce tablete (PIN şifreli) yazılır, sonra buluta gider; ERP açılınca buluttan alır (core/giris_cikis_bulut.py).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var BELGELER = 'https://firestore.googleapis.com/v1/projects/' + AYAR.projectId + '/databases/(default)/documents/';
  var secili = null, pin = '', mesajZaman = null, jeton = null, gonderiliyor = false, bagli = true;

  function oku(k, yok) { try { return JSON.parse(localStorage.getItem(k)) || yok; } catch (e) { return yok; } }
  function yaz(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  function kuyruk() { return oku('kuyruk', []); }

  function mesaj(metin, sinif) {
    $('mesaj').textContent = metin; $('mesaj').className = sinif;
    clearTimeout(mesajZaman); mesajZaman = setTimeout(function () { $('mesaj').className = ''; }, 5000);
  }
  function durumGoster() {
    var n = kuyruk().length;
    $('giris').hidden = !!oku('yenileme', '');
    $('baglanti').className = bagli ? '' : 'yok';
    $('baglanti').textContent = (bagli ? 'Bağlı' : 'Bağlantı yok') + (n ? ' · bekleyen ' + n : '');
  }

  async function istek(adres, secenek) {
    return fetch(adres, Object.assign({signal: AbortSignal.timeout(10000)}, secenek));
  }
  async function jetonAl() {
    if (jeton && jeton.bitis > Date.now()) return jeton.id;
    var r = await istek('https://securetoken.googleapis.com/v1/token?key=' + AYAR.apiKey, {
      method: 'POST', body: new URLSearchParams({grant_type: 'refresh_token', refresh_token: oku('yenileme', '')})});
    if (r.status === 400) yaz('yenileme', '');  // hesap kapatılmış/şifre değişmiş: yeniden bağlanmak gerekir, kuyruk durur
    if (!r.ok) throw new Error('oturum');
    var c = await r.json();
    yaz('yenileme', c.refresh_token);
    jeton = {id: c.id_token, bitis: Date.now() + (c.expires_in - 120) * 1000};
    return jeton.id;
  }

  async function kisileriAl() {
    var r = await istek(BELGELER + 'giris_cikis/kisiler', {headers: {Authorization: 'Bearer ' + await jetonAl()}});
    if (!r.ok) throw new Error('liste ' + r.status);
    yaz('liste', JSON.parse((await r.json()).fields.veri.stringValue));
    kisileriGoster();
  }
  function kisileriGoster() {
    $('kisiler').replaceChildren.apply($('kisiler'), oku('liste', {kisiler: []}).kisiler.map(function (k) {
      var b = document.createElement('button'), s = document.createElement('small');
      b.type = 'button'; b.className = 'kisi'; b.textContent = k.ad; s.textContent = k.bolum; b.append(s);
      b.onclick = function () { secili = k; pinYaz(''); $('pAd').textContent = k.ad; $('perde').classList.add('acik'); };
      return b;
    }));
  }

  async function kuyruguGonder() {
    for (var k; (k = kuyruk()[0]);) {
      var r = await istek(BELGELER + 'giris_cikis_kayit?documentId=' + k.id, {
        method: 'POST', headers: {Authorization: 'Bearer ' + await jetonAl(), 'Content-Type': 'application/json'},
        body: JSON.stringify({fields: {personel_id: {stringValue: String(k.personel_id)}, tur: {stringValue: k.tur},
                                       zaman: {stringValue: k.zaman}, pin: {stringValue: k.pin}}})});
      if (!r.ok && r.status !== 409) throw new Error('kayıt ' + r.status);  // 409: önceki denemede ulaşmış
      yaz('kuyruk', kuyruk().filter(function (x) { return x.id !== k.id; }));
    }
  }
  async function esitle(liste) {
    if (gonderiliyor || !oku('yenileme', '')) return;
    gonderiliyor = true;
    try { await kuyruguGonder(); if (liste) await kisileriAl(); bagli = true; } catch (e) { bagli = false; }
    gonderiliyor = false; durumGoster();
  }

  async function sifrele(metin) {
    var ham = Uint8Array.from(atob(oku('liste').anahtar), function (c) { return c.charCodeAt(0); });
    var a = await crypto.subtle.importKey('spki', ham, {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['encrypt']);
    var s = await crypto.subtle.encrypt({name: 'RSA-OAEP'}, a, new TextEncoder().encode(metin));
    return btoa(String.fromCharCode.apply(null, new Uint8Array(s)));
  }
  async function kaydet(tur) {
    if (!secili || (pin.length !== 4 && pin.length !== 6)) { mesaj('PIN 4 veya 6 haneli olmalı.', 'hata'); return; }
    var kisi = secili, girilen = pin, an = new Date(), id = crypto.randomUUID();
    kapat();
    try {
      var kayit = {id: id, personel_id: kisi.id, tur: tur, zaman: an.toISOString(), pin: await sifrele(id + '|' + girilen)};
      yaz('kuyruk', kuyruk().concat(kayit));
    } catch (e) { mesaj('Kaydedilemedi. Kâğıt çizelgeye imza atın.', 'hata'); return; }
    mesaj((tur === 'giris' ? 'Hoş geldiniz, ' : 'İyi akşamlar, ') + kisi.ad + ' · ' +
          an.toLocaleTimeString('tr-TR', {hour: '2-digit', minute: '2-digit'}), 'ok');
    durumGoster(); esitle();
  }

  function pinYaz(p) { pin = p; $('pinGoster').textContent = '•'.repeat(p.length); }
  function kapat() { $('perde').classList.remove('acik'); secili = null; pinYaz(''); }
  document.querySelectorAll('[data-tus]').forEach(function (b) { b.onclick = function () {
    var t = b.dataset.tus;
    pinYaz(t === 'sil' ? pin.slice(0, -1) : t === 'temizle' ? '' : (pin + t).slice(0, 6));
  }; });
  document.querySelectorAll('[data-tur]').forEach(function (b) { b.onclick = function () { kaydet(b.dataset.tur); }; });
  $('vazgec').onclick = kapat;
  $('perde').onclick = function (e) { if (e.target === $('perde')) kapat(); };

  $('goster').onchange = function () { $('sifre').type = this.checked ? 'text' : 'password'; };
  $('giris').onsubmit = async function (e) {
    e.preventDefault();
    try {
      var r = await istek('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + AYAR.apiKey, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: AYAR.eposta, password: $('sifre').value, returnSecureToken: true})});
      if (!r.ok) {
        var neden = (await r.json()).error.message;
        mesaj(/^INVALID/.test(neden) ? 'Şifre yanlış. "Şifreyi göster" ile kontrol edin.' :
              /^TOO_MANY/.test(neden) ? 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin.' : 'Bağlanamadı: ' + neden, 'hata');
        return;
      }
      yaz('yenileme', (await r.json()).refreshToken); $('sifre').value = '';
      await esitle(true);
    } catch (hata) { mesaj('İnternet bağlantısı yok.', 'hata'); }
  };

  function saatYaz() { $('saat').textContent = new Date().toLocaleTimeString('tr-TR', {hour: '2-digit', minute: '2-digit'}); }
  saatYaz(); setInterval(saatYaz, 10000);
  kisileriGoster(); durumGoster(); esitle(true);
  setInterval(esitle, 30000); setInterval(function () { esitle(true); }, 600000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if (navigator.serviceWorker) navigator.serviceWorker.register('sw.js');
})();
