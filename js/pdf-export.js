// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📄 pdf-export.js v3 — Reporte HTML → Canvas → PDF
// Replica exacta del dashboard premium de PupCare
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Librerías pesadas bajo demanda: jsPDF (356 KB) y html2canvas (194 KB) solo se usan al exportar el PDF,
// así que ya no se descargan ni se analizan en cada arranque de la app.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const Libs = {
  URLS: {
    jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    html2canvas: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  },
  autoWarm: true,
  _p: null,
  ready() { return !!(window.jspdf && window.html2canvas); },
  _script(url) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = url; el.async = true;
      el.onload = () => resolve(true);
      el.onerror = () => { el.remove(); reject(new Error('No se pudo cargar ' + url)); };
      document.head.appendChild(el);
    });
  },
  load() {
    if (this.ready()) return Promise.resolve(true);
    if (this._p) return this._p;
    const need = [];
    if (!window.jspdf) need.push(this._script(this.URLS.jspdf));
    if (!window.html2canvas) need.push(this._script(this.URLS.html2canvas));
    this._p = Promise.all(need)
      .then(() => { if (!this.ready()) throw new Error('Librerías incompletas'); return true; })
      .catch((e) => { this._p = null; throw e; });
    return this._p;
  },
  // Descarga silenciosa unos segundos después de abrir la app (sin bloquear el arranque, y no con datos limitados)
  warm() {
    if (this.ready() || this._p) return;
    const c = navigator.connection;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return;
    if (navigator.onLine === false) return;
    this.load().catch(() => { /* se reintenta al exportar */ });
  },
};
window.addEventListener('load', () => { setTimeout(() => { try { if (Libs.autoWarm) Libs.warm(); } catch (e) { /* sin precarga */ } }, 5000); });

// Iconos Lucide (SVG inline, stroke)
const PDF_ICONS = {
  shield:      '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>',
  shieldCheck: '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
  worm:        '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12h-2a2 2 0 0 0-2 2v1a2 2 0 0 1-2 2 2 2 0 0 0-2 2v3"/><path d="M9 21a2 2 0 0 0 2-2v-1a2 2 0 0 1 2-2 2 2 0 0 0 2-2v-1a2 2 0 0 1 2-2 2 2 0 0 0 2-2V6a3 3 0 0 0-6 0v.5"/><circle cx="7" cy="5" r="1"/></svg>',
  pill:        '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/></svg>',
  stethoscope: '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></svg>',
  clipboard:   '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>',
  chartLine:   '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
  calendar:    '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>',
  venus:       '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15v7"/><path d="M9 19h6"/><circle cx="12" cy="9" r="6"/></svg>',
  scale:       '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>',
  cake:        '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/></svg>',
  paw:         '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="4" cy="8" r="2"/><circle cx="7" cy="14" r="2"/><path d="M8 22a5 5 0 0 1-1-9.5A5 5 0 0 1 16 12a5 5 0 0 1 0 10Z" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
};

// ── v66: elegir estilo (oscuro como la app o claro para imprimir) ──
function exportHistoryPDF(mode) {
  if (!PET_ID || !Profile.data) { showToast('Primero configura el perfil de tu mascota','error'); return; }
  if (mode !== 'dark' && mode !== 'light') {
    if (typeof closeSettings === 'function') closeSettings();
    Libs.warm && Libs.warm();
    openModal('Historial médico', `
      <div class="pdf-pick">
        <p class="pdf-pick-intro">Elige cómo quieres el PDF. Los dos llevan el color que elegiste en Ajustes.</p>
        <button type="button" class="pdf-opt" onclick="closeModal();setTimeout(()=>exportHistoryPDF('dark'),280)">
          <span class="pdf-opt-prev is-dark"><i></i><b></b><b></b><b></b></span>
          <span class="pdf-opt-txt"><b>Como la app</b><small>Fondo oscuro. Para enviarlo por WhatsApp o verlo en pantalla.</small></span>
          ${Icon.get('chevronRight', 18)}
        </button>
        <button type="button" class="pdf-opt" onclick="closeModal();setTimeout(()=>exportHistoryPDF('light'),280)">
          <span class="pdf-opt-prev is-light"><i></i><b></b><b></b><b></b></span>
          <span class="pdf-opt-txt"><b>Para imprimir</b><small>Fondo blanco. Gasta mucha menos tinta en la clínica.</small></span>
          ${Icon.get('chevronRight', 18)}
        </button>
      </div>`);
    return;
  }
  return _exportHistoryPDF(mode);
}

function _pdfPalette(mode) {
  const hex = (h) => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const P = THEME.primary || '#8B5CF6';
  const dark = mode === 'dark';
  return dark ? {
    mode, dark, BG: '#0D0F1E', CARD: '#14141F', CARD2: '#1A1A28', INK: '#F5F3FF', MUT: '#9C9AB4', LINE: '#26253A',
    P, PL: THEME.primaryLight || '#A78BFA', PRGB: hex(P).join(','), bgRGB: [13, 15, 30], footRGB: [156, 154, 180],
    tone: { ok: ['rgba(52,211,153,0.16)', '#6EE7B7'], warn: ['rgba(251,191,36,0.16)', '#FCD34D'], bad: ['rgba(248,113,113,0.16)', '#FCA5A5'], mut: ['rgba(255,255,255,0.08)', '#B8B8CC'] },
  } : {
    mode, dark, BG: '#FFFFFF', CARD: '#F7F6FB', CARD2: '#EFEDF6', INK: '#14141F', MUT: '#5E5D70', LINE: '#E6E4EE',
    P, PL: THEME.primaryDark || P, PRGB: hex(P).join(','), bgRGB: [255, 255, 255], footRGB: [94, 93, 112],
    tone: { ok: ['#E7F8F0', '#0F7A55'], warn: ['#FFF4DB', '#9A5B00'], bad: ['#FDE8E8', '#B42318'], mut: ['#F1F0F5', '#5B5B70'] },
  };
}

async function _exportHistoryPDF(mode) {
  if (!Libs.ready()) {
    showLoading(true);
    try { await Libs.load(); }
    catch (e) { showLoading(false); showToast('No se pudo cargar el generador de PDF. Revisa tu conexión e intenta de nuevo.','error'); return; }
    showLoading(false);
  }
  if (typeof closeSettings === 'function') closeSettings();
  showLoading(true);
  showToast('Generando el historial en PDF...', 'info', 10000);

  try {
    const pet = Profile.data;
    const C = _pdfPalette(mode);
    const [vacSnap, dewSnap, vetSnap, medSnap, weightSnap, notesSnap, heightSnap, expSnap] = await Promise.all([
      subRef('vaccines').orderBy('date','desc').get(),
      subRef('dewormings').orderBy('date','desc').get(),
      subRef('vetVisits').orderBy('date','desc').get(),
      subRef('medications').orderBy('createdAt','desc').get(),
      subRef('weightHistory').orderBy('recordedAt','asc').get(),
      subRef('behaviorNotes').orderBy('date','desc').limit(10).get(),
      subRef('heightHistory').orderBy('recordedAt','asc').get().catch(() => ({ docs: [], empty: true })),
      subRef('expenses').get().catch(() => ({ docs: [], empty: true })),
    ]);

    let petPhoto = null;
    if (pet.photoUrl) { try { petPhoto = await loadImageAsBase64(pet.photoUrl); } catch(e) {} }
    const now = new Date();

    const _uw = Units.prefWeight();
    const r1 = (x) => (typeof x === 'number' && isFinite(x)) ? Math.round(x * 10) / 10 : x;
    const weights = weightSnap.docs.map(d => ({ weight:r1(Units.weight(d.data().weight, d.data().unit||'kg', _uw)), date:d.data().date||'', unit:_uw }));
    const _uh = Units.prefHeight();
    const heights = heightSnap.docs.map(d => ({ height:r1(Units.height(d.data().height, d.data().unit||'cm', _uh)), date:d.data().date||'', unit:_uh }));

    const thisYear = String(now.getFullYear());
    const expByCat = {};
    let expTotal = 0;
    expSnap.docs.forEach(d => {
      const e = d.data();
      if (!(e.date||'').startsWith(thisYear)) return;
      const amt = parseFloat(e.amount)||0;
      expTotal += amt;
      const cat = e.category || 'Otro';
      expByCat[cat] = (expByCat[cat]||0) + amt;
    });

    const reportHTML = buildReportHTML({ pet, petPhoto, vacSnap, dewSnap, vetSnap, medSnap, notesSnap, weights, heights, expByCat, expTotal, thisYear, now, C });

    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;background:' + C.BG + ';';
    container.innerHTML = reportHTML;
    document.body.appendChild(container);
    await new Promise(r => setTimeout(r, 300));

    const root = container.firstElementChild;
    const top0 = root.getBoundingClientRect().top;
    const cortes = [...root.querySelectorAll('[data-blk]')].map(el => Math.round(el.getBoundingClientRect().top - top0) - 6);
    const altoHoja = root.getBoundingClientRect().height || 1;

    const canvas = await html2canvas(root, { scale: 2, backgroundColor: C.BG, logging: false, useCORS: true, allowTaint: true });
    document.body.removeChild(container);

    // A4 con pie propio en cada hoja ("Página X de N")
    const { jsPDF } = window.jspdf;
    const PAGE_W = 210, PAGE_H = 297, FOOT = 14;              // mm (FOOT = espacio del pie)
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const escala = canvas.height / altoHoja;
    const paginaPx = Math.floor(canvas.width * (PAGE_H - FOOT) / PAGE_W);
    const puntos = cortes.map(c => Math.round(c * escala)).filter(c => c > 0 && c < canvas.height).sort((a, b) => a - b);
    const trozos = [];
    let inicio = 0;
    while (inicio < canvas.height - 2) {
      let fin = Math.min(canvas.height, inicio + paginaPx);
      if (fin < canvas.height) {
        const mejor = puntos.filter(c => c > inicio + paginaPx * 0.5 && c <= fin).pop();
        if (mejor) fin = mejor;
      }
      trozos.push([inicio, fin]);
      inicio = fin;
    }
    const total = trozos.length;
    trozos.forEach(([a, b], i) => {
      if (i > 0) pdf.addPage();
      pdf.setFillColor(C.bgRGB[0], C.bgRGB[1], C.bgRGB[2]);
      pdf.rect(0, 0, PAGE_W, PAGE_H, 'F');
      const trozo = document.createElement('canvas');
      trozo.width = canvas.width; trozo.height = b - a;
      const cx = trozo.getContext('2d');
      cx.fillStyle = C.BG; cx.fillRect(0, 0, trozo.width, trozo.height);
      cx.drawImage(canvas, 0, a, canvas.width, b - a, 0, 0, canvas.width, b - a);
      pdf.addImage(trozo.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PAGE_W, (b - a) * PAGE_W / canvas.width);
      // Pie
      pdf.setDrawColor(C.dark ? 38 : 230, C.dark ? 37 : 228, C.dark ? 58 : 238);
      pdf.setLineWidth(0.2);
      pdf.line(14, PAGE_H - 10.5, PAGE_W - 14, PAGE_H - 10.5);
      pdf.setFontSize(7.5);
      pdf.setTextColor(C.footRGB[0], C.footRGB[1], C.footRGB[2]);
      pdf.text('Datos registrados por el propietario en PupCare. No sustituye la valoración veterinaria.', 14, PAGE_H - 6);
      pdf.text('Página ' + (i + 1) + ' de ' + total, PAGE_W - 14, PAGE_H - 6, { align: 'right' });
    });

    const fileName = `Historial_${String(pet.name || 'mascota').replace(/\s+/g,'_')}_${localISO(now)}${mode === 'light' ? '_imprimir' : ''}.pdf`;
    pdf.save(fileName);
    showLoading(false);
    showToast('Historial generado', 'success');
  } catch(e) {
    console.error('Error generando PDF:', e);
    showLoading(false);
    showToast('Error al generar el reporte', 'error');
  }
}

function buildReportHTML(d) {
  const { pet, petPhoto, vacSnap, dewSnap, vetSnap, medSnap, notesSnap, weights, heights, expByCat, expTotal, thisYear, now } = d;
  const C = d.C || _pdfPalette('light');
  const { BG, CARD, CARD2, INK, MUT, LINE, P, PL, PRGB } = C;
  const fmtMoney = (n) => 'RD$' + (parseFloat(n)||0).toLocaleString('es-DO', { minimumFractionDigits: 2 });
  const okDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const fd = (s) => okDate(s) ? formatDate(s).replace(/ de /g, ' ') : '—';
  const dias = (s) => { const t = new Date(now); t.setHours(0,0,0,0); return Math.round((new Date(s + 'T00:00:00') - t) / 86400000); };
  const esc = (x) => sanitize(String(x == null ? '' : x));
  const pill = (t, tone) => { const c = C.tone[tone] || C.tone.mut; return `<span style="display:inline-block;height:24px;line-height:18px;padding:0 10px;margin-right:6px;box-sizing:border-box;border-radius:8px;background:${c[0]};color:${c[1]};font-size:11px;font-weight:800;white-space:nowrap;vertical-align:middle;">${t}</span>`; };
  const ic = (name, size, col) => (typeof Icon !== 'undefined' && Icon.get) ? Icon.get(name, size || 17).replace(/currentColor/g, col || PL) : '';   // color explícito: html2canvas no hereda currentColor en SVG

  const vac = vacSnap.docs.map(x => x.data());
  const dew = dewSnap.docs.map(x => x.data());
  const meds = medSnap.docs.map(x => x.data()).map(m => {
    const ended = okDate(m.endDate) && dias(m.endDate) < 0;
    return Object.assign({ _active: m.active !== false && !ended }, m);
  });
  const vets = vetSnap.docs.map(x => x.data());
  const notes = notesSnap.docs.map(x => x.data()).slice(0, 5);

  // ── Estado general (vacunas / desparasitación) ──
  const estado = (docs) => {
    if (!docs.length) return { tone: 'mut', txt: 'Sin registros' };
    const fut = docs.map(x => x.nextDate).filter(s => okDate(s) && dias(s) >= 0).sort();
    if (fut.length) { const dd = dias(fut[0]); return dd <= 15 ? { tone: 'warn', txt: dd === 0 ? 'Toca hoy' : `Próxima en ${dd} días` } : { tone: 'ok', txt: 'Al día' }; }
    if (docs.some(x => okDate(x.nextDate))) return { tone: 'bad', txt: 'Vencida' };
    return { tone: 'ok', txt: 'Al día' };
  };
  // Estado de una fila: al día / próxima / vencida / reemplazada (hay una posterior del mismo tipo)
  const estadoFila = (next, laterExists) => {
    if (okDate(next)) {
      const dd = dias(next);
      if (dd >= 0) return dd <= 15 ? pill(dd === 0 ? 'Toca hoy' : 'En ' + dd + ' días', 'warn') : pill('Al día', 'ok');
      return laterExists ? pill('Reemplazada', 'mut') : pill('Vencida', 'bad');
    }
    return laterExists ? pill('Reemplazada', 'mut') : pill('Sin próxima', 'mut');
  };

  // Vacunas agrupadas por aplicación
  const grupos = {};
  vac.forEach(v => { const k = v.date || 'sin-fecha'; (grupos[k] = grupos[k] || []).push(v); });
  const aplicaciones = Object.entries(grupos).sort(([a], [b]) => b.localeCompare(a));
  const stVac = estado(vac), stDew = estado(dew);
  const activos = meds.filter(m => m._active);
  const lastVet = vets.find(v => okDate(v.date));

  // ── Piezas ──
  const sec = (icon, title, meta) => `
    <div data-blk style="display:flex;align-items:center;gap:12px;margin:30px 0 12px;">
      <span style="width:34px;height:34px;border-radius:11px;background:rgba(${PRGB},${C.dark ? 0.18 : 0.12});display:flex;align-items:center;justify-content:center;color:${PL};flex-shrink:0;">${ic(icon, 18)}</span>
      <span style="font-size:18px;line-height:20px;padding-bottom:6px;font-weight:800;color:${INK};white-space:nowrap;">${title}</span>
      <span style="flex:1;height:1px;background:${LINE};"></span>
      ${meta ? `<span style="font-size:12px;line-height:14px;padding-bottom:5px;color:${MUT};white-space:nowrap;">${meta}</span>` : ''}
    </div>`;
  const table = (cols, rows) => `
    <table style="width:100%;border-collapse:separate;border-spacing:0;background:${CARD};border-radius:14px;overflow:hidden;">
      <thead><tr>${cols.map(([t, w]) => `<th style="text-align:left;padding:10px 12px;font-size:10.5px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;color:${MUT};${w ? 'width:' + w + ';' : ''}">${t}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr data-blk style="${i % 2 ? 'background:' + CARD2 + ';' : ''}">${r.map(c => `<td style="padding:10px 12px;font-size:13px;color:${INK};border-top:1px solid ${LINE};vertical-align:top;line-height:1.4;">${c}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>`;
  const sub2 = (t) => t ? `<div style="color:${MUT};font-size:11.5px;margin-top:2px;">${t}</div>` : '';

  let cuerpo = '';
  // Peso
  cuerpo += sec('scale', 'Evolución del peso', weights.length ? weights.length + ' registro' + (weights.length === 1 ? '' : 's') : '');
  cuerpo += buildWeightChartHTML(weights, C);

  // Vacunas
  if (aplicaciones.length) {
    const enfermedades = new Set(vac.map(v => String(v.name || '').trim()).filter(Boolean));
    cuerpo += sec('syringe', 'Vacunas', `${aplicaciones.length} aplicaci${aplicaciones.length === 1 ? 'ón' : 'ones'} · ${enfermedades.size} enfermedad${enfermedades.size === 1 ? '' : 'es'}`);
    cuerpo += table([['Fecha', '108px'], ['Vacuna', ''], ['Protege contra', ''], ['Próxima', '112px'], ['Estado', '104px']],
      aplicaciones.map(([fecha, items]) => {
        const nombres = items.map(i => esc(i.name)).filter(Boolean);
        const marca = (items.find(i => i.brand) || {}).brand;
        const lote = (items.find(i => i.lot) || {}).lot;
        const prox = (items.find(i => i.nextDate) || {}).nextDate;
        const later = aplicaciones.some(([f2, it2]) => f2 > fecha && it2.some(x => items.some(y => String(y.name) === String(x.name))));
        const titulo = items.length > 1 ? 'Polivalente' : (nombres[0] || 'Vacuna');
        return [fd(fecha), `<b>${titulo}</b>${sub2([marca ? esc(marca) : '', lote ? 'Lote ' + esc(lote) : ''].filter(Boolean).join(' · '))}`, nombres.join(', ') || '—', fd(prox), estadoFila(prox, later)];
      }));
  }
  // Desparasitación
  if (dew.length) {
    cuerpo += sec('bug', 'Desparasitación', [...new Set(dew.map(w => w.type).filter(Boolean))].join(' y '));
    cuerpo += table([['Fecha', '108px'], ['Producto', ''], ['Tipo', '84px'], ['Próxima', '112px'], ['Estado', '104px']],
      dew.map((w, i) => {
        const later = dew.some((x, j) => j !== i && (x.type || '') === (w.type || '') && String(x.date || '') > String(w.date || ''));
        return [fd(w.date), `<b>${esc(w.product || '—')}</b>${sub2(w.dose ? esc(w.dose) : '')}`, esc(w.type || '—'), fd(w.nextDate), estadoFila(w.nextDate, later)];
      }));
  }
  // Medicación
  if (meds.length) {
    cuerpo += sec('pill', 'Medicación', activos.length ? `${activos.length} activa${activos.length === 1 ? '' : 's'}` : 'Ninguna activa');
    cuerpo += activos.map(m => {
      const dd = okDate(m.endDate) ? dias(m.endDate) : null;
      return `<div data-blk style="display:flex;gap:12px;align-items:center;background:${CARD};border-left:4px solid #FBBF24;border-radius:14px;padding:12px 14px;margin-bottom:8px;">
        <div style="flex:1;min-width:0;"><div style="font-size:14px;font-weight:800;color:${INK};">${esc(m.name || 'Medicamento')}</div>
        <div style="font-size:12px;color:${MUT};margin-top:3px;">${[m.dose, m.frequency].filter(Boolean).map(esc).join(' · ')}${okDate(m.startDate) ? ' · desde ' + fd(m.startDate) : ''}${okDate(m.endDate) ? ' hasta ' + fd(m.endDate) : ''}</div></div>
        ${dd != null ? pill(dd === 0 ? 'Termina hoy' : 'Termina en ' + dd + ' día' + (dd === 1 ? '' : 's'), 'warn') : pill('Activa', 'warn')}</div>`;
    }).join('');
    const prev = meds.filter(m => !m._active).slice(0, 5);
    if (prev.length) cuerpo += `<div data-blk style="font-size:12px;font-weight:800;color:${MUT};text-transform:uppercase;letter-spacing:0.6px;margin:12px 0 8px;">Anteriores</div>` +
      table([['Medicamento', ''], ['Dosis', ''], ['Periodo', '190px']], prev.map(m => [`<b>${esc(m.name || '—')}</b>`, [m.dose, m.frequency].filter(Boolean).map(esc).join(' · ') || '—', fd(m.startDate) + (okDate(m.endDate) ? ' – ' + fd(m.endDate) : '')]));
  }
  // Consultas
  if (vets.length) {
    cuerpo += sec('hospital', 'Consultas veterinarias', vets.length + ' consulta' + (vets.length === 1 ? '' : 's'));
    cuerpo += vets.map(v => {
      const fila = (k, val) => val ? `<span style="color:${MUT};">${k}</span><span style="color:${INK};">${val}</span>` : '';
      const nAtt = Array.isArray(v.attachments) ? v.attachments.length : 0;
      return `<div data-blk style="display:flex;gap:14px;background:${CARD};border-radius:14px;padding:12px 14px;margin-bottom:8px;">
        <div style="width:92px;flex-shrink:0;font-size:12.5px;font-weight:800;color:${PL};">${fd(v.date)}</div>
        <div style="flex:1;min-width:0;"><div style="font-size:14px;font-weight:800;color:${INK};">${esc(v.reason || 'Consulta')}</div>
          <div style="display:grid;grid-template-columns:96px 1fr;gap:3px 10px;margin-top:6px;font-size:12.5px;line-height:1.4;">
            ${fila('Veterinario', v.vet ? 'Dr(a). ' + esc(v.vet) : '')}${fila('Diagnóstico', v.diagnosis ? esc(v.diagnosis) : '')}${fila('Tratamiento', v.treatment ? esc(v.treatment) : '')}${fila('Costo', v.cost ? '$' + esc(v.cost) : '')}
          </div>${nAtt ? `<div style="margin-top:8px;">${pill(nAtt + ' adjunto' + (nAtt === 1 ? '' : 's') + ' en la app', 'mut')}</div>` : ''}</div></div>`;
    }).join('');
  }
  // Medidas (peso y altura por fecha)
  const medidas = {};
  weights.forEach(w => { if (okDate(w.date)) (medidas[w.date] = medidas[w.date] || {}).w = w.weight + ' ' + w.unit; });
  (heights || []).forEach(h => { if (okDate(h.date)) (medidas[h.date] = medidas[h.date] || {}).h = h.height + ' ' + h.unit; });
  const mFechas = Object.keys(medidas).sort().reverse().slice(0, 8);
  if (mFechas.length) {
    cuerpo += sec('ruler', 'Medidas', 'Peso y altura a la cruz');
    cuerpo += table([['Fecha', '34%'], ['Peso', '33%'], ['Altura', '33%']], mFechas.map(f => [fd(f), medidas[f].w ? '<b>' + esc(medidas[f].w) + '</b>' : '—', medidas[f].h ? esc(medidas[f].h) : '—']));
  }
  if (notes.length) {
    cuerpo += sec('note', 'Notas de comportamiento', 'últimas ' + notes.length);
    cuerpo += table([['Fecha', '108px'], ['Ánimo', '110px'], ['Observación', '']], notes.map(n => [fd(n.date), '<b>' + esc(n.mood || 'Nota') + '</b>', esc(n.text || '—')]));
  }
  const gastos = Object.entries(expByCat || {}).sort(([,a],[,b]) => b - a);
  if (gastos.length) {
    cuerpo += sec('wallet', 'Gastos ' + thisYear, 'Total: ' + fmtMoney(expTotal));
    cuerpo += table([['Categoría', ''], ['Monto', '170px']], gastos.map(([c, a]) => [esc(c), fmtMoney(a)]));
  }
  // Firma
  cuerpo += `<div data-blk style="display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:40px;">
      <div><div style="height:46px;border-bottom:1px solid ${MUT};"></div><div style="font-size:11.5px;color:${MUT};margin-top:6px;">Firma y sello del veterinario</div></div>
      <div><div style="height:46px;border-bottom:1px solid ${MUT};"></div><div style="font-size:11.5px;color:${MUT};margin-top:6px;">Fecha de revisión</div></div>
    </div>`;

  const fStr = `${now.getDate()} ${now.toLocaleDateString('es-ES',{month:'short'}).replace('.', '')} ${now.getFullYear()}`;
  const sub = [pet.breed, pet.sex, pet.birthDate ? calcAge(pet.birthDate) : ''].filter(Boolean).map(esc).join(' · ');
  const photo = petPhoto
    ? `<img src="${Safe.url(petPhoto)}" style="width:104px;height:104px;border-radius:50%;object-fit:cover;display:block;box-shadow:0 0 0 4px ${CARD},0 0 0 7px ${P};" alt="">`
    : `<div style="width:104px;height:104px;border-radius:50%;background:${CARD2};display:flex;align-items:center;justify-content:center;color:${PL};box-shadow:0 0 0 4px ${CARD},0 0 0 7px ${P};">${PDF_ICONS.paw.replace(/currentColor/g, PL)}</div>`;
  const cut = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };   // html2canvas recorta mal con overflow:hidden
  const kpi = (k, v, s) => `<div style="flex:1;min-width:0;background:${CARD};border-radius:14px;padding:12px 14px 13px;"><div style="font-size:10.5px;line-height:14px;color:${MUT};font-weight:800;letter-spacing:0.5px;text-transform:uppercase;">${k}</div><div style="font-size:19px;line-height:26px;font-weight:800;color:${INK};margin-top:3px;white-space:nowrap;">${v}</div><div style="font-size:11.5px;line-height:16px;color:${MUT};white-space:nowrap;">${s ? cut(s, 22) : '&nbsp;'}</div></div>`;
  const lastW = weights.length ? weights[weights.length - 1] : null;
  const lastH = (heights || []).length ? heights[heights.length - 1] : null;
  const glow = C.dark
    ? `background:radial-gradient(ellipse at 85% -10%, rgba(${PRGB},0.55), transparent 60%), linear-gradient(180deg,#16152E,${BG});`
    : `background:radial-gradient(ellipse at 85% -10%, rgba(${PRGB},0.22), transparent 60%), linear-gradient(180deg,rgba(${PRGB},0.06),${BG});`;

  return `
  <div style="width:800px;background:${BG};font-family:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:${INK};box-sizing:border-box;padding-bottom:30px;">
    <div style="height:196px;${glow}padding:30px 44px;box-sizing:border-box;">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div style="width:36px;height:36px;border-radius:11px;background:${P};display:flex;align-items:center;justify-content:center;color:#fff;"><span style="transform:scale(0.78);display:flex;">${PDF_ICONS.paw.replace(/currentColor/g, '#FFFFFF')}</span></div>
          <div style="font-size:18px;font-weight:800;color:${INK};">PupCare</div>
        </div>
        <div style="text-align:right;font-size:12px;color:${MUT};line-height:1.5;letter-spacing:0.4px;">HISTORIAL MÉDICO<br><b style="color:${INK};font-size:13px;letter-spacing:0;">Generado el ${fStr}</b></div>
      </div>
    </div>
    <div style="padding:0 44px;">
      <div data-blk style="margin-top:-84px;background:${CARD};border-radius:22px;padding:22px;display:flex;gap:22px;align-items:center;box-shadow:0 0 0 1px ${LINE}${C.dark ? '' : ',0 8px 26px rgba(20,20,31,0.08)'};">
        <div style="flex-shrink:0;">${photo}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:34px;font-weight:900;line-height:1.05;color:${INK};">${esc(pet.name)}</div>
          ${sub ? `<div style="font-size:14px;color:${MUT};margin-top:5px;">${sub}</div>` : ''}
          <div style="margin-top:10px;line-height:30px;">
            ${pill('Vacunas: ' + stVac.txt.toLowerCase(), stVac.tone)}
            ${pill('Desparasitación: ' + stDew.txt.toLowerCase(), stDew.tone)}
            ${activos.length ? pill(activos.length + ' medicación activa' + (activos.length === 1 ? '' : 's'), 'warn') : ''}
          </div>
        </div>
        ${pet.ownerName ? `<div style="text-align:right;font-size:11.5px;color:${MUT};line-height:1.6;flex-shrink:0;">Propietario<br><b style="color:${INK};font-size:13px;">${esc(pet.ownerName)}</b></div>` : ''}
      </div>
      <div data-blk style="display:flex;gap:10px;margin-top:16px;">
        ${kpi('Nacimiento', pet.birthDate ? fd(pet.birthDate) : '—', pet.birthDate ? calcAge(pet.birthDate) : '')}
        ${kpi('Peso', pet.currentWeight ? esc(pet.currentWeight) + ' ' + esc(pet.weightUnit || 'kg') : '—', lastW && okDate(lastW.date) ? fd(lastW.date) : '')}
        ${kpi('Altura', pet.currentHeight ? esc(pet.currentHeight) + ' ' + esc(pet.heightUnit || 'cm') : '—', lastH && okDate(lastH.date) ? fd(lastH.date) : '')}
        ${kpi('Última consulta', lastVet ? fd(lastVet.date) : '—', lastVet ? esc(lastVet.reason || '') : 'Sin consultas')}
      </div>
      ${cuerpo}
    </div>
  </div>`;
}

function buildWeightChartHTML(weights, C) {
  C = C || _pdfPalette('light');
  const { CARD, INK, MUT, LINE, PL, P } = C;
  if (weights.length < 2) {
    return `<div data-blk style="background:${CARD};border-radius:14px;padding:16px;font-size:13px;color:${MUT};">Se necesitan al menos 2 registros de peso para ver la gráfica.</div>`;
  }
  const W=712, H=200, pL=36, pR=16, pT=26, pB=30;
  const cW=W-pL-pR, cH=H-pT-pB;
  const wVals=weights.map(w=>w.weight);
  const maxW=Math.max(...wVals);
  const scaleMax=Math.ceil(maxW/10)*10||10;
  const n=weights.length;
  const pts=weights.map((w,i)=>({ x: pL+(n===1?cW/2:(i/(n-1))*cW), y: pT+cH-((w.weight)/scaleMax)*cH, w: w.weight, d: w.date, u: w.unit }));
  const linePath=pts.map((p,i)=>`${i===0?'M':'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath=`${linePath} L${pts[n-1].x.toFixed(1)},${(pT+cH).toFixed(1)} L${pts[0].x.toFixed(1)},${(pT+cH).toFixed(1)} Z`;
  let gridY='';
  for(let i=0;i<=4;i++){
    const val=(scaleMax/4)*i, ly=pT+cH-(i/4)*cH;
    gridY+=`<line x1="${pL}" y1="${ly}" x2="${W-pR}" y2="${ly}" stroke="${LINE}" stroke-width="1"/>`;
    gridY+=`<text x="${pL-8}" y="${ly+4}" text-anchor="end" font-size="11" fill="${MUT}">${Math.round(val)}</text>`;
  }
  const num = (v) => (typeof v === 'number' && isFinite(v)) ? String(Math.round(v * 10) / 10) : sanitize(String(v));
  const iMax = wVals.indexOf(maxW);
  const conEtiqueta = new Set(n <= 6 ? pts.map((_, i) => i) : [0, n - 1, iMax]);
  const paso = n <= 5 ? 1 : (n - 1) / 4;
  const conFecha = new Set(n <= 5 ? pts.map((_, i) => i) : [0, 1, 2, 3, 4].map(k => Math.round(k * paso)));
  const ancla = (i) => i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
  const dx = (i) => i === 0 ? 4 : (i === n - 1 ? 6 : 0);
  let dots='', labels='', xLabels='';
  pts.forEach((p,i)=>{
    const last = i === n - 1;
    dots+=`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${last ? 5 : 4}" fill="${last ? (C.dark ? '#FFFFFF' : P) : PL}" stroke="${CARD}" stroke-width="2"/>`;
    if (conEtiqueta.has(i)) labels+=`<text x="${(p.x+dx(i)).toFixed(1)}" y="${(p.y-11).toFixed(1)}" text-anchor="${ancla(i)}" font-size="12" font-weight="${last ? 800 : 600}" fill="${last ? INK : MUT}">${num(p.w)}${last ? ' ' + sanitize(String(p.u)) : ''}</text>`;
    if(p.d && conFecha.has(i)) xLabels+=`<text x="${(p.x+dx(i)).toFixed(1)}" y="${H-8}" text-anchor="${ancla(i)}" font-size="11" fill="${MUT}">${formatDate(p.d).replace(/ de /g,' ')}</text>`;
  });
  return `<div data-blk style="background:${CARD};border-radius:14px;padding:12px 14px;">
    <svg width="100%" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${PL}" stop-opacity="${C.dark ? 0.28 : 0.18}"/><stop offset="100%" stop-color="${PL}" stop-opacity="0.01"/></linearGradient></defs>
      ${gridY}<path d="${areaPath}" fill="url(#wg)"/>
      <path d="${linePath}" fill="none" stroke="${PL}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}${labels}${xLabels}
    </svg></div>`;
}

async function loadImageAsBase64(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 240;
        canvas.width=size; canvas.height=size;
        const ctx = canvas.getContext('2d');
        const min = Math.min(img.width, img.height);
        const sx=(img.width-min)/2, sy=(img.height-min)/2;
        ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch(e){ reject(e); }
    };
    img.onerror = reject;
    img.src = url.includes('cloudinary') ? url.replace('/upload/','/upload/w_240,h_240,c_fill/') : url;
  });
}
