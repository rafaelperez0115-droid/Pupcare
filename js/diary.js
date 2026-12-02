// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// diary.js v1 — Diario y recuerdos
//
// Un diario de la vida de la mascota: anécdotas, hitos ("Primer paseo"),
// estado de ánimo y una foto opcional. Se guarda en la subcolección `diary`
// de la mascota (las reglas de Firestore ya cubren cualquier subcolección).
// En el Inicio aparece un "Recuerdo" del día tomado del diario y del álbum.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const Diary = {
  MONTHS: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
  MON3: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],

  // Lo que se guarda en Firestore es el NOMBRE del hito; el ícono solo se usa para dibujar.
  MILESTONES: {
    'Llegó a casa': 'home',
    'Primera vacuna': 'syringe',
    'Primer baño': 'droplet',
    'Primer paseo': 'route',
    'Primera visita al veterinario': 'hospital',
    'Aprendió un truco': 'star',
    'Primer cumpleaños': 'cake',
    'Otro hito': 'trophy',
  },

  _items: [],        // entradas del diario (más nuevas primero)
  _filter: 'all',    // all | milestone | photo
  _open: null,       // id de la entrada desplegada
  _editId: null,     // entrada que se está editando
  _file: null,       // foto elegida en el formulario (aún sin subir)
  _keepPhoto: '',    // foto actual de la entrada que se edita
  _mood: '',

  // ── Utilidades ──
  _ok(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    return localISO(d) === s;
  },
  // Textos guardados por otras pantallas ya vienen escapados (&amp;): se decodifican
  // para poder escaparlos una sola vez al dibujarlos.
  _plain(s) { const t = document.createElement('textarea'); t.innerHTML = s == null ? '' : String(s); return t.value; },
  // sanitize() no escapa comillas: dentro de un atributo (value="…", src="…") hay que escaparlas también
  _a(s) { return sanitize(s == null ? '' : String(s)).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); },
  _safeUrl(u) { return typeof u === 'string' && /^(https:\/\/|data:image\/)[^\s"'<>\\]+$/.test(u) ? u : ''; },
  _safeId(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id); },   // los ids van dentro de onclick="…"

  _days(iso, base) { return Math.round((new Date(base + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000); },

  // "Hace 3 meses", "Hace 1 año y 2 meses"
  ago(days) {
    if (days < 1) return 'Hoy';
    if (days === 1) return 'Ayer';
    if (days < 14) return 'Hace ' + days + ' días';
    if (days < 60) { const w = Math.round(days / 7); return 'Hace ' + w + ' semanas'; }
    if (days < 365) { const mo = Math.floor(days / 30.44); return 'Hace ' + mo + (mo === 1 ? ' mes' : ' meses'); }
    const y = Math.floor(days / 365), m = Math.floor((days - y * 365) / 30.44);
    return 'Hace ' + y + (y === 1 ? ' año' : ' años') + (m ? ' y ' + m + (m === 1 ? ' mes' : ' meses') : '');
  },

  // ━━━━━━━━━━━━━━━ Datos ━━━━━━━━━━━━━━━

  async load() {
    const snap = await cachedGet('diary');
    this._items = snap.docs.filter((d) => this._safeId(d.id)).map((d) => {
      const x = d.data();
      return {
        id: d.id,
        date: this._ok(x.date) ? x.date : '',
        title: String(x.title || ''), text: String(x.text || ''),
        mood: String(x.mood || ''), milestone: String(x.milestone || ''),
        photoUrl: this._safeUrl(x.photoUrl),
        ms: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0,
      };
    }).filter((e) => e.date)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.ms - a.ms));
  },

  // ━━━━━━━━━━━━━━━ Lista ━━━━━━━━━━━━━━━

  async open(focusId) {
    if (!PET_ID || !Profile.data) { showToast('Primero registra a tu mascota', 'info'); return; }
    this._open = focusId || null;
    this._filter = 'all';
    openModal('Diario de ' + (Profile.data.name || 'tu mascota'), '<div style="text-align:center;padding:24px;color:var(--text2);">Cargando...</div>');
    try {
      await this.load();
      this.render();
      if (focusId) this._reveal(focusId);
    } catch (e) {
      console.error('Diario:', e);
      document.getElementById('modalBody').innerHTML = Empty.html({ icon: 'alert', title: 'No se pudo abrir el diario', text: 'Revisa tu conexión e inténtalo de nuevo.' });
    }
  },

  _reveal(id) {
    const el = document.getElementById('dy_' + id);
    if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* sin desplazamiento suave */ } }
  },

  _visible() {
    if (this._filter === 'milestone') return this._items.filter((e) => e.milestone);
    if (this._filter === 'photo') return this._items.filter((e) => e.photoUrl);
    return this._items;
  },

  render() {
    const body = document.getElementById('modalBody');
    if (!body) return;
    const all = this._items;
    if (!all.length) {
      body.innerHTML = Empty.html({
        icon: 'note', title: 'Aún no hay recuerdos escritos',
        text: 'Guarda los primeros momentos de ' + sanitize(Profile.data.name || 'tu mascota') + ': hitos, anécdotas y fotos. Con el tiempo aparecerán como recuerdos en el Inicio.',
        cta: 'Escribir la primera entrada', action: 'Diary.openForm()',
      });
      return;
    }
    const nMil = all.filter((e) => e.milestone).length, nPho = all.filter((e) => e.photoUrl).length;
    const tab = (k, label, n) => `<button type="button" class="dy-filter${this._filter === k ? ' active' : ''}" onclick="Diary.setFilter('${k}')" aria-pressed="${this._filter === k}">${label} <b>${n}</b></button>`;

    const list = this._visible();
    let html = '', lastMonth = '';
    list.forEach((e) => {
      const mk = e.date.slice(0, 7);
      if (mk !== lastMonth) {
        lastMonth = mk;
        html += `<div class="dy-month">${this.MONTHS[+mk.slice(5, 7) - 1]} ${mk.slice(0, 4)}</div>`;
      }
      html += this.cardHTML(e);
    });
    if (!list.length) html = `<p class="dy-none">No hay entradas en esta vista.</p>`;

    body.innerHTML = `
      <div class="dy-wrap">
        <div class="dy-top">
          <div class="dy-filters">${tab('all', 'Todo', all.length)}${tab('milestone', 'Hitos', nMil)}${tab('photo', 'Fotos', nPho)}</div>
          <button type="button" class="btn-add" onclick="Diary.openForm()">${Icon.get('plus', 14)} Entrada</button>
        </div>
        ${html}
      </div>`;
  },

  cardHTML(e) {
    const open = this._open === e.id;
    const d = e.date;
    const mi = e.mood && Health.MOOD_ICONS[e.mood];
    const badges = [
      e.milestone ? `<span class="dy-badge ui-tone-warning">${Icon.get(this.MILESTONES[e.milestone] || 'trophy', 13)} ${sanitize(e.milestone)}</span>` : '',
      mi ? `<span class="dy-badge ui-tone-${mi[1]}">${Icon.get(mi[0], 13)} ${sanitize(e.mood)}</span>` : '',
    ].join('');
    const thumb = e.photoUrl && !open ? `<img class="dy-thumb" src="${this._a(thumbUrl(e.photoUrl, 160))}" alt="" loading="lazy">` : '';
    return `
      <article class="dy-card${open ? ' is-open' : ''}${e.milestone ? ' is-milestone' : ''}" id="dy_${Safe.id(e.id)}">
        <button type="button" class="dy-main" onclick="Diary.toggle('${Safe.id(e.id)}')" aria-expanded="${open}">
          <span class="dy-date"><b>${+d.slice(8, 10)}</b><span>${this.MON3[+d.slice(5, 7) - 1]}</span></span>
          <span class="dy-info">
            ${badges ? `<span class="dy-badges">${badges}</span>` : ''}
            ${e.title ? `<span class="dy-title">${sanitize(e.title)}</span>` : ''}
            ${e.text ? `<span class="dy-text">${sanitize(e.text)}</span>` : ''}
          </span>
          ${thumb}
        </button>
        ${open ? `
          <div class="dy-detail">
            ${e.photoUrl ? `<img class="dy-photo" src="${this._a(optimizedUrl(e.photoUrl, 900))}" alt="Foto de la entrada" loading="lazy">` : ''}
            <div class="dy-actions">
              <button type="button" class="btn-outline petcard-btn" onclick="Diary.openForm('${Safe.id(e.id)}')">${Icon.get('edit', 16)} Editar</button>
              <button type="button" class="btn-outline petcard-btn dy-del" onclick="Diary.remove('${Safe.id(e.id)}')">${Icon.get('trash', 16)} Eliminar</button>
            </div>
          </div>` : ''}
      </article>`;
  },

  setFilter(k) { this._filter = k; this.render(); },

  toggle(id) {
    this._open = this._open === id ? null : id;
    this.render();
    if (this._open) this._reveal(id);
  },

  // ━━━━━━━━━━━━━━━ Formulario ━━━━━━━━━━━━━━━

  openForm(id) {
    const e = id ? this._items.find((x) => x.id === id) : null;
    this._editId = e ? e.id : null;
    this._file = null;
    this._keepPhoto = e ? e.photoUrl : '';
    this._mood = e ? e.mood : '';
    const v = (s) => sanitize(s || '');
    const moods = Object.keys(Health.MOOD_ICONS).map((m) =>
      `<button type="button" class="mood-btn${this._mood === m ? ' selected' : ''}" data-mood="${m}" onclick="Diary.pickMood(this)">${Icon.get(Health.MOOD_ICONS[m][0], 18)} ${m}</button>`).join('');
    const miles = ['<option value="">Ninguno</option>'].concat(Object.keys(this.MILESTONES).map((m) =>
      `<option value="${m}"${e && e.milestone === m ? ' selected' : ''}>${m}</option>`)).join('');

    openModal(e ? 'Editar entrada' : 'Nueva entrada', `
      <div class="field"><label>Fecha</label><input type="date" id="dDate" value="${Safe.attr(e ? e.date : today())}" max="${today()}"></div>
      <div class="field"><label>Título (opcional)</label><input type="text" id="dTitle" maxlength="80" placeholder="Ej: Su primer día en la playa" value="${this._a(e && e.title)}"></div>
      <div class="field"><label>Hito (opcional)</label><select id="dMile">${miles}</select></div>
      <div class="field"><label>¿Cómo estuvo?</label><div class="mood-grid" id="dMoods">${moods}</div></div>
      <div class="field"><label>Cuéntalo</label><textarea id="dText" maxlength="1500" rows="5" placeholder="Lo que pasó, lo que hizo, lo que quieres recordar...">${v(e && e.text)}</textarea></div>
      <div class="field">
        <label>Foto (opcional)</label>
        <input type="file" id="dFile" accept="image/*" style="display:none" onchange="Diary.pickPhoto(event)">
        <div id="dPhotoBox">${this.photoBoxHTML()}</div>
      </div>
      <button class="btn-primary btn-full" onclick="Diary.save()" style="margin-bottom:16px;">${Icon.get('check', 17)} ${e ? 'Actualizar' : 'Guardar'}</button>`);
  },

  photoBoxHTML() {
    const src = this._file ? this._file.preview : this._keepPhoto;
    if (src) {
      return `<div class="dy-pick"><img src="${this._a(this._file ? src : thumbUrl(src, 300))}" alt="Foto elegida">
        <div class="dy-pick-actions">
          <button type="button" class="btn-outline petcard-btn" onclick="document.getElementById('dFile').click()">${Icon.get('camera', 16)} Cambiar</button>
          <button type="button" class="btn-outline petcard-btn" onclick="Diary.removePhoto()">${Icon.get('trash', 16)} Quitar</button>
        </div></div>`;
    }
    return `<button type="button" class="btn-outline btn-full dy-add-photo" onclick="document.getElementById('dFile').click()">${Icon.get('camera', 17)} Añadir foto</button>`;
  },

  pickMood(btn) {
    const m = btn.dataset.mood;
    const same = this._mood === m;
    document.querySelectorAll('#dMoods .mood-btn').forEach((b) => b.classList.remove('selected'));
    this._mood = same ? '' : m;   // tocar de nuevo lo quita
    if (!same) btn.classList.add('selected');
  },

  pickPhoto(ev) {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { showToast('Selecciona una imagen válida', 'error'); ev.target.value = ''; return; }
    if (this._file && this._file.preview) URL.revokeObjectURL(this._file.preview);
    this._file = { file: f, preview: URL.createObjectURL(f) };
    document.getElementById('dPhotoBox').innerHTML = this.photoBoxHTML();
    ev.target.value = '';
  },

  removePhoto() {
    if (this._file && this._file.preview) URL.revokeObjectURL(this._file.preview);
    this._file = null; this._keepPhoto = '';
    document.getElementById('dPhotoBox').innerHTML = this.photoBoxHTML();
  },

  async save() {
    const date = document.getElementById('dDate').value;
    const title = document.getElementById('dTitle').value.trim();
    const text = document.getElementById('dText').value.trim();
    const milestone = document.getElementById('dMile').value;
    if (!this._ok(date)) { markInvalid('dDate', 'La fecha es requerida'); return; }
    if (!title && !text && !milestone && !this._file && !this._keepPhoto) { markInvalid('dText', 'Escribe algo o añade una foto'); return; }

    showLoading(true);
    try {
      let photoUrl = this._keepPhoto;
      if (this._file) photoUrl = await uploadToCloudinary(this._file.file);
      const data = { date, title, text, mood: this._mood, milestone, photoUrl: photoUrl || '' };
      if (this._editId) await subRef('diary').doc(this._editId).update(data);
      else { data.createdAt = firebase.firestore.FieldValue.serverTimestamp(); await subRef('diary').add(data); }
      invalidateCache('diary');
      Home._quickOrigin = true;   // al cerrar, el Inicio refresca su recuerdo
      const wasEdit = !!this._editId;
      this._editId = null; this._file = null;
      showToast(wasEdit ? 'Entrada actualizada' : 'Entrada guardada', 'success');
      await this.open();
    } catch (e) {
      console.error('Diario:', e);
      showToast('No se pudo guardar. Revisa tu conexión', 'error');
    } finally { showLoading(false); }
  },

  remove(id) {
    showConfirm('¿Eliminar esta entrada?', 'Se borrará del diario. Esta acción no se puede deshacer.', async () => {
      showLoading(true);
      try {
        await subRef('diary').doc(id).delete();
        invalidateCache('diary');
        Home._quickOrigin = true;
        this._open = null;
        await this.load();
        this.render();
        showToast('Entrada eliminada', 'info');
      } catch (e) { showToast('No se pudo eliminar', 'error'); }
      finally { showLoading(false); }
    });
  },

  // ━━━━━━━━━━━━━━━ Recuerdo del día (Inicio) ━━━━━━━━━━━━━━━

  // Elige UN recuerdo para hoy entre las entradas del diario y las fotos del álbum.
  // items: [{ src:'diary'|'photo', id, date, title, text, photoUrl, milestone }]
  // Reglas: debe ser de hace 2 semanas o más; si hay uno del mismo día y mes de un año
  // anterior, gana; si no, se prefiere lo que tiene foto o un texto con algo de contenido.
  // La elección es fija durante todo el día (depende de la fecha, no del azar).
  pickMemory(items, t) {
    const old = items.filter((m) => this._ok(m.date) && this._days(m.date, t) >= 14);
    if (!old.length) return null;
    const md = t.slice(5);
    const ann = old.filter((m) => m.date.slice(5) === md && m.date.slice(0, 4) < t.slice(0, 4));
    let pool = ann;
    if (!pool.length) {
      const good = old.filter((m) => m.photoUrl || (m.text || '').length >= 20 || m.milestone);
      pool = good.length ? good : old;
    }
    pool = pool.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.id).localeCompare(String(b.id))));
    let seed = 0;
    for (const ch of t) seed = (seed * 31 + ch.charCodeAt(0)) % 100003;
    const pick = pool[seed % pool.length];
    return Object.assign({ days: this._days(pick.date, t), anniversary: ann.indexOf(pick) >= 0 }, pick);
  },

  async memorySources() {
    const [d, p] = await Promise.all([cachedGet('diary'), cachedGet('photos').catch(() => ({ docs: [] }))]);
    const out = [];
    d.docs.forEach((x) => {
      const v = x.data();
      if (this._safeId(x.id) && this._ok(v.date)) out.push({ src: 'diary', id: x.id, date: v.date, title: String(v.title || ''), text: String(v.text || ''), photoUrl: this._safeUrl(v.photoUrl), milestone: String(v.milestone || '') });
    });
    p.docs.forEach((x) => {
      const v = x.data();
      const date = typeof v.date === 'string' && /^\d{4}-\d{2}$/.test(v.date) ? v.date + '-15' : v.date;   // el álbum guarda solo el mes
      if (this._ok(date) && this._safeUrl(v.url)) out.push({ src: 'photo', id: x.id, date, title: '', text: this._plain(v.caption), photoUrl: this._safeUrl(v.url), milestone: '' });
    });
    return out;
  },

  async loadMemory() {
    const host = document.getElementById('memoryCard');
    if (!host) return;
    const name = sanitize((Profile.data && Profile.data.name) || 'tu mascota');
    const cta = `
      <div class="card exp-card dy-cta" onclick="Diary.open()" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();Diary.open();}">
        <div class="exp-card-row">
          <span class="exp-card-icon">${Icon.badge('note', 'primary', 22)}</span>
          <div class="exp-card-info">
            <div class="exp-card-title">Diario de ${name}</div>
            <div class="exp-card-sub">Guarda hitos, anécdotas y fotos</div>
          </div>
          <span class="setting-arrow">›</span>
        </div>
      </div>`;
    try {
      const m = this.pickMemory(await this.memorySources(), today());
      if (!m) { host.innerHTML = cta; return; }
      const click = m.src === 'photo' ? "navigate('album')" : `Diary.open('${Safe.id(m.id)}')`;
      const label = m.anniversary ? 'Un día como hoy · ' + this.ago(m.days) : 'Recuerdo · ' + this.ago(m.days);
      const head = m.title || m.milestone || (m.src === 'photo' ? 'Una foto del álbum' : 'Del diario');
      host.innerHTML = `
        <div class="dy-memory${m.photoUrl ? ' dy-memory--photo' : ''}" onclick="${click}" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${click};}">
          ${m.photoUrl
            ? `<img class="dy-mem-img" src="${this._a(optimizedUrl(m.photoUrl, 800))}" alt="" loading="lazy">`
            : `<span class="dy-mem-ic">${Icon.badge(m.milestone ? (this.MILESTONES[m.milestone] || 'trophy') : 'heart', 'primary', 24)}</span>`}
          <div class="dy-mem-info">
            <div class="dy-mem-label">${Icon.get('heart', 13)} ${label}</div>
            <div class="dy-mem-title">${sanitize(head)}</div>
            ${m.text ? `<div class="dy-mem-text">${sanitize(m.text)}</div>` : ''}
          </div>
        </div>`;
    } catch (e) {
      host.innerHTML = cta;
    }
  },
};
