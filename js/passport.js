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
  async make() {
    const data = await this.collect();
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

  // ━━━━━━━━━━━━━━━ Pantalla ━━━━━━━━━━━━━━━

  async open() {
    if (!PET_ID || !Profile.data) { showToast('Primero registra a tu mascota', 'info'); return; }
    showLoading(true);
    let st = null;
    try { st = await this.make(); } catch (e) { console.error('Pasaporte:', e); }
    showLoading(false);
    const pet = Profile.data;
    const title = 'Pasaporte de ' + (pet.name || 'tu mascota');

    if (!st) {
      openModal(title, Empty.html({
        icon: 'alert', title: 'No se pudo crear el pasaporte',
        text: 'Revisa tu conexión e inténtalo de nuevo.',
      }));
      return;
    }
    const total = st.counts.V + st.counts.D + st.counts.U + st.counts.M;
    if (!total) {
      openModal(title, Empty.html({
        icon: 'syringe', title: 'Aún no hay datos de salud',
        text: 'El pasaporte se llena con las vacunas, desparasitaciones y visitas que registres. Empieza por la primera vacuna.',
        cta: 'Registrar vacuna', action: "closeModal();navigate('salud')",
      }));
      return;
    }
    this._st = st;

    const sub = [pet.breed, pet.sex, pet.birthDate ? calcAge(pet.birthDate) : '']
      .filter(Boolean).map(sanitize).join(' · ');
    const chip = (icon, n, one, many) => n
      ? `<span class="pp-chip">${Icon.get(icon, 14)} ${n} ${n === 1 ? one : many}</span>` : '';

    openModal(title, `
      <div class="pp-wrap">
        <div class="pp-head">
          <span class="pp-avatar">${pet.photoUrl
            ? `<img src="${Safe.url(pet.photoUrl)}" alt="">`
            : Icon.get('paw', 24)}</span>
          <div class="pp-id">
            <div class="pp-name">${sanitize(pet.name)}</div>
            <div class="pp-sub">${sub || 'Carné de salud'}</div>
          </div>
        </div>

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
            <button class="btn-outline petcard-btn" onclick="Passport.download()">${Icon.get('download', 16)} Descargar</button>
            <button class="btn-outline petcard-btn" onclick="Passport.copy()">${Icon.get('copy', 16)} Copiar enlace</button>
          </div>
          <button class="pp-link" onclick="Passport.preview()">${Icon.get('eye', 16)} Ver cómo lo verá el veterinario</button>
        </div>

        <p class="pp-privacy">${Icon.get('shield', 15)} Los datos viajan dentro del propio QR; no se guardan en ningún servidor. Quien tenga el enlace o el código puede ver esta información, así que compártelo solo con quien quieras. Se actualiza cada vez que abres el pasaporte.</p>
      </div>`);

    requestAnimationFrame(() => {
      const cv = document.getElementById('ppCanvas');
      if (!cv) return;
      const scale = Math.max(3, Math.ceil(720 / (st.qr.size + 8)));
      QR.draw(cv, st.qr, scale, 4, '#0D0F1E', '#ffffff');
    });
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
