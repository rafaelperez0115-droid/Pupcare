// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 💉 Health — Salud
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const Health = {
  // Estado de ánimo → [carita SVG, tono]. Lo que se guarda en Firestore es el NOMBRE ('Feliz', …).
  MOOD_ICONS: {
    'Feliz':['moodHappy','success'], 'Normal':['moodCalm','info'], 'Juguetón':['moodPlayful','primary'], 'Ansioso':['moodAnxious','warning'],
    'Cansado':['moodTired','info'], 'Enfermo':['moodSick','warning'], 'Agresivo':['moodAngry','danger'], 'Asustado':['moodScared','warning'],
  },
  tab: 'timeline',

  TABS: [['timeline', 'Línea de tiempo'], ['vaccines', 'Vacunas'], ['dewormings', 'Desparasitación'], ['vetVisits', 'Veterinario'], ['medications', 'Medicinas'], ['behaviorNotes', 'Notas']],
  _rows: [],   // filas del historial que se ve ahora (el detalle se abre por posición)

  async render() {
    removeFAB();
    document.getElementById('view-salud').innerHTML = `
      <div class="health2">
        ${wellnessSwitchHTML('salud')}
        <div class="sub-tabs h2-tabs" role="tablist" aria-label="Secciones de salud">
          ${this.TABS.map(([k, l]) => `<button class="sub-tab ${this.tab === k ? 'active' : ''}" role="tab" aria-selected="${this.tab === k}" data-tab="${k}" onclick="Health.switchTab('${k}')">${l}</button>`).join('')}
        </div>
        <div id="healthContent"></div>
      </div>`;
    const act = document.querySelector('.h2-tabs .sub-tab.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest', inline: 'center' });
    await this.loadTab(this.tab);
  },

  // Los botones viven ahora en el resumen de cada sección: sin "+" flotante
  setupFAB() { removeFAB(); },

  async switchTab(tab) {
    this.tab = tab;
    document.querySelectorAll('.h2-tabs .sub-tab').forEach(b => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    removeFAB();
    await this.loadTab(tab);
  },

  async loadTab(tab) {
    const c = document.getElementById('healthContent');
    if (!c) return;
    if (tab !== 'timeline' && this.tab === 'timeline' && document.querySelector('.h2-tabs')) tab = 'timeline';
    if (tab === 'timeline') return this.loadTimeline();
    c.innerHTML = skeletonList(3);
    try {
      const snap = await subRef(tab).orderBy('createdAt','desc').get();
      const vacios = {
        vaccines:      { icon:'syringe',  title:'Aún no hay vacunas registradas', text:'Escanea la tarjeta de vacunación con IA o regístrala a mano.', cta:'Registrar primera vacuna', action:"Health.openForm('vaccines')", secondary:'Escanear con IA', secondaryAction:"ScanAI.start('vaccines')" },
        dewormings:    { icon:'bug',      title:'Sin desparasitaciones registradas', text:'Lleva el control de cada dosis y recibe el aviso de la siguiente.', cta:'Registrar primera desparasitación', action:"Health.openForm('dewormings')", secondary:'Escanear con IA', secondaryAction:"ScanAI.start('dewormings')" },
        vetVisits:     { icon:'hospital', title:'Tu historial veterinario está esperando su primer registro', text:'Guarda motivo, diagnóstico y tratamiento de cada consulta.', cta:'Registrar primera visita', action:"Health.openForm('vetVisits')" },
        medications:   { icon:'pill',     title:'Sin medicamentos registrados', text:'Aquí verás los tratamientos activos y los anteriores.', cta:'Añadir medicamento', action:"Health.openForm('medications')" },
        behaviorNotes: { icon:'note',     title:'Aún no hay notas', text:'Anota cambios de ánimo, comportamiento o síntomas para mostrárselos a tu veterinario.', cta:'Escribir primera nota', action:"Health.openForm('behaviorNotes')" },
      };
      if (this.tab !== tab && document.querySelector('.h2-tabs')) return;   // se cambió de pestaña mientras cargaba
      if (snap.empty) {
        this._rows = [];
        c.innerHTML = Empty.html(vacios[tab]);
        return;
      }
      const docs = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
      const rows = tab === 'vaccines' ? this._vaccineRows(docs) : this._docRows(tab, docs);
      this._rows = rows;
      c.innerHTML = this.summaryHTML(tab, docs, rows) +
        `<h3 class="h2-hist-title">Historial</h3>
         <ul class="h2-list">${rows.map((r, i) => this.rowHTML(r, i)).join('')}</ul>`;
    } catch(e) { c.innerHTML='<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>'; }
  },

  // ── Ayudantes de fechas y estados ──
  MESES: ['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'],
  _okDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); },
  _days(s) { const t = new Date(); t.setHours(0,0,0,0); return Math.round((new Date(s + 'T00:00:00') - t) / 86400000); },
  _cuando(days) {
    if (days < 0) return days === -1 ? 'Venció ayer' : `Venció hace ${-days} días`;
    if (days === 0) return 'Hoy';
    if (days === 1) return 'Mañana';
    return `En ${days} días`;
  },
  _nextBadge(nextDate) {
    if (!this._okDate(nextDate)) return null;
    const d = this._days(nextDate);
    const tone = d < 0 ? 'danger' : d <= 15 ? 'warning' : 'ok';
    return { text: d < 0 ? this._cuando(d) : 'Próxima: ' + formatDate(nextDate), tone };
  },
  _byDateDesc(a, b) { return String(b.date || '').localeCompare(String(a.date || '')); },

  // Vacunas: una aplicación (misma fecha) puede cubrir varias enfermedades
  _vaccineRows(docs) {
    const groups = {};
    docs.forEach(d => { const k = d.date || 'sin-fecha'; (groups[k] = groups[k] || []).push(d); });
    return Object.entries(groups).sort(([a], [b]) => b.localeCompare(a)).map(([date, items]) => {
      const multi = items.length > 1;
      const brand = (items.find(i => i.brand) || {}).brand || '';
      const nextDate = (items.find(i => i.nextDate) || {}).nextDate || '';
      const sub = [this._okDate(date) ? date.slice(0, 4) : 'Sin fecha', brand ? sanitize(brand) : '', multi ? `${items.length} enfermedades` : ''].filter(Boolean).join(' · ');
      return { tab: 'vaccines', items, date: this._okDate(date) ? date : '', nextDate,
        title: multi ? 'Vacuna polivalente' : sanitize(items[0].name || 'Vacuna'),
        sub, chips: multi ? items.map(i => sanitize(i.name || '')) : [], badge: this._nextBadge(nextDate) };
    });
  },

  _docRows(tab, docs) {
    const y = (s) => this._okDate(s) ? s.slice(0, 4) : '';
    const join = (...p) => p.filter(Boolean).join(' · ');
    return docs.map(d => {
      if (tab === 'dewormings') return { tab, items: [d], date: d.date, nextDate: d.nextDate,
        title: sanitize(d.product || 'Desparasitación'), sub: join(y(d.date), sanitize(d.type || '')), badge: this._nextBadge(d.nextDate) };
      if (tab === 'vetVisits') return { tab, items: [d], date: d.date,
        title: sanitize(d.reason || 'Visita'), sub: join(y(d.date), d.vet ? 'Dr. ' + sanitize(d.vet) : ''), extra: d.diagnosis ? sanitize(d.diagnosis) : '' };
      if (tab === 'medications') {
        const ended = this._okDate(d.endDate) && this._days(d.endDate) < 0;
        const active = d.active !== false && !ended;
        return { tab, items: [d], date: d.startDate || d.date, active,
          title: sanitize(d.name || 'Medicamento'), sub: join(sanitize(d.dose || ''), sanitize(d.frequency || '')),
          badge: active ? { text: 'Activo', tone: 'ok' } : { text: 'Finalizado', tone: 'muted' } };
      }
      const mi = Health.MOOD_ICONS[d.mood];
      return { tab, items: [d], date: d.date, icon: mi ? mi[0] : 'note',
        title: sanitize(d.mood || 'Nota'), sub: y(d.date), extra: d.text ? sanitize(d.text) : '', thumb: d.photoUrl || '' };
    }).sort((a, b) => this._byDateDesc(a, b));
  },

  // ── Resumen de la sección: estado con ícono + texto (no solo color) ──
  summaryHTML(tab, docs, rows) {
    const nombres = { vaccines: 'vacuna', dewormings: 'desparasitación' };
    let tone = 'primary', icon = 'shield', title = '', sub = '', hint = '';
    const fechas = docs.map(d => d.date).filter(s => this._okDate(s)).sort();
    const ultima = fechas.length ? fechas[fechas.length - 1] : '';
    if (tab === 'vaccines' || tab === 'dewormings') {
      const n = rows.length;
      const cuenta = `${n} aplicaci${n === 1 ? 'ón' : 'ones'}`;
      const futuras = docs.map(d => d.nextDate).filter(s => this._okDate(s) && this._days(s) >= 0).sort();
      const vencidas = docs.some(d => this._okDate(d.nextDate) && this._days(d.nextDate) < 0);
      if (futuras.length) {
        const dd = this._days(futuras[0]);
        if (dd <= 15) { tone = 'warning'; icon = 'bell'; title = dd === 0 ? 'Toca hoy' : dd === 1 ? 'Toca mañana' : `Próxima en ${dd} días`; }
        else          { tone = 'success'; icon = 'shield'; title = 'Al día'; }
        sub = `Próxima: ${formatDate(futuras[0])} · ${cuenta}`;
      } else if (vencidas) {
        tone = 'danger'; icon = 'alert'; title = 'Vencida'; sub = 'Consulta a tu veterinario y registra la nueva dosis';
      } else {
        tone = 'success'; icon = 'shield'; title = 'Al día';
        sub = `${cuenta}${ultima ? ' · última el ' + formatDate(ultima) : ''}`;
        const ult = rows.find(r => r.date === ultima) || rows[0];
        const idEdit = ult && ult.items[0] && ult.items[0].id;
        hint = `<div class="h2-hint">${Icon.get('info', 18)}<span>Sin fecha para la próxima ${nombres[tab]}</span>${idEdit ? `<button onclick="Health.edit('${tab}','${Safe.id(idEdit)}')">Añadir</button>` : ''}</div>`;
      }
    } else if (tab === 'vetVisits') {
      tone = 'info'; icon = 'hospital'; title = `${docs.length} visita${docs.length === 1 ? '' : 's'}`;
      sub = ultima ? 'Última: ' + formatDate(ultima) : 'Sin fechas registradas';
    } else if (tab === 'medications') {
      const act = rows.filter(r => r.active).length;
      tone = act ? 'primary' : 'success'; icon = 'pill';
      title = act ? `${act} en tratamiento` : 'Sin tratamiento activo';
      sub = `${docs.length} registrado${docs.length === 1 ? '' : 's'}`;
    } else {
      tone = 'primary'; icon = 'note'; title = `${docs.length} nota${docs.length === 1 ? '' : 's'}`;
      sub = ultima ? 'Última: ' + formatDate(ultima) : '';
    }
    const escanea = tab === 'vaccines' || tab === 'dewormings';
    return `
      <section class="h2-sum">
        <div class="h2-sum-top">
          <span class="h2-sum-ic is-${tone}">${Icon.get(icon, 24)}</span>
          <div class="h2-sum-info">
            <div class="h2-sum-title is-${tone}">${title}</div>
            ${sub ? `<div class="h2-sum-sub">${sub}</div>` : ''}
          </div>
        </div>
        ${hint}
        <div class="h2-sum-actions${escanea ? '' : ' is-single'}">
          <button class="btn-primary" onclick="Health.openForm('${tab}')">${Icon.get('plus', 18)} Registrar</button>
          ${escanea ? `<button class="h2-btn-soft" onclick="ScanAI.start('${tab}')">${Icon.get('camera', 18)} ${tab === 'vaccines' ? 'Escanear carnet' : 'Escanear'}</button>` : ''}
        </div>
      </section>`;
  },

  rowHTML(r, i) {
    const ok = this._okDate(r.date);
    const dt = ok ? new Date(r.date + 'T00:00:00') : null;
    return `
      <li><button class="h2-row stagger-item" onclick="Health.openDetail(${i})">
        <span class="h2-row-date">${dt ? `<b>${dt.getDate()}</b><span>${this.MESES[dt.getMonth()]}</span>` : '<b>—</b>'}</span>
        <span class="h2-row-main">
          <span class="h2-row-title">${r.title}</span>
          ${r.sub ? `<span class="h2-row-sub">${r.sub}</span>` : ''}
          ${r.extra ? `<span class="h2-row-extra">${r.extra}</span>` : ''}
          ${r.badge ? `<span class="h2-row-badge is-${r.badge.tone}">${r.badge.text}</span>` : ''}
          ${r.chips && r.chips.length ? `<span class="h2-chips">${r.chips.map(c => `<span class="h2-chip">${c}</span>`).join('')}</span>` : ''}
          ${this._attCount(r) ? `<span class="h5-clip">${Icon.get('paperclip', 13)} ${this._attCount(r)} adjunto${this._attCount(r) === 1 ? '' : 's'}</span>` : ''}
        </span>
        ${r.thumb ? `<img class="h2-row-thumb" src="${Safe.url(thumbUrl(r.thumb, 160))}" alt="" loading="lazy">` : ''}
        <span class="h2-row-go">${Icon.get('chevronRight', 18)}</span>
      </button></li>`;
  },

  // Fila de historial reutilizable (Cuidados, Comida): fecha grande + textos + flecha
  listRow({ date, title, sub, extra, badge, onclick }) {
    const ok = this._okDate(date);
    const dt = ok ? new Date(date + 'T00:00:00') : null;
    return `
      <li><button class="h2-row stagger-item" onclick="${onclick}">
        <span class="h2-row-date">${dt ? `<b>${dt.getDate()}</b><span>${this.MESES[dt.getMonth()]}</span>` : '<b>—</b>'}</span>
        <span class="h2-row-main">
          <span class="h2-row-title">${title}</span>
          ${sub ? `<span class="h2-row-sub">${sub}</span>` : ''}
          ${extra ? `<span class="h2-row-extra">${extra}</span>` : ''}
          ${badge ? `<span class="h2-row-badge is-${badge.tone}">${badge.text}</span>` : ''}
        </span>
        <span class="h2-row-go">${Icon.get('chevronRight', 18)}</span>
      </button></li>`;
  },
  field(label, value, cls) {
    return value ? `<div class="h2-field"><div class="h2-field-lab">${label}</div><div class="h2-field-val${cls ? ' ' + cls : ''}">${value}</div></div>` : '';
  },

  // ── Detalle al tocar un registro: aquí viven Editar y Eliminar ──
  openDetail(i) {
    const r = this._rows[i];
    if (!r) return;
    const tab = r.tab, d = r.items[0];
    const f = (label, value, cls) => value ? `<div class="h2-field"><div class="h2-field-lab">${label}</div><div class="h2-field-val${cls ? ' ' + cls : ''}">${value}</div></div>` : '';
    const fecha = (s) => this._okDate(s) ? formatDate(s) : '';
    const next = (s) => this._okDate(s) ? fecha(s) : 'Sin fecha';
    const nextCls = (s) => !this._okDate(s) ? 'is-warning' : this._days(s) < 0 ? 'is-danger' : '';
    let fields = '', extra = '', acciones = '';
    const del = (col, id, txt) => `<button class="h2-btn-danger" onclick="closeModal();Health.delete('${col}','${Safe.id(id)}')">${Icon.get('trash', 18)} ${txt}</button>`;
    const edit = (col, id) => `<button class="btn-primary btn-full" onclick="Health.edit('${col}','${Safe.id(id)}')">${Icon.get('edit', 18)} Editar</button>`;

    if (tab === 'vaccines') {
      const brand = (r.items.find(x => x.brand) || {}).brand || '';
      const notes = r.items.map(x => x.notes).filter(Boolean)[0] || '';
      const lot = (r.items.find(x => x.lot) || {}).lot || '';
      fields = f('Aplicada', fecha(r.date) || 'Sin fecha') + f('Próxima', next(r.nextDate), nextCls(r.nextDate)) + f('Marca', brand ? sanitize(brand) : '') + f('Lote', lot ? sanitize(lot) : '');
      if (notes) extra += `<p class="h2-note">${sanitize(notes)}</p>`;
      if (r.items.length > 1) {
        extra += `<div class="h2-sec-lab">Protege contra</div><ul class="h2-dis">${r.items.map(x => `
          <li><span>${sanitize(x.name || '')}</span>
            <button class="h2-ic-btn" onclick="Health.edit('vaccines','${Safe.id(x.id)}')" aria-label="Editar ${Safe.attr(x.name || '')}">${Icon.get('edit', 17)}</button>
            <button class="h2-ic-btn is-danger" onclick="closeModal();Health.delete('vaccines','${Safe.id(x.id)}')" aria-label="Eliminar ${Safe.attr(x.name || '')}">${Icon.get('trash', 17)}</button>
          </li>`).join('')}</ul>`;
        acciones = `<p class="h2-help">Toca el lápiz de cada enfermedad para cambiar su fecha, marca o próxima dosis.</p>`;
      } else {
        acciones = edit('vaccines', d.id) + del('vaccines', d.id, 'Eliminar vacuna');
      }
    } else if (tab === 'dewormings') {
      fields = f('Aplicada', fecha(d.date) || 'Sin fecha') + f('Próxima', next(d.nextDate), nextCls(d.nextDate)) + f('Tipo', sanitize(d.type || ''));
      if (d.notes) extra = `<p class="h2-note">${sanitize(d.notes)}</p>`;
      acciones = edit(tab, d.id) + del(tab, d.id, 'Eliminar desparasitación');
    } else if (tab === 'vetVisits') {
      fields = f('Fecha', fecha(d.date)) + f('Veterinario', d.vet ? 'Dr. ' + sanitize(d.vet) : '') + f('Costo', d.cost ? '$' + sanitize(String(d.cost)) : '');
      if (d.diagnosis) extra += `<div class="h2-sec-lab">Diagnóstico</div><p class="h2-note">${sanitize(d.diagnosis)}</p>`;
      if (d.treatment) extra += `<div class="h2-sec-lab">Tratamiento</div><p class="h2-note">${sanitize(d.treatment)}</p>`;
      acciones = edit(tab, d.id) + del(tab, d.id, 'Eliminar visita');
    } else if (tab === 'medications') {
      const left = this._okDate(d.endDate) ? this._days(d.endDate) : null;
      fields = f('Estado', r.active ? 'Activo' : 'Finalizado', r.active ? 'is-success' : '') + f('Dosis', sanitize(d.dose || '')) + f('Frecuencia', sanitize(d.frequency || '')) +
        f('Inicio', fecha(d.startDate)) + f('Fin', d.endDate ? fecha(d.endDate) + (left !== null && left >= 0 ? ` (${left === 0 ? 'hoy' : 'en ' + left + ' día' + (left === 1 ? '' : 's')})` : '') : 'Sin fecha');
      if (d.notes) extra = `<div class="h2-sec-lab">Notas</div><p class="h2-note">${sanitize(d.notes)}</p>`;
      acciones = edit(tab, d.id) + del(tab, d.id, 'Eliminar medicamento');
    } else {
      fields = f('Fecha', fecha(d.date)) + f('Ánimo', sanitize(d.mood || ''));
      if (d.text) extra += `<p class="h2-note">${sanitize(d.text)}</p>`;
      if (d.photoUrl) extra += `<img class="h2-photo" src="${Safe.url(optimizedUrl(d.photoUrl, 900))}" alt="Foto de la nota" loading="lazy">`;
      acciones = edit(tab, d.id) + del(tab, d.id, 'Eliminar nota');
    }
    const titulo = String(r.title).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
    this._attRow = r; this._attPending = null;
    openModal(titulo, `
      <div class="h2-detail">
        ${fields ? `<div class="h2-fields">${fields}</div>` : ''}
        ${extra}
        <div id="hAtt">${this._attHTML()}</div>
        <div class="h2-detail-actions">${acciones}</div>
      </div>`);
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📎 ADJUNTOS (v65): fotos de recetas, análisis, radiografías, facturas
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ATT_LABELS: ['Receta', 'Análisis', 'Radiografía', 'Factura', 'Otro'],
  ATT_MAX: 6,
  _attsOf(r) {
    const out = [];
    (r && r.items || []).forEach(d => (Array.isArray(d.attachments) ? d.attachments : []).forEach((a, k) => {
      if (a && typeof a.url === 'string' && /^https:\/\//.test(a.url)) out.push({ url: a.url, label: String(a.label || ''), doc: d, k });
    }));
    return out;
  },
  _attCount(r) { return this._attsOf(r).length; },
  _attHTML() {
    const r = this._attRow; if (!r) return '';
    const list = this._attsOf(r), pend = this._attPending;
    const full = list.length >= this.ATT_MAX;
    return `<div class="h5-att">
      <div class="h2-sec-lab">Adjuntos${list.length ? ' · ' + list.length : ''}</div>
      <div class="h5-att-grid">
        ${list.map((a, i) => `<button type="button" class="h5-att-it" onclick="Health.viewAtt(${i})" aria-label="Ver ${Safe.attr(a.label || 'adjunto')}">
            <img src="${Safe.url(thumbUrl(a.url, 300))}" alt="" loading="lazy"><span>${sanitize(a.label || 'Adjunto ' + (i + 1))}</span></button>`).join('')}
        ${!full && !pend ? `<button type="button" class="h5-att-add" onclick="document.getElementById('hAttIn').click()">${Icon.get('plus', 22)}<b>Añadir</b><small>foto</small></button>` : ''}
      </div>
      <input type="file" id="hAttIn" accept="image/*" style="display:none" onchange="Health.pickAtt(event)">
      ${pend ? `<div class="h5-att-pend">
          <img src="${pend.preview}" alt="Foto elegida">
          <div class="h5-att-pend-r">
            <span class="h5-att-q">¿Qué es?</span>
            <div class="c3-chips">${this.ATT_LABELS.map(l => `<button type="button" class="c3-chip${pend.label === l ? ' on' : ''}" onclick="Health._attLabel('${l}')">${l}</button>`).join('')}</div>
            <div class="h5-att-pend-b"><button type="button" class="h2-btn-soft" onclick="Health.cancelAtt()">Cancelar</button><button type="button" class="btn-primary" onclick="Health.saveAtt()">${Icon.get('check', 16)} Guardar</button></div>
          </div></div>` : `<p class="h5-att-help">${full ? 'Máximo ' + this.ATT_MAX + ' adjuntos por registro.' : 'Recetas, análisis, radiografías o facturas. Toca una para verla en grande.'}</p>`}
    </div>`;
  },
  _attRefresh() { const h = document.getElementById('hAtt'); if (h) h.innerHTML = this._attHTML(); },
  pickAtt(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) { showToast('Solo fotos (JPG, PNG). Para un PDF, sube una captura.', 'info'); return; }
    if (this._attPending && this._attPending.preview) { try { URL.revokeObjectURL(this._attPending.preview); } catch (x) { /* nada */ } }
    this._attPending = { file: f, preview: URL.createObjectURL(f), label: this._attRow && this._attRow.tab === 'vetVisits' ? 'Receta' : '' };
    this._attRefresh();
  },
  _attLabel(l) { if (this._attPending) { this._attPending.label = this._attPending.label === l ? '' : l; this._attRefresh(); } },
  cancelAtt() { if (this._attPending) { try { URL.revokeObjectURL(this._attPending.preview); } catch (x) { /* nada */ } } this._attPending = null; this._attRefresh(); },
  async saveAtt() {
    const r = this._attRow, p = this._attPending;
    if (!r || !p) return;
    const d = r.items[0];
    const col = r.tab;
    const cur = Array.isArray(d.attachments) ? d.attachments.slice() : [];
    if (this._attCount(r) >= this.ATT_MAX) { showToast('Máximo ' + this.ATT_MAX + ' adjuntos', 'info'); return; }
    showLoading(true);
    try {
      const url = await uploadToCloudinary(p.file);
      cur.push({ url, label: p.label || '', addedAt: today() });
      await subRef(col).doc(d.id).update({ attachments: cur });
      d.attachments = cur;
      if (typeof invalidateCache === 'function') invalidateCache(col);
      try { URL.revokeObjectURL(p.preview); } catch (x) { /* nada */ }
      this._attPending = null;
      this._attRefresh();
      showToast('Adjunto guardado', 'success');
      this._reloadBehind();
    } catch (e) { console.error(e); showToast('No se pudo subir la foto', 'error'); }
    finally { showLoading(false); }
  },
  _reloadBehind() { if (document.getElementById('healthContent')) this.loadTab(this.tab); },
  // Visor del adjunto (pantalla completa, encima del detalle)
  viewAtt(i) {
    const a = this._attsOf(this._attRow)[i]; if (!a) return;
    this._attIdx = i;
    let v = document.getElementById('attViewer');
    if (!v) { v = document.createElement('div'); v.id = 'attViewer'; v.className = 'h5-viewer'; document.body.appendChild(v); }
    v.innerHTML = `<div class="h5-v-top">
        <button type="button" class="h5-v-btn" onclick="Health.closeAtt()" aria-label="Cerrar">${Icon.get('arrowLeft', 20)}</button>
        <span>${sanitize(a.label || 'Adjunto')}</span>
        <button type="button" class="h5-v-btn is-danger" onclick="Health.removeAtt()" aria-label="Quitar adjunto">${Icon.get('trash', 18)}</button>
      </div>
      <img src="${Safe.url(optimizedUrl(a.url, 1600))}" alt="${Safe.attr(a.label || 'Adjunto')}">`;
    v.style.display = 'flex';
    this._attKey = this._attKey || ((e) => { if (e.key === 'Escape' && document.getElementById('attViewer') && document.getElementById('attViewer').style.display !== 'none') { e.stopPropagation(); Health.closeAtt(); } });
    document.addEventListener('keydown', this._attKey, true);
  },
  closeAtt() {
    const v = document.getElementById('attViewer'); if (v) { v.style.display = 'none'; v.innerHTML = ''; }
    if (this._attKey) document.removeEventListener('keydown', this._attKey, true);
  },
  removeAtt() {
    const a = this._attsOf(this._attRow)[this._attIdx]; if (!a) return;
    showConfirm('¿Quitar adjunto?', 'La foto se quita de este registro.', async () => {
      showLoading(true);
      try {
        const d = a.doc, col = this._attRow.tab;
        const cur = (Array.isArray(d.attachments) ? d.attachments : []).filter((x, k) => k !== a.k);
        await subRef(col).doc(d.id).update({ attachments: cur });
        d.attachments = cur;
        if (typeof invalidateCache === 'function') invalidateCache(col);
        this.closeAtt(); this._attRefresh();
        showToast('Adjunto quitado', 'info');
        this._reloadBehind();
      } catch (e) { console.error(e); showToast('Error', 'error'); } finally { showLoading(false); }
    });
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🕑 LÍNEA DE TIEMPO DE SALUD (v65)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  TL_KIND: {
    vaccines:      { label: 'Vacunas',          icon: 'syringe',  cls: 'vac' },
    dewormings:    { label: 'Desparasitación',  icon: 'bug',      cls: 'dew' },
    vetVisits:     { label: 'Veterinario',      icon: 'hospital', cls: 'vet' },
    medications:   { label: 'Medicinas',        icon: 'pill',     cls: 'med' },
    behaviorNotes: { label: 'Notas',            icon: 'note',     cls: 'note' },
  },
  _tlFilter: 'all',
  _tlAll: false,
  _tlRows: [],
  async loadTimeline() {
    const c = document.getElementById('healthContent'); if (!c) return;
    if (!this._tlRows.length) c.innerHTML = skeletonList(4);
    try {
      const cols = Object.keys(this.TL_KIND);
      const snaps = await Promise.all(cols.map(k => subRef(k).get().catch(() => ({ docs: [] }))));
      if (this.tab !== 'timeline') return;
      let rows = [];
      cols.forEach((k, i) => {
        const docs = snaps[i].docs.map(d => Object.assign({ id: d.id }, d.data()));
        const rr = k === 'vaccines' ? this._vaccineRows(docs) : this._docRows(k, docs);
        rr.forEach(r => {
          if (k === 'vetVisits') r.title = 'Consulta · ' + r.title;
          if (k === 'behaviorNotes') r.title = 'Nota · ' + r.title;
        });
        rows = rows.concat(rr);
      });
      this._tlRows = rows.sort((a, b) => this._byDateDesc(a, b));
      this.paintTimeline();
    } catch (e) { console.error(e); c.innerHTML = '<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>'; }
  },
  setTlFilter(k) { this._tlFilter = k; this._tlAll = false; this.paintTimeline(); },
  showAllTl() { this._tlAll = true; this.paintTimeline(); },
  paintTimeline() {
    const c = document.getElementById('healthContent'); if (!c) return;
    const all = this._tlRows;
    if (!all.length) {
      this._rows = [];
      c.innerHTML = Empty.html({ icon: 'timeline', title: 'Su historial de salud empieza aquí', text: 'Vacunas, desparasitaciones, consultas, medicinas y notas aparecerán juntas, mes a mes.', cta: 'Registrar vacuna', action: "Health.switchTab('vaccines')" });
      return;
    }
    const n = (k) => all.filter(r => r.tab === k).length;
    const fechas = all.map(r => r.date).filter(s => this._okDate(s)).sort();
    const desde = fechas.length ? new Date(fechas[0] + 'T12:00:00').toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '') : '';
    const f = this._tlFilter;
    const rows = f === 'all' ? all : all.filter(r => r.tab === f);
    // Meses: primero 6 con registros; "Ver meses anteriores" muestra todo
    const mk = (r) => this._okDate(r.date) ? r.date.slice(0, 7) : 'sin';
    const months = [...new Set(rows.map(mk))];
    const keep = this._tlAll ? months : months.slice(0, 6);
    const shown = rows.filter(r => keep.includes(mk(r)));
    this._rows = shown;
    let html = `<section class="h2-sum h5-sum">
        <div class="h2-sum-top"><div class="h2-sum-info"><div class="h2-sum-title">Todo su historial</div><div class="h2-sum-sub">${all.length === 1 ? '1 registro' : all.length + ' registros'}${desde ? ' · desde ' + desde : ''}</div></div></div>
        <div class="h5-counts">${[['vaccines', 'Vacunas'], ['dewormings', 'Desparas.'], ['vetVisits', 'Consultas'], ['medications', 'Medicinas']].map(([k, l]) => `<button type="button" class="h5-count" onclick="Health.setTlFilter('${k}')"><b>${n(k)}</b><span>${l}</span></button>`).join('')}</div>
      </section>
      <div class="a3-bar h5-filter" role="group" aria-label="Tipo de registro">${[['all', 'Todo']].concat(Object.keys(this.TL_KIND).map(k => [k, this.TL_KIND[k].label])).map(([k, l]) => `<button type="button" class="a3-chip${f === k ? ' on' : ''}" aria-pressed="${f === k}" onclick="Health.setTlFilter('${k}')">${l}</button>`).join('')}</div>`;
    if (!shown.length) html += `<p class="h5-none">No hay registros de este tipo.</p>`;
    let last = null;
    html += '<div class="h5-tl">';
    shown.forEach((r, i) => {
      const m = mk(r);
      if (m !== last) {
        last = m;
        const t = m === 'sin' ? 'SIN FECHA' : new Date(m + '-01T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).replace(' de ', ' ').toUpperCase();
        html += `<div class="h5-month">${t}</div>`;
      }
      const k = this.TL_KIND[r.tab] || this.TL_KIND.behaviorNotes;
      const day = this._okDate(r.date) ? new Date(r.date + 'T12:00:00').getDate() + ' ' + this.MESES[new Date(r.date + 'T12:00:00').getMonth()].toLowerCase() : '';
      const nAtt = this._attCount(r);
      const nextIsMonth = i + 1 < shown.length && mk(shown[i + 1]) === m;
      html += `<button type="button" class="h5-ev${nextIsMonth ? '' : ' is-last'}" onclick="Health.openDetail(${i})">
          <span class="h5-rail"><span class="h5-ic h5-${k.cls}">${Icon.get(k.icon, 19)}</span></span>
          <span class="h5-body">
            <span class="h5-top"><b>${r.title}</b><small>${day}</small></span>
            ${(() => { const t = [String(r.sub || '').replace(/^(\d{4}|Sin fecha)( · )?/, ''), r.extra].filter(Boolean).join(' · '); return t ? `<span class="h5-sub">${t}</span>` : ''; })()}
            ${r.badge ? `<span class="h2-row-badge is-${r.badge.tone}">${r.badge.text}</span>` : ''}
            ${nAtt ? `<span class="h5-clip">${Icon.get('paperclip', 13)} ${nAtt} adjunto${nAtt === 1 ? '' : 's'}</span>` : ''}
          </span></button>`;
    });
    html += '</div>';
    if (!this._tlAll && months.length > keep.length) html += `<button type="button" class="h2-btn-soft h5-more" onclick="Health.showAllTl()">Ver meses anteriores</button>`;
    c.innerHTML = html;
  },

  vaccineCard(id,d){ return `<div class="card stagger-item"><div class="card-row"><div class="card-icon">${Icon.badge('syringe','primary',22)}</div><div class="card-info"><div class="card-title">${sanitize(d.name)}</div><div class="card-sub">${formatDate(d.date)}${d.brand?' · '+sanitize(d.brand):''}</div></div><button class="btn-edit" onclick="event.stopPropagation();Health.edit('vaccines','${Safe.id(id)}')" aria-label="Editar" title="Editar">${Icon.get('edit',17)}</button><button class="btn-delete" onclick="Health.delete('vaccines','${Safe.id(id)}')" aria-label="Eliminar" title="Eliminar">${Icon.get('trash',17)}</button></div>${d.nextDate?`<span class="badge badge-primary">${Icon.get('calendar',13)} Próxima: ${formatDate(d.nextDate)}</span>`:''}</div>`; },
  dewormCard(id,d){ return `<div class="card stagger-item"><div class="card-row"><div class="card-icon">${Icon.badge('bug','success',22)}</div><div class="card-info"><div class="card-title">${sanitize(d.product)}</div><div class="card-sub">${formatDate(d.date)} · ${sanitize(d.type||'')}</div></div><button class="btn-edit" onclick="event.stopPropagation();Health.edit('dewormings','${Safe.id(id)}')" aria-label="Editar" title="Editar">${Icon.get('edit',17)}</button><button class="btn-delete" onclick="Health.delete('dewormings','${Safe.id(id)}')" aria-label="Eliminar" title="Eliminar">${Icon.get('trash',17)}</button></div>${d.nextDate?`<span class="badge badge-secondary">${Icon.get('calendar',13)} Próxima: ${formatDate(d.nextDate)}</span>`:''}</div>`; },
  vetCard(id,d){ return `<div class="card stagger-item"><div class="card-row"><div class="card-icon">${Icon.badge('hospital','info',22)}</div><div class="card-info"><div class="card-title">${sanitize(d.reason)}</div><div class="card-sub">${formatDate(d.date)}${d.vet?' · Dr. '+sanitize(d.vet):''}</div></div><button class="btn-edit" onclick="event.stopPropagation();Health.edit('vetVisits','${Safe.id(id)}')" aria-label="Editar" title="Editar">${Icon.get('edit',17)}</button><button class="btn-delete" onclick="Health.delete('vetVisits','${Safe.id(id)}')" aria-label="Eliminar" title="Eliminar">${Icon.get('trash',17)}</button></div>${d.diagnosis?`<p class="card-note">${Icon.get('clipboard',14)} ${sanitize(d.diagnosis)}</p>`:''}${d.cost?`<span class="badge badge-warning">${Icon.get('wallet',13)} $${sanitize(String(d.cost))}</span>`:''}</div>`; },

  noteCard(id,d) {
    const mi = Health.MOOD_ICONS[d.mood];
    const icon = mi ? Icon.badge(mi[0], mi[1], 24) : Icon.badge('note', 'primary', 22);
    return `
      <div class="note-card stagger-item">
        <div class="note-card-top">
          <div class="note-mood">${icon}</div>
          <div class="note-meta">
            <div class="note-mood-label">${sanitize(d.mood || 'Sin estado')}</div>
            <div class="note-date">${formatDateRelative(d.date)} · ${formatDate(d.date)}</div>
          </div>
          <button class="btn-edit" onclick="Health.edit('behaviorNotes','${Safe.id(id)}')" aria-label="Editar" title="Editar">${Icon.get('edit',17)}</button><button class="btn-delete" onclick="Health.delete('behaviorNotes','${Safe.id(id)}')" aria-label="Eliminar" title="Eliminar">${Icon.get('trash',17)}</button>
        </div>
        ${d.text ? `<div class="note-text">${sanitize(d.text)}</div>` : ''}
        ${d.photoUrl ? `<img src="${Safe.url(d.photoUrl)}" alt="Foto de la nota" loading="lazy">` : ''}
      </div>`;
  },

  medicationCard(id,d) {
    const now     = new Date();
    const hasEnd  = d.endDate && d.endDate !== '';
    const ended   = hasEnd && new Date(d.endDate+'T00:00:00') < now;
    const active  = d.active !== false && !ended;
    const daysLeft = hasEnd && !ended
      ? Math.ceil((new Date(d.endDate+'T00:00:00') - now) / 86400000)
      : null;
    return `
      <div class="med-card stagger-item">
        <div class="med-header">
          <div class="med-icon">${Icon.badge('pill','primary',22)}</div>
          <div class="med-info" style="flex:1;">
            <div class="med-name">${sanitize(d.name)}</div>
            <div class="med-dose">${sanitize(d.dose||'')}${d.frequency ? ' · ' + sanitize(d.frequency) : ''}</div>
          </div>
          <button class="btn-edit" onclick="Health.edit('medications','${Safe.id(id)}')" aria-label="Editar" title="Editar">${Icon.get('edit',17)}</button><button class="btn-delete" onclick="Health.delete('medications','${Safe.id(id)}')" aria-label="Eliminar" title="Eliminar">${Icon.get('trash',17)}</button>
        </div>
        <span class="med-badge ${active?'active':'inactive'}">
          ${active ? '<span class="med-dot"></span> Activo' : '<span class="med-dot"></span> Finalizado'}
        </span>
        ${daysLeft !== null ? `<div class="med-freq">${Icon.get('calendar',13)} Termina en ${daysLeft} día${daysLeft!==1?'s':''} (${formatDate(d.endDate)})</div>` : ''}
        ${d.startDate ? `<div class="med-freq">Inicio: ${formatDate(d.startDate)}</div>` : ''}
        ${d.notes ? `<div class="med-freq" style="margin-top:6px;color:var(--text2);">${sanitize(d.notes)}</div>` : ''}
      </div>`;
  },

  openForm(tab, editId = null, editData = null) {
    this._editId = editId;
    const MOODS = ['Feliz','Normal','Juguetón','Ansioso','Cansado','Enfermo','Agresivo','Asustado'];
    const d = editData || {};
    const v = (x) => Safe.attr(x);
    const forms = {
      vaccines:`<div class="field"><label>Vacuna</label><input type="text" id="hName" placeholder="Ej: Antirrábica" value="${v(d.name)}"></div><div class="field-row"><div class="field"><label>Fecha</label><input type="date" id="hDate" value="${Safe.attr(d.date||today())}"></div><div class="field"><label>Próxima</label><input type="date" id="hNext" value="${Safe.attr(d.nextDate||'')}"></div></div><div class="field"><label>Marca</label><input type="text" id="hBrand" placeholder="Ej: Nobivac" value="${v(d.brand)}"></div><div class="field"><label>Notas</label><textarea id="hNotes" placeholder="...">${v(d.notes)}</textarea></div><button class="btn-primary btn-full" onclick="Health.saveVaccine()" style="margin-bottom:16px;">${Icon.get('check',17)} ${editId?'Actualizar':'Guardar'}</button>`,
      dewormings:`<div class="field"><label>Producto</label><input type="text" id="hProduct" placeholder="Ej: Drontal" value="${v(d.product)}"></div><div class="field"><label>Tipo</label><select id="hDewType"><option ${d.type==='Interna'?'selected':''}>Interna</option><option ${d.type==='Externa'?'selected':''}>Externa</option><option ${d.type==='Ambas'?'selected':''}>Ambas</option></select></div><div class="field-row"><div class="field"><label>Fecha</label><input type="date" id="hDate" value="${Safe.attr(d.date||today())}"></div><div class="field"><label>Próxima</label><input type="date" id="hNext" value="${Safe.attr(d.nextDate||'')}"></div></div><div class="field"><label>Dosis</label><input type="text" id="hDose" placeholder="Ej: 1 comprimido" value="${v(d.dose)}"></div><button class="btn-primary btn-full" onclick="Health.saveDeworming()" style="margin-bottom:16px;">${Icon.get('check',17)} ${editId?'Actualizar':'Guardar'}</button>`,
      vetVisits:`<div class="field"><label>Motivo</label><input type="text" id="hReason" placeholder="Ej: Revisión general" value="${v(d.reason)}"></div><div class="field-row"><div class="field"><label>Fecha</label><input type="date" id="hDate" value="${Safe.attr(d.date||today())}"></div><div class="field"><label>Costo ($)</label><input type="number" id="hCost" placeholder="0.00" min="0" step="0.01" value="${Safe.attr(d.cost||'')}"></div></div><div class="field"><label>Veterinario</label><input type="text" id="hVet" placeholder="Nombre del vet" value="${v(d.vet)}"></div><div class="field"><label>Diagnóstico</label><textarea id="hDiag" placeholder="...">${v(d.diagnosis)}</textarea></div><div class="field"><label>Tratamiento</label><textarea id="hTreat" placeholder="...">${v(d.treatment)}</textarea></div><button class="btn-primary btn-full" onclick="Health.saveVet()" style="margin-bottom:16px;">${Icon.get('check',17)} ${editId?'Actualizar':'Guardar'}</button>`,
      medications:`
        <div class="field"><label>Nombre del medicamento</label><input type="text" id="hMedName" placeholder="Ej: Amoxicilina" value="${v(d.name)}"></div>
        <div class="field-row">
          <div class="field"><label>Dosis</label><input type="text" id="hMedDose" placeholder="Ej: 250mg" value="${v(d.dose)}"></div>
          <div class="field"><label>Frecuencia</label>
            <select id="hMedFreq">
              ${['Cada 8 horas','Cada 12 horas','Una vez al día','Dos veces al día','Tres veces al día','Según indique vet'].map(f=>`<option ${d.frequency===f?'selected':''}>${f}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-row">
          <div class="field"><label>Fecha inicio</label><input type="date" id="hMedStart" value="${Safe.attr(d.startDate||today())}"></div>
          <div class="field"><label>Fecha fin (opcional)</label><input type="date" id="hMedEnd" value="${Safe.attr(d.endDate||'')}"></div>
        </div>
        <div class="field"><label>Motivo / Notas</label><textarea id="hMedNotes" placeholder="¿Por qué se recetó? ¿Dar con comida?">${v(d.notes)}</textarea></div>
        <button class="btn-primary btn-full" onclick="Health.saveMedication()" style="margin-bottom:16px;">${Icon.get('check',17)} ${editId?'Actualizar':'Guardar Medicamento'}</button>
      `,
      behaviorNotes:`
        <div class="field">
          <label>Estado de ánimo</label>
          <div class="mood-grid" id="moodGrid">
            ${MOODS.map(m=>`<button class="mood-btn ${d.mood===m?'selected':''}" data-mood="${m}" onclick="Health.selectMood(this)">${Icon.get(Health.MOOD_ICONS[m][0],18)} ${m}</button>`).join('')}
          </div>
          <input type="hidden" id="hMood" value="${v(d.mood)}">
        </div>
        <div class="field"><label>Fecha</label><input type="date" id="hDate" value="${Safe.attr(d.date||today())}"></div>
        <div class="field"><label>Observaciones</label><textarea id="hNoteText" placeholder="¿Qué comportamiento notaste hoy? ¿Comió bien? ¿Algo inusual?" style="min-height:110px;">${v(d.text)}</textarea></div>
        <input type="hidden" id="notePhotoUrl" value="${v(d.photoUrl)}">
        <div class="field">
          <label>Foto (opcional)</label>
          <div id="notePhotoPreview">${d.photoUrl ? `<div class="note-photo-preview"><img src="${Safe.url(d.photoUrl)}" alt="Foto adjunta"><div class="note-photo-remove" onclick="Health.removeNotePhoto()">${Icon.get('close',12)}</div></div>` : ''}</div>
          <input type="file" id="notePhotoInput" accept="image/*" style="display:none" onchange="Health.handleNotePhoto(event)">
          <button type="button" class="btn-outline btn-full note-photo-btn" onclick="document.getElementById('notePhotoInput').click()">${Icon.get('camera',17)} Adjuntar una foto</button>
        </div>
        <button class="btn-primary btn-full" onclick="Health.saveNote()" style="margin-bottom:16px;">${Icon.get('check',17)} ${editId?'Actualizar':'Guardar Nota'}</button>
      `,
    };
    const titlesNew = { vaccines:'Nueva Vacuna', dewormings:'Nueva Desparasitación', vetVisits:'Nueva Visita', medications:'Nuevo Medicamento', behaviorNotes:'Nueva Nota de Comportamiento' };
    const titlesEdit = { vaccines:'Editar Vacuna', dewormings:'Editar Desparasitación', vetVisits:'Editar Visita', medications:'Editar Medicamento', behaviorNotes:'Editar Nota' };
    openModal((editId?titlesEdit:titlesNew)[tab], forms[tab]);
  },

  // Abrir formulario en modo edición
  async edit(tab, id) {
    showLoading(true);
    try {
      const doc = await subRef(tab).doc(id).get();
      if (doc.exists) this.openForm(tab, id, doc.data());
    } catch(e) { showToast('Error al cargar','error'); }
    finally { showLoading(false); }
  },

  selectMood(btn) {
    document.querySelectorAll('#moodGrid .mood-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    document.getElementById('hMood').value = btn.dataset.mood;
  },

  async saveVaccine() {
    const name=document.getElementById('hName').value.trim();
    if(!name){markInvalid('hName','El nombre es requerido');return;}
    showLoading(true);
    const data={name:sanitize(name),date:document.getElementById('hDate').value,nextDate:document.getElementById('hNext').value||null,brand:sanitize(document.getElementById('hBrand').value.trim()),notes:sanitize(document.getElementById('hNotes').value.trim())};
    try{
      if(this._editId){await subRef('vaccines').doc(this._editId).update(data);this._editId=null;}
      else{data.createdAt=firebase.firestore.FieldValue.serverTimestamp();await subRef('vaccines').add(data);}
      if(typeof invalidateCache==='function')invalidateCache('vaccines');closeModal();showToast('Vacuna guardada','success');await this.loadTab('vaccines');}
    catch(e){showToast('Error al guardar','error');}finally{showLoading(false);}
  },

  async saveDeworming() {
    const product=document.getElementById('hProduct').value.trim();
    if(!product){markInvalid('hProduct','El producto es requerido');return;}
    showLoading(true);
    const data={product:sanitize(product),type:document.getElementById('hDewType').value,date:document.getElementById('hDate').value,nextDate:document.getElementById('hNext').value||null,dose:sanitize(document.getElementById('hDose').value.trim())};
    try{
      if(this._editId){await subRef('dewormings').doc(this._editId).update(data);this._editId=null;}
      else{data.createdAt=firebase.firestore.FieldValue.serverTimestamp();await subRef('dewormings').add(data);}
      if(typeof invalidateCache==='function')invalidateCache('dewormings');closeModal();showToast('Desparasitación guardada','success');await this.loadTab('dewormings');}
    catch(e){showToast('Error al guardar','error');}finally{showLoading(false);}
  },

  async saveVet() {
    const reason=document.getElementById('hReason').value.trim();
    if(!reason){markInvalid('hReason','El motivo es requerido');return;}
    showLoading(true);
    const data={reason:sanitize(reason),date:document.getElementById('hDate').value,vet:sanitize(document.getElementById('hVet').value.trim()),diagnosis:sanitize(document.getElementById('hDiag').value.trim()),treatment:sanitize(document.getElementById('hTreat').value.trim()),cost:parseFloat(document.getElementById('hCost').value)||0};
    try{
      if(this._editId){await subRef('vetVisits').doc(this._editId).update(data);this._editId=null;}
      else{data.createdAt=firebase.firestore.FieldValue.serverTimestamp();await subRef('vetVisits').add(data);}
      if(typeof invalidateCache==='function')invalidateCache('vetVisits');closeModal();showToast('Visita guardada','success');await this.loadTab('vetVisits');}
    catch(e){showToast('Error al guardar','error');}finally{showLoading(false);}
  },

  async saveNote() {
    const text     = document.getElementById('hNoteText')?.value.trim();
    const mood     = document.getElementById('hMood')?.value;
    const date     = document.getElementById('hDate')?.value;
    const photoUrl = document.getElementById('notePhotoUrl')?.value || null;
    if (!text) { showToast('Escribe algo en la nota','error'); return; }
    showLoading(true);
    const data={ mood: mood||'Normal', text: sanitize(text), date: date||today(), photoUrl };
    try {
      if(this._editId){await subRef('behaviorNotes').doc(this._editId).update(data);this._editId=null;}
      else{data.createdAt=firebase.firestore.FieldValue.serverTimestamp();await subRef('behaviorNotes').add(data);}
      closeModal(); showToast('Nota guardada','success');
      await this.loadTab('behaviorNotes');
    } catch(e) { showToast('Error al guardar','error'); }
    finally { showLoading(false); }
  },

  async handleNotePhoto(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Selecciona una imagen válida','error'); return; }
    showLoading(true); showToast('Subiendo foto...','info',6000);
    try {
      const url = await uploadToCloudinary(file);
      document.getElementById('notePhotoUrl').value = url;
      document.getElementById('notePhotoPreview').innerHTML = `<div class="note-photo-preview"><img src="${Safe.url(url)}" alt="Foto adjunta"><div class="note-photo-remove" onclick="Health.removeNotePhoto()">${Icon.get('close',12)}</div></div>`;
      showToast('Foto lista','success');
    } catch(e) { showToast('Error al subir foto','error'); }
    finally { showLoading(false); event.target.value=''; }
  },

  removeNotePhoto() {
    const u=document.getElementById('notePhotoUrl'); const p=document.getElementById('notePhotoPreview');
    if(u) u.value=''; if(p) p.innerHTML='';
  },

  async saveMedication() {
    const name = document.getElementById('hMedName')?.value.trim();
    if (!name) { markInvalid('hMedName','El nombre del medicamento es requerido'); return; }
    showLoading(true);
    try {
      const endDate   = document.getElementById('hMedEnd')?.value || null;
      const startDate = document.getElementById('hMedStart')?.value || today();
      const ended     = endDate && new Date(endDate+'T00:00:00') < new Date();
      const data={
        name: sanitize(name), dose: sanitize(document.getElementById('hMedDose')?.value.trim()||''),
        frequency: document.getElementById('hMedFreq')?.value||'',
        startDate, endDate, active: !ended,
        notes: sanitize(document.getElementById('hMedNotes')?.value.trim()||''),
      };
      if(this._editId){await subRef('medications').doc(this._editId).update(data);this._editId=null;}
      else{data.createdAt=firebase.firestore.FieldValue.serverTimestamp();await subRef('medications').add(data);}
      closeModal(); showToast('Medicamento guardado','success');
      await this.loadTab('medications');
    } catch(e) { showToast('Error al guardar','error'); }
    finally { showLoading(false); }
  },

  delete(col,id) {
    showConfirm('¿Eliminar registro?','Esta acción no se puede deshacer.',async()=>{
      showLoading(true);
      try{await subRef(col).doc(id).delete();if(typeof invalidateCache==='function')invalidateCache(col);showToast('Eliminado','info');await this.loadTab(col);}
      catch(e){showToast('Error','error');}finally{showLoading(false);}
    });
  },
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🍽️ Feeding — Comida
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const Feeding = {
  _plan: null,
  _logs: [],
  _range: [],      // registros del período de la gráfica
  _past: [],       // planes anteriores (historial de dietas)
  _editId: null,
  _view: 'week',
  REASONS: ['Cambio de etapa', 'Indicación del veterinario', 'Subir de peso', 'Bajar de peso', 'No le gustaba', 'Otro'],

  _dec(x) { return String(x == null ? '' : x).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'"); },
  _daily(p) { return (parseFloat(p && p.amount) || 0) * (parseInt(p && p.mealsPerDay, 10) || 1); },
  _since(p) {
    if (!p) return '';
    if (Health._okDate(p.since)) return p.since;
    const u = p.updatedAt && p.updatedAt.toDate ? p.updatedAt.toDate() : null;
    return u ? localISO(u) : '';
  },
  _short(iso, year) {
    const d = new Date(iso + 'T12:00:00');
    let t = d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
    if (year || d.getFullYear() !== new Date().getFullYear()) t += ' ' + d.getFullYear();
    return t;
  },
  _span(from, to) {
    if (!Health._okDate(from) || !Health._okDate(to)) return '';
    const A = new Date(from + 'T12:00:00'), B = new Date(to + 'T12:00:00');
    const total = Math.round((B - A) / 86400000);
    if (total < 0) return '';
    if (total < 14) return total === 1 ? '1 día' : total + ' días';
    if (total < 60) { const w = Math.round(total / 7); return w + ' semanas'; }
    let m = (B.getFullYear() - A.getFullYear()) * 12 + (B.getMonth() - A.getMonth());
    const t = new Date(A); t.setMonth(t.getMonth() + m);
    if (t > B) { m--; t.setMonth(t.getMonth() - 1); }
    const days = Math.round((B - t) / 86400000);
    return (m === 1 ? '1 mes' : m + ' meses') + (days ? ' y ' + days + (days === 1 ? ' día' : ' días') : '');
  },
  _addDays(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return localISO(d); },
  // Gramos (o la unidad del plan) de un registro; sin cantidad pero "comió" cuenta como una ración del plan
  _amountOf(l, p) {
    const unit = (p && p.unit) || 'g';
    const a = parseFloat(l.amount);
    if (a > 0) return (l.unit || 'g') === unit ? a : 0;
    return p && l.ate !== false ? (parseFloat(p.amount) || 0) : 0;
  },

  async render() {
    removeFAB();
    document.getElementById('view-comida').innerHTML = `
      <div class="health2 feed2">
        <div class="p2-title-row"><h2 class="p2-title">Alimentación</h2></div>
        <div id="feedContent">${skeletonList(2)}</div>
      </div>`;
    await this.load();
  },

  async load() {
    const c = document.getElementById('feedContent');
    if (!c) return;
    try {
      const start = this._addDays(today(), -29);
      const [planDoc, logSnap, rangeSnap, pastSnap] = await Promise.all([
        cachedPlan(),
        subRef('feedingLog').orderBy('createdAt','desc').limit(30).get(),
        subRef('feedingLog').where('date', '>=', start).get().catch(() => ({ docs: [] })),
        subRef('feedingPlans').orderBy('createdAt', 'desc').limit(20).get().catch(() => ({ docs: [] })),
      ]);
      this._plan = planDoc.exists ? planDoc.data() : null;
      this._logs = logSnap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      this._range = rangeSnap.docs.map(d => d.data()).filter(l => Health._okDate(l.date) && l.date <= today());
      this._past = pastSnap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(b.to || '').localeCompare(String(a.to || '')));
      let html = this._planCard();
      if (this._plan) html += this._chartCard();
      html += this._dietCard();
      if (!this._logs.length) {
        html += Empty.html({ icon:'bowl', title:'Aún no hay comidas registradas', text:'Anota lo que come para ver su rutina y detectar cambios de apetito.', cta:'Registrar comida', action:'Feeding.openLog()' });
      } else {
        html += `<h3 class="h2-hist-title">Registros</h3><ul class="h2-list">${this._logs.map((d, i) => Health.listRow({
          date: d.date,
          title: sanitize(d.foodType || 'Comida'),
          sub: d.amount ? sanitize(String(d.amount)) + ' ' + sanitize(String(d.unit || 'g')) : '',
          badge: d.ate !== false ? { text: 'Comió todo', tone: 'ok' } : { text: 'No comió todo', tone: 'warning' },
          onclick: `Feeding.openDetail(${i})`,
        })).join('')}</ul>`;
      }
      c.innerHTML = html;
    } catch(e) { console.error(e); c.innerHTML = '<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>'; }
  },

  // ── Plan + progreso de hoy ──
  _planCard() {
    const p = this._plan;
    if (!p) {
      return `
        <section class="h2-sum">
          <div class="h2-sum-top">
            <span class="h2-sum-ic is-primary">${Icon.get('bowl', 24)}</span>
            <div class="h2-sum-info">
              <div class="h2-sum-title">Sin plan de alimentación</div>
              <div class="h2-sum-sub">Anota qué come y cuánto al día para ver su rutina</div>
            </div>
          </div>
          <div class="h2-sum-actions">
            <button class="btn-primary" onclick="Feeding.openPlan()">${Icon.get('settings', 18)} Configurar plan</button>
            <button class="h2-btn-soft" onclick="Feeding.openLog()">${Icon.get('plus', 18)} Registrar comida</button>
          </div>
        </section>`;
    }
    const unit = sanitize(String(p.unit || 'g'));
    const comidas = parseInt(p.mealsPerDay, 10) || 1;
    const total = this._daily(p);
    const horas = (Array.isArray(p.schedule) ? p.schedule : (p.schedule ? String(p.schedule).split(',') : [])).map(h => String(h).trim()).filter(Boolean);
    const since = this._since(p);
    const sub = [p.brand ? sanitize(p.brand) : '', since ? 'desde ' + this._short(since) : ''].filter(Boolean).join(' · ');

    // Hoy
    const hoy = this._range.filter(l => l.date === today());
    const hechas = hoy.length;
    const comido = hoy.reduce((s, l) => s + this._amountOf(l, p), 0);
    const completo = hechas >= comidas || (total && comido >= total);
    const prox = !completo && horas[hechas] ? 'próxima: ' + sanitize(horas[hechas]) : '';
    const today_ = `
      <div class="f3-today${completo ? ' is-done' : ''}">
        <div class="f3-today-info">
          <b>${completo ? 'Completo por hoy' : 'Hoy: ' + Math.min(hechas, comidas) + ' de ' + comidas + (comidas === 1 ? ' comida' : ' comidas')}</b>
          <span>${total ? Units.fmt(comido) + ' de ' + Units.fmt(total) + ' ' + unit : (hechas ? hechas + ' registradas' : 'Sin registros hoy')}${prox ? ' · ' + prox : ''}</span>
        </div>
        ${completo ? `<span class="f3-today-ok">${Icon.get('check', 20)}</span>` : (p.amount ? `<button class="btn-primary f3-ate" onclick="Feeding.quickAte()">${Icon.get('check', 16)} Ya comió</button>` : '')}
      </div>`;
    return `
      <section class="h2-sum">
        <div class="h2-sum-top">
          <span class="h2-sum-ic is-primary">${Icon.get('bowl', 24)}</span>
          <div class="h2-sum-info">
            <div class="h2-sum-title">${sanitize(p.foodType || 'Plan de alimentación')}</div>
            ${sub ? `<div class="h2-sum-sub">${sub}</div>` : ''}
          </div>
        </div>
        <div class="f2-stats">
          <div><span>Al día</span><b>${total ? Units.fmt(total) : '—'} ${unit}</b></div>
          <div><span>Comidas</span><b>${comidas}</b></div>
          <div><span>Por comida</span><b>${p.amount ? sanitize(String(p.amount)) + ' ' + unit : '—'}</b></div>
        </div>
        ${horas.length ? `<div class="h2-chips f2-hours">${horas.map(h => `<span class="h2-chip">${Icon.get('clock', 13)} ${sanitize(h)}</span>`).join('')}</div>` : ''}
        ${today_}
        <div class="h2-sum-actions">
          <button class="h2-btn-soft" onclick="Feeding.openLog()">${Icon.get('plus', 18)} Otra cantidad</button>
          <button class="h2-btn-soft" onclick="Feeding.openPlan()">${Icon.get('settings', 18)} Editar plan</button>
        </div>
      </section>`;
  },

  // "Ya comió": registra una ración del plan con la fecha de hoy
  async quickAte() {
    const p = this._plan;
    if (!p || !p.amount) return;
    showLoading(true);
    try {
      await subRef('feedingLog').add({ foodType: p.foodType || 'Comida', amount: parseFloat(p.amount) || null, unit: p.unit || 'g', date: today(), ate: true, quick: true, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (typeof invalidateCache === 'function') invalidateCache('feedingLog');
      showToast('Comida registrada', 'success');
      await this.load();
    } catch (e) { console.error(e); showToast('No se pudo registrar', 'error'); }
    finally { showLoading(false); }
  },

  // ── Plan contra registrado ──
  setView(v) { this._view = v === 'month' ? 'month' : 'week'; const el = document.getElementById('f3Chart'); if (el) el.outerHTML = this._chartCard(); },
  _days() {
    const p = this._plan, n = this._view === 'month' ? 30 : 7, out = [];
    for (let i = n - 1; i >= 0; i--) {
      const date = this._addDays(today(), -i);
      const logs = this._range.filter(l => l.date === date);
      out.push({ date, n: logs.length, v: logs.reduce((s, l) => s + this._amountOf(l, p), 0), short: logs.some(l => l.ate === false), today: i === 0 });
    }
    return out;
  },
  _chartCard() {
    const p = this._plan, plan = this._daily(p), unit = sanitize(String(p.unit || 'g'));
    const days = this._days();
    const regs = days.filter(d => d.n);
    const head = `<div class="f3-chart-head"><h3>Plan contra registrado</h3>
      <div class="f3-seg" role="tablist" aria-label="Período"><button role="tab" aria-selected="${this._view === 'week'}" class="${this._view === 'week' ? 'on' : ''}" onclick="Feeding.setView('week')">Semana</button><button role="tab" aria-selected="${this._view === 'month'}" class="${this._view === 'month' ? 'on' : ''}" onclick="Feeding.setView('month')">Mes</button></div></div>`;
    if (!regs.length) {
      return `<section class="h2-sum f3-chart" id="f3Chart">${head}<p class="f3-empty">Toca <b>Ya comió</b> cada vez que coma y aquí verás si sigue su plan.</p></section>`;
    }
    const W = 326, H = 150, base = 116, top = 18, P = 4;
    const maxv = Math.max(plan * 1.12, ...days.map(d => d.v), 1);
    const n = days.length, slot = (W - 2 * P) / n, bw = Math.min(30, slot * 0.68);
    const y = v => base - (v / maxv) * (base - top);
    const wd = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    let bars = '';
    days.forEach((d, i) => {
      const x = P + i * slot + (slot - bw) / 2, cx = x + bw / 2;
      if (!d.n || !d.v) bars += `<rect x="${x.toFixed(1)}" y="${base - 4}" width="${bw.toFixed(1)}" height="4" rx="2" class="f3-b-none"/>`;
      else {
        const cls = plan && d.v >= plan * 0.9 ? 'f3-b-full' : 'f3-b-low';
        bars += `<rect x="${x.toFixed(1)}" y="${y(d.v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - y(d.v)).toFixed(1)}" rx="${Math.min(7, bw / 3).toFixed(1)}" class="${cls}${d.today && plan && d.v < plan ? ' is-today' : ''}"><title>${this._short(d.date)}: ${Units.fmt(d.v)} ${unit}</title></rect>`;
      }
      const dt = new Date(d.date + 'T12:00:00');
      const lab = this._view === 'week' ? wd[dt.getDay()] : ((i % 7 === 0 || d.today) ? String(dt.getDate()) : '');
      if (lab) bars += `<text x="${cx.toFixed(1)}" y="${base + 16}" class="f3-x${d.today ? ' is-today' : ''}" text-anchor="middle">${lab}</text>`;
      if (this._view === 'week') bars += `<text x="${cx.toFixed(1)}" y="${base + 29}" class="f3-x2" text-anchor="middle">${dt.getDate()}</text>`;
    });
    const line = plan ? `<line x1="0" y1="${y(plan).toFixed(1)}" x2="${W}" y2="${y(plan).toFixed(1)}" class="f3-plan"/><text x="${W}" y="${(y(plan) - 5).toFixed(1)}" class="f3-plan-t" text-anchor="end">Plan ${Units.fmt(plan)} ${unit}</text>` : '';
    // Promedio: días con registro, sin contar hoy si aún no llega al plan
    const forAvg = regs.filter(d => !(d.today && plan && d.v < plan));
    const avg = forAvg.length ? forAvg.reduce((s, d) => s + d.v, 0) / forAvg.length : 0;
    const shortDays = days.filter(d => d.short || (d.n && plan && d.v < plan * 0.9 && !d.today));
    const lastShort = shortDays.length ? shortDays[shortDays.length - 1] : null;
    return `<section class="h2-sum f3-chart" id="f3Chart">${head}
      <svg class="f3-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Comida registrada contra el plan, últimos ${n} días">${line}${bars}</svg>
      <div class="f3-legend"><span><i class="f3-l-full"></i>Completo</span><span><i class="f3-l-low"></i>Comió menos</span><span><i class="f3-l-none"></i>Sin registro</span></div>
      <div class="f3-stats">
        <div><span>Promedio</span><b>${forAvg.length ? Units.fmt(avg) + ' ' + unit : '—'}</b><small>${forAvg.length && plan ? Math.round(avg / plan * 100) + '% del plan' : ''}</small></div>
        <div><span>Registrados</span><b>${regs.length} de ${n}</b><small>días</small></div>
        <div><span>No comió todo</span><b>${shortDays.length === 1 ? '1 día' : shortDays.length + ' días'}</b><small>${lastShort ? this._short(lastShort.date) : ''}</small></div>
      </div>
      <p class="f3-note">El promedio cuenta los días con registro (hoy, solo si ya completó su plan).</p>
    </section>`;
  },

  // ── Historial de dietas ──
  _dietCard() {
    const p = this._plan;
    if (!p && !this._past.length) return '';
    const node = (x, now, i) => {
      const daily = this._daily(x), unit = sanitize(String(x.unit || 'g'));
      const meta = [x.brand ? sanitize(x.brand) : '', daily ? Units.fmt(daily) + ' ' + unit + ' al día' : '', x.mealsPerDay ? x.mealsPerDay + (Number(x.mealsPerDay) === 1 ? ' comida' : ' comidas') : ''].filter(Boolean).join(' · ');
      const from = now ? this._since(x) : (Health._okDate(x.from) ? x.from : '');
      const to = now ? today() : x.to;
      const period = now && from === today() ? 'Empieza hoy' : from ? this._short(from, true) + ' → ' + (now ? 'hoy' : this._short(to, true)) + (this._span(from, to) ? ' · ' + this._span(from, to) : '') : (now ? 'Plan actual' : 'Hasta ' + this._short(to, true));
      return `<div class="f3-diet${now ? ' is-now' : ''}"${now ? '' : ` role="button" tabindex="0" onclick="Feeding.openPast(${i})" onkeydown="if(event.key==='Enter')Feeding.openPast(${i})"`}>
        <span class="f3-diet-rail"><i></i></span>
        <div class="f3-diet-body">
          <div class="f3-diet-top"><b>${sanitize(x.foodType || 'Plan')}</b>${now ? '<span class="f3-now">Actual</span>' : ''}</div>
          ${meta ? `<div class="f3-diet-meta">${meta}</div>` : ''}
          <div class="f3-diet-per">${period}</div>
          ${x.reason ? `<div class="f3-diet-why">Motivo: ${sanitize(x.reason)}</div>` : ''}
        </div></div>`;
    };
    const total = (p ? 1 : 0) + this._past.length;
    return `<section class="h2-sum f3-diets">
      <div class="f3-chart-head"><h3>Historial de dietas</h3><span class="f3-count">${total === 1 ? '1 plan' : total + ' planes'}</span></div>
      <div class="f3-diet-list">${p ? node(p, true) : ''}${this._past.map((x, i) => node(x, false, i)).join('')}</div>
      ${total === 1 ? '<p class="f3-note">Cuando cambies de alimento o de cantidad, el plan anterior se guardará aquí.</p>' : ''}
    </section>`;
  },
  openPast(i) {
    const x = this._past[i];
    if (!x) return;
    const daily = this._daily(x);
    const fields = Health.field('Marca', x.brand ? sanitize(x.brand) : '') +
      Health.field('Al día', daily ? Units.fmt(daily) + ' ' + sanitize(String(x.unit || 'g')) : '') +
      Health.field('Comidas', x.mealsPerDay ? String(x.mealsPerDay) : '') +
      Health.field('Desde', Health._okDate(x.from) ? formatDate(x.from) : '') +
      Health.field('Hasta', Health._okDate(x.to) ? formatDate(x.to) : '') +
      Health.field('Motivo', x.reason ? sanitize(x.reason) : '');
    openModal(this._dec(x.foodType || 'Plan anterior'), `
      <div class="h2-detail">
        <div class="h2-fields">${fields}</div>
        <div class="h2-detail-actions">
          <button class="h2-btn-danger" onclick="closeModal();Feeding.deletePast('${Safe.id(x.id)}')">${Icon.get('trash', 18)} Quitar del historial</button>
        </div>
      </div>`);
  },
  deletePast(id) {
    showConfirm('¿Quitar del historial?', 'Se borra este plan anterior. No se puede deshacer.', async () => {
      showLoading(true);
      try { await subRef('feedingPlans').doc(id).delete(); showToast('Quitado del historial', 'info'); await this.load(); }
      catch (e) { showToast('Error', 'error'); } finally { showLoading(false); }
    });
  },

  openDetail(i) {
    const d = this._logs[i];
    if (!d) return;
    const fields = Health.field('Fecha', Health._okDate(d.date) ? formatDate(d.date) : '') +
      Health.field('Cantidad', d.amount ? sanitize(String(d.amount)) + ' ' + sanitize(String(d.unit || 'g')) : '') +
      Health.field('¿Comió todo?', d.ate !== false ? 'Sí' : 'No', d.ate !== false ? 'is-success' : 'is-warning');
    openModal(String(d.foodType || 'Comida').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'"), `
      <div class="h2-detail">
        <div class="h2-fields">${fields}</div>
        <div class="h2-detail-actions">
          <button class="btn-primary btn-full" onclick="Feeding.openLog(${i})">${Icon.get('edit', 18)} Editar</button>
          <button class="h2-btn-danger" onclick="closeModal();Feeding.delete('${Safe.id(d.id)}')">${Icon.get('trash', 18)} Eliminar registro</button>
        </div>
      </div>`);
  },


  // ── Editar plan (con historial de dietas) ──
  openPlan() {
    const p = this._plan;
    const v = (x) => Safe.attr(this._dec(x));
    this._reason = '';
    openModal(p ? 'Editar plan' : 'Plan de alimentación', `
      <div class="field"><label for="fType">Tipo de alimento</label><input type="text" id="fType" placeholder="Ej: Croquetas adulto" value="${p ? v(p.foodType) : ''}" oninput="Feeding._planDiff()"></div>
      <div class="field"><label for="fBrand">Marca</label><input type="text" id="fBrand" placeholder="Ej: Royal Canin" value="${p ? v(p.brand) : ''}" oninput="Feeding._planDiff()"></div>
      <div class="field-row">
        <div class="field"><label for="fAmount">Por comida</label><input type="number" id="fAmount" placeholder="200" min="0" inputmode="decimal" value="${p && p.amount ? Safe.attr(String(p.amount)) : ''}" oninput="Feeding._planDiff()"></div>
        <div class="field"><label for="fUnit">Unidad</label><select id="fUnit" onchange="Feeding._planDiff()">${['g', 'ml', 'tazas'].map(u => `<option${p && p.unit === u ? ' selected' : ''}>${u}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="fMeals">Comidas por día</label><input type="number" id="fMeals" value="${p && p.mealsPerDay ? Safe.attr(String(p.mealsPerDay)) : '2'}" min="1" max="6" inputmode="numeric" oninput="Feeding._planDiff()"></div>
      <div class="field"><label for="fSched">Horarios (separados por coma)</label><input type="text" id="fSched" placeholder="Ej: 7:00 am, 6:00 pm" value="${p ? v(Array.isArray(p.schedule) ? p.schedule.join(', ') : (p.schedule || '')) : ''}"></div>
      <div id="fDiff"></div>
      <button class="btn-primary btn-full" id="fSave" onclick="Feeding.savePlan()" style="margin-bottom:16px;">${Icon.get('check',17)} Guardar plan</button>`);
    this._planDiff();
  },
  _planForm() {
    const g = (id) => (document.getElementById(id) || {}).value || '';
    return { foodType: sanitize(g('fType').trim()), brand: sanitize(g('fBrand').trim()), amount: parseFloat(g('fAmount')) || 0, unit: g('fUnit') || 'g', mealsPerDay: parseInt(g('fMeals'), 10) || 2, schedRaw: g('fSched') };
  },
  // Cambio "de verdad" (alimento, marca, cantidad, unidad o comidas): el plan anterior pasa al historial
  _changes(p, f) {
    if (!p) return [];
    const out = [];
    if (String(p.foodType || '') !== f.foodType) out.push('el alimento');
    if (String(p.brand || '') !== f.brand) out.push('la marca');
    const d0 = this._daily(p), d1 = f.amount * f.mealsPerDay;
    if (Math.abs(d0 - d1) > 0.001 || (p.unit || 'g') !== f.unit) out.push('qty');
    else if ((parseInt(p.mealsPerDay, 10) || 1) !== f.mealsPerDay) out.push('las comidas');
    return out;
  },
  _planDiff() {
    const host = document.getElementById('fDiff'); if (!host) return;
    const p = this._plan, f = this._planForm(), ch = this._changes(p, f);
    const btn = document.getElementById('fSave');
    if (!ch.length) { host.innerHTML = ''; if (btn) btn.innerHTML = Icon.get('check', 17) + ' Guardar plan'; return; }
    const parts = ch.map(c => c === 'qty' ? 'la cantidad' : c);
    const title = 'Cambió ' + (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' y ' + parts[parts.length - 1] : parts[0]);
    const qty = ch.includes('qty') ? `<p class="f3-diff-p">${Units.fmt(this._daily(p))} ${sanitize(p.unit || 'g')} → <b>${Units.fmt(f.amount * f.mealsPerDay)} ${sanitize(f.unit)}</b> al día. ` : '<p class="f3-diff-p">';
    host.innerHTML = `<div class="f3-diff">
      <div class="f3-diff-h">${Icon.get('timeline', 18)}<span>${title}</span></div>
      ${qty}El plan anterior se guardará en el historial de dietas.</p>
      <div class="f3-diff-lab">¿Por qué el cambio? (opcional)</div>
      <div class="c3-chips" role="radiogroup" aria-label="Motivo">${this.REASONS.map(r => `<button type="button" role="radio" aria-checked="${this._reason === r}" class="c3-chip${this._reason === r ? ' on' : ''}" onclick="Feeding.pickReason(this)">${r}</button>`).join('')}</div>
      ${this._reason === 'Otro' ? `<input type="text" id="fReasonTxt" maxlength="80" placeholder="Escribe el motivo" value="${Safe.attr(this._reasonTxt || '')}" oninput="Feeding._reasonTxt=this.value">` : ''}
      <p class="f3-note">Si solo corriges un horario, no se crea un plan nuevo.</p>
    </div>`;
    if (btn) btn.innerHTML = Icon.get('check', 17) + ' Guardar plan nuevo';
  },
  pickReason(btn) {
    const r = btn.textContent;
    this._reason = this._reason === r ? '' : r;
    this._planDiff();
    if (this._reason === 'Otro') setTimeout(() => { const t = document.getElementById('fReasonTxt'); if (t) t.focus(); }, 30);
  },
  async savePlan() {
    const f = this._planForm();
    if (!f.foodType) { markInvalid('fType', 'El tipo de alimento es requerido'); return; }
    const p = this._plan;
    const ch = this._changes(p, f);
    const reason = this._reason === 'Otro' ? sanitize(String(this._reasonTxt || '').trim()).slice(0, 80) || 'Otro' : this._reason;
    showLoading(true);
    try {
      const data = { foodType: f.foodType, brand: f.brand, amount: f.amount, unit: f.unit, mealsPerDay: f.mealsPerDay,
        schedule: f.schedRaw ? f.schedRaw.split(',').map(x => sanitize(x.trim())).filter(Boolean) : [],
        updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
      if (p && ch.length) {
        // El plan anterior pasa al historial y el nuevo empieza hoy
        const from = this._since(p);
        await subRef('feedingPlans').add({ foodType: p.foodType || '', brand: p.brand || '', amount: parseFloat(p.amount) || 0, unit: p.unit || 'g',
          mealsPerDay: parseInt(p.mealsPerDay, 10) || 1, schedule: Array.isArray(p.schedule) ? p.schedule : [], from: from || '',
          to: from === today() ? today() : this._addDays(today(), -1), reason: p.reason || '', createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        data.since = today();
        data.reason = reason || '';
      } else if (!p) {
        data.since = today();
        data.reason = '';
      } else if (!Health._okDate(p.since)) {
        data.since = this._since(p) || today();
      }
      await subRef('feedingPlan').doc('current').set(data, { merge: true });
      if (typeof invalidateCache === 'function') invalidateCache('feedingPlan');
      closeModal();
      showToast(p && ch.length ? 'Plan nuevo guardado' : 'Plan guardado', 'success');
      await this.load();
    } catch(e) { console.error(e); showToast('Error','error'); } finally { showLoading(false); }
  },

  _openLogBase(idx){const d=(typeof idx==='number'&&this._logs[idx])||null;this._editId=d?d.id:null;openModal(d?'Editar comida':'Registrar Comida',`<div class="field"><label>Alimento</label><input type="text" id="flType" placeholder="Ej: Croquetas"></div><div class="field-row"><div class="field"><label>Cantidad</label><input type="number" id="flAmt" placeholder="200" min="0"></div><div class="field"><label>Unidad</label><select id="flUnit"><option>g</option><option>ml</option><option>tazas</option></select></div></div><div class="field"><label>Fecha</label><input type="date" id="flDate" value="${today()}"></div><div class="field"><label>¿Comió todo?</label><select id="flAte"><option value="true">Sí, comió todo</option><option value="false">No comió todo</option></select></div><button class="btn-primary btn-full" onclick="Feeding.saveLog()" style="margin-bottom:16px;">${Icon.get('check',17)} Registrar</button>`);
    if (d) { const dec=(x)=>String(x==null?'':x).replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'"); const set=(id,v)=>{const el=document.getElementById(id);if(el&&v!=null&&v!=='')el.value=v;}; set('flType',dec(d.foodType)); set('flAmt',d.amount); set('flUnit',d.unit); set('flDate',d.date); set('flAte',d.ate===false?'false':'true'); }
  },

  async saveLog(){showLoading(true);try{const data={foodType:sanitize(document.getElementById('flType').value.trim())||'Comida',amount:parseFloat(document.getElementById('flAmt').value)||null,unit:document.getElementById('flUnit').value,date:document.getElementById('flDate').value,ate:document.getElementById('flAte').value==='true'};if(this._editId){await subRef('feedingLog').doc(this._editId).update(data);this._editId=null;}else{data.createdAt=firebase.firestore.FieldValue.serverTimestamp();await subRef('feedingLog').add(data);}closeModal();showToast('Registrado','success');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}},

  delete(id){showConfirm('¿Eliminar?','No se puede deshacer.',async()=>{showLoading(true);try{await subRef('feedingLog').doc(id).delete();showToast('Eliminado','info');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}});},

  openLog(idx) {
    this._openLogBase(idx);
    // Registro nuevo: se propone la ración del plan
    if (typeof idx !== 'number' && this._plan) {
      const p = this._plan, set = (id, v) => { const el = document.getElementById(id); if (el && v != null && v !== '') el.value = v; };
      set('flType', this._dec(p.foodType)); set('flAmt', p.amount || ''); set('flUnit', p.unit);
    }
  },
};

const Care = {
  TYPES:{'Baño':'droplet','Corte de uñas':'scissors','Cepillado':'brush','Limpieza de oídos':'ear','Limpieza dental':'tooth','Otro':'sparkles'},
  SHORT:{'Baño':'Baño','Corte de uñas':'Uñas','Cepillado':'Cepillado','Limpieza de oídos':'Oídos','Limpieza dental':'Dientes','Otro':'Otro'},
  REPEAT:[{k:'0',label:'No'},{k:'7',label:'Semanal'},{k:'14',label:'2 semanas'},{k:'21',label:'3 semanas'},{k:'m1',label:'Mensual'},{k:'x',label:'Otro…'}],
  _docs: [],
  _rows: [],
  _editId: null,
  _rep: null,     // { k, custom, remind } del formulario abierto

  // ── Rutina: { 'Baño': { every: 21, unit: 'day'|'month', remind: true } } en el documento de la mascota ──
  routine() {
    const r = Profile.data && Profile.data.careRoutine;
    const out = {};
    if (r && typeof r === 'object') Object.keys(r).forEach(t => { if (this._validR(r[t])) out[t] = r[t]; });
    return out;
  },
  _validR(x) {
    if (!x || typeof x !== 'object') return false;
    const n = Number(x.every);
    return Number.isInteger(n) && (x.unit === 'month' ? (n >= 1 && n <= 12) : (n >= 1 && n <= 365));
  },
  nextDate(last, r) {
    const d = new Date(last + 'T12:00:00');
    if (r.unit === 'month') {
      const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + Number(r.every));
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else d.setDate(d.getDate() + Number(r.every));
    return localISO(d);
  },
  everyText(r) {
    const n = Number(r.every);
    if (r.unit === 'month') return n === 1 ? 'Cada mes' : 'Cada ' + n + ' meses';
    if (n === 1) return 'Cada día';
    if (n === 7) return 'Cada semana';
    if (n % 7 === 0) return 'Cada ' + (n / 7) + ' semanas';
    return 'Cada ' + n + ' días';
  },
  _daysTo(iso) { return Math.round((new Date(iso + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 86400000); },
  _short(iso) {
    const d = new Date(iso + 'T12:00:00');
    const s = d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
    return d.getFullYear() === new Date().getFullYear() ? s : s + ' ' + d.getFullYear();
  },
  _lastByType(docs) {
    const last = {};
    (docs || []).forEach(d => { if (d.type && Health._okDate(d.date) && (!last[d.type] || d.date > last[d.type].date)) last[d.type] = d; });
    return last;
  },
  // Estado de cada cuidado con rutina (lo usan Cuidados e Inicio)
  statuses(docs) {
    const R = this.routine(), last = this._lastByType(docs);
    return Object.keys(R).map(type => {
      const r = R[type], l = last[type] ? last[type].date : null;
      const next = l ? this.nextDate(l, r) : today();
      return { type, r, last: l, next, days: this._daysTo(next) };
    }).sort((a, b) => a.days - b.days);
  },
  state(days) {
    if (days < 0) {
      const n = -days;
      const t = n < 14 ? (n === 1 ? '1 día' : n + ' días') : n < 60 ? Math.floor(n / 7) + ' semanas' : Math.floor(n / 30) + ' meses';
      return { txt: 'Atrasado ' + t, cls: 'late' };
    }
    if (days === 0) return { txt: 'Hoy', cls: 'today' };
    if (days === 1) return { txt: 'Mañana', cls: 'soon' };
    return { txt: 'En ' + days + ' días', cls: days <= 7 ? 'soon' : 'ok' };
  },

  async render() {
    removeFAB();
    document.getElementById('view-cuidados').innerHTML = `<div class="health2">${wellnessSwitchHTML('cuidados')}<div id="careList">${skeletonList(3)}</div></div>`;
    await this.load();
  },

  async load() {
    const c = document.getElementById('careList'); if (!c) return;
    try {
      const snap = await subRef('care').orderBy('createdAt','desc').limit(50).get();
      const docs = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      this._docs = docs;
      const R = this.routine();
      if (!docs.length && !Object.keys(R).length) {
        c.innerHTML = Empty.html({icon:'droplet',title:'Sin registros de cuidado',text:'Baños, corte de uñas, cepillado y más. Elige cada cuánto toca y te avisamos.',cta:'Registrar primer cuidado',action:'Care.openForm()'});
        return;
      }
      const st = this.statuses(docs);
      const last = this._lastByType(docs);
      const sinRutina = Object.keys(last).filter(t => !R[t]).sort((a, b) => last[b].date.localeCompare(last[a].date));
      this._rows = st.map(s => s.type).concat(sinRutina);

      // Resumen
      const hoy = st.filter(s => s.days === 0).length, tarde = st.filter(s => s.days < 0).length;
      let tone, icon, title, sub;
      if (!st.length) { tone = 'info'; icon = 'calendar'; title = 'Crea su rutina'; sub = 'Elige cada cuánto toca cada cuidado y te avisamos.'; }
      else if (hoy + tarde) {
        tone = tarde ? 'danger' : 'warning'; icon = 'clock';
        title = (hoy + tarde) === 1 ? '1 cuidado pendiente' : (hoy + tarde) + ' cuidados pendientes';
        sub = [hoy ? hoy + (hoy === 1 ? ' toca hoy' : ' tocan hoy') : '', tarde ? tarde + (tarde === 1 ? ' atrasado' : ' atrasados') : ''].filter(Boolean).join(' · ');
      } else { tone = 'success'; icon = 'check'; title = 'Todo al día'; sub = 'Próximo: ' + sanitize(st[0].type) + ' ' + this.state(st[0].days).txt.toLowerCase(); }

      const row = (type, i) => {
        const s = st.find(x => x.type === type);
        const l = last[type] ? last[type].date : null;
        const subTxt = s
          ? this.everyText(s.r) + ' · ' + (s.days > 0 ? 'próximo ' + this._short(s.next) : (l ? 'último ' + this._short(l) : 'sin registros'))
          : 'Sin rutina · último ' + this._short(l);
        const chip = s ? `<span class="c3-st c3-st--${this.state(s.days).cls}">${this.state(s.days).txt}</span>` : '';
        const btn = s
          ? `<button class="c3-done" onclick="event.stopPropagation();Care.markDone(${i})" aria-label="Marcar ${Safe.attr(type)} como hecho hoy">${Icon.get('check', 16)} Hecho</button>`
          : `<button class="c3-prog" onclick="event.stopPropagation();Care.openRoutine(${i})">Programar</button>`;
        return `<div class="c3-row" role="button" tabindex="0" onclick="Care.openRoutine(${i})" onkeydown="if(event.key==='Enter')Care.openRoutine(${i})">
            <span class="c3-ic">${Icon.get(this.TYPES[type] || 'sparkles', 20)}</span>
            <span class="c3-main"><span class="c3-top"><b>${sanitize(type)}</b>${chip}</span><span class="c3-sub">${subTxt}</span></span>
            ${btn}</div>`;
      };

      c.innerHTML = `
        <section class="h2-sum">
          <div class="h2-sum-top">
            <span class="h2-sum-ic is-${tone}">${Icon.get(icon, 24)}</span>
            <div class="h2-sum-info"><div class="h2-sum-title${tone === 'success' ? ' is-success' : ''}">${title}</div><div class="h2-sum-sub">${sub}</div></div>
          </div>
          ${this._rows.length ? `<div class="c3-lab">Su rutina</div><div class="c3-list">${this._rows.map(row).join('')}</div>` : ''}
          <div class="h2-sum-actions is-single">
            <button class="btn-primary" onclick="Care.openForm()">${Icon.get('plus', 18)} Registrar cuidado</button>
          </div>
        </section>
        ${docs.length ? `<h3 class="h2-hist-title">Historial</h3>
        <ul class="h2-list">${docs.map((d, i) => Health.listRow({
          date: d.date, title: sanitize(d.type || 'Cuidado'),
          sub: d.product ? sanitize(d.product) : '', extra: d.notes ? sanitize(d.notes) : '',
          onclick: `Care.openDetail(${i})`,
        })).join('')}</ul>` : ''}`;
    } catch(e) { console.error(e); c.innerHTML='<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>'; }
  },

  // "Hecho": registra el cuidado con la fecha de hoy y calcula el siguiente
  async markDone(i, typeName) {
    const type = typeName || this._rows[i];
    if (!type) return;
    showLoading(true);
    try {
      await subRef('care').add({ type, date: today(), product: '', notes: '', createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (typeof invalidateCache === 'function') invalidateCache('care');
      const r = this.routine()[type];
      showToast(sanitize(type) + ' registrado' + (r ? ' · próximo ' + this._short(this.nextDate(today(), r)) : ''), 'success');
      if (document.getElementById('careList')) await this.load();
      if (typeof Home !== 'undefined' && document.getElementById('upcomingList')) Home.loadUpcoming();
    } catch (e) { console.error(e); showToast('No se pudo registrar', 'error'); }
    finally { showLoading(false); }
  },

  // ── Bloque "Repetir" (formulario y rutina) ──
  _repFrom(r) {
    if (!r) return { k: '0', custom: '', remind: true };
    if (r.unit === 'month' && Number(r.every) === 1) return { k: 'm1', custom: '', remind: r.remind !== false };
    const n = Number(r.every);
    if (r.unit !== 'month' && [7, 14, 21].includes(n)) return { k: String(n), custom: '', remind: r.remind !== false };
    return { k: 'x', custom: r.unit === 'month' ? String(n * 30) : String(n), remind: r.remind !== false };
  },
  _repToR() {
    const p = this._rep || { k: '0' };
    if (p.k === '0') return null;
    if (p.k === 'm1') return { every: 1, unit: 'month', remind: !!p.remind };
    const n = p.k === 'x' ? parseInt(p.custom, 10) : parseInt(p.k, 10);
    if (!(n >= 1 && n <= 365)) return undefined;   // inválido
    return { every: n, unit: 'day', remind: !!p.remind };
  },
  _repHTML(type) {
    const p = this._rep;
    return `<div class="c3-rep" id="cRep">
      <div class="c3-rep-h">${Icon.get('refresh', 18)}<span>Repetir</span></div>
      <div class="c3-chips" role="radiogroup" aria-label="Repetir">${this.REPEAT.map(o => `<button type="button" role="radio" aria-checked="${p.k === o.k}" class="c3-chip${p.k === o.k ? ' on' : ''}" onclick="Care.pickRep('${o.k}')">${o.label}</button>`).join('')}</div>
      ${p.k === 'x' ? `<div class="c3-custom"><span>Cada</span><input type="number" id="cRepN" inputmode="numeric" min="1" max="365" value="${Safe.attr(p.custom)}" placeholder="10" oninput="Care._rep.custom=this.value;Care._repPreview()"><span>días</span></div>` : ''}
      <div class="c3-next" id="cRepNext"></div>
      ${p.k !== '0' ? `<label class="gs-switch"><input type="checkbox" ${p.remind ? 'checked' : ''} onchange="Care._rep.remind=this.checked"><span class="gs-switch-ui" aria-hidden="true"></span><span class="gs-switch-txt">Avisarme<small>Aparece en Inicio cuando toque</small></span></label>` : ''}
    </div>`;
  },
  pickRep(k) {
    if (!this._rep) return;
    this._rep.k = k;
    const host = document.getElementById('cRep');
    if (host) host.outerHTML = this._repHTML();
    this._repPreview();
    if (k === 'x') setTimeout(() => { const n = document.getElementById('cRepN'); if (n) n.focus(); }, 30);
  },
  _repPreview() {
    const el = document.getElementById('cRepNext'); if (!el) return;
    const r = this._repToR();
    const type = (document.getElementById('cType') || {}).value || this._routineType || '';
    if (r === null) { el.style.display = 'none'; return; }
    el.style.display = '';
    if (r === undefined) { el.innerHTML = Icon.get('calendar', 18) + '<span>Escribe cada cuántos días (1 a 365)</span>'; return; }
    const base = (document.getElementById('cDate') || {}).value || (this._lastByType(this._docs)[type] || {}).date || today();
    const d = this.nextDate(Health._okDate(base) ? base : today(), r);
    const txt = new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
    const NEXT = { 'Baño': 'Próximo baño', 'Corte de uñas': 'Próximo corte de uñas', 'Cepillado': 'Próximo cepillado', 'Limpieza de oídos': 'Próxima limpieza de oídos', 'Limpieza dental': 'Próxima limpieza dental' };
    el.innerHTML = Icon.get('calendar', 18) + '<span>' + (NEXT[type] || 'Próxima vez') + ': <b>' + sanitize(txt) + '</b></span>';
  },
  async _saveRoutine(type, r) {
    const map = Object.assign({}, this.routine());
    if (r) map[type] = r; else delete map[type];
    await petRef().update({ careRoutine: map });
    Profile.data = Object.assign({}, Profile.data, { careRoutine: map });
  },

  // Programar o cambiar la rutina de un tipo
  openRoutine(i) {
    const type = this._rows[i];
    if (!type) return;
    this._routineType = type;
    const r = this.routine()[type];
    this._rep = this._repFrom(r);
    if (!r) this._rep.k = '21';
    openModal('Rutina: ' + type, `
      <div class="c3-form">
        <p class="c3-intro">Elige cada cuánto toca. La próxima fecha se calcula desde el último registro.</p>
        ${this._repHTML(type)}
        <button class="btn-primary btn-full" onclick="Care.saveRoutine()">${Icon.get('check', 17)} Guardar rutina</button>
        ${r ? `<button class="h2-btn-danger" onclick="Care.saveRoutine(true)">Quitar rutina</button>` : ''}
      </div>`);
    this._repPreview();
  },
  async saveRoutine(remove) {
    const type = this._routineType;
    const r = remove ? null : this._repToR();
    if (r === undefined) { markInvalid('cRepN', 'Escribe un número de días entre 1 y 365'); return; }
    showLoading(true);
    try {
      await this._saveRoutine(type, r);
      closeModal();
      showToast(r ? 'Rutina guardada' : 'Rutina quitada', 'success');
      await this.load();
    } catch (e) { console.error(e); showToast('No se pudo guardar la rutina', 'error'); }
    finally { showLoading(false); }
  },

  openDetail(i) {
    const d = this._docs[i];
    if (!d) return;
    const r = this.routine()[d.type];
    const fields = Health.field('Fecha', Health._okDate(d.date) ? formatDate(d.date) : '') + Health.field('Producto', d.product ? sanitize(d.product) : '') + Health.field('Rutina', r ? this.everyText(r) : '');
    openModal(String(d.type || 'Cuidado'), `
      <div class="h2-detail">
        ${fields ? `<div class="h2-fields">${fields}</div>` : ''}
        ${d.notes ? `<div class="h2-sec-lab">Notas</div><p class="h2-note">${sanitize(d.notes)}</p>` : ''}
        <div class="h2-detail-actions">
          <button class="btn-primary btn-full" onclick="Care.openForm(${i})">${Icon.get('edit', 18)} Editar</button>
          <button class="h2-btn-danger" onclick="closeModal();Care.delete('${Safe.id(d.id)}')">${Icon.get('trash', 18)} Eliminar registro</button>
        </div>
      </div>`);
  },

  openForm(idx){
    const d = (typeof idx === 'number' && this._docs[idx]) || null;
    this._editId = d ? d.id : null;
    const v = (x) => Safe.attr(String(x == null ? '' : x).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'"));
    const tipos = Object.keys(this.TYPES);
    const sel = d && tipos.includes(d.type) ? d.type : (d ? 'Otro' : 'Baño');
    this._rep = this._repFrom(this.routine()[sel]);
    openModal(d ? 'Editar cuidado' : 'Nuevo cuidado', `
      <div class="field"><label id="cTypeLab">Tipo</label>
        <input type="hidden" id="cType" value="${Safe.attr(sel)}">
        <div class="c3-types" role="radiogroup" aria-labelledby="cTypeLab">${tipos.map(t => `<button type="button" role="radio" aria-checked="${t === sel}" class="c3-type${t === sel ? ' on' : ''}" data-t="${Safe.attr(t)}" onclick="Care.pickType(this)">${Icon.get(this.TYPES[t], 20)}<span>${this.SHORT[t]}</span></button>`).join('')}</div></div>
      <div class="field"><label for="cDate">Fecha</label><input type="date" id="cDate" value="${Safe.attr((d && d.date) || today())}" onchange="Care._repPreview()"></div>
      ${this._repHTML(sel)}
      <div class="field"><label for="cProd">Producto (opcional)</label><input type="text" id="cProd" placeholder="Ej: Shampoo + baño de avena" value="${d ? v(d.product) : ''}"></div>
      <div class="field"><label for="cNotes">Notas</label><textarea id="cNotes" placeholder="Observaciones...">${d ? v(d.notes) : ''}</textarea></div>
      <button class="btn-primary btn-full" onclick="Care.save()" style="margin-bottom:16px;">${Icon.get('check',17)} ${d ? 'Actualizar' : 'Guardar'}</button>`);
    this._repPreview();
  },
  pickType(btn) {
    const t = btn.getAttribute('data-t');
    document.getElementById('cType').value = t;
    document.querySelectorAll('.c3-type').forEach(b => { const on = b === btn; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
    this._rep = this._repFrom(this.routine()[t]);
    const host = document.getElementById('cRep');
    if (host) host.outerHTML = this._repHTML(t);
    this._repPreview();
  },

  async save(){
    const type = document.getElementById('cType').value;
    const date = document.getElementById('cDate').value;
    if (!Health._okDate(date)) { markInvalid('cDate', 'Elige una fecha'); return; }
    const r = this._repToR();
    if (r === undefined) { markInvalid('cRepN', 'Escribe un número de días entre 1 y 365'); return; }
    showLoading(true);
    try {
      const data = { type, date, product: sanitize(document.getElementById('cProd').value.trim()), notes: sanitize(document.getElementById('cNotes').value.trim()) };
      if (this._editId) { await subRef('care').doc(this._editId).update(data); this._editId = null; }
      else { data.createdAt = firebase.firestore.FieldValue.serverTimestamp(); await subRef('care').add(data); }
      const old = this.routine()[type];
      if (JSON.stringify(old || null) !== JSON.stringify(r)) await this._saveRoutine(type, r);
      if (typeof invalidateCache === 'function') invalidateCache('care');
      closeModal();
      showToast(r ? 'Guardado · próximo ' + this._short(this.nextDate(date, r)) : 'Registro guardado', 'success');
      await this.load();
    } catch(e) { console.error(e); showToast('Error','error'); } finally { showLoading(false); }
  },

  delete(id){showConfirm('¿Eliminar?','No se puede deshacer.',async()=>{showLoading(true);try{await subRef('care').doc(id).delete();if(typeof invalidateCache==='function')invalidateCache('care');showToast('Eliminado','info');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}});},
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📸 Album — Álbum con visor y borrado
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const Album = {
  photos: [],
  currentIndex: 0,

  async render() {
    removeFAB();
    document.getElementById('view-album').innerHTML = `
      <div class="album2">
        <div class="p2-title-row">
          <div>
            <h2 class="p2-title">Álbum de ${sanitize(Profile.data?.name||'tu mascota')}</h2>
            <div class="p2-sub" id="albumCount"></div>
          </div>
          <button class="a2-add" onclick="document.getElementById('albumInput').click()" aria-label="Añadir foto">${Icon.get('plus', 22)}</button>
        </div>
        <div class="a2-tools" role="group" aria-label="Herramientas del álbum">
          <button type="button" class="a2-tool" onclick="Album.openCompare()">${Icon.get('compare',16)} Comparar</button>
          <button type="button" class="a2-tool" onclick="GrowthAI.showTimeline()">${Icon.get('timeline',16)} Línea de tiempo</button>
          <button type="button" class="a2-tool" onclick="GrowthAI.openStudio()">${Icon.get('sparkles',16)} Growth Studio</button>
        </div>
        <div id="albumFilters"></div>
        <input type="file" id="albumInput" accept="image/*" style="display:none" onchange="Album.handleUpload(event)">
        <div id="albumGrid">${skeletonAlbum(9)}</div>
      </div>
    `;
    await this.load();
  },

  async load() {
    const c = document.getElementById('albumGrid');
    if (!c) return;
    try {
      const snap = await subRef('photos').orderBy('createdAt','desc').limit(60).get();
      if (snap.empty) {
        this.photos = []; this._shown = [];
        const fb = document.getElementById('albumFilters'); if (fb) fb.innerHTML = '';
        c.innerHTML = Empty.html({icon:'image',title:'Tu álbum está esperando su primera foto',text:'Sube fotos cada mes y la IA analizará cómo crece.',cta:'Añadir foto',action:"document.getElementById('albumInput').click()"});
        const cnt = document.getElementById('albumCount'); if (cnt) cnt.textContent = '';
        return;
      }
      const all = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      // Orden de la cuadrícula: meses de más nuevo a más antiguo; dentro del mes, como se subieron
      const groups = {};
      all.forEach(p => { const m = (p.date||'').slice(0,7) || localISO().slice(0,7); (groups[m] = groups[m] || []).push(p); });
      this.photos = Object.keys(groups).sort((x, y) => y.localeCompare(x)).flatMap(m => groups[m]);
      this.paint();
    } catch(e) {
      console.error(e);
      c.innerHTML = '<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>';
    }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ⭐ FAVORITAS · ETIQUETAS · FILTROS (v64)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  _f: { fav: false, age: '', year: '', month: '', tags: [] },
  _shown: [],
  AGES: [
    { k: '0-5', label: 'Cachorro · 0–6 meses', short: 'Cachorro', min: 0, max: 5 },
    { k: '6-11', label: '6–12 meses', short: '6–12 meses', min: 6, max: 11 },
    { k: '12-23', label: '1–2 años', short: '1–2 años', min: 12, max: 23 },
    { k: '24+', label: 'Más de 2 años', short: 'Más de 2 años', min: 24, max: 9999 },
  ],
  MONTHS: ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'],

  _monthKey(p) { return (p.date || '').slice(0, 7) || localISO().slice(0, 7); },
  _ageMonths(monthKey) {
    const b = Profile.data && Profile.data.birthDate;
    if (!b || !/^\d{4}-\d{2}/.test(b)) return null;
    const bd = new Date(b.slice(0, 10) + 'T00:00:00');
    const [y, m] = monthKey.split('-').map(Number);
    const n = (y - bd.getFullYear()) * 12 + (m - 1 - bd.getMonth());
    return n < 0 ? null : n;
  },
  _ageText(n) {
    if (n == null) return '';
    if (n < 1) return 'Menos de 1 mes';
    if (n < 12) return n + (n === 1 ? ' mes' : ' meses');
    const y = Math.floor(n / 12), r = n % 12;
    return y + (y === 1 ? ' año' : ' años') + (r ? ' y ' + r + (r === 1 ? ' mes' : ' meses') : '');
  },
  _tagsOf(p) { return Array.isArray(p.tags) ? p.tags.filter(t => typeof t === 'string' && t) : []; },
  _normTag(t) {
    return String(t || '').toLowerCase().replace(/^#+/, '').trim().replace(/\s+/g, '-').replace(/[^a-z0-9áéíóúüñ_-]/g, '').slice(0, 20);
  },
  _match(p, f) {
    f = f || this._f;
    if (f.fav && p.fav !== true) return false;
    const mk = this._monthKey(p);
    if (f.year && mk.slice(0, 4) !== f.year) return false;
    if (f.month && mk.slice(5, 7) !== f.month) return false;
    if (f.age) {
      const a = this.AGES.find(x => x.k === f.age), n = this._ageMonths(mk);
      if (!a || n == null || n < a.min || n > a.max) return false;
    }
    if (f.tags && f.tags.length) { const t = this._tagsOf(p); if (!f.tags.some(x => t.includes(x))) return false; }
    return true;
  },
  _active(f) { f = f || this._f; return !!(f.fav || f.age || f.year || f.month || (f.tags && f.tags.length)); },
  _allTags() {
    const n = {};
    (this.photos || []).forEach(p => this._tagsOf(p).forEach(t => { n[t] = (n[t] || 0) + 1; }));
    return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b)).map(t => ({ t, n: n[t] }));
  },

  paint() {
    const c = document.getElementById('albumGrid');
    if (!c) return;
    const f = this._f;
    this._shown = (this.photos || []).filter(p => this._match(p));
    const favs = (this.photos || []).filter(p => p.fav === true).length;
    const cnt = document.getElementById('albumCount');
    if (cnt) cnt.textContent = this.photos.length + ' foto' + (this.photos.length === 1 ? '' : 's') + (this.photos.length >= 60 ? ' recientes' : '') + (favs ? ' · ' + favs + (favs === 1 ? ' favorita' : ' favoritas') : '');

    // Barra de filtros
    const fb = document.getElementById('albumFilters');
    if (fb) {
      const chip = (label, on, action, icon) => `<button type="button" class="a3-chip${on ? ' on' : ''}" aria-pressed="${on}" onclick="${action}">${icon ? Icon.get(icon, 14) : ''}${label}</button>`;
      const pills = [];
      if (f.fav) pills.push(['Favoritas', "Album.clearOne('fav')"]);
      if (f.age) { const a = this.AGES.find(x => x.k === f.age); pills.push([a ? a.short : f.age, "Album.clearOne('age')"]); }
      if (f.year) pills.push([f.year, "Album.clearOne('year')"]);
      if (f.month) pills.push([this.MONTHS[parseInt(f.month, 10) - 1] || f.month, "Album.clearOne('month')"]);
      (f.tags || []).forEach((t, i) => pills.push(['#' + sanitize(t), `Album.clearOne('tag',${i})`]));
      fb.innerHTML = `<div class="a3-bar" role="group" aria-label="Filtros del álbum">
          ${chip('Todas', !this._active(), 'Album.clearFilters()')}
          ${chip('Favoritas', f.fav, 'Album.toggleFavFilter()', 'star')}
          ${chip('Edad', !!f.age, "Album.openFilter('age')")}
          ${chip('Año', !!(f.year || f.month), "Album.openFilter('year')")}
          ${chip('Etiquetas', !!(f.tags && f.tags.length), "Album.openFilter('tags')", 'tag')}
        </div>
        ${pills.length ? `<div class="a3-active"><span class="a3-n">${this._shown.length === 1 ? '1 foto' : this._shown.length + ' fotos'} ·</span>${pills.map(([t, act]) => `<span class="a3-pill">${t}<button type="button" onclick="${act}" aria-label="Quitar filtro ${Safe.attr(t)}">${Icon.get('close', 11)}</button></span>`).join('')}<button type="button" class="a3-clear" onclick="Album.clearFilters()">Limpiar</button></div>` : ''}`;
    }

    if (!this._shown.length) {
      c.innerHTML = `<div class="a3-none">${Icon.get('image', 28)}<b>Ninguna foto coincide</b><span>Prueba con otros filtros.</span><button class="h2-btn-soft" onclick="Album.clearFilters()">Quitar filtros</button></div>`;
      return;
    }
    const groups = [];
    this._shown.forEach((p, idx) => {
      const m = this._monthKey(p);
      let g = groups[groups.length - 1];
      if (!g || g.m !== m) { g = { m, items: [] }; groups.push(g); }
      g.items.push({ p, idx });
    });
    c.innerHTML = groups.map(({ m, items }) => {
      const [y, mo] = m.split('-');
      const l0 = new Date(parseInt(y, 10), parseInt(mo, 10) - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).replace(' de ', ' ');
      const label = l0.charAt(0).toUpperCase() + l0.slice(1);
      const age = this._ageText(this._ageMonths(m));
      return `
        <div class="album-month-header a2-month">
          <span>${label} <small>${items.length} foto${items.length === 1 ? '' : 's'}</small></span>
          ${age ? `<span class="a3-age">${age}</span>` : ''}
        </div>
        <div class="album-grid${items.length >= 3 ? ' a2-feature' : ''}">
          ${items.map(({ p, idx }) => `
            <div class="album-item stagger-item" onclick="Album.openViewer(${idx})">
              <img src="${Safe.url(thumbUrl(p.url, 400))}" alt="${Safe.attr(p.caption||'Foto')}" loading="lazy" decoding="async" onload="this.classList.add('img-loaded')">
              ${p.fav === true ? `<span class="a3-star" aria-label="Favorita">${Icon.get('star', 13)}</span>` : ''}
            </div>`).join('')}
        </div>`;
    }).join('');
  },

  toggleFavFilter() { this._f = Object.assign({}, this._f, { fav: !this._f.fav }); this.paint(); },
  clearFilters() { this._f = { fav: false, age: '', year: '', month: '', tags: [] }; this.paint(); },
  clearOne(k, i) {
    const f = Object.assign({}, this._f, { tags: (this._f.tags || []).slice() });
    if (k === 'tag') f.tags.splice(i, 1); else if (k === 'fav') f.fav = false; else f[k] = '';
    this._f = f; this.paint();
  },
  filterTag(t) {
    this.closeViewer();
    this._f = { fav: false, age: '', year: '', month: '', tags: [t] };
    this.paint();
    const fb = document.getElementById('albumFilters'); if (fb && fb.scrollIntoView) fb.scrollIntoView({ block: 'start', behavior: 'smooth' });
  },

  // Hoja "Filtrar fotos"
  openFilter(focus) {
    this._tmp = JSON.parse(JSON.stringify(this._f));
    openModal('Filtrar fotos', `<div id="a3Sheet"></div>`);
    this._sheet();
    if (focus) setTimeout(() => { const el = document.getElementById('a3s-' + focus); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 60);
  },
  _sheet() {
    const host = document.getElementById('a3Sheet'); if (!host) return;
    const t = this._tmp;
    const chip = (label, on, act) => `<button type="button" class="a3-chip${on ? ' on' : ''}" aria-pressed="${on}" onclick="${act}">${label}</button>`;
    const years = [...new Set((this.photos || []).map(p => this._monthKey(p).slice(0, 4)))].sort().reverse();
    const tags = this._allTags();
    const hasBirth = this._ageMonths(localISO().slice(0, 7)) != null;
    const n = (this.photos || []).filter(p => this._match(p, t)).length;
    host.innerHTML = `
      ${hasBirth ? `<div class="a3-sec" id="a3s-age"><div class="a3-sec-t">Edad</div><div class="a3-chips">${this.AGES.map(a => chip(a.label, t.age === a.k, `Album._set('age','${a.k}')`)).join('')}</div></div>` : ''}
      <div class="a3-sec" id="a3s-year"><div class="a3-sec-t">Año</div><div class="a3-chips">${years.map(y => chip(y, t.year === y, `Album._set('year','${y}')`)).join('')}</div></div>
      <div class="a3-sec"><div class="a3-sec-t">Mes</div><div class="a3-chips">${this.MONTHS.map((m, i) => { const k = String(i + 1).padStart(2, '0'); return chip(m, t.month === k, `Album._set('month','${k}')`); }).join('')}</div></div>
      <div class="a3-sec" id="a3s-tags"><div class="a3-sec-t">Etiquetas</div>${tags.length
        ? `<div class="a3-chips">${tags.map((x, i) => chip('#' + sanitize(x.t) + ' · ' + x.n, t.tags.includes(x.t), `Album._setTag(${i})`)).join('')}</div>`
        : '<p class="a3-hint">Aún no hay etiquetas. Añádelas desde el visor de cada foto.</p>'}</div>
      <label class="gs-switch a3-favsw"><input type="checkbox" ${t.fav ? 'checked' : ''} onchange="Album._set('fav', this.checked)"><span class="gs-switch-ui" aria-hidden="true"></span><span class="gs-switch-txt">Solo favoritas</span></label>
      <div class="a3-sheet-actions">
        <button class="h2-btn-soft" onclick="Album._resetTmp()">Limpiar</button>
        <button class="btn-primary" onclick="Album.applyFilter()" ${n ? '' : 'disabled'}>${n ? (n === 1 ? 'Ver 1 foto' : 'Ver ' + n + ' fotos') : 'Ninguna foto'}</button>
      </div>`;
  },
  _set(k, v) {
    const t = this._tmp; if (!t) return;
    if (k === 'fav') t.fav = !!v; else t[k] = t[k] === v ? '' : v;
    const sc = document.getElementById('modalBody'); const top = sc ? sc.scrollTop : 0;
    this._sheet(); if (sc) sc.scrollTop = top;
  },
  _setTag(i) {
    const x = this._allTags()[i]; if (!x || !this._tmp) return;
    const tg = this._tmp.tags, j = tg.indexOf(x.t);
    if (j >= 0) tg.splice(j, 1); else tg.push(x.t);
    const sc = document.getElementById('modalBody'); const top = sc ? sc.scrollTop : 0;
    this._sheet(); if (sc) sc.scrollTop = top;
  },
  _resetTmp() { this._tmp = { fav: false, age: '', year: '', month: '', tags: [] }; this._sheet(); },
  applyFilter() { this._f = this._tmp || this._f; closeModal(); this.paint(); },

  // Favorita y etiquetas desde el visor
  async toggleFav() {
    const p = this._shown[this.currentIndex]; if (!p) return;
    const v = p.fav !== true;
    try {
      await subRef('photos').doc(p.id).update({ fav: v });
      p.fav = v;
      if (typeof invalidateCache === 'function') invalidateCache('photos');
      this._dirty = true;
      this.renderViewer();
      showToast(v ? 'Añadida a favoritas' : 'Quitada de favoritas', v ? 'success' : 'info');
    } catch (e) { console.error(e); showToast('No se pudo guardar', 'error'); }
  },
  editTags(on) { this._tagEdit = on !== false; this.renderViewer(); if (this._tagEdit) setTimeout(() => { const i = document.getElementById('a3TagIn'); if (i) i.focus(); }, 30); },
  async _saveTags(p, tags) {
    await subRef('photos').doc(p.id).update({ tags });
    p.tags = tags;
    if (typeof invalidateCache === 'function') invalidateCache('photos');
    this._dirty = true;
  },
  async addTag(raw) {
    const p = this._shown[this.currentIndex]; if (!p) return;
    const t = this._normTag(raw != null ? raw : (document.getElementById('a3TagIn') || {}).value);
    if (!t) { showToast('Escribe una etiqueta (letras o números)', 'info'); return; }
    const cur = this._tagsOf(p);
    if (cur.includes(t)) { this.editTags(true); return; }
    if (cur.length >= 8) { showToast('Máximo 8 etiquetas por foto', 'info'); return; }
    try { await this._saveTags(p, cur.concat([t])); this.editTags(true); }
    catch (e) { console.error(e); showToast('No se pudo guardar', 'error'); }
  },
  async removeTag(i) {
    const p = this._shown[this.currentIndex]; if (!p) return;
    const cur = this._tagsOf(p); cur.splice(i, 1);
    try { await this._saveTags(p, cur); this.renderViewer(); }
    catch (e) { console.error(e); showToast('No se pudo guardar', 'error'); }
  },
  _viewerInfo(photo) {
    const mk = this._monthKey(photo);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(photo.date || '') ? new Date(photo.date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')
      : (() => { const l = new Date(parseInt(mk.slice(0, 4), 10), parseInt(mk.slice(5, 7), 10) - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).replace(' de ', ' '); return l.charAt(0).toUpperCase() + l.slice(1); })();
    const age = this._ageText(this._ageMonths(mk));
    const tags = this._tagsOf(photo);
    const sug = this._allTags().map(x => x.t).filter(t => !tags.includes(t)).slice(0, 6);
    return `<div class="a3-vinfo">
      ${photo.caption ? `<div class="a3-vcap">${sanitize(photo.caption)}</div>` : ''}
      <div class="a3-vdate">${sanitize(d)}${age ? ' · ' + age : ''}</div>
      <div class="a3-vtags">
        ${tags.map((t, i) => this._tagEdit
          ? `<span class="a3-vtag is-edit">#${sanitize(t)}<button type="button" onclick="Album.removeTag(${i})" aria-label="Quitar etiqueta ${Safe.attr(t)}">${Icon.get('close', 11)}</button></span>`
          : `<button type="button" class="a3-vtag" onclick="Album.filterTag(Album._shown[Album.currentIndex].tags[${i}])">#${sanitize(t)}</button>`).join('')}
        ${this._tagEdit ? '' : `<button type="button" class="a3-vadd" onclick="Album.editTags(true)">${Icon.get('plus', 14)} Etiqueta</button>`}
      </div>
      ${this._tagEdit ? `<div class="a3-tagedit">
        <div class="a3-tagrow"><input id="a3TagIn" type="text" maxlength="24" placeholder="Ej: paseo" autocomplete="off" enterkeyhint="done" onkeydown="if(event.key==='Enter'){event.preventDefault();Album.addTag();}"><button type="button" class="a3-tagok" onclick="Album.addTag()">Añadir</button></div>
        ${sug.length ? `<div class="a3-sug">${sug.map(t => `<button type="button" onclick="Album.addTag('${Safe.attr(t)}')">#${sanitize(t)}</button>`).join('')}</div>` : ''}
        <button type="button" class="a3-tagdone" onclick="Album.editTags(false)">Listo</button>
      </div>` : ''}
    </div>`;
  },

  // ── Abrir visor ──
  openViewer(index) {
    this.currentIndex = index;
    this._tagEdit = false;
    this._dirty = false;
    let viewer = document.getElementById('photoViewer');
    if (!viewer) {
      viewer = document.createElement('div');
      viewer.id = 'photoViewer';
      viewer.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.97);z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;';
      document.body.appendChild(viewer);
    }
    viewer.style.display = 'flex';
    this.renderViewer();
    document.addEventListener('keydown', this._keyHandler);
  },

  _keyHandler(e) {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { if (e.key === 'Escape') Album.editTags(false); return; }
    if (e.key==='ArrowLeft')  Album.prevPhoto();
    if (e.key==='ArrowRight') Album.nextPhoto();
    if (e.key==='Escape')     Album.closeViewer();
  },

  renderViewer() {
    const viewer = document.getElementById('photoViewer');
    if (!viewer) return;
    const photo = this._shown[this.currentIndex];
    if (!photo) return;
    const total = this._shown.length;
    const idx   = this.currentIndex;

    // Dots de navegación (máx 7 para no saturar)
    const showDots = total <= 10;
    const dotsHtml = showDots
      ? this._shown.map((_,i) => `<div style="width:${i===idx?'18px':'6px'};height:6px;border-radius:3px;background:${i===idx?'var(--primary)':'rgba(255,255,255,0.3)'};transition:all 0.3s;"></div>`).join('')
      : `<span style="color:rgba(255,255,255,0.6);font-size:0.82rem;">${idx+1} de ${total}</span>`;

    viewer.innerHTML = `
      <!-- Barra superior -->
      <div style="position:absolute;top:0;left:0;right:0;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;background:linear-gradient(to bottom,rgba(0,0,0,0.85),transparent);z-index:10;">
        <button onclick="Album.closeViewer()" aria-label="Volver" style="width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,0.12);color:#fff;font-size:1.4rem;display:flex;align-items:center;justify-content:center;">${Icon.get('arrowLeft',20)}</button>
        <span style="color:rgba(255,255,255,0.8);font-size:0.82rem;font-weight:600;">${idx+1} / ${total}</span>
        <div style="display:flex;gap:8px;">
          <button onclick="Album.toggleFav()" class="a3-vfav${photo.fav === true ? ' on' : ''}" aria-pressed="${photo.fav === true}" aria-label="${photo.fav === true ? 'Quitar de favoritas' : 'Añadir a favoritas'}" title="Favorita">${Icon.get('star',18)}</button>
          <button onclick="Album.sharePhoto()" style="width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,0.12);color:#fff;font-size:1rem;display:flex;align-items:center;justify-content:center;" title="Compartir foto">${Icon.get('share',17)}</button>
          <button onclick="Album.deletePhoto('${Safe.id(photo.id)}',${idx})" style="width:38px;height:38px;border-radius:50%;background:rgba(var(--danger-rgb),0.2);color:var(--danger);font-size:1rem;display:flex;align-items:center;justify-content:center;" title="Eliminar foto">${Icon.get('trash',17)}</button>
        </div>
      </div>

      <!-- Foto -->
      <div id="photoZoomWrap" style="flex:1;display:flex;align-items:center;justify-content:center;width:100%;padding:70px 12px 12px;overflow:hidden;">
        <img id="viewerImg" src="${Safe.url(optimizedUrl(photo.url, 1200))}" alt="${Safe.attr(photo.caption||'Foto')}"
          style="max-width:100%;max-height:100%;object-fit:contain;border-radius:10px;transition:transform 0.25s ease;touch-action:none;">
      </div>

      <!-- Información, favorita y etiquetas -->
      ${this._viewerInfo(photo)}

      <!-- Navegación inferior -->
      <div style="display:flex;align-items:center;justify-content:center;gap:20px;padding:12px 24px 40px;width:100%;">
        <button onclick="Album.prevPhoto()"
          style="width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,0.1);color:#fff;font-size:1.6rem;display:flex;align-items:center;justify-content:center;${idx===0?'opacity:0.25;pointer-events:none;':''}">‹</button>
        <div style="display:flex;align-items:center;gap:5px;flex:1;justify-content:center;">${dotsHtml}</div>
        <button onclick="Album.nextPhoto()"
          style="width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,0.1);color:#fff;font-size:1.6rem;display:flex;align-items:center;justify-content:center;${idx===total-1?'opacity:0.25;pointer-events:none;':''}">›</button>
      </div>
    `;

    // Configurar zoom e interacciones táctiles
    this.setupViewerInteractions();
  },

  // ── Zoom (doble-tap + pinch) y swipe ──
  setupViewerInteractions() {
    const viewer = document.getElementById('photoViewer');
    const img = document.getElementById('viewerImg');
    if (!viewer || !img) return;

    this._zoom = 1;
    let startX = 0, startDist = 0, startZoom = 1;
    let lastTap = 0;

    // Doble tap para zoom
    img.ontouchend = (e) => {
      const now = Date.now();
      if (now - lastTap < 300 && e.changedTouches.length === 1) {
        // Doble tap
        this._zoom = this._zoom > 1 ? 1 : 2.5;
        img.style.transform = `scale(${this._zoom})`;
        e.preventDefault();
      }
      lastTap = now;
    };

    // Swipe horizontal (solo si no está en zoom) + pinch
    viewer.ontouchstart = (e) => {
      if (e.touches.length === 1) {
        startX = e.touches[0].clientX;
      } else if (e.touches.length === 2) {
        startDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        startZoom = this._zoom;
      }
    };

    viewer.ontouchmove = (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        this._zoom = Math.min(4, Math.max(1, startZoom * (dist / startDist)));
        img.style.transition = 'none';
        img.style.transform = `scale(${this._zoom})`;
      }
    };

    viewer.ontouchend = (e) => {
      img.style.transition = 'transform 0.25s ease';
      // Swipe solo si no hay zoom activo
      if (this._zoom <= 1.05 && e.changedTouches.length === 1) {
        const diff = startX - e.changedTouches[0].clientX;
        if (Math.abs(diff) > 50) { diff > 0 ? Album.nextPhoto() : Album.prevPhoto(); }
      }
    };
  },

  prevPhoto() {
    if (this.currentIndex > 0) { this.currentIndex--; this._tagEdit = false; this.renderViewer(); }
  },
  nextPhoto() {
    if (this.currentIndex < this._shown.length - 1) { this.currentIndex++; this._tagEdit = false; this.renderViewer(); }
  },

  closeViewer() {
    document.removeEventListener('keydown', this._keyHandler);
    const v = document.getElementById('photoViewer');
    if (v) v.style.display = 'none';
    this._tagEdit = false;
    if (this._dirty) { this._dirty = false; this.paint(); }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ⚖️ COMPARACIÓN ANTES / DESPUÉS (Fase 5)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  openCompare() {
    if (!this.photos || this.photos.length < 2) {
      showToast('Necesitas al menos 2 fotos para comparar', 'info');
      return;
    }
    this._compareA = null;
    this._compareB = null;

    // Ordenar de más antigua a más reciente por la FECHA de la foto (la que ve el usuario);
    // si dos fotos tienen la misma fecha, desempata el orden en que se subieron.
    const sorted = [...this.photos].sort((a,b) => {
      const da = a.date || '', db = b.date || '';
      if (da !== db) return da < db ? -1 : 1;
      const ta = a.createdAt?.toMillis?.() || 0;
      const tb = b.createdAt?.toMillis?.() || 0;
      return ta - tb;
    });

    openModal('Comparar crecimiento', `
      <div class="compare-intro">
        Elige dos fotos y desliza para ver el cambio de ${sanitize(Profile.data?.name||'tu mascota')}.
      </div>
      <div class="compare-picker" id="comparePicker">
        ${sorted.map((p, i) => `
          <div class="compare-pick-item" data-url="${Safe.attr(p.url)}" data-date="${Safe.attr(p.date||'')}" onclick="Album.pickCompare(this)">
            <img src="${Safe.url(thumbUrl(p.url, 200))}" alt="Foto" loading="lazy">
            <div class="compare-pick-check">${Icon.get('check',12)}</div>
          </div>
        `).join('')}
      </div>
      <div id="compareResult"></div>
      <button class="btn-outline btn-full" id="compareBtn" onclick="Album.showCompare()"
        style="margin-top:14px;margin-bottom:16px;opacity:0.5;pointer-events:none;">
        Selecciona 2 fotos
      </button>
    `);
  },

  pickCompare(el) {
    const url = el.dataset.url;
    // Si ya está seleccionado, deseleccionar
    if (el.classList.contains('selected')) {
      el.classList.remove('selected');
      if (this._compareA === url) this._compareA = null;
      if (this._compareB === url) this._compareB = null;
    } else {
      // Máximo 2 seleccionados
      if (this._compareA && this._compareB) {
        showToast('Solo puedes comparar 2 fotos. Deselecciona una primero.', 'info');
        return;
      }
      el.classList.add('selected');
      if (!this._compareA) this._compareA = url;
      else this._compareB = url;
    }
    // Actualizar botón
    const btn = document.getElementById('compareBtn');
    if (btn) {
      const ready = this._compareA && this._compareB;
      btn.style.opacity = ready ? '1' : '0.5';
      btn.style.pointerEvents = ready ? 'auto' : 'none';
      btn.innerHTML = ready ? Icon.get('compare',16) + ' Ver comparación' : 'Selecciona 2 fotos';
      btn.className = ready ? 'btn-primary btn-full' : 'btn-outline btn-full';
    }
  },

  showCompare() {
    if (!this._compareA || !this._compareB) return;
    // El selector ya está ordenado de la foto más antigua a la más reciente (por fecha,
    // y por orden de subida si la fecha es igual): la primera elegida es el "antes".
    const items = [...document.querySelectorAll('.compare-pick-item.selected')];
    if (items.length < 2) return;
    const urlA = items[0].dataset.url, urlB = items[1].dataset.url;
    const dateA = items[0].dataset.date || '', dateB = items[1].dataset.date || '';

    const result = document.getElementById('compareResult');
    if (!result) return;
    result.innerHTML = '<div class="compare-view">' + Compare.html({
      before: { url: optimizedUrl(urlA, 900), label: 'Antes',   date: dateA ? formatDate(dateA) : '' },
      after:  { url: optimizedUrl(urlB, 900), label: 'Después', date: dateB ? formatDate(dateB) : '' },
    }) + '</div>';
    result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },

  async deletePhoto(id, idx) {
    showConfirm('¿Eliminar foto?', 'Esta acción no se puede deshacer.', async () => {
      showLoading(true);
      try {
        await subRef('photos').doc(id).delete();
        showToast('Foto eliminada', 'info');
        this.closeViewer();
        await this.load();
      } catch(e) { showToast('Error al eliminar','error'); }
      finally { showLoading(false); }
    });
  },

  async sharePhoto(url, caption) {
    if (url === undefined) { const ph = this._shown && this._shown[this.currentIndex]; url = ph ? ph.url : ''; caption = ph ? (ph.caption || '') : ''; }
    const petName = Profile.data?.name || 'mi mascota';
    // Web Share API (móvil nativo)
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Foto de ${petName} 🐾`,
          text:  caption || `¡Mira a ${petName}! 🐾`,
          url:   url,
        });
        return;
      } catch(e) {
        if (e.name === 'AbortError') return; // usuario canceló
      }
    }
    // Fallback: copiar enlace al portapapeles
    await this.copyPhotoUrl(url);
  },

  async copyPhotoUrl(url) {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Enlace copiado al portapapeles', 'success');
    } catch(e) {
      showToast('No se pudo copiar el enlace', 'error');
    }
  },

  async handleUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Selecciona una imagen válida','error'); return; }
    openModal('Nueva Foto',`<div style="text-align:center;padding:20px;"><div class="load-icon">${Icon.badge('camera','primary',28)}</div><p style="color:var(--text2);">Subiendo imagen...</p></div>`);
    showLoading(true);
    try {
      const url = await uploadToCloudinary(file);
      event.target.value = '';
      document.getElementById('modalBody').innerHTML = `
        <div style="text-align:center;margin-bottom:14px;">
          <img src="${Safe.url(url)}" style="max-height:180px;border-radius:12px;margin:0 auto;object-fit:cover;">
        </div>
        <div class="field"><label>Descripción (opcional)</label><input type="text" id="pCaption" placeholder="Ej: Primer día en el parque"></div>
        <div class="field"><label>Mes</label><input type="month" id="pMonth" value="${today().slice(0,7)}"></div>
        <input type="hidden" id="pUrl" value="${Safe.attr(url)}">
        <button class="btn-primary btn-full" onclick="Album.savePhoto()" style="margin-bottom:16px;">${Icon.get('check',17)} Guardar Foto</button>`;
    } catch(e) { closeModal(); showToast('Error al subir foto','error'); }
    finally { showLoading(false); }
  },

  async savePhoto() {
    showLoading(true);
    try {
      if(typeof invalidateCache==='function')invalidateCache('photos');await subRef('photos').add({
        url: document.getElementById('pUrl').value,
        caption: sanitize(document.getElementById('pCaption').value.trim()),
        date: document.getElementById('pMonth').value,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      closeModal(); showToast('Foto guardada','success');
      await this.load();
    } catch(e) { showToast('Error','error'); }
    finally { showLoading(false); }
  },
};
