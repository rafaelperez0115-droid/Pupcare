// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// passport.js v1 — Pasaporte digital con código QR
//
// El QR contiene un enlace a passport.html y, DENTRO del enlace (después
// del #), una copia comprimida de los datos de salud. Nada se guarda en
// ningún servidor: lo que va tras el # ni siquiera viaja por la red.
// El veterinario escanea y ve el carné con la cámara de su celular.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const Passport = {
  FORMAT: 1,          // versión del formato del enlace (la lee passport.html)
  MAX_QR_VERSION: 20, // tope de densidad del QR (97×97 módulos)

  _st: null,          // estado del pasaporte abierto: { url, qr, snap, counts }

  // ── Dirección de la página pública (misma carpeta que la app) ──
  pageUrl() {
    const u = new URL('passport.html', location.href);
    u.search = ''; u.hash = '';
    return u.href;
  },

  // ── Utilidades de empaquetado ──
  _b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  async _deflate(bytes) {
    const cs = new CompressionStream('deflate-raw');
    const w = cs.writable.getWriter();
    w.write(bytes).catch(() => {});
    w.close().catch(() => {});
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  },
  // 'z' = comprimido · 'j' = JSON sin comprimir (si el navegador no puede comprimir)
  async pack(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'function') {
      try { return 'z' + this._b64(await this._deflate(raw)); } catch (e) { /* cae al modo simple */ }
    }
    return 'j' + this._b64(raw);
  },

  // ── Recolectar los datos (solo lectura) ──
  async collect() {
    const [v, d, u, m] = await Promise.all([
      cachedGet('vaccines'), cachedGet('dewormings'), cachedGet('vetVisits'), cachedGet('medications'),
    ]);
    const rows = (snap) => snap.docs.map((x) => x.data());
    const desc = (f) => (a, b) => String(b[f] || '').localeCompare(String(a[f] || ''));
    const t = today();
    return {
      vaccines:    rows(v).sort(desc('date')),
      dewormings:  rows(d).sort(desc('date')),
      vetVisits:   rows(u).sort(desc('date')),
      medications: rows(m).filter((x) => x.active !== false && (!x.endDate || x.endDate >= t))
                           .sort(desc('startDate')),
    };
  },

  // ── Armar el resumen compacto que viaja en el enlace ──
  // Las fechas van sin guiones (20251203) y los registros como listas cortas.
  build(data, caps) {
    const pet = Profile.data || {};
    const s = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
    const cd = (x) => s(x, 10).replace(/-/g, '');
    const row = (arr) => { while (arr.length && arr[arr.length - 1] === '') arr.pop(); return arr; };
    const snap = {
      v: this.FORMAT,
      g: cd(today()),
      n: s(pet.name, 40),
      b: s(pet.breed, 50),
      s: pet.sex === 'Macho' ? 'M' : pet.sex === 'Hembra' ? 'H' : '',
      d: cd(pet.birthDate),
    };
    if (pet.currentWeight) snap.w = [Number(pet.currentWeight) || 0, s(pet.weightUnit || 'kg', 3)];
    snap.V = data.vaccines.slice(0, caps.V).map((x) => row([s(x.name, 40), cd(x.date), cd(x.nextDate), s(x.brand, 30)]));
    snap.D = data.dewormings.slice(0, caps.D).map((x) => row([s(x.product, 40), cd(x.date), cd(x.nextDate), s(x.type, 12), s(x.dose, 30)]));
    snap.U = data.vetVisits.slice(0, caps.U).map((x) => row([cd(x.date), s(x.reason, 60), s(x.vet, 40), s(x.diagnosis, 60)]));
    snap.M = data.medications.slice(0, caps.M).map((x) => row([s(x.name, 40), s(x.dose, 30), s(x.frequency, 30)]));
    return snap;
  },

  // Intenta meter el enlace en un QR legible: primero con más corrección de
  // errores y, si no cabe, con menos. Devuelve null si ni así cabe.
  _fit(url) {
    const tries = [['Q', 12], ['M', 14], ['L', this.MAX_QR_VERSION]];
    for (const [ecc, max] of tries) {
      const qr = QR.encode(url, { ecc, maxVersion: max });
      if (qr) return qr;
    }
    return null;
  },

  // Genera { url, qr, snap, counts, trimmed }. Si hay demasiados registros,
  // recorta los más antiguos hasta que el QR sea cómodo de escanear.
  async make(data) {
    data = data || await this.collect();
    const full = { V: data.vaccines.length, D: data.dewormings.length, U: data.vetVisits.length, M: data.medications.length };
    const caps = { V: 30, D: 20, U: 8, M: 8 };
    const steps = [['U', 4], ['U', 2], ['U', 0], ['D', 12], ['V', 20], ['D', 8], ['V', 14],
                   ['M', 4], ['D', 5], ['V', 10], ['D', 3], ['V', 6], ['M', 2], ['V', 3]];
    let i = 0;
    for (;;) {
      const snap = this.build(data, caps);
      const url = this.pageUrl() + '#' + await this.pack(snap);
      const qr = this._fit(url);
      if (qr) {
        const counts = { V: snap.V.length, D: snap.D.length, U: snap.U.length, M: snap.M.length };
        const trimmed = counts.V < full.V || counts.D < full.D || counts.U < full.U || counts.M < full.M;
        return { url, qr, snap, counts, full, trimmed };
      }
      if (i >= steps.length) return null;
      const [k, n] = steps[i++];
      caps[k] = Math.min(caps[k], n);
    }
  },

  // ━━━━━━━━━━━━━━━ Pantalla (v66: pasaporte + tarjeta de vacunas) ━━━━━━━━━━━━━━━

  async open(page) {
    if (!PET_ID || !Profile.data) { showToast('Primero registra a tu mascota', 'info'); return; }
    showLoading(true);
    let st = null, data = null;
    try { data = await this.collect(); st = await this.make(data); } catch (e) { console.error('Pasaporte:', e); }
    showLoading(false);
    const pet = Profile.data;
    const title = 'Pasaporte de ' + (pet.name || 'tu mascota');
    if (!st) {
      openModal(title, Empty.html({ icon: 'alert', title: 'No se pudo crear el pasaporte', text: 'Revisa tu conexión e inténtalo de nuevo.' }));
      return;
    }
    this._st = st;
    const pages = [['id', 'Identidad'], ['vac', 'Vacunas'], ['vet', 'Para el vet']];
    openModal(title, `
      <div class="pp2">
        <div class="pp2-tabs" role="tablist">${pages.map(([k, l], i) => `<button type="button" role="tab" class="pp2-tab${i === 0 ? ' on' : ''}" data-k="${k}" aria-selected="${i === 0}" onclick="Passport.go('${k}')">${l}</button>`).join('')}</div>
        <div class="pp2-pages" id="pp2Pages" onscroll="Passport._onScroll()">
          <section class="pp2-page" data-k="id">${this._pageId(pet, data, st)}</section>
          <section class="pp2-page" data-k="vac">${this._pageVac(data)}</section>
          <section class="pp2-page" data-k="vet">${this._pageVet(pet, st)}</section>
        </div>
        <div class="pp2-dots">${pages.map((p, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>
      </div>`);
    requestAnimationFrame(() => {
      const cv = document.getElementById('ppCanvas');
      if (cv && st.qr) { const scale = Math.max(3, Math.ceil(720 / (st.qr.size + 8))); QR.draw(cv, st.qr, scale, 4, '#0D0F1E', '#ffffff'); }
      if (page) this.go(page, true);
    });
  },

  go(k, instant) {
    const box = document.getElementById('pp2Pages'); if (!box) return;
    const el = box.querySelector(`.pp2-page[data-k="${k}"]`); if (!el) return;
    box.scrollTo({ left: el.offsetLeft - box.offsetLeft, behavior: instant ? 'auto' : 'smooth' });
    this._mark(k);
  },
  _mark(k) {
    document.querySelectorAll('.pp2-tab').forEach(b => { const on = b.getAttribute('data-k') === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    const ks = ['id', 'vac', 'vet'];
    document.querySelectorAll('.pp2-dots i').forEach((d, i) => d.classList.toggle('on', ks[i] === k));
  },
  _onScroll() {
    const box = document.getElementById('pp2Pages'); if (!box) return;
    const i = Math.round(box.scrollLeft / Math.max(1, box.clientWidth));
    this._mark(['id', 'vac', 'vet'][Math.max(0, Math.min(2, i))]);
  },

  // Número de pasaporte estable (sale del ID de la mascota) y líneas tipo pasaporte
  _number() {
    const id = String(PET_ID || 'PUPCARE').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return 'PC-' + id.slice(0, 4) + (id.length > 4 ? '-' + id.slice(4, 8) : '');
  },
  _mrzTxt(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '<'); },
  _mrz(pet) {
    const pad = (s, n) => (s + '<'.repeat(n)).slice(0, n);
    const l1 = pad('P<PUPCARE<<' + this._mrzTxt(pet.name), 32);
    const b = String(pet.birthDate || '').replace(/-/g, '').slice(2, 8) || '<<<<<<';
    const l2 = pad(this._number().replace(/-/g, '') + '<' + (pet.sex === 'Hembra' ? 'F' : pet.sex === 'Macho' ? 'M' : '<') + '<' + b + '<<' + this._mrzTxt((pet.breed || '').split(' ').pop()), 32);
    return sanitize(l1) + '<br>' + sanitize(l2);
  },

  _pageId(pet, data, st) {
    const fecha = (s) => /^\d{4}-\d{2}-\d{2}/.test(s || '') ? new Date(s.slice(0, 10) + 'T12:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '').toUpperCase() : '—';
    const field = (k, en, v, big) => `<div class="pp2-f${big ? ' is-big' : ''}"><span>${k} / ${en}</span><b>${v}</b></div>`;
    const apps = new Set(data.vaccines.map(v => v.date || '')).size;
    const mes = new Date().toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '').toUpperCase();
    return `
      <div class="pp2-book">
        <div class="pp2-cover">
          <span class="pp2-cover-l">${Icon.get('paw', 20)}<span><b>PASAPORTE DE SALUD</b><small>PET HEALTH PASSPORT</small></span></span>
          <span class="pp2-no">N.º ${sanitize(this._number())}</span>
        </div>
        <div class="pp2-paper">
          <div class="pp2-idrow">
            <div class="pp2-photo">${pet.photoUrl ? `<img src="${Safe.url(optimizedUrl(pet.photoUrl, 400))}" alt="Foto de ${Safe.attr(pet.name)}">` : Icon.get('paw', 36)}</div>
            <div class="pp2-fields">
              ${field('NOMBRE', 'NAME', sanitize(String(pet.name || '').toUpperCase()), true)}
              ${field('RAZA', 'BREED', sanitize(pet.breed || '—'))}
              ${field('SEXO', 'SEX', sanitize(pet.sex || '—'))}
              ${field('NACIMIENTO', 'BIRTH', fecha(pet.birthDate))}
            </div>
          </div>
          <div class="pp2-grid3">
            ${field('PESO', 'WEIGHT', pet.currentWeight ? sanitize(pet.currentWeight + ' ' + (pet.weightUnit || 'kg')) : '—')}
            ${field('ALTURA', 'HEIGHT', pet.currentHeight ? sanitize(pet.currentHeight + ' ' + (pet.heightUnit || 'cm')) : '—')}
            ${field('TUTOR', 'OWNER', sanitize(pet.ownerName || '—'))}
          </div>
          <div class="pp2-seal" aria-hidden="true"><small>PUPCARE</small><b>REGISTRADO</b><small>${sanitize(mes)}</small></div>
          <div class="pp2-mrz" aria-hidden="true">${this._mrz(pet)}</div>
        </div>
      </div>
      <div class="pp2-stats">
        <div><b>${apps}</b><span>Sellos</span></div>
        <div><b>${data.dewormings.length}</b><span>Desparas.</span></div>
        <div><b>${data.vetVisits.length}</b><span>Consultas</span></div>
      </div>
      <p class="pp2-hint">Desliza para ver la tarjeta de vacunas →</p>`;
  },

  // Tarjeta de vacunas: etiquetas escaneadas como pegatinas; el resto, sellos de tinta
  _pageVac(data) {
    const groups = {};
    data.vaccines.forEach(v => { const k = v.date || 'sin-fecha'; (groups[k] = groups[k] || []).push(v); });
    const apps = Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));   // de la más antigua a la más nueva, como un pasaporte
    const short = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(s + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '') : '';
    const my = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(s + 'T12:00:00').toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '') : '';
    const inks = ['', 'is-green', 'is-blue', 'is-red'];
    const stamps = apps.map(([date, items], i) => {
      const label = (items.find(x => x.labelUrl && /^https:\/\//.test(x.labelUrl)) || {}).labelUrl;
      const names = items.map(x => String(x.name || '').trim()).filter(Boolean);
      const name = items.length > 1 ? 'Polivalente' : (names[0] || 'Vacuna');
      const next = (items.find(x => x.nextDate) || {}).nextDate;
      const rot = [-4, 3, -2, 5, -6, 2][i % 6];
      if (label) {
        return `<div class="pp2-sticker" style="--r:${rot}deg"><i class="pp2-tape"></i><img src="${Safe.url(optimizedUrl(label, 500))}" alt="Etiqueta de ${Safe.attr(name)}"><span>${sanitize(short(date))}${next ? ' · próx. ' + sanitize(my(next)) : ''}</span></div>`;
      }
      const sub = items.length > 1 ? names.slice(0, 2).join(' · ') : (items[0].brand || 'Dosis');
      return `<div class="pp2-ink ${inks[i % inks.length]}" style="--r:${rot * 2}deg" title="${Safe.attr(names.join(', '))}"><small>PUPCARE</small><b>${sanitize(name.length > 12 ? name.slice(0, 11) + '…' : name)}</b><em>${sanitize(String(sub).slice(0, 18))}</em><span>${sanitize(short(date).toUpperCase())}</span></div>`;
    }).join('');
    const fut = data.vaccines.map(v => v.nextDate).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && s >= today()).sort()[0];
    const nextName = fut ? (data.vaccines.find(v => v.nextDate === fut) || {}).name : '';
    return `
      <div class="pp2-book">
        <div class="pp2-paper pp2-vacpaper">
          <div class="pp2-vhead"><b>VACUNACIÓN · VACCINATION</b><span>Pág. 2</span></div>
          ${apps.length ? `<div class="pp2-stamps">${stamps}</div>` : '<p class="pp2-empty">Aún no hay vacunas. Escanea la etiqueta de la próxima y se pegará aquí.</p>'}
          <button type="button" class="pp2-scan" onclick="Passport.scanLabel()">${Icon.get('camera', 24)}<b>Escanear etiqueta de vacuna</b><span>Se pega aquí como una estampa</span></button>
        </div>
      </div>
      ${fut ? `<div class="pp2-next"><i></i><span>Próxima vacuna: <b>${sanitize(nextName || 'Vacuna')} · ${sanitize(short(fut))}</b></span></div>` : ''}
      <p class="pp2-hint">Las etiquetas escaneadas aparecen como pegatinas; las vacunas sin etiqueta, como sello.</p>`;
  },

  _pageVet(pet, st) {
    const chip = (icon, n, one, many) => n ? `<span class="pp-chip">${Icon.get(icon, 14)} ${n} ${n === 1 ? one : many}</span>` : '';
    return `
      <div class="pp-wrap">
        <div class="pp-qr-frame"><canvas id="ppCanvas" class="pp-qr" role="img" aria-label="Código QR del pasaporte de ${Safe.attr(pet.name)}"></canvas></div>
        <p class="pp-scan">Pídele al veterinario que lo escanee con la cámara de su celular. No necesita instalar nada.</p>
        <div class="pp-chips">
          ${chip('syringe', st.counts.V, 'vacuna', 'vacunas')}
          ${chip('bug', st.counts.D, 'desparasitación', 'desparasitaciones')}
          ${chip('hospital', st.counts.U, 'visita', 'visitas')}
          ${chip('pill', st.counts.M, 'medicamento', 'medicamentos')}
        </div>
        ${st.trimmed ? `<p class="pp-note">${Icon.get('info', 14)} Para que el QR se escanee fácil, incluye los registros más recientes. El historial completo sigue en la app.</p>` : ''}
        <div class="pp-actions">
          <button class="btn-primary btn-full" onclick="Passport.share()">${Icon.get('share', 17)} Compartir enlace</button>
          <div class="petcard-row">
            <button class="h2-btn-soft petcard-btn" onclick="Passport.download()">${Icon.get('download', 16)} Descargar</button>
            <button class="h2-btn-soft petcard-btn" onclick="Passport.copy()">${Icon.get('copy', 16)} Copiar enlace</button>
          </div>
          <button class="pp-link" onclick="Passport.preview()">${Icon.get('eye', 16)} Ver cómo lo verá el veterinario</button>
        </div>
        <p class="pp-privacy">${Icon.get('shield', 15)} Los datos viajan dentro del propio QR; no se guardan en ningún servidor. Quien tenga el enlace o el código puede ver esta información, así que compártelo solo con quien confíes.</p>
      </div>`;
  },

  // ━━━━━━━━━━━━━━━ Escanear etiqueta de vacuna (v66) ━━━━━━━━━━━━━━━
  _scan: null,   // { stream, blob, url, ai }

  async scanLabel() {
    this.closeScan();
    const el = document.createElement('div');
    el.id = 'ppCam';
    el.className = 'pps';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Escanear etiqueta de vacuna');
    el.innerHTML = `
      <video id="ppsVideo" playsinline muted autoplay></video>
      <div class="pps-top"><button class="gs-back" onclick="Passport.closeScan()" aria-label="Cerrar">${Icon.get('close', 20)}</button><span>Etiqueta de la vacuna</span><span style="width:44px"></span></div>
      <div class="pps-frame" id="ppsFrame"><i></i><i></i><i></i><i></i></div>
      <p class="pps-tip" id="ppsTip">Coloca la etiqueta dentro del recuadro, con buena luz</p>
      <div class="pps-bottom">
        <button class="gs-cam-alt" onclick="document.getElementById('ppsFile').click()" aria-label="Elegir de la galería">${Icon.get('image', 22)}</button>
        <button class="gs-shutter" id="ppsShutter" onclick="Passport._capture()" aria-label="Tomar foto" disabled></button>
        <span class="gs-cam-alt" aria-hidden="true"></span>
      </div>
      <input type="file" id="ppsFile" accept="image/*" capture="environment" style="display:none" onchange="Passport._pickFile(event)">`;
    document.body.appendChild(el);
    if (typeof lockBodyScroll === 'function') lockBodyScroll();
    this._scan = { stream: null };
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sin cámara');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (!document.getElementById('ppCam')) { stream.getTracks().forEach(t => t.stop()); return; }
      this._scan.stream = stream;
      const v = document.getElementById('ppsVideo');
      v.srcObject = stream;
      try { await v.play(); } catch (e) { /* ya reproduce */ }
      document.getElementById('ppsShutter').disabled = false;
    } catch (e) {
      const tip = document.getElementById('ppsTip');
      if (tip) tip.innerHTML = 'No se pudo abrir la cámara aquí.<br><button class="btn-primary" style="margin-top:12px" onclick="document.getElementById(\'ppsFile\').click()">' + Icon.get('camera', 18) + ' Usar la cámara del teléfono</button>';
    }
  },
  _stop() { if (this._scan && this._scan.stream) { this._scan.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { /* nada */ } }); this._scan.stream = null; } },
  closeScan() {
    this._stop();
    const el = document.getElementById('ppCam');
    if (el) { el.remove(); if (typeof unlockBodyScroll === 'function') unlockBodyScroll(); }
    if (this._scan && this._scan.url) { try { URL.revokeObjectURL(this._scan.url); } catch (e) { /* nada */ } }
    this._scan = null;
  },
  // Recorta solo lo que está dentro del recuadro (el video se ve con object-fit: cover)
  _capture() {
    const v = document.getElementById('ppsVideo'), fr = document.getElementById('ppsFrame');
    if (!v || !v.videoWidth || !fr) return;
    const vr = v.getBoundingClientRect(), r = fr.getBoundingClientRect();
    const s = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight);
    const offX = (vr.width - v.videoWidth * s) / 2, offY = (vr.height - v.videoHeight * s) / 2;
    let sx = (r.left - vr.left - offX) / s, sy = (r.top - vr.top - offY) / s, sw = r.width / s, sh = r.height / s;
    sx = Math.max(0, sx); sy = Math.max(0, sy); sw = Math.min(v.videoWidth - sx, sw); sh = Math.min(v.videoHeight - sy, sh);
    const c = document.createElement('canvas');
    const k = Math.min(1, 1100 / sw);
    c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    c.toBlob(b => { if (b) this._got(b); else showToast('No se pudo tomar la foto', 'error'); }, 'image/jpeg', 0.9);
  },
  async _pickFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) { showToast('Selecciona una foto', 'error'); return; }
    // Reducir sin recortar
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
      const k = Math.min(1, 1100 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      try { URL.revokeObjectURL(img.src); } catch (x) { /* nada */ }
      c.toBlob(b => b && this._got(b), 'image/jpeg', 0.9);
    } catch (x) { showToast('No se pudo leer la foto', 'error'); }
  },
  async _got(blob) {
    this._stop();
    const el = document.getElementById('ppCam'); if (!el || !this._scan) return;
    this._scan.blob = blob;
    this._scan.url = URL.createObjectURL(blob);
    el.classList.add('is-review');
    el.innerHTML = `<div class="pps-review">
        <div class="pps-top"><button class="gs-back" onclick="Passport.scanLabel()" aria-label="Repetir">${Icon.get('arrowLeft', 20)}</button><span>Etiqueta de la vacuna</span><span style="width:44px"></span></div>
        <img class="pps-shot" src="${this._scan.url}" alt="Etiqueta escaneada">
        <div class="pps-card" id="ppsCard"><div class="pps-reading"><span class="spinner-sm"></span> La IA está leyendo la etiqueta…</div></div>
      </div>`;
    let ai = {};
    try { ai = await this._readLabel(blob); } catch (e) { console.warn('Etiqueta IA:', e); ai = { _error: (typeof ScanAI !== 'undefined' && ScanAI.friendlyError) ? ScanAI.friendlyError(e) : 'No se pudo leer la etiqueta.' }; }
    if (!document.getElementById('ppsCard')) return;
    this._scan.ai = ai;
    this._form(ai);
  },
  async _readLabel(blob) {
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
    const prompt = 'Eres un asistente veterinario. Esta foto es la ETIQUETA ADHESIVA de una vacuna canina (la que se pega en el carnet). Lee solo lo que está impreso.\n' +
      'REGLAS: no inventes datos; si algo no se lee, déjalo vacío. "diseases" son las enfermedades que cubre (ej: Rabia, Moquillo, Parvovirus, Adenovirus, Hepatitis, Leptospirosis, Parainfluenza, Coronavirus), según el nombre o el texto de la etiqueta. "expiry" es el vencimiento del frasco en formato MM/AAAA.\n' +
      'Responde ÚNICAMENTE con JSON válido (sin markdown):\n{"name":"nombre comercial o tipo de vacuna","diseases":["..."],"lot":"lote o vacío","lab":"laboratorio o vacío","expiry":"MM/AAAA o vacío","confidence":"alta|media|baja"}';
    const response = await aiFetch({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 4000, responseMimeType: 'application/json' },
    });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error('GEMINI: ' + ((data.error && data.error.message) || 'HTTP ' + response.status));
    const text = ((((data.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('');
    if (!text) throw new Error('Respuesta vacía de la IA');
    const raw = (typeof ScanAI !== 'undefined' && ScanAI.parseJSON) ? ScanAI.parseJSON(text) : JSON.parse(text);
    const str = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
    return { name: str(raw.name, 40), diseases: (Array.isArray(raw.diseases) ? raw.diseases : []).map(d => str(d, 30)).filter(Boolean).slice(0, 8), lot: str(raw.lot, 30), lab: str(raw.lab, 40), expiry: str(raw.expiry, 10), confidence: str(raw.confidence, 6) };
  },
  _form(ai) {
    const c = document.getElementById('ppsCard'); if (!c) return;
    const v = (x) => Safe.attr(x || '');
    const plus1 = (() => { const d = new Date(today() + 'T12:00:00'); d.setFullYear(d.getFullYear() + 1); return localISO(d); })();
    c.innerHTML = `
      <div class="pps-h">${Icon.get('sparkles', 18)}<b>${ai._error ? 'Completa los datos' : 'La IA leyó la etiqueta'}</b></div>
      ${ai._error ? `<p class="pps-err">${sanitize(ai._error)} Puedes escribirlos tú.</p>` : ''}
      <div class="pps-grid">
        <div class="field"><label for="ppsName">Vacuna</label><input id="ppsName" type="text" maxlength="40" value="${v(ai.name)}" placeholder="Ej: Rabia"></div>
        <div class="field"><label for="ppsLot">Lote</label><input id="ppsLot" type="text" maxlength="30" value="${v(ai.lot)}" placeholder="—"></div>
        <div class="field"><label for="ppsLab">Laboratorio</label><input id="ppsLab" type="text" maxlength="40" value="${v(ai.lab)}" placeholder="—"></div>
        <div class="field"><label for="ppsExp">Vence el frasco</label><input id="ppsExp" type="text" maxlength="10" value="${v(ai.expiry)}" placeholder="MM/AAAA"></div>
      </div>
      <div class="field"><label for="ppsDis">Protege contra (separa con comas)</label><input id="ppsDis" type="text" maxlength="200" value="${v((ai.diseases || []).join(', '))}" placeholder="Ej: Rabia"></div>
      <div class="pps-grid">
        <div class="field"><label for="ppsDate">Aplicada el</label><input id="ppsDate" type="date" value="${today()}"></div>
        <div class="field"><label for="ppsNext">Próxima dosis</label><input id="ppsNext" type="date" value="${plus1}"></div>
      </div>
      <p class="pps-note">Revisa los datos antes de guardar. La IA puede equivocarse.</p>
      <div class="pps-actions">
        <button type="button" class="h2-btn-soft" onclick="Passport.scanLabel()">Repetir</button>
        <button type="button" class="btn-primary" onclick="Passport.saveLabel()">${Icon.get('check', 17)} Pegar en el pasaporte</button>
      </div>`;
  },
  async saveLabel() {
    const sc = this._scan; if (!sc || !sc.blob) return;
    const g = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const name = g('ppsName'), date = g('ppsDate'), next = g('ppsNext');
    const diseases = g('ppsDis').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8);
    if (!name && !diseases.length) { markInvalid('ppsName', 'Escribe el nombre de la vacuna'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { markInvalid('ppsDate', 'Elige la fecha de aplicación'); return; }
    if (next && next <= date) { markInvalid('ppsNext', 'La próxima dosis debe ser después de la aplicación'); return; }
    showLoading(true);
    try {
      const url = await uploadToCloudinary(new File([sc.blob], 'etiqueta-vacuna.jpg', { type: 'image/jpeg' }));
      const now = firebase.firestore.FieldValue.serverTimestamp();
      const lot = sanitize(g('ppsLot')), lab = sanitize(g('ppsLab')), exp = sanitize(g('ppsExp'));
      const names = diseases.length > 1 ? diseases : [diseases[0] || name];
      const batch = db.batch();
      names.forEach((n, i) => {
        const doc = { name: sanitize(n), date, nextDate: next || null, brand: lab || (names.length > 1 ? sanitize(name) : ''), lot, notes: exp ? 'Vence el frasco: ' + exp : '', createdAt: now };
        if (i === 0) { doc.labelUrl = url; doc.attachments = [{ url, label: 'Etiqueta', addedAt: today() }]; }
        batch.set(subRef('vaccines').doc(), doc);
      });
      await batch.commit();
      if (typeof invalidateCache === 'function') invalidateCache('vaccines');
      this.closeScan();
      showToast('Vacuna pegada en el pasaporte', 'success');
      closeModal();
      setTimeout(() => this.open('vac'), 320);
    } catch (e) {
      console.error('Etiqueta:', e);
      showToast('No se pudo guardar. Revisa tu conexión.', 'error');
    } finally { showLoading(false); }
  },

  // ━━━━━━━━━━━━━━━ Acciones ━━━━━━━━━━━━━━━

  async share() {
    const st = this._st; if (!st) return;
    const name = (Profile.data && Profile.data.name) || 'mi mascota';
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Pasaporte de ' + name,
          text: 'Carné de salud de ' + name + ' · PupCare',
          url: st.url,
        });
        haptic(15);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    await this.copy();   // sin menú de compartir: se copia el enlace
  },

  async copy() {
    const st = this._st; if (!st) return;
    let ok = false;
    try { await navigator.clipboard.writeText(st.url); ok = true; }
    catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = st.url; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-100px;opacity:0';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e2) { ok = false; }
    }
    if (ok) { haptic(10); showToast('Enlace copiado', 'success'); }
    else showToast('No se pudo copiar el enlace', 'error');
  },

  preview() {
    const st = this._st; if (!st) return;
    window.open(st.url, '_blank', 'noopener');
  },

  async download() {
    const st = this._st; if (!st) return;
    try {
      const blob = await this.buildImage(st);
      const name = ((Profile.data && Profile.data.name) || 'mascota').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const file = new File([blob], `pupcare-pasaporte-${name}.png`, { type: 'image/png' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Pasaporte descargado', 'success');
    } catch (e) {
      console.error('Pasaporte imagen:', e);
      showToast('No se pudo crear la imagen', 'error');
    }
  },

  // ── Imagen para imprimir o enviar (1080 × 1500) ──
  async buildImage(st) {
    const pet = Profile.data || {};
    const W = 1080, H = 1500, cx = W / 2;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#171433'); bg.addColorStop(1, '#0D0F1E');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const halo = ctx.createRadialGradient(cx, 330, 40, cx, 330, 520);
    halo.addColorStop(0, 'rgba(139,92,246,0.28)'); halo.addColorStop(1, 'rgba(139,92,246,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, W, 860);

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '600 32px system-ui, -apple-system, sans-serif';
    Icon.drawWithText(ctx, 'paw', 'P U P C A R E', cx, 100, 34, 'rgba(255,255,255,0.6)', 14);

    ctx.fillStyle = '#A78BFA';
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    ctx.fillText('PASAPORTE DIGITAL', cx, 190);

    ctx.fillStyle = '#F5F3FF';
    let fs = 104;
    const nm = this._clip(pet.name || 'Mascota', 20);
    ctx.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
    while (ctx.measureText(nm).width > W - 160 && fs > 56) { fs -= 4; ctx.font = `800 ${fs}px system-ui, -apple-system, sans-serif`; }
    ctx.fillText(nm, cx, 300);

    const sub = [pet.breed, pet.sex, pet.birthDate ? calcAge(pet.birthDate) : ''].filter(Boolean).join(' · ');
    ctx.fillStyle = 'rgba(245,243,255,0.7)';
    ctx.font = '500 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(this._clip(sub, 44), cx, 366);

    // Panel blanco con el QR (zona de silencio incluida)
    const panel = 800, px = (W - panel) / 2, py = 430;
    this._rr(ctx, px, py, panel, panel, 56, '#ffffff');
    const tmp = document.createElement('canvas');
    const scale = Math.max(2, Math.floor((panel - 40) / (st.qr.size + 8)));
    QR.draw(tmp, st.qr, scale, 4, '#0D0F1E', '#ffffff');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, px + (panel - tmp.width) / 2, py + (panel - tmp.height) / 2);
    ctx.imageSmoothingEnabled = true;

    ctx.fillStyle = '#F5F3FF';
    ctx.font = '700 42px system-ui, -apple-system, sans-serif';
    ctx.fillText('Escanéalo con la cámara del celular', cx, py + panel + 90);
    ctx.fillStyle = 'rgba(245,243,255,0.62)';
    ctx.font = '500 32px system-ui, -apple-system, sans-serif';
    ctx.fillText('Carné de vacunas y desparasitaciones al instante', cx, py + panel + 140);
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    ctx.fillText('Generado el ' + formatDate(today()) + ' · datos declarados por el tutor', cx, py + panel + 196);

    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));
  },

  _rr(ctx, x, y, w, h, r, fill) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
  },
  _clip(str, max) {
    const t = String(str);
    return t.length > max ? t.slice(0, max - 1) + '…' : t;
  },
};
