// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// family.js v1 — Acceso familiar
//
// El DUEÑO de una mascota invita a otras personas (pareja, hijos, cuidador).
// Cada invitación es un código de 10 caracteres, de un solo uso, que vence en
// 48 horas. Quien lo usa pasa a ser FAMILIAR: puede ver y editar los datos de
// la mascota, pero no eliminarla ni invitar a otras personas.
//
// Datos (ver firestore.rules):
//   invites/{código}               { petId, ownerId, petName, ownerName, usedBy, createdAt, expiresAt }
//   pets/{petId}/members/{uid}     { name, joinedAt, code }
//   users/{uid}.joinedPets         [petId, …]   (mascotas a las que te uniste)
//   pets/{petId}.ownerName         nombre del dueño (para mostrarlo a los familiares)
// Los nombres se guardan CRUDOS (sin emojis ni < >) y se escapan al dibujar.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const Family = {
  ALPHABET: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',   // sin I, L, O, 0, 1 (no se confunden)
  CODE_LEN: 10,
  INVITE_HOURS: 48,
  MAX_MEMBERS: 5,          // familiares + invitaciones pendientes (sin contar al dueño)
  NAME_MAX: 40,
  PENDING_KEY: 'pupcare_join_pending',
  PENDING_TTL: 7 * 24 * 3600 * 1000,

  _st: null,               // estado de la pantalla Familia: { petId, owner, members, invites }
  _inv: null,              // invitación consultada al unirse: { code, petId, petName, ownerName }
  _busy: false,

  // ── Utilidades ──
  _esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },
  // Nombres de mascota guardados antes con entidades (&amp;): se decodifican
  _plain(s) {
    const t = document.createElement('textarea');
    t.innerHTML = String(s == null ? '' : s);
    return t.value;
  },
  // Nombre de persona: sin emojis, sin < >, sin saltos, máx. 40
  _name(s) {
    return String(s == null ? '' : s)
      .replace(/\p{Extended_Pictographic}/gu, '').replace(/[\u0000-\u001f\u007f<>]/g, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, this.NAME_MAX);
  },
  _safeId(s) { return /^[A-Za-z0-9_-]{1,128}$/.test(String(s)) ? String(s) : ''; },
  _demo() { return typeof isDemoUser === 'function' && isDemoUser(); },
  _termsOk() {
    try { return !!localStorage.getItem('pupcare_terms_' + TERMS_VERSION); } catch (e) { return true; }
  },
  _ownerName() {
    const first = this._name(((currentUser && currentUser.displayName) || '').split(/\s+/)[0]);
    return first || 'Dueño';
  },
  _petName(pet) { return this._plain((pet || Profile.data || {}).name) || 'tu mascota'; },
  _errMsg(e, fallback) {
    const c = e && e.code;
    if (c === 'permission-denied') return 'No tienes permiso para hacer eso.';
    if (c === 'unavailable' || c === 'deadline-exceeded' || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'Sin conexión. Inténtalo de nuevo.';
    return fallback;
  },
  _when(ms) {
    if (!ms) return '';
    try { return new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; }
  },
  _left(ms) {
    const h = Math.ceil((ms - Date.now()) / 3600000);
    return h <= 1 ? 'Vence en menos de 1 h' : 'Vence en ' + Math.min(h, this.INVITE_HOURS) + ' h';
  },
  async _copy(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* cae al método antiguo */ }
    try {
      const t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', '');
      t.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(t); t.select();
      const ok = document.execCommand('copy'); t.remove();
      return !!ok;
    } catch (e) { return false; }
  },

  // ── ¿Soy el dueño de la mascota actual? ──
  isOwner(pet) {
    const p = pet || Profile.data;
    return !!(p && currentUser && p.ownerId === currentUser.uid);
  },

  // ── Códigos ──
  genCode() {
    const c = (typeof window !== 'undefined') && (window.crypto || window.msCrypto);
    if (!c || !c.getRandomValues) throw new Error('sin-crypto');
    const A = this.ALPHABET, n = A.length, max = 256 - (256 % n);   // descarta el sesgo del módulo
    let out = '';
    while (out.length < this.CODE_LEN) {
      const buf = new Uint8Array(16);
      c.getRandomValues(buf);
      for (let i = 0; i < buf.length && out.length < this.CODE_LEN; i++) {
        if (buf[i] < max) out += A[buf[i] % n];
      }
    }
    return out;
  },
  // Acepta "k7m2q-9xpa4", "K7M2Q9XPA4" o un enlace con ?join=…
  normalizeCode(raw) {
    let s = String(raw == null ? '' : raw);
    const m = s.match(/[?&]join=([A-Za-z0-9-]+)/);
    if (m) s = m[1];
    return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  },
  validCode(c) {
    if (typeof c !== 'string' || c.length !== this.CODE_LEN) return false;
    for (const ch of c) if (this.ALPHABET.indexOf(ch) < 0) return false;
    return true;
  },
  fmtCode(c) { return c.length > 5 ? c.slice(0, 5) + '-' + c.slice(5) : c; },
  linkFor(code) {
    const u = new URL('./', location.href);
    u.search = ''; u.hash = '';
    u.searchParams.set('join', code);
    return u.href;
  },

  // ── Enlace de invitación (?join=CÓDIGO) ──
  // Se guarda el código y se quita de la barra de direcciones; la app lo ofrece
  // cuando la persona ya inició sesión y aceptó los términos.
  captureLink() {
    try {
      const u = new URL(location.href);
      if (!u.searchParams.has('join')) return;
      const code = this.normalizeCode(u.searchParams.get('join'));
      u.searchParams.delete('join');
      const q = u.searchParams.toString();
      history.replaceState(null, '', u.pathname + (q ? '?' + q : '') + u.hash);
      if (this.validCode(code)) localStorage.setItem(this.PENDING_KEY, JSON.stringify({ code, ts: Date.now() }));
    } catch (e) { /* sin acceso a la URL o al almacenamiento: se ignora */ }
  },
  _pending() {
    try {
      const o = JSON.parse(localStorage.getItem(this.PENDING_KEY) || 'null');
      if (o && this.validCode(o.code) && Date.now() - o.ts < this.PENDING_TTL) return o.code;
      localStorage.removeItem(this.PENDING_KEY);
    } catch (e) { this._clearPending(); }   // ilegible: se descarta
    return null;
  },
  _clearPending() { try { localStorage.removeItem(this.PENDING_KEY); } catch (e) {} },
  checkPendingJoin() {
    const code = this._pending();
    if (!code || !currentUser) return;
    if (this._demo()) { this._clearPending(); return; }
    if (!this._termsOk()) return;            // se reintenta al aceptar los términos
    this._clearPending();
    setTimeout(() => this.openJoin(code), 350);
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // DATOS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  _users() { return db.collection('users').doc(currentUser.uid); },

  async joinedIds() {
    try {
      const d = await this._users().get();
      const a = d.exists ? (d.data() || {}).joinedPets : null;
      return Array.isArray(a) ? a.filter(x => typeof x === 'string' && this._safeId(x)) : [];
    } catch (e) { return []; }
  },
  async _remember(id) {
    await this._users().set({ joinedPets: firebase.firestore.FieldValue.arrayUnion(id) }, { merge: true });
  },
  async _forget(id) {
    try { await this._users().set({ joinedPets: firebase.firestore.FieldValue.arrayRemove(id) }, { merge: true }); } catch (e) {}
  },
  // Mascotas de otras personas a las que me uní. Si ya no tengo acceso (me quitaron
  // o la eliminaron) se olvidan; los errores de conexión no borran nada.
  async loadJoinedPets() {
    const ids = await this.joinedIds();
    const out = [];
    for (const id of ids) {
      try {
        const doc = await db.collection('pets').doc(id).get();
        if (doc.exists) out.push({ id: doc.id, ...doc.data(), _shared: true });
        else await this._forget(id);
      } catch (e) {
        if (e && e.code === 'permission-denied') await this._forget(id);
      }
    }
    return out;
  },
  async firstJoined() {
    const l = await this.loadJoinedPets();
    return l.length ? l[0] : null;
  },
  async loadMembers(petId) {
    const snap = await db.collection('pets').doc(petId).collection('members').get();
    return snap.docs.map(d => {
      const x = d.data() || {};
      return { uid: d.id, name: this._name(x.name) || 'Familiar', ms: x.joinedAt && x.joinedAt.toMillis ? x.joinedAt.toMillis() : 0 };
    }).sort((a, b) => a.ms - b.ms);
  },
  // Invitaciones vigentes de esta mascota. Las usadas o vencidas se limpian solas.
  async loadInvites(petId) {
    const snap = await db.collection('invites').where('ownerId', '==', currentUser.uid).get();
    const now = Date.now(), active = [];
    snap.docs.forEach(d => {
      const x = d.data() || {};
      const ms = x.expiresAt && x.expiresAt.toMillis ? x.expiresAt.toMillis() : 0;
      const live = !x.usedBy && ms > now;
      if (live) {
        if (x.petId === petId && this.validCode(d.id)) active.push({ code: d.id, ms });
      } else if (d.ref && d.ref.delete) {
        d.ref.delete().catch(() => {});
      }
    });
    return active.sort((a, b) => a.ms - b.ms);
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TARJETA DEL PERFIL
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  cardHTML(pet) {
    if (this._demo()) return '';
    const name = this._esc(this._petName(pet));
    const owner = this.isOwner(pet);
    return `
      <div class="card exp-card" onclick="Family.open()" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();Family.open();}">
        <div class="exp-card-row">
          <span class="exp-card-icon">${Icon.badge('users', 'primary', 22)}</span>
          <div class="exp-card-info">
            <div class="exp-card-title">Familia</div>
            <div class="exp-card-sub">${owner ? 'Invita a quien cuida a ' + name + ' con un código' : 'Compartida contigo · ve quién cuida a ' + name}</div>
          </div>
          <span class="setting-arrow">›</span>
        </div>
      </div>`;
  },
  // Para quien aún no tiene mascota o quiere unirse a otra
  joinCardHTML() {
    if (this._demo()) return '';
    return `
      <div class="card exp-card fam-join-card" onclick="Family.openJoin()" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();Family.openJoin();}">
        <div class="exp-card-row">
          <span class="exp-card-icon">${Icon.badge('users', 'primary', 22)}</span>
          <div class="exp-card-info">
            <div class="exp-card-title">¿Te invitaron a cuidar una mascota?</div>
            <div class="exp-card-sub">Únete con el código que te enviaron</div>
          </div>
          <span class="setting-arrow">›</span>
        </div>
      </div>`;
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PANTALLA FAMILIA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async open() {
    if (!PET_ID || !Profile.data) { showToast('Primero crea o elige una mascota', 'info'); return; }
    if (this._demo()) { showToast('La cuenta demo es compartida: el acceso familiar no está disponible.', 'info'); return; }
    openModal('Familia de ' + this._petName(), '<div id="famBody">' + skeletonList(2) + '</div>');
    await this._reload();
  },

  async _reload() {
    if (!document.getElementById('famBody')) return;
    const petId = PET_ID, owner = this.isOwner();
    try {
      const [members, invites] = await Promise.all([
        this.loadMembers(petId),
        owner ? this.loadInvites(petId) : Promise.resolve([]),
      ]);
      const body = document.getElementById('famBody');
      if (!body || petId !== PET_ID) return;
      this._st = { petId, owner, members, invites };
      body.innerHTML = this._html();
    } catch (e) {
      console.error('Familia: Error:', e);
      const body = document.getElementById('famBody');
      if (body) body.innerHTML = `<div class="fam-error"><p>No se pudo cargar la familia. Revisa tu conexión.</p>
        <button class="btn-outline btn-full" onclick="Family._reload()">${Icon.get('refresh', 16)} Reintentar</button></div>`;
    }
  },

  _row(name, sub, { you = false, action = '' } = {}) {
    const ch = Array.from(String(name).trim())[0] || '?';
    return `<div class="fam-row">
      <div class="fam-av" aria-hidden="true">${this._esc(ch.toUpperCase())}</div>
      <div class="fam-info">
        <div class="fam-name">${this._esc(name)}${you ? ' <span class="fam-you">Tú</span>' : ''}</div>
        <div class="fam-sub">${this._esc(sub)}</div>
      </div>${action}
    </div>`;
  },

  _html() {
    const st = this._st, pet = Profile.data || {};
    const pname = this._esc(this._petName(pet));
    const me = currentUser ? currentUser.uid : '';
    let h = '';

    if (st.owner) {
      h += `<p class="fam-intro">Quien invites podrá <strong>ver y editar</strong> los datos de ${pname} (salud, fotos, gastos, diario…). No podrá eliminarla ni invitar a otras personas.</p>`;
      h += '<div class="fam-sec">Quién cuida a ' + pname + '</div><div class="fam-list">';
      h += this._row(this._ownerName(), 'Dueño', { you: true });
      st.members.forEach(m => {
        const id = this._safeId(m.uid);
        h += this._row(m.name, m.ms ? 'Desde ' + this._when(m.ms) : 'Familiar', {
          action: id ? `<button class="fam-btn fam-btn-danger" onclick="Family.removeMember('${id}')" aria-label="Quitar a ${this._esc(m.name)}">Quitar</button>` : '',
        });
      });
      h += '</div>';

      h += '<div class="fam-sec">Invitaciones</div>';
      if (st.invites.length) {
        st.invites.forEach(i => {
          h += `<div class="fam-invite">
            <div class="fam-code" aria-label="Código de invitación">${this._esc(this.fmtCode(i.code))}</div>
            <div class="fam-sub">${this._esc(this._left(i.ms))} · un solo uso</div>
            <div class="fam-actions">
              <button class="btn-primary fam-act" onclick="Family.shareInvite('${i.code}')">${Icon.get('share', 16)} Compartir</button>
              <button class="btn-outline fam-act" onclick="Family.copyCode('${i.code}')">${Icon.get('copy', 16)} Copiar código</button>
              <button class="fam-btn fam-btn-danger" onclick="Family.cancelInvite('${i.code}')">Cancelar</button>
            </div>
          </div>`;
        });
      } else {
        h += '<p class="fam-hint">No hay invitaciones activas. Crea una y envíala por WhatsApp.</p>';
      }
      if (st.members.length + st.invites.length >= this.MAX_MEMBERS) {
        h += `<p class="fam-hint">Llegaste al máximo de ${this.MAX_MEMBERS} familiares (cuentan las invitaciones pendientes).</p>`;
      } else {
        h += `<button class="btn-primary btn-full" onclick="Family.createInvite()" style="margin-top:12px;">${Icon.get('plus', 17)} Invitar a alguien</button>`;
      }
      h += `<p class="fam-note">${Icon.get('info', 14)} Las invitaciones vencen en ${this.INVITE_HOURS} horas. Verás el nombre que cada persona escriba al unirse. Puedes quitar a un familiar cuando quieras.</p>`;
    } else {
      h += `<p class="fam-intro">Cuidas a ${pname} junto a su familia. Puedes <strong>ver y editar</strong> sus datos; solo el dueño puede eliminarla o invitar a más personas.</p>`;
      h += '<div class="fam-sec">Quién cuida a ' + pname + '</div><div class="fam-list">';
      h += this._row(this._name(pet.ownerName) || 'Dueño', 'Dueño');
      st.members.forEach(m => {
        const mine = m.uid === me;
        h += this._row(m.name, m.ms ? 'Desde ' + this._when(m.ms) : 'Familiar', { you: mine });
      });
      h += '</div>';
      h += `<button class="btn-outline btn-full fam-leave" onclick="Family.leave()">${Icon.get('logout', 17)} Salir de esta mascota</button>`;
    }
    return h;
  },

  // ── Invitar ──
  async _syncOwnerName() {
    const n = this._ownerName();
    if (Profile.data && Profile.data.ownerName !== n) {
      try { await petRef().update({ ownerName: n }); Profile.data.ownerName = n; } catch (e) { /* no es crítico */ }
    }
  },

  async createInvite() {
    if (this._busy || !this.isOwner() || this._demo() || !this._st) return;
    if (this._st.members.length + this._st.invites.length >= this.MAX_MEMBERS) {
      showToast('Llegaste al máximo de ' + this.MAX_MEMBERS + ' familiares', 'info');
      return;
    }
    this._busy = true; showLoading(true);
    try {
      await this._syncOwnerName();
      const petName = this._petName().slice(0, 60);
      let code = null, last = null;
      for (let i = 0; i < 3 && !code; i++) {
        const c = this.genCode();
        try {
          await db.collection('invites').doc(c).set({
            petId: PET_ID,
            ownerId: currentUser.uid,
            petName,
            ownerName: this._ownerName(),
            usedBy: null,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            expiresAt: firebase.firestore.Timestamp.fromMillis(Date.now() + this.INVITE_HOURS * 3600000),
          });
          code = c;
        } catch (e) {
          last = e;
          if (!(e && e.code === 'permission-denied')) break;   // un código repetido también se ve así: se reintenta
        }
      }
      if (!code) throw last || new Error('sin-codigo');
      await this._reload();
      showToast('Invitación creada', 'success');
    } catch (e) {
      console.error('Familia: Error:', e);
      showToast(e && e.message === 'sin-crypto' ? 'Tu navegador no permite crear invitaciones seguras.' : this._errMsg(e, 'No se pudo crear la invitación'), 'error');
    } finally { this._busy = false; showLoading(false); }
  },

  async shareInvite(code) {
    if (!this.validCode(code)) return;
    const url = this.linkFor(code);
    const text = this._ownerName() + ' te invita a cuidar a ' + this._petName() + ' en PupCare. Toca el enlace para unirte (vence en ' +
      this.INVITE_HOURS + ' h). Código: ' + this.fmtCode(code);
    if (navigator.share) {
      try { await navigator.share({ title: 'Invitación a PupCare', text, url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const ok = await this._copy(text + '\n' + url);
    showToast(ok ? 'Invitación copiada' : 'No se pudo copiar', ok ? 'success' : 'error');
  },

  async copyCode(code) {
    if (!this.validCode(code)) return;
    const ok = await this._copy(this.fmtCode(code));
    showToast(ok ? 'Código copiado' : 'No se pudo copiar', ok ? 'success' : 'error');
  },

  cancelInvite(code) {
    if (!this.validCode(code)) return;
    showConfirm('¿Cancelar la invitación?', 'El código dejará de funcionar. Puedes crear otra cuando quieras.', async () => {
      showLoading(true);
      try {
        await db.collection('invites').doc(code).delete();
        await this._reload();
        showToast('Invitación cancelada', 'info');
      } catch (e) {
        console.error('Familia: Error:', e);
        showToast(this._errMsg(e, 'No se pudo cancelar'), 'error');
      } finally { showLoading(false); }
    });
  },

  removeMember(uid) {
    const id = this._safeId(uid);
    const m = this._st && this._st.members.find(x => x.uid === id);
    if (!id || !m || !this.isOwner()) return;
    showConfirm('¿Quitar a ' + m.name + '?', 'Dejará de ver los datos de ' + this._petName() + '. Podrás invitarle de nuevo cuando quieras.', async () => {
      showLoading(true);
      try {
        await db.collection('pets').doc(PET_ID).collection('members').doc(id).delete();
        await this._reload();
        showToast(m.name + ' ya no tiene acceso', 'info');
      } catch (e) {
        console.error('Familia: Error:', e);
        showToast(this._errMsg(e, 'No se pudo quitar'), 'error');
      } finally { showLoading(false); }
    });
  },

  // ── Salir (familiar) ──
  leave() {
    if (this.isOwner() || !PET_ID) return;
    const petId = PET_ID, name = this._petName();
    showConfirm('¿Salir de ' + name + '?', 'Dejarás de ver sus datos. El dueño puede invitarte de nuevo.', async () => {
      showLoading(true);
      try {
        await db.collection('pets').doc(petId).collection('members').doc(currentUser.uid).delete();
        await this._forget(petId);
        if (typeof Assistant !== 'undefined') Assistant.clearPet(petId);
        closeModal();
        await this._resumeWithAnother('Saliste de la familia de ' + name);
      } catch (e) {
        console.error('Familia: Error:', e);
        showToast(this._errMsg(e, 'No se pudo salir'), 'error');
      } finally { showLoading(false); }
    });
  },

  // Tras perder una mascota: propias primero, luego compartidas
  async _resumeWithAnother(msg) {
    PET_ID = null; Profile.data = null;
    localStorage.removeItem('pupcare_pet_id');
    if (typeof clearQueryCache === 'function') clearQueryCache();
    if (typeof invalidateSearchCache === 'function') invalidateSearchCache();
    let next = null;
    try {
      const own = await db.collection('pets').where('ownerId', '==', currentUser.uid).limit(1).get();
      if (!own.empty) next = { id: own.docs[0].id, ...own.docs[0].data() };
    } catch (e) { /* se prueba con las compartidas */ }
    if (!next) next = await this.firstJoined();
    if (next) {
      delete next._shared;
      PET_ID = next.id; Profile.data = next;
      localStorage.setItem('pupcare_pet_id', next.id);
      updateHeaderPhoto(next.photoUrl);
      updatePetTitle(next.name);
      Profile.updateHeader();
    } else {
      updatePetTitle('PupCare');
      updateHeaderPhoto('assets/icons/paw.svg');
    }
    showToast(msg, 'info');
    await navigate('inicio');
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // UNIRSE CON UN CÓDIGO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  openJoin(prefill) {
    if (!currentUser) return;
    if (this._demo()) { showToast('La cuenta demo es compartida: el acceso familiar no está disponible.', 'info'); return; }
    this._inv = null;
    openModal('Unirme con un código', `
      <p class="fam-intro">Escribe el código que te envió la persona que cuida a la mascota. Si te llegó un enlace, solo tócalo.</p>
      <div class="field">
        <label>Código de invitación</label>
        <input type="text" id="famCode" class="fam-code-input" placeholder="XXXXX-XXXXX" autocomplete="off" autocapitalize="characters"
          autocorrect="off" spellcheck="false" inputmode="text"
          oninput="Family.onCodeInput(this)" onkeydown="if(event.key==='Enter'){event.preventDefault();Family.lookup();}">
      </div>
      <button class="btn-primary btn-full" onclick="Family.lookup()" style="margin-bottom:10px;">${Icon.get('check', 17)} Continuar</button>
      <button class="btn-outline btn-full" onclick="closeModal()" style="margin-bottom:16px;">Cancelar</button>
    `);
    if (prefill && this.validCode(prefill)) {
      const el = document.getElementById('famCode');
      if (el) { el.value = this.fmtCode(prefill); this.lookup(); }
    }
  },

  // Desde el selector de mascotas: se cierra el panel y se abre el modal
  openJoinFromSelector() {
    if (typeof closePetSelector === 'function') closePetSelector();
    const p = document.getElementById('petSelectorPanel');
    if (p) p.style.display = 'none';
    this.openJoin();
  },

  onCodeInput(el) {
    const c = this.normalizeCode(el.value).slice(0, this.CODE_LEN);
    el.value = this.fmtCode(c);
  },

  async lookup() {
    if (this._busy) return;
    const el = document.getElementById('famCode');
    if (!el) return;
    const code = this.normalizeCode(el.value);
    if (!this.validCode(code)) { markInvalid('famCode', 'El código tiene 10 letras y números. Revísalo.'); return; }
    this._busy = true; showLoading(true);
    try {
      const snap = await db.collection('invites').doc(code).get();
      if (!snap.exists) { markInvalid('famCode', 'No encontramos esa invitación. Revisa el código.'); return; }
      const x = snap.data() || {};
      const ms = x.expiresAt && x.expiresAt.toMillis ? x.expiresAt.toMillis() : 0;
      if (x.usedBy) { markInvalid('famCode', 'Esa invitación ya fue usada. Pide una nueva.'); return; }
      if (ms <= Date.now()) { markInvalid('famCode', 'Esa invitación venció. Pide una nueva.'); return; }
      if (x.ownerId === currentUser.uid) { markInvalid('famCode', 'Esa invitación es de tu propia mascota.'); return; }
      if (typeof x.petId !== 'string' || !this._safeId(x.petId)) { markInvalid('famCode', 'La invitación no es válida.'); return; }
      if ((await this.joinedIds()).indexOf(x.petId) >= 0) { markInvalid('famCode', 'Ya cuidas a esa mascota.'); return; }
      this._inv = {
        code, petId: x.petId,
        petName: this._plain(x.petName).slice(0, 60) || 'la mascota',
        ownerName: this._name(x.ownerName) || 'Alguien',
      };
      this._confirmHTML();
    } catch (e) {
      console.error('Familia: Error:', e);
      showToast(this._errMsg(e, 'No se pudo comprobar el código'), 'error');
    } finally { this._busy = false; showLoading(false); }
  },

  _confirmHTML() {
    const inv = this._inv;
    const pn = this._esc(inv.petName);
    const prefill = this._name(((currentUser && currentUser.displayName) || '').split(/\s+/)[0]);
    openModal('Invitación', `
      <div class="fam-join">
        <div class="fam-join-ic">${Icon.badge('users', 'primary', 28)}</div>
        <h3 class="fam-join-title">${this._esc(inv.ownerName)} te invita a cuidar a ${pn}</h3>
        <ul class="fam-join-list">
          <li><span class="fam-li-ic">${Icon.get('eye', 17)}</span><span>Podrás <strong>ver y editar</strong> los datos de ${pn}: salud, fotos, gastos, diario…</span></li>
          <li><span class="fam-li-ic">${Icon.get('lock', 17)}</span><span>No podrás eliminarla ni invitar a otras personas. Puedes salir cuando quieras.</span></li>
          <li><span class="fam-li-ic">${Icon.get('user', 17)}</span><span>${this._esc(inv.ownerName)} y los demás familiares verán el nombre que escribas aquí (no tu correo).</span></li>
        </ul>
        <div class="field">
          <label>Tu nombre</label>
          <input type="text" id="famName" maxlength="${this.NAME_MAX}" value="${this._esc(prefill)}" placeholder="Ej: María" autocomplete="given-name"
            onkeydown="if(event.key==='Enter'){event.preventDefault();Family.join();}">
        </div>
        <button class="btn-primary btn-full" onclick="Family.join()" style="margin-bottom:10px;">${Icon.get('check', 17)} Unirme a la familia de ${pn}</button>
        <button class="btn-outline btn-full" onclick="closeModal()" style="margin-bottom:16px;">Cancelar</button>
      </div>
    `);
  },

  async join() {
    const inv = this._inv;
    if (!inv || this._busy) return;
    const nameEl = document.getElementById('famName');
    const name = this._name(nameEl ? nameEl.value : '');
    if (!name) { markInvalid('famName', 'Escribe tu nombre (así te verá el dueño).'); return; }
    this._busy = true; showLoading(true);
    let remembered = false, ok = false;
    try {
      // Primero se anota en el documento propio; si algo falla después, se deshace.
      await this._remember(inv.petId); remembered = true;
      const batch = db.batch();
      batch.set(db.collection('pets').doc(inv.petId).collection('members').doc(currentUser.uid), {
        name, joinedAt: firebase.firestore.FieldValue.serverTimestamp(), code: inv.code,
      });
      batch.update(db.collection('invites').doc(inv.code), { usedBy: currentUser.uid });
      await batch.commit();
      ok = true;
    } catch (e) {
      console.error('Familia: Error:', e);
      if (remembered) await this._forget(inv.petId);
      showToast(e && e.code === 'permission-denied'
        ? 'Esa invitación ya no es válida. Pide una nueva.'
        : this._errMsg(e, 'No se pudo unir. Inténtalo de nuevo.'), 'error');
    } finally { this._busy = false; showLoading(false); }
    if (!ok) return;
    this._inv = null;
    closeModal();
    await switchPet(inv.petId);
    showToast('Te uniste a la familia de ' + inv.petName, 'success');
  },
};

Family.captureLink();
