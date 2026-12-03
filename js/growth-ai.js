// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🧠 growth-ai.js — Crecimiento con IA (Fase 5)
//
// Principios:
//  · El progreso es REAL: cada etapa se marca cuando ocurre (fotos cargadas, datos
//    enviados, respuesta recibida). Nada avanza por un temporizador falso.
//  · El informe separa lo OBSERVADO en las fotos, lo MEDIDO (peso/altura que registró
//    el dueño), lo ESTIMADO visualmente y lo que NO SE PUEDE DETERMINAR.
//  · Sin puntajes, sin "% de crecimiento" inventados y sin diagnósticos.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// Error con código: permite mostrar un mensaje claro y decidir si ofrece "Reintentar".
class GrowthError extends Error {
  constructor(code, message, extra) {
    super(message);
    this.name = 'GrowthError';
    this.code = code;
    this.retry = !!(extra && extra.retry);
    this.detail = (extra && extra.detail) || '';
  }
}

const GrowthAI = {

  // ⚠️ URL de tu Worker de Cloudflare

  TIMEOUT_MS: 120000,    // máximo de espera por la respuesta de la IA (el informe completo es más largo)
  MAX_PHOTOS: 3,         // fotos por mes (límite de tamaño de la solicitud)

  STAGES: [
    { id: 'preparing',  label: 'Preparando fotografías' },
    { id: 'sending',    label: 'Enviando información' },
    { id: 'analyzing',  label: 'Analizando imágenes' },
    { id: 'generating', label: 'Generando resultados' },
  ],

  // Estados cualitativos (no son puntajes)
  STATUS: {
    'Normal':         { label: 'Crecimiento normal',   tone: 'success', icon: 'check',    hex: '#34D399' },
    'Acelerado':      { label: 'Crecimiento acelerado', tone: 'warning', icon: 'activity', hex: '#FBBF24' },
    'Lento':          { label: 'Crecimiento lento',    tone: 'info',    icon: 'info',     hex: '#60A5FA' },
    'Estable':        { label: 'Estable',              tone: 'primary', icon: 'scale',    hex: '#A78BFA' },
    'No concluyente': { label: 'No concluyente',       tone: 'neutral', icon: 'alert',    hex: '#B8B8CC' },
  },
  status(key) { return this.STATUS[key] || this.STATUS['No concluyente']; },

  _current: null,        // análisis en curso { cancelled, done, xhr, stage, opts, … }
  _lastMonth: null,      // para "Reintentar"
  _waitTimer: null,
  _cmp: null,            // fotos del comparador del informe
  _tl: null,             // datos de la línea de tiempo

  // ¿Sigue abierto el panel de progreso? (si el usuario lo cerró, avisamos con un aviso)
  _alive() { return !!document.getElementById('aiProgress'); },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ▶️ ANALIZAR UN MES CONTRA EL ANTERIOR
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Estado actual con las fotos de un solo mes (sin comparar)
  analyzeSingle(monthKey) { return this.analyze(monthKey, null, true); },

  async analyze(monthKey, prevKey, single) {
    if (!PET_ID || !Profile.data) {
      showToast('Primero configura el perfil de tu mascota', 'error');
      return;
    }
    if (this._current && !this._current.done) {
      showToast('Ya hay un análisis en curso', 'info');
      this._openProgress(this._current);
      return;
    }
    const prev = single ? null : ((typeof prevKey === 'string' && /^\d{4}-\d{2}$/.test(prevKey) && prevKey < monthKey) ? prevKey : this._prevKey(monthKey));
    const run = { monthKey, prevKey: prev, single: !!single, cancelled: false, done: false, xhr: null, stage: null, opts: {} };
    this._current = run;
    this._lastMonth = monthKey;
    this._lastPrev = prev;
    this._openProgress(run);

    try {
      const out = await this._run(run);
      run.done = true;
      this._clearWait();
      if (run.cancelled) return;
      if (document.getElementById('studio')) this.studioRefresh();
      if (this._alive()) {
        this.showResult(out.result, out.monthKey, out.single ? null : out.prevKey, false, out);
      } else {
        showToast('Análisis de ' + this.monthLabel(out.monthKey) + ' listo. Míralo en el historial.', 'success', 5200);
      }
    } catch (e) {
      run.done = true;
      this._clearWait();
      if (run.cancelled || (e && e.code === 'cancelled')) return;
      const err = this._toError(e);
      console.error('Análisis IA:', err.code, err.message, err.detail || e);
      if (this._alive()) this.showError(err);
      else showToast(err.message, 'error', 5200);
    }
  },

  // Reintentar tras un error recuperable
  retry() {
    if (this._lastMonth) this.analyze(this._lastMonth, this._lastPrev, !this._lastPrev);
    else closeModal();
  },

  // Cancelar desde el panel de progreso
  cancel() {
    const r = this._current;
    if (!r || r.done) { closeModal(); return; }
    r.cancelled = true;
    r.done = true;
    if (r.xhr) { try { r.xhr.abort(); } catch (e) { /* nada */ } }
    this._clearWait();
    closeModal();
    showToast('Análisis cancelado', 'info');
  },

  _check(run) { if (run.cancelled) throw new GrowthError('cancelled', 'Cancelado'); },

  async _run(run) {
    const { monthKey, prevKey } = run;
    this._stage(run, 'preparing', { pct: 2, note: 'Buscando las fotos del álbum' });

    // 1. Fotos de cada mes (mismo agrupamiento que muestra el álbum)
    const all = await this._ensurePhotos();
    this._check(run);
    const cur  = all.filter(p => this._monthOf(p) === monthKey);
    const prev = run.single ? [] : all.filter(p => this._monthOf(p) === prevKey);
    if (!cur.length)  throw new GrowthError('no-photos', 'No hay fotos en este mes para analizar.');
    if (!run.single && !prev.length) throw new GrowthError('no-previous',
      'No hay fotos de ' + this.monthLabel(prevKey) + ' para comparar. Elige otro mes en Growth Studio.');
    const curSel = cur.slice(0, this.MAX_PHOTOS);
    const prevSel = prev.slice(0, this.MAX_PHOTOS);

    // 2. Cargar y reducir las fotos en paralelo (el avance es el número real de fotos listas)
    const total = curSel.length + prevSel.length;
    let done = 0;
    const tick = () => {
      done++;
      this._stage(run, 'preparing', { pct: 2 + Math.round(23 * done / total), note: 'Foto ' + done + ' de ' + total });
    };
    const [prevImgs, curImgs] = await Promise.all([
      run.single ? Promise.resolve([]) : this.loadImages(prevSel, tick),
      this.loadImages(curSel, tick),
    ]);
    this._check(run);
    if ((!run.single && !prevImgs.length) || !curImgs.length) {
      throw new GrowthError('images', 'No se pudieron cargar las fotos. Revisa tu conexión e inténtalo de nuevo.', { retry: true });
    }

    // 3. Medidas que registró el dueño (peso/altura), convertidas a kg y cm
    const measured = await this._measurements(run.single ? '0000-00' : prevKey, monthKey);
    const prevA = await this._lastAnalysis(monthKey);
    this._check(run);

    // 4. Enviar y esperar a la IA (etapas reales)
    const pet = Profile.data;
    const petData = {
      name: pet.name, breed: pet.breed || 'desconocida', sex: pet.sex || 'desconocido',
      ageMonthsPrev: pet.birthDate && !run.single ? this.ageInMonthsAt(pet.birthDate, prevKey) : null,
      ageMonthsCur:  pet.birthDate ? this.ageInMonthsAt(pet.birthDate, monthKey) : null,
      gap: run.single ? '' : this._gapText(prevSel, curSel),
      prevA,
    };
    const body = run.single
      ? this.buildSingleRequest(petData, curImgs.map(i => i.b64), monthKey, measured)
      : this.buildRequest(petData, prevImgs.map(i => i.b64), curImgs.map(i => i.b64), monthKey, prevKey, measured);
    this._stage(run, 'sending', { pct: 25, note: 'Preparando el envío' });
    const data = await this._post(body, run);
    this._check(run);

    // 5. Interpretar la respuesta
    this._stage(run, 'generating', { pct: 92, note: 'Organizando el informe' });
    const text = this._textFrom(data);
    const result = this.normalizeResult(this.parseJSON(text));
    // Datos que pone la app (no la IA): contexto para el informe
    result.ctx = { gap: petData.gap || '', age: this._ageText(petData.ageMonthsCur), breed: pet.breed || '',
      prev: prevA && !run.single ? { month: prevA.month, previousMonth: prevA.previousMonth || '', growthStatus: prevA.growthStatus, single: !!prevA.single } : null };
    const photos = { prev: prevImgs.map(i => i.url), cur: curImgs.map(i => i.url) };

    // 6. Guardar en el historial
    await this.saveAnalysis(monthKey, prevKey, result, photos, measured, run.single);
    this._check(run);
    this._stage(run, 'done', { pct: 100 });
    return { result, monthKey, prevKey, photos, measured, single: run.single };
  },

  _toError(e) {
    if (e instanceof GrowthError) return e;
    if (e instanceof SyntaxError) return new GrowthError('parse', 'La IA respondió, pero el formato no se pudo leer. Inténtalo de nuevo.', { retry: true });
    return new GrowthError('unknown', 'Ocurrió un error inesperado al analizar. Inténtalo de nuevo.', { retry: true, detail: e && e.message });
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🧭 PANEL DE PROGRESO (real)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  progressHTML(run) {
    const sub = this.monthTitle(run.prevKey) + ' → ' + this.monthTitle(run.monthKey);
    return '<div class="ai-progress" id="aiProgress" role="status" aria-live="polite">' +
      '<div class="ai-progress-top">' + Icon.badge('sparkles', 'primary', 26) +
        '<div><h4 class="ai-progress-title">Analizando el crecimiento</h4>' +
        '<p class="ai-progress-sub">' + sanitize(sub) + '</p></div></div>' +
      '<div class="ai-bar" id="aiBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
        '<div class="ai-bar-fill" id="aiBarFill"></div></div>' +
      '<ol class="ai-stages" id="aiStages">' +
        this.STAGES.map(s =>
          '<li class="ai-stage" data-stage="' + s.id + '">' +
            '<span class="ai-stage-dot"></span>' +
            '<span class="ai-stage-text"><span class="ai-stage-label">' + s.label + '</span>' +
            '<span class="ai-stage-note" id="aiNote-' + s.id + '"></span></span></li>').join('') +
      '</ol>' +
      '<p class="ai-wait" id="aiWait" hidden></p>' +
      '<button class="btn-outline btn-full" id="aiCancel" onclick="GrowthAI.cancel()">Cancelar</button>' +
      '<p class="ai-hint">Puedes cerrar esta ventana: el análisis sigue y se guarda en el historial.</p>' +
    '</div>';
  },

  _openProgress(run) {
    openModal('Análisis de crecimiento', this.progressHTML(run));
    if (run.stage) this._stage(run, run.stage, run.opts);
  },

  // Marca una etapa. id: preparing | sending | analyzing | generating | done
  _stage(run, id, o) {
    if (!run || run.cancelled) return;
    o = o || {};
    run.stage = id; run.opts = o;
    const panel = document.getElementById('aiProgress');
    if (!panel) return;

    const order = this.STAGES.map(s => s.id);
    const cur = id === 'done' ? order.length : order.indexOf(id);
    panel.querySelectorAll('.ai-stage').forEach((li, i) => {
      li.classList.toggle('done',   i < cur);
      li.classList.toggle('active', i === cur);
    });

    const fill = document.getElementById('aiBarFill');
    const bar  = document.getElementById('aiBar');
    const pct  = Math.max(0, Math.min(100, o.pct == null ? 0 : o.pct));
    if (fill) fill.style.width = pct + '%';
    if (bar) {
      bar.setAttribute('aria-valuenow', String(Math.round(pct)));
      bar.classList.toggle('ai-bar--wait', id === 'analyzing');
    }

    if (o.note != null && id !== 'done') {
      const n = document.getElementById('aiNote-' + id);
      if (n) n.textContent = o.note;
    }

    // Etapa de espera: no se inventa avance; se muestra el tiempo real transcurrido
    if (id === 'analyzing') this._startWait(run); else this._clearWait();
  },

  _startWait(run) {
    if (this._waitTimer) return;
    run.waitStart = run.waitStart || Date.now();
    const paint = () => {
      const w = document.getElementById('aiWait');
      if (!w) return;
      const s = Math.floor((Date.now() - run.waitStart) / 1000);
      w.hidden = false;
      w.textContent = 'Esperando la respuesta de la IA… ' + s + ' s';
    };
    paint();
    this._waitTimer = setInterval(paint, 1000);
  },
  _clearWait() {
    if (this._waitTimer) { clearInterval(this._waitTimer); this._waitTimer = null; }
    const w = document.getElementById('aiWait');
    if (w) w.hidden = true;
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🖼️ FOTOS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Mismo criterio de mes que el álbum (si una foto no trae fecha, cuenta como de hoy)
  _monthOf(p) { return (p.date || '').slice(0, 7) || localISO().slice(0, 7); },

  _prevKey(monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  },

  async _fetchPhotos(limit) {
    const snap = await subRef('photos').orderBy('createdAt', 'desc').limit(limit).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  },
  async _ensurePhotos() {
    if (typeof Album !== 'undefined' && Album.photos && Album.photos.length) return Album.photos;
    return this._fetchPhotos(60);
  },

  // Carga fotos en paralelo (reducidas a 768 px). onEach se llama al terminar CADA una.
  async loadImages(photos, onEach) {
    const jobs = photos.map(async (p) => {
      let out = null;
      try {
        const b64 = await this.urlToBase64(p.url);
        if (b64) out = { b64, url: p.url };
      } catch (e) { console.warn('No se pudo cargar imagen:', e); }
      if (onEach) onEach();
      return out;
    });
    return (await Promise.all(jobs)).filter(Boolean);
  },

  urlToBase64(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const maxDim = 1024;
          let w = img.width, h = img.height;
          if (w > h && w > maxDim) { h = h * maxDim / w; w = maxDim; }
          else if (h > maxDim) { w = w * maxDim / h; h = maxDim; }
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);
        } catch (e) { reject(e); }
      };
      img.onerror = reject;
      img.src = url.includes('cloudinary') ? url.replace('/upload/', '/upload/w_1024,q_auto/') : url;
    });
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📏 MEDIDAS REGISTRADAS (peso / altura)
  // Se guardan con su unidad; aquí se pasan SIEMPRE a kg y cm antes de enviarlas.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  _series(docs, field, canon) {
    const out = [];
    docs.forEach(d => {
      const x = d.data ? d.data() : d;
      const raw = parseFloat(x[field]);
      if (!(raw > 0)) return;
      let date = x.date || '';
      if (!date && x.recordedAt && x.recordedAt.toDate) { try { date = localISO(x.recordedAt.toDate()); } catch (e) { /* nada */ } }
      if (!date) return;
      const v = canon === 'kg' ? Units.weight(raw, x.unit, 'kg') : Units.height(raw, x.unit, 'cm');
      if (isNaN(v)) return;
      out.push({ date: String(date).slice(0, 10), v: Math.round(v * 100) / 100 });
    });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  },

  async _measurements(prevKey, monthKey) {
    const out = { weight: { prev: null, cur: null }, height: { prev: null, cur: null }, weightSeries: [], heightSeries: [], weightAll: [], heightAll: [] };
    try {
      const [ws, hs] = await Promise.all([
        subRef('weightHistory').orderBy('recordedAt', 'asc').get(),
        subRef('heightHistory').orderBy('recordedAt', 'asc').get().catch(() => ({ docs: [] })),
      ]);
      const W = this._series(ws.docs, 'weight', 'kg');
      const H = this._series(hs.docs, 'height', 'cm');
      const inMonth = (arr, k) => arr.filter(r => r.date.slice(0, 7) === k);
      const last = (arr, k) => { const a = inMonth(arr, k); return a.length ? a[a.length - 1].v : null; };
      out.weightSeries = [...inMonth(W, prevKey), ...inMonth(W, monthKey)];
      out.heightSeries = [...inMonth(H, prevKey), ...inMonth(H, monthKey)];
      // Historial completo hasta el mes analizado (para la curva y el contexto de la IA)
      out.weightAll = W.filter(r => r.date.slice(0, 7) <= monthKey).slice(-24);
      out.heightAll = H.filter(r => r.date.slice(0, 7) <= monthKey).slice(-24);
      out.weight = { prev: last(W, prevKey), cur: last(W, monthKey) };
      out.height = { prev: last(H, prevKey), cur: last(H, monthKey) };
    } catch (e) { console.warn('No se pudieron leer las medidas:', e); }
    return out;
  },

  _hasMeasures(m) {
    return !!(m && ((m.weight && (m.weight.prev != null || m.weight.cur != null)) || (m.height && (m.height.prev != null || m.height.cur != null))));
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📨 SOLICITUD A LA IA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Último análisis guardado hasta ese mes (contexto para "respecto al análisis anterior")
  async _lastAnalysis(monthKey) {
    try {
      const snap = await subRef('growthAnalysis').orderBy('createdAt', 'desc').limit(8).get();
      const d = snap.docs.map(x => x.data()).find(a => a && a.month && a.month <= monthKey && a.growthStatus);
      if (!d) return null;
      let r = {};
      try { r = JSON.parse(d.fullResult || '{}'); } catch (e) { /* nada */ }
      return { month: d.month, previousMonth: d.previousMonth || '', single: !!d.single, growthStatus: d.growthStatus,
        summary: String(d.summary || '').slice(0, 400), zones: (r.zones || []).slice(0, 6).map(z => (z.zone || '') + ': ' + (z.now || '')).join('; ').slice(0, 500) };
    } catch (e) { return null; }
  },

  // Tiempo real entre las fotos comparadas (día exacto si la foto lo tiene; si no, meses)
  _gapText(prevSel, curSel) {
    const d = (p) => String((p && p.date) || '');
    const a = d(prevSel[0]), b = d(curSel[0]);   // las que se muestran primero en el comparador
    if (!a || !b) return '';
    if (a.length >= 10 && b.length >= 10) {
      const A = new Date(a.slice(0, 10) + 'T12:00:00'), B = new Date(b.slice(0, 10) + 'T12:00:00');
      let m = (B.getFullYear() - A.getFullYear()) * 12 + (B.getMonth() - A.getMonth());
      const tmp = new Date(A); tmp.setMonth(tmp.getMonth() + m);
      if (tmp > B) { m--; tmp.setMonth(tmp.getMonth() - 1); }
      const days = Math.round((B - tmp) / 86400000);
      if (m <= 0) return days + (days === 1 ? ' día' : ' días');
      return m + (m === 1 ? ' mes' : ' meses') + (days ? ' y ' + days + (days === 1 ? ' día' : ' días') : '');
    }
    const m = (parseInt(b.slice(0, 4), 10) - parseInt(a.slice(0, 4), 10)) * 12 + (parseInt(b.slice(5, 7), 10) - parseInt(a.slice(5, 7), 10));
    return m > 0 ? 'unos ' + m + (m === 1 ? ' mes' : ' meses') : '';
  },

  // Texto común: datos, medidas, contexto y estructura del informe completo
  _promptCommon(pet, measured, single) {
    const line = (arr, unit) => arr.map(r => '  · ' + r.date + ': ' + r.v + ' ' + unit).join('\n');
    let hist = '';
    if (measured && measured.weightAll && measured.weightAll.length) hist += '- Peso (kg), historial completo:\n' + line(measured.weightAll, 'kg') + '\n';
    if (measured && measured.heightAll && measured.heightAll.length) hist += '- Altura a la cruz (cm), historial completo:\n' + line(measured.heightAll, 'cm') + '\n';
    const prev = pet.prevA
      ? 'ANÁLISIS ANTERIOR GUARDADO (' + (pet.prevA.single ? 'foto de ' + this.monthLabel(pet.prevA.month) : this.monthLabel(pet.prevA.previousMonth) + ' → ' + this.monthLabel(pet.prevA.month)) + '):\n' +
        '- Estado: ' + pet.prevA.growthStatus + '\n- Resumen: ' + (pet.prevA.summary || '—') + (pet.prevA.zones ? '\n- Zonas: ' + pet.prevA.zones : '') + '\n\n'
      : 'No hay análisis anteriores guardados. Deja "vsPrevious" vacío.\n\n';
    return {
      context:
'HISTORIAL DE MEDIDAS REGISTRADAS POR EL DUEÑO (datos MEDIDOS; no los cambies ni los contradigas):\n' + (hist.trim() || 'No hay peso ni altura registrados. No inventes medidas.') + '\n\n' + prev,
      rules:
'REGLAS ESTRICTAS:\n' +
'1. NO diagnostiques enfermedades ni sugieras causas médicas. No hables de dolor, displasia, obesidad ni desnutrición.\n' +
'2. NO uses porcentajes, puntajes ni cifras inventadas. No escribas el símbolo de porcentaje ni "/100".\n' +
'3. Separa lo OBSERVADO en las fotos, lo MEDIDO (solo las medidas de arriba) y el CONTEXTO general de la raza. Nunca presentes el contexto como algo medido en este perro.\n' +
'4. Sé específico y concreto: menciona zonas del cuerpo, formas y diferencias que se ven. Evita frases genéricas como "se ve sano".\n' +
'5. Si algo no se puede ver por el ángulo, la distancia o la luz, dilo en esa zona ("no se aprecia por el ángulo") y baja la certeza.\n' +
'6. "silhouette" describe solo la forma visible (2 a 3 palabras por campo). Si no se aprecia, escribe "No se aprecia".\n' +
'7. "watchNext" son cosas para OBSERVAR o REGISTRAR el próximo mes, no indicaciones médicas.\n' +
'8. Tono cercano, objetivo, sin alarmismo. Escribe en español y usa el nombre del perro.\n\n',
      schema:
'Responde ÚNICAMENTE con un objeto JSON válido (sin markdown ni backticks) con esta estructura exacta:\n' +
'{\n' +
'  "summary": "' + (single ? '3 a 4 frases sobre cómo se ve hoy y cómo encaja con sus medidas y su edad' : '3 a 4 frases: qué cambió, cómo se relaciona con las medidas registradas y qué no se puede afirmar') + '",\n' +
'  "growthStatus": "' + (single ? 'No concluyente' : 'Normal|Acelerado|Lento|Estable|No concluyente') + '",\n' +
'  "confidence": "alta|media|baja",\n' +
'  "photoQuality": { "comparable": ' + (single ? 'false' : 'true') + ', "notes": "' + (single ? 'si la foto sirve como referencia para el próximo mes' : 'qué tan comparables son las fotos (ángulo, distancia, luz, postura)') + '" },\n' +
'  "vsPrevious": "' + (single ? '' : '1 a 2 frases comparando con el análisis anterior guardado (vacío si no hay)') + '",\n' +
'  "developmentStage": { "stage": "cachorro|juvenil|adulto joven|adulto|senior", "note": "1 a 2 frases de lo que suele pasar a esta edad en esta raza o tipo (conocimiento general, no medido)" },\n' +
'  "zones": [ { "zone": "Cabeza", "before": "' + (single ? '' : 'cómo se veía en las fotos anteriores') + '", "now": "cómo se ve ahora", "certainty": "clara|probable|dudosa" } ],\n' +
'  "silhouette": { "waist": "cintura", "ribs": "costillas", "abdomen": "abdomen", "note": "1 frase sobre su contorno, sin diagnosticar" },\n' +
'  "measurementsNote": "1 a 2 frases sobre la tendencia del historial de medidas y cómo encaja con lo que se ve (vacío si no hay medidas)",\n' +
'  "watchNext": ["2 a 4 cosas concretas para observar o registrar el próximo mes"],\n' +
'  "nextPhoto": "1 a 2 frases con un consejo concreto para que la próxima foto sea comparable con estas",\n' +
'  "cannotDetermine": ["lo que no se puede saber con fotos"]\n' +
'}\n' +
'En "zones" incluye, en este orden, las que se puedan ver: Cabeza, Cuello y hombros, Pecho, Lomo y abdomen, Patas, Pelaje.' + (single ? ' Deja "before" vacío.' : ''),
    };
  },

  buildRequest(pet, prevB64, curB64, monthKey, prevKey, measured) {
    const mPrev = this.monthLabel(prevKey), mCur = this.monthLabel(monthKey);
    const c = this._promptCommon(pet, measured, false);
    const promptText = 'Eres un asistente experto en seguimiento del crecimiento canino. Comparas fotografías de dos momentos del mismo perro y escribes un informe completo y concreto para su dueño. Describes lo que se ve; no eres veterinario y no emites diagnósticos.\n\n' +
'DATOS DEL PERRO (los dio el dueño):\n' +
'- Nombre: ' + pet.name + '\n- Raza: ' + pet.breed + '\n- Sexo: ' + pet.sex + '\n' +
'- Edad en ' + mPrev + ': ' + (pet.ageMonthsPrev == null ? 'desconocida' : pet.ageMonthsPrev + ' meses') + '\n' +
'- Edad en ' + mCur + ': ' + (pet.ageMonthsCur == null ? 'desconocida' : pet.ageMonthsCur + ' meses') + '\n' +
(pet.gap ? '- Tiempo entre las fotos: ' + pet.gap + '\n' : '') + '\n' +
c.context +
'Te muestro primero las fotos de ' + mPrev + ' y después las de ' + mCur + '.\n\n' +
c.rules +
'9. Evalúa si las fotos son comparables. Si no lo son, usa comparable=false y growthStatus="No concluyente", pero describe igual cada zona con certeza baja.\n\n' +
c.schema;

    const parts = [{ text: promptText }];
    parts.push({ text: '\n=== FOTOS DE ' + mPrev.toUpperCase() + ' (ANTES) ===' });
    prevB64.forEach(b64 => parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } }));
    parts.push({ text: '\n=== FOTOS DE ' + mCur.toUpperCase() + ' (AHORA) ===' });
    curB64.forEach(b64 => parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } }));
    return { contents: [{ parts }], generationConfig: { temperature: 0.4, maxOutputTokens: 8192, responseMimeType: 'application/json' } };
  },

  // Una sola foto: describe el estado actual y explica que sin una foto anterior no hay evolución
  buildSingleRequest(pet, curB64, monthKey, measured) {
    const mCur = this.monthLabel(monthKey);
    const c = this._promptCommon(pet, measured, true);
    const promptText = 'Eres un asistente experto en seguimiento del crecimiento canino. Te muestro fotografías de UN SOLO momento (' + mCur + ') del mismo perro. Escribe un informe completo de cómo se ve hoy. No hay fotos anteriores, así que NO hables de cambios en el tiempo a partir de las fotos. No eres veterinario y no emites diagnósticos.\n\n' +
'DATOS DEL PERRO (los dio el dueño):\n- Nombre: ' + pet.name + '\n- Raza: ' + pet.breed + '\n- Sexo: ' + pet.sex + '\n' +
'- Edad en ' + mCur + ': ' + (pet.ageMonthsCur == null ? 'desconocida' : pet.ageMonthsCur + ' meses') + '\n\n' +
c.context + c.rules +
'9. "growthStatus" debe ser "No concluyente" y en "cannotDetermine" incluye que la evolución en el tiempo no se puede saber sin una foto anterior.\n\n' +
c.schema;
    const parts = [{ text: promptText }, { text: '\n=== FOTOS DE ' + mCur.toUpperCase() + ' ===' }];
    curB64.forEach(b64 => parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } }));
    return { contents: [{ parts }], generationConfig: { temperature: 0.4, maxOutputTokens: 8192, responseMimeType: 'application/json' } };
  },

  // Envío por XHR: así el progreso de subida es real (fetch no lo expone).
  async _post(body, run) {
    const conToken = async (force) => {
      try { return await aiAuthHeaders(force); }
      catch (e) {
        if (e && e.code === 'no-session') throw new GrowthError('session', e.message, {});
        throw new GrowthError('network', 'No se pudo conectar con el servicio de IA. Revisa tu conexión a internet.', { retry: true });
      }
    };
    try { return await this._postOnce(body, run, await conToken(false)); }
    catch (e) {
      // Token vencido: se pide uno nuevo y se reintenta una sola vez
      if (e instanceof GrowthError && e.code === 'session' && e.http401 && !run.cancelled) {
        return await this._postOnce(body, run, await conToken(true));
      }
      throw e;
    }
  },

  _postOnce(body, run, headers) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      run.xhr = xhr;
      const timer = setTimeout(() => {
        reject(new GrowthError('timeout', 'La IA tardó demasiado en responder. Inténtalo de nuevo en un momento.', { retry: true }));
        try { xhr.abort(); } catch (e) { /* nada */ }
      }, this.TIMEOUT_MS);
      const end = () => clearTimeout(timer);

      xhr.open('POST', aiWorkerUrl(), true);
      Object.keys(headers).forEach((k) => xhr.setRequestHeader(k, headers[k]));
      xhr.responseType = 'text';

      const payload = JSON.stringify(body);
      const mb = (n) => (n / 1048576).toFixed(1);
      if (xhr.upload) {
        xhr.upload.onprogress = (e) => {
          if (!e.lengthComputable) return;
          this._stage(run, 'sending', { pct: 25 + Math.round(25 * e.loaded / e.total), note: mb(e.loaded) + ' de ' + mb(e.total) + ' MB' });
        };
        // Todo enviado: ahora solo queda esperar a la IA (no se inventa avance)
        xhr.upload.onload = () => { if (run.stage !== 'generating') this._stage(run, 'analyzing', { pct: 50, note: 'La IA está comparando las fotos' }); };
      }
      // Llegaron las cabeceras de la respuesta: la IA ya terminó
      xhr.onreadystatechange = () => {
        if (xhr.readyState === 2) this._stage(run, 'generating', { pct: 90, note: 'Recibiendo el resultado' });
      };
      xhr.onload = () => {
        end();
        const text = xhr.responseText || '';
        let data = null;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        if (xhr.status >= 200 && xhr.status < 300) {
          if (!data) return reject(new GrowthError('parse', 'La IA respondió con un formato que no se pudo leer. Inténtalo de nuevo.', { retry: true, detail: text.slice(0, 200) }));
          return resolve(data);
        }
        reject(this._httpError(xhr.status, data, text));
      };
      xhr.onerror = () => { end(); reject(new GrowthError('network', 'No se pudo conectar con el servicio de IA. Revisa tu conexión a internet.', { retry: true })); };
      xhr.onabort = () => { end(); reject(run.cancelled ? new GrowthError('cancelled', 'Cancelado') : new GrowthError('timeout', 'La IA tardó demasiado en responder.', { retry: true })); };
      xhr.send(payload);
    });
  },

  // Traduce el error HTTP / de Gemini a un mensaje claro
  _httpError(status, data, text) {
    const raw = (data && data.error && (data.error.message || data.error)) || (text || '').slice(0, 200) || ('HTTP ' + status);
    const detail = typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (status === 401) {
      const e = new GrowthError('session', 'Tu sesión venció. Cierra sesión y vuelve a entrar para usar la IA.', { detail });
      e.http401 = true; return e;
    }
    if (status === 429 && /minuto/i.test(detail)) {
      return new GrowthError('rate', 'Estás enviando análisis muy seguido. Espera un minuto e inténtalo de nuevo.', { retry: true, detail });
    }
    if (status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(detail)) {
      return new GrowthError('quota', 'Se alcanzó el límite gratuito de la IA por hoy. Inténtalo mañana.', { detail });
    }
    if (status === 403 || /API[_ ]?key/i.test(detail)) {
      return new GrowthError('auth', 'El servicio de IA no está autorizado en este momento. Inténtalo más tarde.', { detail });
    }
    if (status === 404 || /model.*(not found|unavailable)/i.test(detail)) {
      return new GrowthError('model', 'El modelo de IA no está disponible por ahora. Inténtalo más tarde.', { detail });
    }
    if (status >= 500) {
      return new GrowthError('upstream', 'El servicio de IA no respondió bien (error ' + status + '). Inténtalo de nuevo en un momento.', { retry: true, detail });
    }
    if (status === 400 || status === 413) {
      return new GrowthError('request', 'La IA no pudo procesar la solicitud (las fotos pueden ser demasiado pesadas). Prueba con otras fotos.', { detail });
    }
    return new GrowthError('http', 'No se pudo completar el análisis (error ' + status + '). Inténtalo de nuevo.', { retry: true, detail });
  },

  // Extrae el texto de la respuesta de Gemini y detecta bloqueos
  _textFrom(data) {
    if (data && data.error) throw this._httpError(200, data, '');
    const cand = data && data.candidates && data.candidates[0];
    const block = data && data.promptFeedback && data.promptFeedback.blockReason;
    if (block || (cand && cand.finishReason === 'SAFETY')) {
      throw new GrowthError('safety', 'La IA no pudo procesar estas fotos. Prueba con otras imágenes del álbum.');
    }
    if (cand && cand.finishReason === 'MAX_TOKENS') {
      throw new GrowthError('truncated', 'La respuesta de la IA quedó incompleta. Inténtalo de nuevo.', { retry: true });
    }
    const text = ((cand && cand.content && cand.content.parts) || []).map(p => p.text || '').join('');
    if (!text.trim()) throw new GrowthError('empty', 'La IA no devolvió ningún resultado. Inténtalo de nuevo.', { retry: true });
    return text;
  },

  // ── Parseo robusto de JSON ──
  parseJSON(text) {
    const clean = String(text).replace(/```json/gi, '').replace(/```/g, '').trim();
    try { return JSON.parse(clean); } catch (e) { /* seguir */ }
    const a = clean.indexOf('{'), b = clean.lastIndexOf('}');
    if (a !== -1 && b > a) {
      const block = clean.slice(a, b + 1);
      try { return JSON.parse(block); } catch (e) { /* seguir */ }
      try {
        return JSON.parse(block
          .replace(/,\s*}/g, '}')
          .replace(/,\s*]/g, ']')
          .replace(/[“”]/g, '"')
          .replace(/[‘’]/g, "'"));
      } catch (e) { /* seguir */ }
    }
    console.error('Texto que no se pudo interpretar:', text);
    throw new GrowthError('parse', 'La IA respondió, pero el formato no se pudo leer. Inténtalo de nuevo.', { retry: true });
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🧹 NORMALIZAR EL RESULTADO (esquema 2)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Red de seguridad: si la IA ignora la regla y escribe porcentajes o "/100", se quitan.
  cleanText(s) {
    return String(s == null ? '' : s)
      .replace(/(?:\b(?:un|el|del|de|en|al|alrededor de|aproximadamente|cerca de|casi|hasta)\s+)*[~≈+]?\d+(?:[.,]\d+)?\s?(?:%|por ciento)/gi, '')
      .replace(/(?:\bde\s+)?\b\d+\s?\/\s?100\b/gi, '')
      .replace(/\(\s*[,;·-]?\s*\)/g, '')
      .replace(/\s+([,.;:])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
  },

  normalizeResult(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const str = (v, max) => this.cleanText(typeof v === 'string' ? v : (v == null ? '' : String(v))).slice(0, max || 600);
    const arr = (v) => Array.isArray(v) ? v : (v ? [v] : []);
    const lvl = (v, ok, def) => { const s = String(v || '').toLowerCase().trim(); return ok.includes(s) ? s : def; };

    const pq = raw.photoQuality && typeof raw.photoQuality === 'object' ? raw.photoQuality : {};
    const comparable = pq.comparable !== false;

    // Estado: se acepta sin importar mayúsculas; si las fotos no son comparables, no concluyente
    let status = Object.keys(this.STATUS).find(k => k.toLowerCase() === String(raw.growthStatus || '').toLowerCase().trim()) || 'No concluyente';
    if (!comparable) status = 'No concluyente';

    const conf = String(raw.confidence || '').toLowerCase().trim();
    const confidence = ['alta', 'media', 'baja'].includes(conf) ? conf : '';

    const visualChanges = arr(raw.visualChanges).map(c => {
      if (typeof c === 'string') return { area: '', change: str(c, 300), certainty: '' };
      return { area: str(c && c.area, 60), change: str(c && c.change, 300), certainty: lvl(c && c.certainty, ['clara', 'probable', 'dudosa'], '') };
    }).filter(c => c.change).slice(0, 8);

    const estimates = arr(raw.estimates).map(e => {
      if (typeof e === 'string') return { item: '', value: str(e, 200), basis: '' };
      return { item: str(e && e.item, 80), value: str(e && e.value, 200), basis: str(e && e.basis, 240) };
    }).filter(e => e.value || e.item).slice(0, 6);

    const list = (v, n) => arr(v).map(x => str(x, 300)).filter(Boolean).slice(0, n);

    const out = {
      schema: 2,
      summary: str(raw.summary, 500),
      growthStatus: status,
      confidence,
      photoQuality: { comparable, notes: str(pq.notes, 300) },
      visualChanges,
      proportions: str(raw.proportions, 400),
      muscle: str(raw.muscle, 400),
      coat: str(raw.coat, 400),
      measurementsNote: str(raw.measurementsNote, 400),
      estimates,
      cannotDetermine: list(raw.cannotDetermine, 8),
      conclusions: list(raw.conclusions, 5),
      recommendations: list(raw.recommendations, 6),
    };
    // Informe completo (v61)
    const ds = raw.developmentStage && typeof raw.developmentStage === 'object' ? raw.developmentStage : {};
    const STG = ['cachorro', 'juvenil', 'adulto joven', 'adulto', 'senior'];
    const stg = String(ds.stage || '').toLowerCase().trim();
    out.developmentStage = { stage: STG.includes(stg) ? stg : '', note: str(ds.note, 400) };
    out.zones = arr(raw.zones).map(z => z && typeof z === 'object'
      ? { zone: str(z.zone, 40), before: str(z.before, 220), now: str(z.now, 260), certainty: lvl(z.certainty, ['clara', 'probable', 'dudosa'], '') }
      : null).filter(z => z && z.zone && (z.now || z.before)).slice(0, 8);
    const sil = raw.silhouette && typeof raw.silhouette === 'object' ? raw.silhouette : {};
    out.silhouette = { waist: str(sil.waist, 40), ribs: str(sil.ribs, 40), abdomen: str(sil.abdomen, 40), note: str(sil.note, 300) };
    out.vsPrevious = str(raw.vsPrevious, 400);
    out.watchNext = list(raw.watchNext, 4);
    out.nextPhoto = str(raw.nextPhoto, 360);
    out.summary = str(raw.summary, 900);
    if (out.zones.length) out.full = true;
    // Contexto que puso la app al guardar (se conserva al reabrir desde el historial)
    const cx = raw.ctx && typeof raw.ctx === 'object' ? raw.ctx : null;
    if (cx) {
      const p = cx.prev && typeof cx.prev === 'object' ? cx.prev : null;
      const mk = (v) => /^\d{4}-\d{2}$/.test(String(v || '')) ? String(v) : '';
      out.ctx = { gap: str(cx.gap, 40), age: str(cx.age, 40), breed: str(cx.breed, 60),
        prev: p && mk(p.month) ? { month: mk(p.month), previousMonth: mk(p.previousMonth), growthStatus: String(p.growthStatus || ''), single: !!p.single } : null };
    }
    if (!out.summary && !out.visualChanges.length && !out.conclusions.length && !out.zones.length) {
      throw new GrowthError('empty', 'La IA no devolvió un análisis útil. Inténtalo de nuevo.', { retry: true });
    }
    return out;
  },

  // Análisis guardados con la versión anterior (porcentaje, comparación fija)
  fromLegacy(r) {
    const c = (r && r.comparison) || {};
    const rows = [['Tamaño corporal', c.bodySize], ['Crecimiento de cabeza', c.headGrowth], ['Desarrollo del pecho', c.chestDevelopment], ['Postura', c.posture], ['Condición corporal', c.bodyCondition]];
    const changes = [];
    (r.changesDetected || []).forEach(t => changes.push({ area: '', change: t, certainty: '' }));
    rows.forEach(([area, v]) => { if (v) changes.push({ area, change: v, certainty: '' }); });
    return {
      schema: 2, legacy: true,
      summary: r.summary || '',
      growthStatus: r.growthStatus || 'No concluyente',
      confidence: '',
      photoQuality: { comparable: true, notes: '' },
      visualChanges: changes,
      proportions: '', muscle: c.muscleDevelopment || '', coat: c.coat || '',
      measurementsNote: '', estimates: [], cannotDetermine: [], conclusions: [],
      recommendations: r.recommendations || [],
    };
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 💾 HISTORIAL
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async saveAnalysis(monthKey, prevKey, result, photos, measured, single) {
    try {
      const ref = await subRef('growthAnalysis').add({
        schema: 2,
        month: monthKey,
        previousMonth: prevKey || '',
        single: !!single,
        growthStatus: result.growthStatus,
        confidence: result.confidence || '',
        summary: result.summary || '',
        fullResult: JSON.stringify(result),
        photos: JSON.parse(JSON.stringify(photos || { prev: [], cur: [] })),
        measured: JSON.parse(JSON.stringify(measured || {})),
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      return ref.id;
    } catch (e) {
      console.warn('No se pudo guardar el análisis:', e);
      showToast('El análisis se hizo, pero no se pudo guardar en el historial', 'info', 4500);
      return null;
    }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📄 INFORME (tarjetas)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  _tag(kind) {
    const T = {
      observed: ['src-observed', 'Observado en fotos'],
      measured: ['src-measured', 'Medido · registrado por ti'],
      estimate: ['src-estimate', 'Estimación visual'],
      unknown:  ['src-unknown',  'No determinable'],
      ai:       ['src-ai',       'Comentario de la IA'],
      context:  ['src-context',  'Contexto · no medido'],
    };
    const t = T[kind];
    return t ? '<span class="src-tag ' + t[0] + '">' + t[1] + '</span>' : '';
  },

  _card(title, icon, tone, body, tag, cls) {
    return '<section class="rep-card' + (cls ? ' ' + cls : '') + '">' +
      '<header class="rep-head">' + Icon.badge(icon, tone, 18) + '<h4 class="rep-title">' + title + '</h4>' + (tag ? this._tag(tag) : '') + '</header>' +
      body + '</section>';
  },

  _chip(label, tone, icon) {
    return '<span class="ui-chip ui-chip--' + (tone === 'neutral' ? 'plain' : tone) + '">' + (icon ? Icon.get(icon, 13) : '') + sanitize(label) + '</span>';
  },

  // Peso/altura en la unidad que el usuario tiene elegida
  _fmtM(kind, v) {
    const unit = kind === 'weight' ? Units.prefWeight() : Units.prefHeight();
    const x = kind === 'weight' ? Units.weight(v, 'kg', unit) : Units.height(v, 'cm', unit);
    return { n: x, text: Units.fmt(x) + ' ' + unit, unit };
  },
  _delta(kind, a, b) {
    const unit = kind === 'weight' ? Units.prefWeight() : Units.prefHeight();
    const f = kind === 'weight' ? Units.weight.bind(Units) : Units.height.bind(Units);
    const d = f(b, kind === 'weight' ? 'kg' : 'cm', unit) - f(a, kind === 'weight' ? 'kg' : 'cm', unit);
    return (d > 0.049 ? '+' : d < -0.049 ? '−' : '') + Units.fmt(Math.abs(d)) + ' ' + unit;
  },

  measuredCard(m, monthKey, prevKey, note) {
    if (!this._hasMeasures(m)) {
      if (m && m.weightAll && m.weightAll.length >= 2) {
        return this._card('Medidas registradas', 'ruler', 'info',
          '<p class="rep-muted" style="margin-top:0">No hay medidas en estos meses; este es su historial.</p>' +
          '<div class="rep-curve-wrap">' + this.curveSVG(m.weightAll) + '</div>' +
          (note ? '<div class="rep-aside">' + this._tag('ai') + '<p>' + sanitize(note) + '</p></div>' : ''), 'measured');
      }
      return this._card('Medidas registradas', 'ruler', 'info',
        '<p class="rep-muted">No hay peso ni altura registrados en ' + (prevKey === monthKey ? sanitize(this.monthLabel(monthKey)) : sanitize(this.monthLabel(prevKey)) + ' ni en ' + sanitize(this.monthLabel(monthKey))) +
        '. Si los registras, aparecerán aquí como datos medidos.</p>', 'measured');
    }
    const row = (label, kind, pair) => {
      if (!pair || (pair.prev == null && pair.cur == null)) return '';
      if (pair.prev != null && pair.cur != null) {
        return '<div class="med-row"><span class="med-name">' + label + '</span>' +
          '<span class="med-val">' + this._fmtM(kind, pair.prev).text + ' <span class="med-arrow">→</span> ' + this._fmtM(kind, pair.cur).text + '</span>' +
          '<span class="med-delta">' + this._delta(kind, pair.prev, pair.cur) + '</span></div>';
      }
      const k = pair.cur != null ? monthKey : prevKey;
      const v = pair.cur != null ? pair.cur : pair.prev;
      return '<div class="med-row"><span class="med-name">' + label + '</span>' +
        '<span class="med-val">' + this._fmtM(kind, v).text + '</span>' +
        '<span class="med-delta med-delta--na">solo en ' + sanitize(this.monthLabel(k)) + '</span></div>';
    };
    return this._card('Medidas registradas', 'ruler', 'info',
      '<div class="med-list">' + row('Peso', 'weight', m.weight) + row('Altura a la cruz', 'height', m.height) + '</div>' +
      (m.weightAll && m.weightAll.length >= 2 ? '<div class="rep-curve-wrap"><span class="rep-curve-t">Historial de peso</span>' + this.curveSVG(m.weightAll) + '</div>' : '') +
      (note ? '<div class="rep-aside">' + this._tag('ai') + '<p>' + sanitize(note) + '</p></div>' : ''), 'measured');
  },

  // Curva del historial de peso (en la unidad del usuario)
  curveSVG(series) {
    if (!series || series.length < 2) return '';
    const unit = Units.prefWeight();
    const pts = series.map(r => ({ d: r.date, v: Units.weight(r.v, 'kg', unit) }));
    const W = 320, H = 96, P = 14;
    const min = Math.min(...pts.map(p => p.v)), max = Math.max(...pts.map(p => p.v));
    const span = max - min || 1;
    const x = i => P + i * (W - 2 * P) / (pts.length - 1);
    const y = v => H - 20 - (v - min) * (H - 40) / span;
    const iMax = pts.findIndex(p => p.v === max);
    const lbl = new Set([0, pts.length - 1, iMax]);
    const mes = (d) => this.monthTitle(d.slice(0, 7)).slice(0, 3).toLowerCase();
    return '<svg class="rep-curve" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Historial de peso registrado">' +
      '<line x1="0" y1="' + (H - 12) + '" x2="' + W + '" y2="' + (H - 12) + '" class="rc-axis"/>' +
      '<polyline class="rc-line" points="' + pts.map((p, i) => x(i).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' ') + '"/>' +
      pts.map((p, i) => '<circle class="rc-dot' + (i === pts.length - 1 ? ' rc-dot--last' : '') + '" cx="' + x(i).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="' + (i === pts.length - 1 ? 4.5 : 3.2) + '"/>').join('') +
      [...lbl].map(i => '<text class="rc-val' + (i === pts.length - 1 ? ' rc-val--last' : '') + '" x="' + x(i).toFixed(1) + '" y="' + (y(pts[i].v) - 8).toFixed(1) + '" text-anchor="' + (i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle') + '">' + Units.fmt(pts[i].v) + (i === pts.length - 1 ? ' ' + unit : '') + '</text>').join('') +
      '<text class="rc-month" x="' + P + '" y="' + (H - 1) + '" text-anchor="start">' + sanitize(mes(pts[0].d)) + '</text>' +
      '<text class="rc-month" x="' + (W - P) + '" y="' + (H - 1) + '" text-anchor="end">' + sanitize(mes(pts[pts.length - 1].d)) + '</text>' +
    '</svg>';
  },

  // ── Informe completo (v61): secciones nuevas ──
  _fullSections(r, solo, measured, monthKey, prevKey) {
    const ctx = r.ctx || {};
    const certTxt = { clara: 'clara', probable: 'probable', dudosa: 'dudosa' };
    let html = '';

    // Respecto al análisis anterior
    if (!solo && ctx.prev && r.vsPrevious) {
      const a = this.status(ctx.prev.growthStatus), b = this.status(r.growthStatus);
      const rango = ctx.prev.single ? 'Foto de ' + this.monthTitle(ctx.prev.month).replace(/ de \d{4}$/, '').toLowerCase()
        : this.monthTitle(ctx.prev.previousMonth).replace(/ de \d{4}$/, '').slice(0, 3) + ' → ' + this.monthTitle(ctx.prev.month).replace(/ de \d{4}$/, '').slice(0, 3);
      html += this._card('Respecto al análisis anterior', 'timeline', 'primary',
        '<div class="vsp">' +
          '<div class="vsp-box"><span class="vsp-k">' + sanitize(rango) + '</span><span class="vsp-v"><i style="background:' + a.hex + '"></i>' + sanitize(a.label.replace('Crecimiento ', '')) + '</span></div>' +
          Icon.get('chevronRight', 16) +
          '<div class="vsp-box vsp-box--now"><span class="vsp-k">Hoy</span><span class="vsp-v"><i style="background:' + b.hex + '"></i>' + sanitize(b.label.replace('Crecimiento ', '')) + '</span></div>' +
        '</div><p class="rep-p">' + sanitize(r.vsPrevious) + '</p>', '');
    }

    // Etapa de desarrollo
    const ds = r.developmentStage || {};
    if (ds.stage || ds.note) {
      const idx = { 'cachorro': 0, 'juvenil': 1, 'adulto joven': 2, 'adulto': 3, 'senior': 3 }[ds.stage];
      const labels = ['Cachorro', 'Juvenil', 'Adulto joven', ds.stage === 'senior' ? 'Senior' : 'Adulto'];
      const bar = idx == null ? '' :
        '<div class="stg" style="--stg:' + ((idx + 0.5) * 25) + '%"><div class="stg-bar">' + labels.map((l, i) => '<span class="' + (i < idx ? 'is-past' : i === idx ? 'is-now' : '') + '"></span>').join('') + '<b class="stg-mark"></b></div>' +
        '<div class="stg-lbl">' + labels.map((l, i) => '<span class="' + (i === idx ? 'is-now' : '') + '">' + l + '</span>').join('') + '</div></div>';
      const who = [ctx.age, ctx.breed].filter(Boolean).join(' · ');
      html += this._card('Etapa de desarrollo', 'paw', 'info',
        bar + '<p class="rep-p">' + (who ? '<strong>' + sanitize(who) + '.</strong> ' : '') + sanitize(ds.note) + '</p>' +
        '<p class="rep-muted">Información general de la edad y la raza, no medida en tu mascota.</p>', 'context');
    }
    return html;
  },

  _fullObserved(r, solo) {
    let html = '';
    const certTxt = { clara: 'Clara', probable: 'Probable', dudosa: 'Dudosa' };
    if (r.zones && r.zones.length) {
      html += this._card(solo ? 'Cómo se ve, zona por zona' : 'Zona por zona', 'camera', 'primary',
        '<div class="zones">' + r.zones.map(z =>
          '<div class="zone"><div class="zone-top"><span class="zone-name">' + sanitize(z.zone) + '</span>' +
            (z.certainty ? '<span class="obs-cert obs-cert--' + z.certainty + '">' + certTxt[z.certainty] + '</span>' : '') + '</div>' +
            '<dl class="zone-ba">' +
              (!solo && z.before ? '<dt>Antes</dt><dd class="is-before">' + sanitize(z.before) + '</dd>' : '') +
              (z.now ? '<dt>' + (solo ? 'Hoy' : 'Ahora') + '</dt><dd>' + sanitize(z.now) + '</dd>' : '') +
            '</dl></div>').join('') + '</div>', 'observed');
    }
    const s = r.silhouette || {};
    if (s.waist || s.ribs || s.abdomen) {
      const cell = (k, v) => '<div class="sil-cell"><span>' + k + '</span><b>' + sanitize(v || '—') + '</b></div>';
      html += this._card('Silueta (lo que se ve)', 'eye', 'primary',
        '<div class="sil">' + cell('Cintura', s.waist) + cell('Costillas', s.ribs) + cell('Abdomen', s.abdomen) + '</div>' +
        (s.note ? '<p class="rep-p">' + sanitize(s.note) + '</p>' : '') +
        '<p class="rep-muted">Para saber si está en su peso ideal, tu veterinario puede palparlo.</p>', 'observed');
    }
    return html;
  },

  _fullNext(r) {
    let html = '';
    if (r.watchNext && r.watchNext.length) {
      html += this._card('Qué observar el próximo mes', 'calendar', 'primary',
        '<ol class="nx-list">' + r.watchNext.map((t, i) => '<li><span class="nx-n">' + (i + 1) + '</span><span>' + sanitize(t) + '</span></li>').join('') + '</ol>', '');
    }
    if (r.nextPhoto) {
      html += '<section class="rep-card rep-card--tip"><header class="rep-head">' + Icon.badge('camera', 'primary', 18) + '<h4 class="rep-title">Para la próxima foto</h4></header>' +
        '<p class="rep-p">' + sanitize(r.nextPhoto) + '</p>' +
        '<button class="h2-btn-soft rep-tip-btn" onclick="closeModal(); setTimeout(() => GrowthAI.photoOfMonth(), 320)">' + Icon.get('camera', 16) + ' Tomar foto del mes</button></section>';
    }
    return html;
  },

  // Línea corta para el reporte compartible
  _measuredLine(m) {
    if (m && m.weight && m.weight.prev != null && m.weight.cur != null) return this._delta('weight', m.weight.prev, m.weight.cur);
    if (m && m.height && m.height.prev != null && m.height.cur != null) return this._delta('height', m.height.prev, m.height.cur);
    return '';
  },

  // ── Comparador antes/después del informe ──
  compareBlock(photos) {
    const p = photos && photos.prev && photos.cur ? photos : null;
    if (!p || !p.prev.length || !p.cur.length) return '';
    this._cmp = { prev: p.prev, cur: p.cur, bi: 0, ai: 0 };
    return this._card('Antes y después', 'compare', 'primary', '<div id="repCompare">' + this._compareInner() + '</div>', 'observed', 'rep-card--cmp');
  },
  _compareInner() {
    const c = this._cmp;
    if (!c) return '';
    const thumbs = (list, side, sel) => list.length < 2 ? '' :
      '<div class="cmp-thumbs" aria-label="' + (side === 'b' ? 'Fotos de antes' : 'Fotos de después') + '">' +
      list.map((u, i) => '<button type="button" class="cmp-thumb' + (i === sel ? ' active' : '') + '" onclick="GrowthAI.pickCompare(\'' + side + '\',' + i + ')">' +
        '<img src="' + Safe.url(thumbUrl(u, 120)) + '" alt="Foto ' + (i + 1) + '"></button>').join('') + '</div>';
    return Compare.html({
      before: { url: optimizedUrl(c.prev[c.bi], 900), label: 'Antes', date: this.monthTitle(this._cmpPrevKey) },
      after:  { url: optimizedUrl(c.cur[c.ai], 900),  label: 'Después', date: this.monthTitle(this._cmpCurKey) },
    }) + '<div class="cmp-picks">' + thumbs(c.prev, 'b', c.bi) + thumbs(c.cur, 'a', c.ai) + '</div>';
  },
  pickCompare(side, i) {
    if (!this._cmp) return;
    if (side === 'b') this._cmp.bi = i; else this._cmp.ai = i;
    const host = document.getElementById('repCompare');
    if (host) host.innerHTML = this._compareInner();
  },

  // Resumen del análisis del mes anterior (si existe), para ver la evolución
  async _fillPrevious(prevKey, monthKey) {
    try {
      const snap = await subRef('growthAnalysis').where('month', '==', prevKey).get();
      const slot = document.getElementById('repPrev');
      if (!slot || snap.empty) return;
      const docs = snap.docs.map(d => d.data()).sort((a, b) => ((b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0) - (a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0)));
      const a = docs[0];
      const st = this.status(a.growthStatus);
      slot.innerHTML = this._card('Análisis del mes anterior', 'timeline', 'primary',
        '<div class="prev-row"><span class="prev-month">' + sanitize(this.monthTitle(prevKey)) + '</span>' + this._chip(st.label, st.tone, st.icon) + '</div>' +
        (a.summary ? '<p class="rep-muted prev-sum">' + sanitize(a.summary) + '</p>' : ''), '');
    } catch (e) { /* es opcional */ }
  },

  showResult(r, monthKey, prevKey, fromHistory, extra) {
    this._clearWait();
    extra = extra || {};
    r = r && r.schema === 2 ? r : this.fromLegacy(r || {});
    const solo = !prevKey;
    const st = solo ? { label: 'Estado actual', tone: 'info', icon: 'camera', hex: '#60A5FA' } : this.status(r.growthStatus);
    const measured = extra.measured || null;
    this._cmpPrevKey = prevKey; this._cmpCurKey = monthKey;

    const confMap = { alta: 'Confianza alta', media: 'Confianza media', baja: 'Confianza baja' };
    const confTone = { alta: 'success', media: 'warning', baja: 'danger' };

    // Reporte compartible (sin puntaje ni porcentaje)
    if (typeof ShareReport !== 'undefined') {
      const photoCount = extra.photos ? ((extra.photos.prev || []).length + (extra.photos.cur || []).length) : 0;
      ShareReport.remember({
        statusLabel: st.label, statusHex: st.hex, confidence: r.confidence || '',
        summary: r.summary || '',
        monthLabel: solo ? this.monthLabel(monthKey) : this.monthLabel(prevKey) + ' → ' + this.monthLabel(monthKey),
        measuredLine: this._measuredLine(measured), photoCount,
      });
    }

    // 1. Estado + resumen
    const head = '<section class="rep-hero">' +
      '<div class="rep-hero-top">' + this._chip(st.label, st.tone, st.icon) +
        (r.confidence ? this._chip(confMap[r.confidence], confTone[r.confidence]) : '') + '</div>' +
      '<div class="rep-months">' + Icon.get('calendar', 15) + ' ' + (solo ? sanitize(this.monthTitle(monthKey)) + ' · foto actual' : sanitize(this.monthTitle(prevKey)) + ' → ' + sanitize(this.monthTitle(monthKey))) + '</div>' +
      (!solo && r.ctx && r.ctx.gap ? '<div class="rep-gap">' + Icon.get('clock', 14) + ' ' + sanitize(r.ctx.gap) + ' entre fotos</div>' : '') +
      (solo ? '<p class="rep-muted">Sin una foto anterior no se puede saber cómo ha cambiado. Toma la foto del mes y el próximo mes podrás comparar.</p>' : '') +
      (r.summary ? '<p class="rep-summary">' + sanitize(r.summary) + '</p>' : '') +
      (r.growthStatus === 'No concluyente' && r.photoQuality && r.photoQuality.notes ? '<p class="rep-muted">' + sanitize(r.photoQuality.notes) + '</p>' : '') +
      (r.legacy ? '<p class="rep-legacy">' + Icon.get('info', 14) + ' Este análisis se hizo con una versión anterior de PupCare. Ya no se muestran las cifras aproximadas que incluía, porque eran estimaciones visuales y no mediciones.</p>' : '') +
    '</section>';

    // 2. Antes / después
    const cmp = this.compareBlock(extra.photos);

    // 3. Observado
    const obsRows = r.visualChanges.map(c =>
      '<li class="obs-item"><div class="obs-main">' + (c.area ? '<strong>' + sanitize(c.area) + ':</strong> ' : '') + sanitize(c.change) + '</div>' +
      (c.certainty ? '<span class="obs-cert obs-cert--' + c.certainty + '">' + (c.certainty === 'clara' ? 'Clara' : c.certainty === 'dudosa' ? 'Dudosa' : 'Probable') + '</span>' : '') + '</li>').join('');
    const extras = [['Proporciones', r.proportions], ['Musculatura', r.muscle], ['Pelaje', r.coat]].filter(x => x[1])
      .map(x => '<div class="rep-kv"><span>' + x[0] + '</span><p>' + sanitize(x[1]) + '</p></div>').join('');
    const observed = (obsRows || extras)
      ? this._card('Lo que se observa', 'camera', 'primary',
          (obsRows ? '<ul class="obs-list">' + obsRows + '</ul>' : '') + (extras ? '<div class="rep-kvs">' + extras + '</div>' : ''), 'observed')
      : '';

    // 4. Medido
    // Los análisis de la versión anterior no guardaron medidas: no se muestra una tarjeta vacía engañosa
    const measuredHTML = measured ? this.measuredCard(measured, monthKey, prevKey || monthKey, r.measurementsNote) : '';

    // 5. Estimado
    const estimate = r.estimates.length
      ? this._card('Estimaciones visuales', 'bulb', 'warning',
          '<ul class="est-list">' + r.estimates.map(e =>
            '<li class="est-item">' + (e.item ? '<strong>' + sanitize(e.item) + ':</strong> ' : '') + sanitize(e.value) +
            (e.basis ? '<span class="est-basis">Base: ' + sanitize(e.basis) + '</span>' : '') + '</li>').join('') + '</ul>' +
          '<p class="rep-muted">Son aproximaciones hechas a partir de fotos, no mediciones.</p>', 'estimate')
      : '';

    // 6. No determinable
    const dicho = r.cannotDetermine.some(t => /hueso|articulaci|salud interna|diagn|veterinari/i.test(t));
    const unknownItems = dicho ? r.cannotDetermine : r.cannotDetermine.concat(['Salud interna, huesos y articulaciones: eso solo puede evaluarlo un veterinario.']);
    const unknown = this._card('Lo que no se puede determinar', 'alert', 'info',
      '<ul class="rep-list">' + unknownItems.map(t => '<li>' + sanitize(t) + '</li>').join('') + '</ul>', 'unknown');

    // 7. Conclusiones y recomendaciones
    const concl = r.conclusions.length
      ? this._card('Conclusiones', 'check', 'success', '<ul class="rep-list">' + r.conclusions.map(t => '<li>' + sanitize(t) + '</li>').join('') + '</ul>', '') : '';
    const recs = r.recommendations.length
      ? this._card('Recomendaciones', 'note', 'primary', '<ul class="rep-list">' + r.recommendations.map(t => '<li>' + sanitize(t) + '</li>').join('') + '</ul>', '') : '';

    const full = !!(r.full && r.zones && r.zones.length);
    const bodyHTML = full
      ? head + cmp + this._fullSections(r, solo, measured, monthKey, prevKey) + measuredHTML + this._fullObserved(r, solo) + this._fullNext(r) + unknown
      : head + cmp + observed + measuredHTML + estimate + unknown + concl + recs;
    openModal('Análisis de crecimiento',
      '<div class="rep' + (full ? ' rep--full' : '') + '" id="growthReport" data-status="' + sanitize(r.growthStatus) + '">' +
        bodyHTML +
        '<div id="repPrev"></div>' +
        '<div class="rep-disclaimer">' + Icon.get('shield', 18) +
          '<div><strong>Esto no es un diagnóstico.</strong> Lo genera una inteligencia artificial observando fotos y puede equivocarse. ' +
          'No sustituye la opinión de un veterinario: si notas algo que te preocupe en tu mascota, consúltalo.</div></div>' +
        '<button class="btn-share btn-full" onclick="ShareReport.share()">' + Icon.get('share', 18) + ' Compartir reporte' +
          '<span class="btn-share-sub">Instagram · TikTok · WhatsApp</span></button>' +
        '<button class="btn-outline btn-full rep-hist" onclick="GrowthAI.showHistory()">' +
          (fromHistory ? Icon.get('chart', 16) + ' Volver al historial' : Icon.get('chart', 16) + ' Ver historial de análisis') + '</button>' +
      '</div>');
    if (!solo && !(full && r.ctx && r.ctx.prev && r.vsPrevious)) this._fillPrevious(prevKey, monthKey);
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ⚠️ ERRORES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  showError(err) {
    this._clearWait();
    if (!(err instanceof GrowthError)) err = new GrowthError('unknown', typeof err === 'string' ? err : 'No se pudo analizar.');
    const body = document.getElementById('modalBody');
    if (!body) { showToast(err.message, 'error', 5200); return; }
    const titles = {
      'no-photos': 'Faltan fotos', 'no-previous': 'Falta el mes anterior', network: 'Sin conexión', timeout: 'La IA tardó demasiado',
      quota: 'Límite alcanzado', safety: 'No se pudieron procesar las fotos', parse: 'Respuesta ilegible', images: 'No se cargaron las fotos',
    };
    const toAlbum = err.code === 'no-photos' || err.code === 'no-previous' || err.code === 'safety' || err.code === 'request';
    const icon = toAlbum ? 'camera' : 'alert';
    body.innerHTML = '<div class="ai-error" id="aiError" data-code="' + sanitize(err.code) + '">' +
      '<div class="ai-error-ic">' + Icon.badge(icon, err.retry ? 'warning' : 'danger', 28) + '</div>' +
      '<h4 class="ai-error-title">' + (titles[err.code] || 'No se pudo analizar') + '</h4>' +
      '<p class="ai-error-text">' + sanitize(err.message) + '</p>' +
      '<div class="ai-error-actions">' +
        (err.retry ? '<button class="btn-primary btn-full" id="aiRetry" onclick="GrowthAI.retry()">' + Icon.get('sparkles', 16) + ' Reintentar</button>' : '') +
        (toAlbum ? '<button class="btn-primary btn-full" onclick="closeModal();navigate(\'album\')">' + Icon.get('image', 16) + ' Ir al álbum</button>' : '') +
        '<button class="btn-outline btn-full" onclick="closeModal()">Cerrar</button>' +
      '</div></div>';
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📈 HISTORIAL DE ANÁLISIS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async showHistory() {
    openModal('Historial de análisis', '<div class="rep-loading">Cargando…</div>');
    try {
      const snap = await subRef('growthAnalysis').orderBy('month', 'asc').get();
      const body = document.getElementById('modalBody');
      if (!body) return;
      if (snap.empty) {
        body.innerHTML = Empty.html({ icon: 'chart', title: 'Sin análisis todavía', text: 'Sube fotos de dos meses seguidos al álbum y la IA comparará cómo ha crecido.', cta: 'Ir al álbum', action: "closeModal();navigate('album')" });
        return;
      }
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const strip = '<div class="hist-strip" aria-label="Estados por mes">' + items.map(a => {
        const st = this.status(a.growthStatus);
        return '<div class="hist-dot" title="' + sanitize(st.label) + '"><span class="hist-dot-mark" style="background:' + st.hex + '"></span><span class="hist-dot-m">' + sanitize((a.month || '').slice(5) + '/' + (a.month || '').slice(2, 4)) + '</span></div>';
      }).join('') + '</div>';

      const list = [...items].reverse().map(a => {
        const st = this.status(a.growthStatus);
        const legacy = a.schema !== 2;
        const m = a.measured && a.measured.weight ? this._measuredLine(a.measured) : '';
        const thumbs = a.photos && a.photos.cur && a.photos.cur.length
          ? '<div class="hist-thumbs">' + a.photos.cur.slice(0, 3).map(u => '<img src="' + Safe.url(thumbUrl(u, 100)) + '" alt="" loading="lazy">').join('') + '</div>' : '';
        return '<div class="hist-card" onclick="GrowthAI.viewSaved(\'' + Safe.id(a.id) + '\')">' +
          '<div class="hist-top"><span class="hist-month">' + sanitize(this.monthTitle(a.month)) + '</span>' +
          '<button class="hist-del" aria-label="Eliminar análisis" onclick="event.stopPropagation();GrowthAI.deleteSaved(\'' + Safe.id(a.id) + '\')">' + Icon.get('trash', 17) + '</button></div>' +
          '<div class="hist-meta">' + this._chip(st.label, st.tone, st.icon) +
          (m ? '<span class="ui-chip ui-chip--info">' + Icon.get('ruler', 13) + ' Peso registrado ' + sanitize(m) + '</span>' : '') +
          (legacy ? '<span class="ui-chip ui-chip--plain">Formato anterior</span>' : '') + '</div>' +
          (a.summary ? '<p class="hist-sum">' + sanitize(a.summary) + '</p>' : '') + thumbs + '</div>';
      }).join('');

      body.innerHTML = '<div class="hist">' + strip +
        '<div class="hist-actions"><button class="btn-outline btn-sm" onclick="GrowthAI.showTimeline()">' + Icon.get('timeline', 15) + ' Línea de tiempo</button></div>' +
        '<p class="rep-muted hist-hint">Toca un análisis para ver el detalle completo.</p>' + list + '</div>';
    } catch (e) {
      console.error(e);
      const body = document.getElementById('modalBody');
      if (body) body.innerHTML = '<div class="ai-error"><h4 class="ai-error-title">No se pudo cargar el historial</h4><p class="ai-error-text">Revisa tu conexión e inténtalo de nuevo.</p>' +
        '<div class="ai-error-actions"><button class="btn-primary btn-full" onclick="GrowthAI.showHistory()">Reintentar</button></div></div>';
    }
  },

  async viewSaved(docId) {
    openModal('Análisis guardado', '<div class="rep-loading">Cargando…</div>');
    try {
      const doc = await subRef('growthAnalysis').doc(docId).get();
      if (!doc.exists) { this.showError(new GrowthError('missing', 'No se encontró el análisis.')); return; }
      const a = doc.data();
      let raw = null;
      try { raw = a.fullResult ? JSON.parse(a.fullResult) : null; } catch (e) { raw = null; }
      if (!raw) { this.showError(new GrowthError('missing', 'Este análisis no tiene datos completos.')); return; }
      const result = raw.schema === 2 ? this.normalizeResult(raw) : this.fromLegacy(raw);
      this.showResult(result, a.month, a.single ? null : (a.previousMonth || this._prevKey(a.month)), true, { photos: a.photos, measured: a.measured });
    } catch (e) {
      console.error(e);
      this.showError(new GrowthError('network', 'No se pudo abrir el análisis. Revisa tu conexión.', { retry: false }));
    }
  },

  deleteSaved(docId) {
    showConfirm('¿Eliminar este análisis?', 'Se quitará del historial permanentemente.', async () => {
      showLoading(true);
      try {
        await subRef('growthAnalysis').doc(docId).delete();
        showToast('Análisis eliminado', 'info');
        this.showHistory();
      } catch (e) { showToast('No se pudo eliminar', 'error'); }
      finally { showLoading(false); }
    });
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🗓️ LÍNEA DE TIEMPO (fotos + peso + análisis)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async showTimeline() {
    openModal('Línea de tiempo', '<div class="rep-loading">Cargando…</div>');
    try {
      const [photos, ws, hs, ans] = await Promise.all([
        this._fetchPhotos(200),
        subRef('weightHistory').orderBy('recordedAt', 'asc').get(),
        subRef('heightHistory').orderBy('recordedAt', 'asc').get().catch(() => ({ docs: [] })),
        subRef('growthAnalysis').orderBy('month', 'asc').get().catch(() => ({ docs: [] })),
      ]);
      const months = {};
      const get = (k) => months[k] || (months[k] = { key: k, photos: [], weights: [], heights: [], analysis: null });
      photos.forEach(p => get(this._monthOf(p)).photos.push(p.url));
      this._series(ws.docs, 'weight', 'kg').forEach(r => get(r.date.slice(0, 7)).weights.push(r));
      this._series(hs.docs, 'height', 'cm').forEach(r => get(r.date.slice(0, 7)).heights.push(r));
      ans.docs.forEach(d => { const a = { id: d.id, ...d.data() }; get(a.month).analysis = a; });
      this._tl = { months: Object.values(months).sort((a, b) => a.key.localeCompare(b.key)) };
      this.rerenderTimeline();
    } catch (e) {
      console.error(e);
      const body = document.getElementById('modalBody');
      if (body) body.innerHTML = '<div class="ai-error"><h4 class="ai-error-title">No se pudo cargar la línea de tiempo</h4><p class="ai-error-text">Revisa tu conexión e inténtalo de nuevo.</p>' +
        '<div class="ai-error-actions"><button class="btn-primary btn-full" onclick="GrowthAI.showTimeline()">Reintentar</button></div></div>';
    }
  },

  tlPhoto(url) { return '<img class="tl-photo" src="' + Safe.url(thumbUrl(url, 220)) + '" alt="Foto del mes" loading="lazy">'; },

  // Se vuelve a dibujar al cambiar de kg a lb (ver Units.refreshViews)
  rerenderTimeline() {
    const body = document.getElementById('modalBody');
    if (!this._tl || !body) return;
    const pet = Profile.data || {};
    const nodes = [];
    if (pet.birthDate) {
      nodes.push('<li class="tl-node tl-node--birth"><span class="tl-dot">' + Icon.get('cake', 15) + '</span><div class="tl-card">' +
        '<div class="tl-date">' + sanitize(formatDate(pet.birthDate)) + '</div><div class="tl-title">Nacimiento de ' + sanitize(pet.name || 'tu mascota') + '</div></div></li>');
    }
    this._tl.months.forEach(m => {
      const wl = m.weights.length ? m.weights[m.weights.length - 1] : null;
      const hl = m.heights.length ? m.heights[m.heights.length - 1] : null;
      const age = pet.birthDate ? this.ageInMonthsAt(pet.birthDate, m.key) : null;
      const st = m.analysis ? this.status(m.analysis.growthStatus) : null;
      nodes.push('<li class="tl-node"><span class="tl-dot"></span><div class="tl-card">' +
        '<div class="tl-date">' + sanitize(this.monthTitle(m.key)) + (age != null ? ' · ' + age + (age === 1 ? ' mes' : ' meses') : '') + '</div>' +
        (m.photos.length ? '<div class="tl-photos">' + m.photos.slice(0, 3).map(u => this.tlPhoto(u)).join('') +
          (m.photos.length > 3 ? '<span class="tl-more">+' + (m.photos.length - 3) + '</span>' : '') + '</div>' : '') +
        '<div class="tl-facts">' +
          (wl ? '<span class="ui-chip ui-chip--info">' + Icon.get('scale', 13) + ' ' + this._fmtM('weight', wl.v).text + '</span>' : '') +
          (hl ? '<span class="ui-chip ui-chip--info">' + Icon.get('ruler', 13) + ' ' + this._fmtM('height', hl.v).text + '</span>' : '') +
          (st ? '<button type="button" class="tl-an" onclick="GrowthAI.viewSaved(\'' + Safe.id(m.analysis.id) + '\')">' + this._chip(st.label, st.tone, st.icon) + '</button>' : '') +
        '</div></div></li>');
    });
    body.innerHTML = '<div class="tl" id="growthTimeline">' +
      '<div class="tl-units">' + Units.toggleHTML('weight') + Units.toggleHTML('height') + '</div>' +
      (nodes.length > (pet.birthDate ? 1 : 0)
        ? '<ol class="tl-list">' + nodes.join('') + '</ol>'
        : Empty.html({ icon: 'timeline', title: 'Aún no hay momentos', text: 'Sube fotos y registra el peso para ver cómo crece tu mascota mes a mes.', cta: 'Ir al álbum', action: "closeModal();navigate('album')" })) +
    '</div>';
  },


  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PUPCARE GROWTH STUDIO
  // Pantalla completa: portada → antes y ahora → análisis (el informe de siempre).
  // Solo usa datos reales: fotos del álbum, peso/altura registrados y análisis guardados.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  _st: null,   // { months:[{key,photos:[url]}], weights, heights, analyses, cur, prev }

  _ageText(months) {
    if (months == null || isNaN(months)) return '';
    if (months < 12) return months + (months === 1 ? ' mes' : ' meses');
    const y = Math.floor(months / 12), r = months % 12;
    return y + (y === 1 ? ' año' : ' años') + (r ? ' y ' + r + (r === 1 ? ' mes' : ' meses') : '');
  },
  _weightIn(key) {   // último peso registrado ESE mes (no se inventan valores entre meses)
    const w = (this._st.weights || []).filter(r => r.date.slice(0, 7) === key);
    return w.length ? w[w.length - 1] : null;
  },

  async openStudio() {
    if (!PET_ID || !Profile.data) { showToast('Primero configura el perfil de tu mascota', 'error'); return; }
    let el = document.getElementById('studio');
    if (!el) {
      el = document.createElement('div');
      el.id = 'studio';
      el.className = 'studio';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'PupCare Growth Studio');
      document.body.appendChild(el);
      if (typeof lockBodyScroll === 'function') lockBodyScroll();
      this._studioKey = (e) => {
        if (e.key !== 'Escape' || document.getElementById('modal').style.display === 'flex') return;
        if (document.getElementById('gsCam')) { this.closeCamera(); return; }
        if (this._studioView === 'compare') this.studioHome(); else this.closeStudio();
      };
      document.addEventListener('keydown', this._studioKey);
    }
    document.body.classList.add('studio-open');
    el.innerHTML = '<div class="gs-loading">' + skeletonList(3) + '</div>';
    await this.studioRefresh();
  },

  closeStudio() {
    this.closeCamera();
    const el = document.getElementById('studio');
    if (el) { el.remove(); if (typeof unlockBodyScroll === 'function') unlockBodyScroll(); }
    document.body.classList.remove('studio-open');
    if (this._studioKey) { document.removeEventListener('keydown', this._studioKey); this._studioKey = null; }
    this._studioView = null;
  },

  async studioRefresh() {
    try {
      const [photos, ws, hs, ans] = await Promise.all([
        this._fetchPhotos(200),
        subRef('weightHistory').orderBy('recordedAt', 'asc').get(),
        subRef('heightHistory').orderBy('recordedAt', 'asc').get().catch(() => ({ docs: [] })),
        subRef('growthAnalysis').orderBy('month', 'asc').get().catch(() => ({ docs: [] })),
      ]);
      const map = {};
      photos.forEach(p => { const k = this._monthOf(p); if (k) (map[k] = map[k] || []).push(p.url); });
      const months = Object.keys(map).sort().map(k => ({ key: k, photos: map[k] }));
      const prevSt = this._st || {};
      this._st = {
        months,
        weights: this._series(ws.docs, 'weight', 'kg'),
        heights: this._series(hs.docs, 'height', 'cm'),
        analyses: ans.docs.map(d => Object.assign({ id: d.id }, d.data())).reverse(),
        photoCount: photos.length,
        cur: months.length ? months[months.length - 1].key : null,
        prev: prevSt.prev && map[prevSt.prev] ? prevSt.prev : (months.length > 1 ? months[months.length - 2].key : null),
      };
      if (this._studioView === 'compare' && this._st.prev) this.studioCompare(); else this.studioHome();
    } catch (e) {
      console.error(e);
      const el = document.getElementById('studio');
      if (el) el.innerHTML = '<div class="gs-pad"><button class="gs-back" onclick="GrowthAI.closeStudio()" aria-label="Volver">' + Icon.get('arrowLeft', 20) + '</button>' +
        '<div class="ai-error"><h4 class="ai-error-title">No se pudo abrir Growth Studio</h4><p class="ai-error-text">Revisa tu conexión e inténtalo de nuevo.</p>' +
        '<div class="ai-error-actions"><button class="btn-primary btn-full" onclick="GrowthAI.openStudio()">Reintentar</button></div></div></div>';
    }
  },

  studioHome() {
    const el = document.getElementById('studio');
    if (!el || !this._st) return;
    this._studioView = 'home';
    const pet = Profile.data || {};
    const st = this._st;
    const last = st.months.length ? st.months[st.months.length - 1] : null;
    const heroUrl = pet.photoUrl || (last && last.photos[0]) || '';
    const age = pet.birthDate ? this._ageText(this.ageInMonths(pet.birthDate)) : '';

    // Medidas registradas
    const w = st.weights, h = st.heights;
    const wLast = w.length ? w[w.length - 1] : null, wFirst = w.length > 1 ? w[0] : null;
    const hLast = h.length ? h[h.length - 1] : null;
    const mesCorto = (d) => new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
    const stat = (label, val, sub, good) => '<div class="gs-stat"><span class="gs-stat-lab">' + label + '</span><b>' + val + '</b>' +
      (sub ? '<span class="gs-stat-sub' + (good ? ' is-good' : '') + '">' + sub + '</span>' : '') + '</div>';
    const stats = '<div class="gs-stats">' +
      stat('Peso', wLast ? this._fmtM('weight', wLast.v).text : '—', wFirst ? this._delta('weight', wFirst.v, wLast.v) + ' desde ' + mesCorto(wFirst.date) : (wLast ? '1 registro' : 'Sin registros'), !!wFirst) +
      stat('Altura', hLast ? this._fmtM('height', hLast.v).text : '—', h.length ? h.length + (h.length === 1 ? ' registro' : ' registros') : 'Sin registros') +
      stat('Fotos', String(st.photoCount), st.months.length ? 'en ' + st.months.length + (st.months.length === 1 ? ' mes' : ' meses') : 'Ninguna aún') +
    '</div><p class="gs-note">' + Icon.get('ruler', 13) + ' Medidas que tú registraste</p>';

    // Foto del mes (+ recordatorio mensual)
    const mesAct = localISO().slice(0, 7);
    const hecha = st.months.some(m => m.key === mesAct);
    const nombreMes = this.monthTitle(mesAct).replace(/ de \d{4}$/, '').toLowerCase();
    const reminderOn = !!pet.growthReminder;
    const fotoMes = '<section class="gs-month">' +
      '<div class="gs-month-top"><span class="gs-month-ic' + (hecha ? ' is-done' : '') + '">' + Icon.get(hecha ? 'check' : 'camera', 22) + '</span>' +
        '<div class="gs-month-info"><b>' + (hecha ? 'Foto de ' + nombreMes + ' lista' : 'Toca la foto de ' + nombreMes) + '</b>' +
        '<span>' + (hecha ? 'Puedes tomar otra si quieres mejorarla.' : 'Misma pose y distancia cada mes = comparaciones más precisas.') + '</span></div></div>' +
      '<button class="' + (hecha ? 'h2-btn-soft' : 'btn-primary') + ' gs-month-btn" onclick="GrowthAI.photoOfMonth()">' + Icon.get('camera', 18) + ' Tomar foto del mes</button>' +
      '<label class="gs-switch"><input type="checkbox" ' + (reminderOn ? 'checked' : '') + ' onchange="GrowthAI.setReminder(this.checked)"><span class="gs-switch-ui" aria-hidden="true"></span>' +
        '<span class="gs-switch-txt">Recordarme cada mes<small>' + (reminderOn ? 'Aparece en Próximamente cuando toque' : 'Una tarea "Foto y peso del mes"') + '</small></span></label>' +
    '</section>';

    // Evolución entre análisis (solo comparaciones, del más viejo al más nuevo)
    const comps = st.analyses.filter(a => !a.single).slice(0, 6).reverse();
    const evo = comps.length >= 2 ? '<section class="gs-sec"><div class="gs-sec-head"><h2>Evolución de los análisis</h2></div>' +
      '<div class="gs-evo">' + comps.map(a => {
        const s = this.status(a.growthStatus);
        return '<button class="gs-evo-node" onclick="GrowthAI.viewSaved(\'' + Safe.id(a.id) + '\')">' +
          '<span class="gs-evo-dot" style="background:' + s.hex + '"></span>' +
          '<span class="gs-evo-m">' + sanitize(this.monthTitle(a.month).replace(/ de \d{4}$/, '').slice(0, 3)) + '</span>' +
          '<span class="gs-evo-s">' + sanitize(s.label.replace('Crecimiento ', '')) + '</span>' +
          (a.confidence ? '<span class="gs-evo-c">' + sanitize(a.confidence) + '</span>' : '') + '</button>';
      }).join('') + '</div></section>' : '';

    // Botón principal (o guía si faltan fotos)
    const puede = st.months.length >= 2;
    const cta = puede
      ? '<button class="gs-cta" onclick="GrowthAI.studioCompare()">' + Icon.get('sparkles', 22) + ' Analizar evolución con IA</button>' +
        '<p class="gs-cta-sub">Compara sus fotografías y descubre los cambios visibles en su desarrollo.</p>'
      : st.months.length === 1
      ? '<button class="gs-cta" onclick="GrowthAI.analyzeSingle(\'' + Safe.id(st.months[0].key) + '\')">' + Icon.get('sparkles', 22) + ' Analizar su foto actual</button>' +
        '<p class="gs-cta-sub">Con fotos de un solo mes, la IA describe cómo se ve hoy. Para ver su evolución, toma la foto del mes que viene.</p>'
      : '<div class="gs-start">' +
          '<h3>' + (st.months.length ? 'Falta una foto de otro mes' : 'Empieza su historia') + '</h3>' +
          '<p>' + (st.months.length
            ? 'Ya hay fotos de ' + sanitize(this.monthLabel(st.months[0].key)) + '. Para ver cómo cambia, la IA necesita fotos de dos meses distintos.'
            : 'Sube fotos de ' + sanitize(pet.name || 'tu mascota') + ' al álbum. Con fotos de dos meses distintos podrás comparar su evolución.') + '</p>' +
          '<button class="btn-primary btn-full" onclick="GrowthAI.closeStudio();navigate(\'album\')">' + Icon.get('camera', 18) + ' Ir al álbum</button>' +
        '</div>';

    // Su historia: un mes = una tarjeta (foto, edad, peso de ese mes)
    const story = st.months.length ? '<section class="gs-sec"><div class="gs-sec-head"><h2>Su historia</h2>' +
        '<button class="h2-link" onclick="GrowthAI.showTimeline()">Ver todo</button></div>' +
        '<div class="gs-story">' + st.months.slice().reverse().map((m, i) => {
          const wm = this._weightIn(m.key);
          const ageM = pet.birthDate ? this._ageText(this.ageInMonthsAt(pet.birthDate, m.key)) : '';
          const sub = [ageM, wm ? this._fmtM('weight', wm.v).text : ''].filter(Boolean).join(' · ');
          const click = i === 0 || !puede ? '' : ' onclick="GrowthAI.studioPrev(\'' + Safe.id(m.key) + '\')" aria-label="Comparar ' + Safe.attr(this.monthLabel(m.key)) + ' con ahora"';
          return '<button class="gs-moment' + (i === 0 ? ' is-now' : '') + '"' + click + (i === 0 || !puede ? ' tabindex="-1"' : '') + '>' +
            '<img src="' + Safe.url(thumbUrl(m.photos[0], 300)) + '" alt="" loading="lazy">' +
            '<span class="gs-moment-t">' + (i === 0 ? 'Más reciente' : sanitize(this.monthTitle(m.key).replace(/ de \d{4}$/, ''))) + '</span>' +
            '<span class="gs-moment-s">' + sanitize(sub || this.monthTitle(m.key)) + '</span></button>';
        }).join('') + '</div></section>' : '';

    // Análisis anteriores
    const MES = ['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
    const prevs = st.analyses.length ? '<section class="gs-sec"><div class="gs-sec-head"><h2>Análisis anteriores</h2>' +
        (st.analyses.length > 3 ? '<button class="h2-link" onclick="GrowthAI.showHistory()">Ver todos</button>' : '') + '</div><ul class="h2-list">' +
        st.analyses.slice(0, 3).map(a => {
          const s = a.single ? { label: 'Estado actual' } : this.status(a.growthStatus);
          const d = a.createdAt && a.createdAt.toDate ? a.createdAt.toDate() : null;
          const conf = a.confidence ? ' · confianza ' + sanitize(a.confidence) : '';
          return '<li><button class="h2-row" onclick="GrowthAI.viewSaved(\'' + Safe.id(a.id) + '\')">' +
            '<span class="h2-row-date">' + (d ? '<b>' + d.getDate() + '</b><span>' + MES[d.getMonth()] + '</span>' : '<b>—</b>') + '</span>' +
            '<span class="h2-row-main"><span class="h2-row-title">' + (a.single ? 'Foto de ' + sanitize(this.monthTitle(a.month).replace(/ de \d{4}$/, '').toLowerCase()) : sanitize(this.monthTitle(a.previousMonth || this._prevKey(a.month)).replace(/ de \d{4}$/, '')) + ' → ' + sanitize(this.monthTitle(a.month).replace(/ de \d{4}$/, ''))) + '</span>' +
            '<span class="h2-row-sub">' + sanitize(s.label) + conf + '</span></span>' +
            '<span class="h2-row-go">' + Icon.get('chevronRight', 18) + '</span></button></li>';
        }).join('') + '</ul></section>' : '';

    const tips = '<section class="gs-tips"><h3>Para un buen análisis</h3><ol>' +
      '<li><span>1</span>Una foto de antes y una de ahora</li>' +
      '<li><span>2</span>De lado, a la misma distancia y con buena luz</li>' +
      '<li><span>3</span>Opcional: su peso y altura de esos meses</li></ol></section>';

    el.innerHTML =
      '<section class="gs-hero">' +
        (heroUrl ? '<img class="gs-hero-img" src="' + Safe.url(optimizedUrl(heroUrl, 900)) + '" alt="">' : '<div class="gs-hero-paw">' + Icon.get('paw', 90) + '</div>') +
        '<div class="gs-hero-shade"></div>' +
        '<div class="gs-hero-top"><button class="gs-back" onclick="GrowthAI.closeStudio()" aria-label="Cerrar Growth Studio">' + Icon.get('arrowLeft', 20) + '</button>' +
          '<button class="gs-pill" onclick="GrowthAI.showTimeline()">' + Icon.get('timeline', 16) + ' Expediente</button></div>' +
        '<div class="gs-hero-body"><span class="gs-kicker">PUPCARE GROWTH STUDIO</span>' +
          '<h1 class="gs-name">' + sanitize(pet.name || 'Tu mascota') + '</h1>' +
          '<p class="gs-sub">' + (age ? sanitize(age) + ' · ' : '') + 'Descubre cómo evoluciona tu mejor amigo</p></div>' +
      '</section>' +
      '<div class="gs-pad">' + stats + '<div class="gs-cta-wrap">' + cta + '</div>' + fotoMes + '</div>' +
      story + '<div class="gs-pad">' + evo + prevs + tips + '</div>';
    el.scrollTop = 0;
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // FOTO DEL MES (guiada) + RECORDATORIO MENSUAL
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  _cam: null,   // { stream, ghost, file, url }

  _lastPhotoUrl() {
    const st = this._st;
    if (!st || !st.months.length) return '';
    const mesAct = localISO().slice(0, 7);
    const antes = st.months.filter(m => m.key < mesAct);
    const m = antes.length ? antes[antes.length - 1] : st.months[st.months.length - 1];
    return m.photos[0] || '';
  },

  async photoOfMonth() {
    this.closeCamera();
    const ghost = this._lastPhotoUrl();
    const layer = document.createElement('div');
    layer.id = 'gsCam';
    layer.className = 'gs-cam';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', 'Foto del mes');
    layer.innerHTML =
      '<div class="gs-cam-stage">' +
        '<video id="gsVideo" playsinline muted autoplay></video>' +
        (ghost ? '<img id="gsGhost" class="gs-ghost" src="' + Safe.url(optimizedUrl(ghost, 900)) + '" alt="">' : '') +
        '<div class="gs-guides" aria-hidden="true"><span></span><span></span></div>' +
        '<div class="gs-cam-msg" id="gsCamMsg">Abriendo la cámara…</div>' +
      '</div>' +
      '<div class="gs-cam-top">' +
        '<button class="gs-back" onclick="GrowthAI.closeCamera()" aria-label="Cerrar cámara">' + Icon.get('close', 20) + '</button>' +
        (ghost ? '<button class="gs-pill" id="gsGhostBtn" aria-pressed="true" onclick="GrowthAI.toggleGhost()">' + Icon.get('compare', 16) + ' Guía: foto anterior</button>' : '') +
      '</div>' +
      '<div class="gs-cam-bottom">' +
        '<p class="gs-cam-tip">' + (ghost ? 'Alinea a ' + sanitize((Profile.data || {}).name || 'tu mascota') + ' con la foto anterior: de lado, cuerpo completo, misma distancia.' : 'De lado, cuerpo completo y con buena luz.') + '</p>' +
        '<div class="gs-cam-row">' +
          '<button class="gs-cam-alt" onclick="document.getElementById(\'gsFile\').click()" aria-label="Elegir de la galería">' + Icon.get('image', 22) + '</button>' +
          '<button class="gs-shutter" id="gsShutter" onclick="GrowthAI.capture()" aria-label="Tomar foto" disabled></button>' +
          '<span class="gs-cam-alt" aria-hidden="true"></span>' +
        '</div>' +
      '</div>' +
      '<input type="file" id="gsFile" accept="image/*" capture="environment" style="display:none" onchange="GrowthAI._pickedFile(event)">';
    document.body.appendChild(layer);
    if (typeof lockBodyScroll === 'function') lockBodyScroll();
    this._cam = { stream: null, ghost: !!ghost };
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sin cámara');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false });
      if (!document.getElementById('gsCam')) { stream.getTracks().forEach(t => t.stop()); return; }
      this._cam.stream = stream;
      const v = document.getElementById('gsVideo');
      v.srcObject = stream;
      try { await v.play(); } catch (e) { /* algunos navegadores ya reproducen solos */ }
      document.getElementById('gsCamMsg').style.display = 'none';
      document.getElementById('gsShutter').disabled = false;
    } catch (e) {
      const msg = document.getElementById('gsCamMsg');
      if (msg) msg.innerHTML = 'No se pudo abrir la cámara aquí.<br><button class="btn-primary" onclick="document.getElementById(\'gsFile\').click()">' + Icon.get('camera', 18) + ' Usar la cámara del teléfono</button>';
    }
  },

  toggleGhost() {
    const g = document.getElementById('gsGhost'), b = document.getElementById('gsGhostBtn');
    if (!g || !b) return;
    const on = g.style.display === 'none';
    g.style.display = on ? '' : 'none';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.classList.toggle('is-off', !on);
  },

  _stopStream() {
    if (this._cam && this._cam.stream) { this._cam.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { /* nada */ } }); this._cam.stream = null; }
  },

  closeCamera() {
    this._stopStream();
    const el = document.getElementById('gsCam');
    if (el) { el.remove(); if (typeof unlockBodyScroll === 'function') unlockBodyScroll(); }
    if (this._cam && this._cam.url) { try { URL.revokeObjectURL(this._cam.url); } catch (e) { /* nada */ } }
    this._cam = null;
  },

  capture() {
    const v = document.getElementById('gsVideo');
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob((blob) => {
      if (!blob) { showToast('No se pudo tomar la foto', 'error'); return; }
      this._review(new File([blob], 'foto-del-mes.jpg', { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.92);
  },

  _pickedFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { showToast('Selecciona una imagen válida', 'error'); return; }
    this._review(f);
  },

  // Revisar la foto + peso de hoy (opcional) y guardar
  _review(file) {
    this._stopStream();
    const el = document.getElementById('gsCam');
    if (!el || !this._cam) return;
    if (this._cam.url) { try { URL.revokeObjectURL(this._cam.url); } catch (e) { /* nada */ } }
    this._cam.file = file;
    this._cam.url = URL.createObjectURL(file);
    const pet = Profile.data || {};
    const unit = pet.weightUnit === 'lb' ? 'lb' : 'kg';
    const ghost = this._lastPhotoUrl();
    el.classList.add('is-review');
    el.innerHTML =
      '<div class="gs-pad gs-review">' +
        '<header class="gs-bar"><button class="gs-back" onclick="GrowthAI.photoOfMonth()" aria-label="Repetir foto">' + Icon.get('arrowLeft', 20) + '</button><h1>Foto del mes</h1></header>' +
        (ghost
          ? Compare.html({ before: { url: optimizedUrl(ghost, 900), label: 'Anterior' }, after: { url: this._cam.url, label: 'Hoy' } })
          : '<img class="gs-review-img" src="' + this._cam.url + '" alt="Foto de hoy">') +
        '<div class="field"><label for="gsWeight">Peso de hoy (opcional)</label>' +
          '<div class="gs-weight"><input type="number" id="gsWeight" inputmode="decimal" min="0" step="0.1" placeholder="Ej: ' + (unit === 'lb' ? '69' : '31.3') + '">' +
          '<select id="gsUnit" aria-label="Unidad"><option value="kg"' + (unit === 'kg' ? ' selected' : '') + '>kg</option><option value="lb"' + (unit === 'lb' ? ' selected' : '') + '>lb</option></select></div>' +
          '<p class="gs-note">Con el peso del mismo día, la IA puede relacionar lo que ve con datos reales.</p></div>' +
        '<div class="gs-review-actions">' +
          '<button class="h2-btn-soft" onclick="GrowthAI.photoOfMonth()">Repetir</button>' +
          '<button class="btn-primary" onclick="GrowthAI.saveMonthPhoto()">' + Icon.get('check', 18) + ' Guardar</button>' +
        '</div>' +
      '</div>';
  },

  async saveMonthPhoto() {
    const cam = this._cam;
    if (!cam || !cam.file) return;
    const wVal = parseFloat((document.getElementById('gsWeight') || {}).value);
    const wUnit = (document.getElementById('gsUnit') || {}).value || 'kg';
    if ((document.getElementById('gsWeight') || {}).value && !(wVal > 0)) { markInvalid('gsWeight', 'Escribe un peso válido o déjalo vacío'); return; }
    showLoading(true);
    try {
      const url = await uploadToCloudinary(cam.file);
      const hoy = today();
      if (typeof invalidateCache === 'function') invalidateCache('photos');
      await subRef('photos').add({ url, caption: 'Foto del mes', date: hoy, guided: true, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (wVal > 0) {
        await subRef('weightHistory').add({ weight: wVal, unit: wUnit, date: hoy, recordedAt: firebase.firestore.FieldValue.serverTimestamp() });
        await petRef().update({ currentWeight: wVal, weightUnit: wUnit });
        Profile.data = Object.assign({}, Profile.data, { currentWeight: wVal, weightUnit: wUnit });
      }
      if (typeof Album !== 'undefined') Album.photos = [];
      await this._renewReminder();
      this.closeCamera();
      showToast(wVal > 0 ? 'Foto y peso del mes guardados' : 'Foto del mes guardada', 'success');
      if (document.getElementById('studio')) await this.studioRefresh();
    } catch (e) {
      console.error(e);
      showToast('No se pudo guardar la foto. Revisa tu conexión.', 'error');
    } finally { showLoading(false); }
  },

  // Recordatorio mensual: una tarea "Foto y peso del mes" que se renueva al tomar la foto
  REMINDER_TYPE: 'Foto y peso del mes',
  async _openReminders() {
    const snap = await subRef('tasks').where('auto', '==', 'growth').get();
    return snap.docs.filter(d => d.data().completed !== true);
  },
  _nextMonthDate() {
    const d = new Date(); d.setMonth(d.getMonth() + 1); d.setDate(Math.min(d.getDate(), 28));
    return localISO(d);
  },
  async _renewReminder() {
    if (!(Profile.data && Profile.data.growthReminder)) return;
    try {
      const abiertas = await this._openReminders();
      for (const d of abiertas) await d.ref.update({ completed: true, completedAt: firebase.firestore.FieldValue.serverTimestamp() });
      await subRef('tasks').add({ type: this.REMINDER_TYPE, dueDate: this._nextMonthDate(), priority: 'media', notes: 'Growth Studio: misma pose y distancia que el mes anterior.', completed: false, auto: 'growth', createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (typeof invalidateCache === 'function') invalidateCache('tasks');
    } catch (e) { console.warn('Recordatorio mensual:', e); }
  },
  async setReminder(on) {
    showLoading(true);
    try {
      await petRef().update({ growthReminder: !!on });
      Profile.data = Object.assign({}, Profile.data, { growthReminder: !!on });
      const abiertas = await this._openReminders();
      if (on && !abiertas.length) {
        const mesAct = localISO().slice(0, 7);
        const hecha = this._st && this._st.months.some(m => m.key === mesAct);
        await subRef('tasks').add({ type: this.REMINDER_TYPE, dueDate: hecha ? this._nextMonthDate() : today(), priority: 'media', notes: 'Growth Studio: misma pose y distancia que el mes anterior.', completed: false, auto: 'growth', createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      }
      if (!on) for (const d of abiertas) await d.ref.delete();
      if (typeof invalidateCache === 'function') invalidateCache('tasks');
      showToast(on ? 'Te lo recordaremos cada mes' : 'Recordatorio desactivado', on ? 'success' : 'info');
      this.studioHome();
    } catch (e) {
      console.error(e);
      showToast('No se pudo cambiar el recordatorio', 'error');
      this.studioHome();
    } finally { showLoading(false); }
  },

  studioPrev(key) {
    if (!this._st || !this._st.months.some(m => m.key === key) || key === this._st.cur) return;
    this._st.prev = key;
    this.studioCompare();
  },

  // Antes y ahora: el comparador de siempre (deslizar / lado a lado) con fecha, edad y peso de cada mes
  studioCompare() {
    const el = document.getElementById('studio');
    const st = this._st;
    if (!el || !st || !st.cur || !st.prev) return;
    this._studioView = 'compare';
    const pet = Profile.data || {};
    const mCur = st.months.find(m => m.key === st.cur), mPrev = st.months.find(m => m.key === st.prev);
    if (!mCur || !mPrev) { this.studioHome(); return; }
    const side = (label, m) => {
      const ageM = pet.birthDate ? this._ageText(this.ageInMonthsAt(pet.birthDate, m.key)) : '';
      const wm = this._weightIn(m.key);
      return '<div class="gs-side"><span class="gs-side-lab">' + label + ' · ' + sanitize(this.monthTitle(m.key).replace(' de ', ' ')) + '</span>' +
        (ageM ? '<b>' + sanitize(ageM) + '</b>' : '') +
        '<span class="gs-side-sub">' + (wm ? this._fmtM('weight', wm.v).text + ' registrado' : 'Sin peso registrado ese mes') + '</span></div>';
    };
    const otros = st.months.filter(m => m.key < st.cur).slice().reverse();
    el.innerHTML = '<div class="gs-pad gs-cmp">' +
      '<header class="gs-bar"><button class="gs-back" onclick="GrowthAI.studioHome()" aria-label="Volver a la portada">' + Icon.get('arrowLeft', 20) + '</button><h1>Antes y ahora</h1></header>' +
      Compare.html({
        before: { url: optimizedUrl(mPrev.photos[0], 900), label: 'Antes', date: this.monthTitle(mPrev.key) },
        after:  { url: optimizedUrl(mCur.photos[0], 900),  label: 'Ahora', date: this.monthTitle(mCur.key) },
      }) +
      '<div class="gs-sides">' + side('Antes', mPrev) + side('Ahora', mCur) + '</div>' +
      (otros.length > 1 ? '<div class="gs-pick"><span>Comparar con</span><div class="gs-chips">' + otros.map(m =>
        '<button class="gs-chip' + (m.key === st.prev ? ' active' : '') + '" aria-pressed="' + (m.key === st.prev) + '" onclick="GrowthAI.studioPrev(\'' + Safe.id(m.key) + '\')">' +
        sanitize(this.monthTitle(m.key).replace(' de ', ' ')) + '</button>').join('') + '</div></div>' : '') +
      '<div class="h2-hint gs-warn">' + Icon.get('info', 18) + '<span>Si la postura, la distancia o la luz cambian mucho entre fotos, la comparación será menos precisa.</span></div>' +
      '<p class="gs-note">La IA usará hasta ' + this.MAX_PHOTOS + ' fotos de cada mes.</p>' +
      '<button class="gs-cta" onclick="GrowthAI.analyze(\'' + Safe.id(st.cur) + '\',\'' + Safe.id(st.prev) + '\')">' + Icon.get('sparkles', 22) + ' Analizar con IA</button>' +
      '<button class="gs-link" onclick="GrowthAI.analyzeSingle(\'' + Safe.id(st.cur) + '\')">Analizar solo la foto actual</button>' +
    '</div>';
    el.scrollTop = 0;
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🧰 AUXILIARES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Para títulos y etiquetas: "Agosto de 2026" (solo la primera letra en mayúscula)
  monthTitle(key) {
    const t = this.monthLabel(key);
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  },

  monthLabel(key) {
    if (!key) return '';
    const [y, m] = key.split('-');
    return new Date(parseInt(y), parseInt(m) - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  },

  ageInMonths(birthDate) {
    const b = new Date(birthDate + 'T00:00:00');
    const now = new Date();
    return (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
  },

  // Edad (en meses) en un mes concreto "YYYY-MM"
  ageInMonthsAt(birthDate, monthKey) {
    if (!birthDate || !monthKey) return this.ageInMonths(birthDate || today());
    const b = new Date(birthDate + 'T00:00:00');
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(y, m - 1, 1);
    return Math.max(0, (d.getFullYear() - b.getFullYear()) * 12 + (d.getMonth() - b.getMonth()));
  },
};
