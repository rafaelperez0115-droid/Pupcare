// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// calendar.js v1 — Calendario de la mascota
//
// Reúne en una vista mensual lo que ya se registra en la app: vacunas y
// refuerzos, desparasitaciones, visitas al veterinario, medicación y tareas.
// Solo LEE los datos (salvo completar una tarea y crear una tarea nueva con
// los formularios que ya existían). También puede exportar lo que viene al
// calendario del celular (.ics) para tener los avisos allí.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const Calendar = {
  MONTHS: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
  DOW: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],   // la semana empieza en lunes

  // tipo → ícono, nombre y pestaña de Salud a la que lleva
  KINDS: {
    vaccine: { icon: 'syringe',   label: 'Vacunas',         tab: 'vaccines' },
    deworm:  { icon: 'bug',       label: 'Desparasitación', tab: 'dewormings' },
    visit:   { icon: 'hospital',  label: 'Visitas',         tab: 'vetVisits' },
    med:     { icon: 'pill',      label: 'Medicación',      tab: 'medications' },
    task:    { icon: 'clipboard', label: 'Tareas',          tab: null },
  },
  TASK_ICONS: null,   // se toma de Home.TASK_ICONS cuando existe

  _ym: null,       // { y, m } mes que se está viendo (m: 0–11)
  _sel: null,      // día seleccionado (AAAA-MM-DD)
  _ev: [],         // todos los eventos
  _by: {},         // día → eventos
  _back: null,     // si no es null, al guardar una tarea nueva se vuelve al calendario en ese día
  _dirty: false,   // hubo cambios: al cerrar se refresca el inicio

  // ── Utilidades de fecha ──
  _iso(y, m, d) { return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'); },
  // Las notas de las tareas se guardan ya escapadas (&amp;, &lt;, &gt;): se decodifican aquí
  // para escaparlas una sola vez al dibujarlas y para que el .ics lleve el texto real.
  _plain(s) {
    return String(s == null ? '' : s).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  },
  _ok(s) {   // AAAA-MM-DD y además un día que existe (rechaza 2026-13-45)
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    return this._iso(d.getFullYear(), d.getMonth(), d.getDate()) === s;
  },
  _diff(iso, base) { return Math.round((new Date(iso + 'T00:00:00') - new Date(base + 'T00:00:00')) / 86400000); },

  // ━━━━━━━━━━━━━━━ Datos ━━━━━━━━━━━━━━━

  // Convierte los registros de la app en eventos del calendario.
  // data: { vaccines, dewormings, vetVisits, medications, tasks } (cada registro con su id)
  // t: fecha de hoy (AAAA-MM-DD)
  buildEvents(data, t) {
    const ev = [];
    const ok = (s) => this._ok(s);
    const status = (iso, done) => done ? 'done' : iso < t ? 'overdue' : iso === t ? 'today' : 'due';
    const key = (s) => String(s || '').trim().toLowerCase();
    const latest = (rows, kf) => {
      const m = {};
      rows.forEach((r) => { if (ok(r.date)) { const k = kf(r); if (!m[k] || r.date > m[k]) m[k] = r.date; } });
      return m;
    };
    const join = (a) => a.filter(Boolean).join(' · ');

    // Vacunas: la fecha aplicada y el refuerzo. Si ya hay una dosis más nueva de la
    // misma vacuna, ese refuerzo está cumplido y no se muestra como pendiente.
    const vLast = latest(data.vaccines, (r) => key(r.name));
    data.vaccines.forEach((r) => {
      if (ok(r.date)) ev.push({ iso: r.date, kind: 'vaccine', title: r.name || 'Vacuna', sub: join([r.date > t ? 'Programada' : 'Aplicada', r.brand]), status: r.date > t ? 'due' : 'done', id: r.id });
      if (ok(r.nextDate) && !(ok(r.date) && vLast[key(r.name)] > r.date)) {
        ev.push({ iso: r.nextDate, kind: 'vaccine', title: r.name || 'Vacuna', sub: 'Refuerzo programado', status: status(r.nextDate, false), id: r.id });
      }
    });

    const dKey = (r) => key(r.type || r.product);
    const dLast = latest(data.dewormings, dKey);
    data.dewormings.forEach((r) => {
      if (ok(r.date)) ev.push({ iso: r.date, kind: 'deworm', title: r.product || 'Desparasitación', sub: join([r.date > t ? 'Programada' : 'Aplicada', r.type, r.dose]), status: r.date > t ? 'due' : 'done', id: r.id });
      if (ok(r.nextDate) && !(ok(r.date) && dLast[dKey(r)] > r.date)) {
        ev.push({ iso: r.nextDate, kind: 'deworm', title: r.product || 'Desparasitación', sub: join(['Próxima dosis', r.type]), status: status(r.nextDate, false), id: r.id });
      }
    });

    data.vetVisits.forEach((r) => {
      if (ok(r.date)) ev.push({ iso: r.date, kind: 'visit', title: r.reason || 'Consulta', sub: join([r.date > t ? 'Cita programada' : 'Visita', r.vet]), status: r.date > t ? 'due' : 'done', id: r.id });
    });

    data.medications.forEach((r) => {
      if (ok(r.startDate)) ev.push({ iso: r.startDate, kind: 'med', title: r.name || 'Medicamento', sub: join(['Inicio del tratamiento', r.dose, r.frequency]), status: r.startDate > t ? 'due' : 'done', id: r.id });
      if (ok(r.endDate)) ev.push({ iso: r.endDate, kind: 'med', title: r.name || 'Medicamento', sub: 'Fin del tratamiento', status: r.active === false || r.endDate < t ? 'done' : r.endDate === t ? 'today' : 'due', id: r.id });
    });

    const PRIO = { alta: 'Prioridad alta', media: 'Prioridad media', baja: 'Prioridad baja' };
    data.tasks.forEach((r) => {
      if (ok(r.dueDate)) ev.push({ iso: r.dueDate, kind: 'task', title: r.type || 'Tarea', sub: join([r.completed ? 'Completada' : PRIO[r.priority] || '', this._plain(r.notes)]), status: status(r.dueDate, !!r.completed), id: r.id, pending: !r.completed });
    });

    const order = { vaccine: 0, deworm: 1, visit: 2, med: 3, task: 4 };
    ev.sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : order[a.kind] - order[b.kind]));
    return ev;
  },

  async load() {
    const rows = (snap) => ((snap && snap.docs) || []).map((d) => Object.assign({ id: d.id }, d.data()));
    const [v, d, u, m, k] = await Promise.all([
      cachedGet('vaccines'), cachedGet('dewormings'), cachedGet('vetVisits'), cachedGet('medications'),
      subRef('tasks').get().catch(() => ({ docs: [] })),   // sin caché: Inicio también modifica tareas
    ]);
    this._ev = this.buildEvents({ vaccines: rows(v), dewormings: rows(d), vetVisits: rows(u), medications: rows(m), tasks: rows(k) }, today());
    this._by = {};
    this._ev.forEach((e) => { (this._by[e.iso] = this._by[e.iso] || []).push(e); });
  },

  // ━━━━━━━━━━━━━━━ Pantalla ━━━━━━━━━━━━━━━

  async open(iso) {
    if (!PET_ID || !Profile.data) { showToast('Primero registra a tu mascota', 'info'); return; }
    this._back = null;
    const t = today();
    const start = this._ok(iso) ? iso : t;
    this._ym = { y: +start.slice(0, 4), m: +start.slice(5, 7) - 1 };
    this._sel = start;
    openModal('Calendario', '<div style="text-align:center;padding:24px;color:var(--text2);">Cargando...</div>');
    try {
      await this.load();
      this.render();
    } catch (e) {
      console.error('Calendario:', e);
      document.getElementById('modalBody').innerHTML = Empty.html({ icon: 'alert', title: 'No se pudo abrir el calendario', text: 'Revisa tu conexión e inténtalo de nuevo.' });
    }
  },

  render() {
    const body = document.getElementById('modalBody');
    if (!body) return;
    const { y, m } = this._ym;
    const t = today();
    const prefix = y + '-' + String(m + 1).padStart(2, '0');

    // Resumen del mes
    const inMonth = this._ev.filter((e) => e.iso.startsWith(prefix));
    const pend = inMonth.filter((e) => e.status === 'due' || e.status === 'today').length;
    const over = inMonth.filter((e) => e.status === 'overdue').length;
    const chips = [
      pend ? `<span class="cal-chip">${Icon.get('clock', 14)} ${pend} ${pend === 1 ? 'pendiente' : 'pendientes'}</span>` : '',
      over ? `<span class="cal-chip bad">${Icon.get('alert', 14)} ${over} ${over === 1 ? 'vencido' : 'vencidos'}</span>` : '',
      !pend && !over ? `<span class="cal-chip">${Icon.get('check', 14)} Nada pendiente este mes</span>` : '',
    ].join('');

    // Cuadrícula del mes
    const first = (new Date(y, m, 1).getDay() + 6) % 7;   // lunes = 0
    const days = new Date(y, m + 1, 0).getDate();
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<span class="cal-blank"></span>';
    for (let d = 1; d <= days; d++) {
      const iso = this._iso(y, m, d);
      const list = this._by[iso] || [];
      const kinds = [...new Set(list.map((e) => e.kind))];
      const dots = kinds.map((k) => `<i class="cal-dot k-${k}"></i>`).join('');
      const label = d + ' de ' + this.MONTHS[m].toLowerCase() + (list.length ? ', ' + list.length + (list.length === 1 ? ' evento' : ' eventos') : '');
      cells += `<button type="button" class="cal-day${iso === t ? ' is-today' : ''}${iso === this._sel ? ' is-sel' : ''}${list.some((e) => e.status === 'overdue') ? ' has-over' : ''}" onclick="Calendar.select('${iso}')" aria-label="${label}"${iso === this._sel ? ' aria-current="date"' : ''}><span class="cal-num">${d}</span><span class="cal-dots">${dots}</span></button>`;
    }

    const legend = Object.entries(this.KINDS).map(([k, v]) =>
      `<span class="cal-leg"><i class="cal-dot k-${k}"></i>${v.label}</span>`).join('');

    body.innerHTML = `
      <div class="cal-wrap">
        <div class="cal-head">
          <button type="button" class="cal-nav" onclick="Calendar.go(-1)" aria-label="Mes anterior">${Icon.get('chevronDown', 18, 'cal-prev')}</button>
          <div class="cal-title">${this.MONTHS[m]} ${y}</div>
          <button type="button" class="cal-nav" onclick="Calendar.go(1)" aria-label="Mes siguiente">${Icon.get('chevronDown', 18, 'cal-next')}</button>
        </div>
        <div class="cal-sub">
          <div class="cal-chips">${chips}</div>
          <button type="button" class="cal-today-btn" onclick="Calendar.goToday()">Hoy</button>
        </div>
        <div class="cal-dow" aria-hidden="true">${this.DOW.map((d) => `<span>${d}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
        <div class="cal-legend">${legend}</div>
        <div id="calAgenda">${this.agendaHTML()}</div>
      </div>`;
  },

  agendaHTML() {
    const iso = this._sel, t = today();
    const list = this._by[iso] || [];
    const d = new Date(iso + 'T00:00:00');
    let title = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    title = title.charAt(0).toUpperCase() + title.slice(1);
    const rel = iso === t ? 'Hoy' : '';

    const rows = list.map((e) => {
      const k = this.KINDS[e.kind];
      const icon = e.kind === 'task' ? ((Home.TASK_ICONS || {})[e.title] || k.icon) : k.icon;
      const diff = this._diff(e.iso, t);
      let pill;
      if (e.status === 'done') pill = `<span class="cal-pill done">${Icon.get('check', 12)} Hecho</span>`;
      else if (e.status === 'overdue') pill = `<span class="cal-pill bad">${Icon.get('alert', 12)} Hace ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'día' : 'días'}</span>`;
      else if (e.status === 'today') pill = `<span class="cal-pill warn">${Icon.get('clock', 12)} Hoy</span>`;
      else pill = `<span class="cal-pill ${diff <= 7 ? 'warn' : 'ok'}">${Icon.get('clock', 12)} ${diff === 1 ? 'Mañana' : 'En ' + diff + ' días'}</span>`;
      const action = e.kind === 'task'
        ? (e.pending ? `<button type="button" class="cal-ev-act" onclick="Calendar.completeTask('${sanitize(e.id)}')">${Icon.get('check', 15)} Completar</button>` : '')
        : `<button type="button" class="cal-ev-act" onclick="Calendar.goHealth('${e.kind}')">${Icon.get('eye', 15)} Ver en Salud</button>`;
      return `
        <div class="cal-ev k-${e.kind}${e.status === 'done' ? ' is-done' : ''}">
          <span class="cal-ev-ic">${Icon.badge(icon, e.kind === 'task' ? 'task' : this._tone(e.kind), 18)}</span>
          <div class="cal-ev-info">
            <div class="cal-ev-title">${sanitize(e.title)}</div>
            ${e.sub ? `<div class="cal-ev-sub">${sanitize(e.sub)}</div>` : ''}
            <div class="cal-ev-foot">${pill}${action}</div>
          </div>
        </div>`;
    }).join('');

    const upcoming = this._ev.filter((e) => e.iso >= t && (e.status === 'due' || e.status === 'today')).length;
    return `
      <div class="cal-agenda-head">
        <div>
          <div class="cal-agenda-title">${title}</div>
          ${rel ? `<div class="cal-agenda-rel">${rel}</div>` : ''}
        </div>
        <button type="button" class="btn-add" onclick="Calendar.addTask('${iso}')">${Icon.get('plus', 14)} Tarea</button>
      </div>
      ${rows || `<p class="cal-none">Sin eventos este día.</p>`}
      <button type="button" class="btn-outline btn-full cal-export" onclick="Calendar.exportICS()"${upcoming ? '' : ' disabled'}>
        ${Icon.get('download', 16)} Añadir lo próximo al calendario del celular${upcoming ? ' (' + upcoming + ')' : ''}
      </button>
      <p class="cal-hint">Genera un archivo .ics: ábrelo y tu calendario del celular creará los avisos de vacunas, desparasitaciones, citas y tareas.</p>`;
  },

  _tone(kind) { return { vaccine: 'primary', deworm: 'success', visit: 'info', med: 'warning', task: 'task' }[kind] || 'primary'; },

  // ━━━━━━━━━━━━━━━ Acciones ━━━━━━━━━━━━━━━

  select(iso) {
    if (!this._ok(iso)) return;
    this._sel = iso;
    this.render();
    const ag = document.getElementById('calAgenda');
    if (ag && ag.scrollIntoView) { try { ag.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* sin desplazamiento suave */ } }
  },

  go(delta) {
    let { y, m } = this._ym;
    m += delta;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    this._ym = { y, m };
    // Al cambiar de mes se selecciona el día 1 (o hoy si es el mes actual)
    const t = today();
    this._sel = t.startsWith(y + '-' + String(m + 1).padStart(2, '0')) ? t : this._iso(y, m, 1);
    this.render();
  },

  goToday() {
    const t = today();
    this._ym = { y: +t.slice(0, 4), m: +t.slice(5, 7) - 1 };
    this._sel = t;
    this.render();
  },

  // Nueva tarea para el día elegido: usa el formulario de siempre y, al guardar, vuelve aquí
  addTask(iso) {
    this._back = iso;
    Home.openTaskForm(iso);
  },

  async completeTask(id) {
    showLoading(true);
    try {
      await subRef('tasks').doc(id).update({ completed: true, completedAt: firebase.firestore.FieldValue.serverTimestamp() });
      this._dirty = true; Home._quickOrigin = true;
      await this.load();
      this.render();
      showToast('Tarea completada', 'success');
    } catch (e) {
      showToast('No se pudo completar', 'error');
    } finally { showLoading(false); }
  },

  // Lleva a la pestaña de Salud del tipo de evento
  goHealth(kind) {
    const k = this.KINDS[kind];
    if (!k || !k.tab) return;
    closeModal();
    Health.tab = k.tab;
    setTimeout(() => navigate('salud'), 280);
  },

  // ━━━━━━━━━━━━━━━ Exportar a .ics ━━━━━━━━━━━━━━━

  icsText(events, petName, nowDate) {
    const esc = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const enc = new TextEncoder();
    const fold = (line) => {   // líneas de máx. ~75 bytes; las siguientes empiezan con un espacio
      const out = []; let cur = '', n = 0;
      for (const ch of line) {
        const b = enc.encode(ch).length;
        if (n + b > 73) { out.push(cur); cur = ' ' + ch; n = 1 + b; } else { cur += ch; n += b; }
      }
      out.push(cur);
      return out.join('\r\n');
    };
    const compact = (iso) => iso.replace(/-/g, '');
    const nextDay = (iso) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + 1); return compact(this._iso(d.getFullYear(), d.getMonth(), d.getDate())); };
    const nd = nowDate || new Date();
    const stamp = nd.getUTCFullYear() + String(nd.getUTCMonth() + 1).padStart(2, '0') + String(nd.getUTCDate()).padStart(2, '0') + 'T' +
      String(nd.getUTCHours()).padStart(2, '0') + String(nd.getUTCMinutes()).padStart(2, '0') + String(nd.getUTCSeconds()).padStart(2, '0') + 'Z';
    const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PupCare//Calendario//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + esc('PupCare · ' + petName)];
    events.forEach((e) => {
      const k = this.KINDS[e.kind];
      const summary = petName + ' · ' + (e.kind === 'vaccine' ? 'Vacuna: ' : e.kind === 'deworm' ? 'Desparasitación: ' : e.kind === 'med' ? 'Medicación: ' : e.kind === 'visit' ? 'Veterinario: ' : 'Tarea: ') + e.title;
      L.push('BEGIN:VEVENT',
        'UID:' + e.kind + '-' + compact(e.iso) + '-' + slug(e.title) + '-' + slug(e.id) + '@pupcare',
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + compact(e.iso),
        'DTEND;VALUE=DATE:' + nextDay(e.iso),
        'SUMMARY:' + esc(summary),
        'DESCRIPTION:' + esc((e.sub ? e.sub + '. ' : '') + k.label + ' · PupCare'),
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(summary), 'TRIGGER:-PT15H', 'END:VALARM',   // aviso a las 9:00 del día anterior
        'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  },

  exportICS() {
    const t = today();
    const list = this._ev.filter((e) => e.iso >= t && (e.status === 'due' || e.status === 'today'));
    if (!list.length) { showToast('No hay eventos próximos para exportar', 'info'); return; }
    const name = (Profile.data && Profile.data.name) || 'Mascota';
    try {
      const blob = new Blob([this.icsText(list, name)], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'pupcare-calendario-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.ics';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(list.length + (list.length === 1 ? ' evento listo' : ' eventos listos') + ' para tu calendario', 'success');
    } catch (e) {
      console.error('ICS:', e);
      showToast('No se pudo crear el archivo', 'error');
    }
  },
};
