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

async function exportHistoryPDF() {
  if (!PET_ID || !Profile.data) { showToast('Primero configura el perfil de tu mascota','error'); return; }
  if (!Libs.ready()) {
    showLoading(true);
    try { await Libs.load(); }
    catch (e) { showLoading(false); showToast('No se pudo cargar el generador de PDF. Revisa tu conexión e intenta de nuevo.','error'); return; }
    showLoading(false);
  }

  closeSettings();
  showLoading(true);
  showToast('Generando el historial en PDF...', 'info', 10000);

  try {
    const pet = Profile.data;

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

    // Foto en base64 (para evitar problemas CORS en html2canvas)
    let petPhoto = null;
    if (pet.photoUrl) {
      try { petPhoto = await loadImageAsBase64(pet.photoUrl); } catch(e) {}
    }

    // Próxima vacuna
    let nextVax = null;
    vacSnap.docs.forEach(d => { const nd=d.data().nextDate; if(nd&&(!nextVax||nd<nextVax)) nextVax=nd; });
    const lastDew = dewSnap.empty ? null : dewSnap.docs[0].data();
    const now = new Date();

    // Weights
    const _uw = Units.prefWeight();   // todos los pesos en una sola unidad (el historial puede mezclar kg y lb)
    const r1 = (x) => (typeof x === 'number' && isFinite(x)) ? Math.round(x * 10) / 10 : x;
    const weights = weightSnap.docs.map(d => ({ weight:r1(Units.weight(d.data().weight, d.data().unit||'kg', _uw)), date:d.data().date||'', unit:_uw }));

    // Alturas
    const _uh = Units.prefHeight();
    const heights = heightSnap.docs.map(d => ({ height:r1(Units.height(d.data().height, d.data().unit||'cm', _uh)), date:d.data().date||'', unit:_uh }));

    // Gastos del año en curso, por categoría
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

    // Construir el HTML del reporte
    const reportHTML = buildReportHTML({ pet, petPhoto, vacSnap, dewSnap, vetSnap, medSnap, notesSnap, weights, heights, expByCat, expTotal, thisYear, nextVax, lastDew, now });

    // Contenedor oculto
    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;background:#FFFFFF;';
    container.innerHTML = reportHTML;
    document.body.appendChild(container);

    // Esperar a que la imagen cargue
    await new Promise(r => setTimeout(r, 300));

    // Puntos donde se puede cortar la página sin partir una fila o un bloque
    const root = container.firstElementChild;
    const top0 = root.getBoundingClientRect().top;
    const cortes = [...root.querySelectorAll('[data-blk]')].map(el => Math.round(el.getBoundingClientRect().top - top0) - 6);
    const altoHoja = root.getBoundingClientRect().height || 1;

    // Capturar con html2canvas
    const canvas = await html2canvas(root, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      logging: false,
      useCORS: true,
      allowTaint: true,
    });

    document.body.removeChild(container);

    // Generar PDF en A4 a lo ancho de la hoja; si no cabe, sigue en otra página
    // cortando solo entre bloques (nunca a la mitad de una fila).
    const { jsPDF } = window.jspdf;
    const PAGE_W = 210, PAGE_H = 297; // A4 en mm
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const escala = canvas.height / altoHoja;                 // px de la captura por px de la hoja
    const paginaPx = Math.floor(canvas.width * PAGE_H / PAGE_W);
    const puntos = cortes.map(c => Math.round(c * escala)).filter(c => c > 0 && c < canvas.height).sort((a, b) => a - b);
    let inicio = 0, pagina = 0;
    while (inicio < canvas.height - 2) {
      let fin = Math.min(canvas.height, inicio + paginaPx);
      if (fin < canvas.height) {
        const mejor = puntos.filter(c => c > inicio + paginaPx * 0.5 && c <= fin).pop();
        if (mejor) fin = mejor;
      }
      const trozo = document.createElement('canvas');
      trozo.width = canvas.width; trozo.height = fin - inicio;
      const cx = trozo.getContext('2d');
      cx.fillStyle = '#FFFFFF'; cx.fillRect(0, 0, trozo.width, trozo.height);
      cx.drawImage(canvas, 0, inicio, canvas.width, fin - inicio, 0, 0, canvas.width, fin - inicio);
      if (pagina > 0) pdf.addPage();
      pdf.addImage(trozo.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PAGE_W, (fin - inicio) * PAGE_W / canvas.width);
      inicio = fin; pagina++;
    }

    const fileName = `Historial_${pet.name.replace(/\s+/g,'_')}_${localISO(now)}.pdf`;
    pdf.save(fileName);

    showLoading(false);
    showToast('Reporte generado', 'success');

  } catch(e) {
    console.error('Error generando PDF:', e);
    showLoading(false);
    showToast('Error al generar el reporte', 'error');
  }
}

function buildReportHTML(d) {
  const { pet, petPhoto, vacSnap, dewSnap, vetSnap, medSnap, notesSnap, weights, heights, expByCat, expTotal, thisYear, now } = d;

  // Hoja clara para imprimir: tinta negra y un solo color de acento (el que eligió el usuario)
  const P = THEME.primaryDark || THEME.primary, INK = '#14141F', MUTED = '#5E5D70', LINE = '#E6E4EE', SOFT = '#F6F5FA';
  const OK = '#047857', WARN = '#B45309', BAD = '#B91C1C';
  const fmtMoney = (n) => 'RD$' + (parseFloat(n)||0).toLocaleString('es-DO', { minimumFractionDigits: 2 });
  const okDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const fd = (s) => okDate(s) ? formatDate(s) : '—';
  const dias = (s) => { const t = new Date(now); t.setHours(0,0,0,0); return Math.round((new Date(s + 'T00:00:00') - t) / 86400000); };
  const esc = (x) => sanitize(String(x == null ? '' : x));

  // ── Estado de una lista con "próxima" (vacunas / desparasitación) ──
  const estado = (docs, vacio) => {
    if (!docs.length) return { tone: MUTED, txt: vacio, sub: '' };
    const fut = docs.map(x => x.nextDate).filter(s => okDate(s) && dias(s) >= 0).sort();
    if (fut.length) { const dd = dias(fut[0]); return { tone: dd <= 15 ? WARN : OK, txt: dd <= 15 ? (dd === 0 ? 'Toca hoy' : `Próxima en ${dd} días`) : 'Al día', sub: 'Próxima: ' + fd(fut[0]) }; }
    if (docs.some(x => okDate(x.nextDate))) return { tone: BAD, txt: 'Vencida', sub: 'Requiere nueva dosis' };
    return { tone: OK, txt: 'Al día', sub: 'Sin próxima fecha registrada' };
  };

  const vac = vacSnap.docs.map(x => x.data());
  const dew = dewSnap.docs.map(x => x.data());
  const meds = medSnap.docs.map(x => x.data()).map(m => {
    const ended = okDate(m.endDate) && dias(m.endDate) < 0;
    return Object.assign({ _active: m.active !== false && !ended }, m);
  });
  const vets = vetSnap.docs.map(x => x.data());
  const notes = notesSnap.docs.map(x => x.data()).slice(0, 5);

  // Vacunas agrupadas por aplicación (una polivalente = una fila)
  const grupos = {};
  vac.forEach(v => { const k = v.date || 'sin-fecha'; (grupos[k] = grupos[k] || []).push(v); });
  const aplicaciones = Object.entries(grupos).sort(([a], [b]) => b.localeCompare(a));

  const stVac = estado(vac, 'Sin registros');
  const stDew = estado(dew, 'Sin registros');
  const activos = meds.filter(m => m._active);

  // ── Piezas ──
  const th = (t, w) => `<th style="text-align:left;font-size:11px;font-weight:700;color:${MUTED};text-transform:uppercase;letter-spacing:0.6px;padding:0 10px 8px 0;${w ? 'width:' + w + ';' : ''}border-bottom:2px solid ${INK};">${t}</th>`;
  const td = (t, extra) => `<td style="font-size:13px;color:${INK};padding:9px 10px 9px 0;vertical-align:top;line-height:1.4;${extra || ''}">${t}</td>`;
  const fila = (celdas, i) => `<tr ${i ? 'data-blk ' : ''}style="border-bottom:1px solid ${LINE};">${celdas}</tr>`;
  const seccion = (titulo, extra, cabeza, filas) => `
    <div data-blk style="margin-top:26px;">
      <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:10px;">
        <div style="font-size:18px;font-weight:800;color:${INK};">${titulo}</div>
        ${extra ? `<div style="font-size:12px;color:${MUTED};">${extra}</div>` : ''}
      </div>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr>${cabeza}</tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>`;
  const estadoCelda = (label, st) => `
    <div style="flex:1;padding:14px 16px;border:1px solid ${LINE};border-radius:12px;background:${SOFT};">
      <div style="font-size:11px;font-weight:700;color:${MUTED};text-transform:uppercase;letter-spacing:0.6px;">${label}</div>
      <div style="display:flex;align-items:center;gap:7px;margin-top:6px;">
        <span style="width:9px;height:9px;border-radius:50%;background:${st.tone};flex-shrink:0;"></span>
        <span style="font-size:16px;font-weight:800;color:${st.tone};">${st.txt}</span>
      </div>
      ${st.sub ? `<div style="font-size:12px;color:${MUTED};margin-top:4px;">${st.sub}</div>` : ''}
    </div>`;

  const photoHTML = petPhoto
    ? `<img src="${Safe.url(petPhoto)}" style="width:108px;height:108px;border-radius:50%;object-fit:cover;border:3px solid ${P};display:block;" alt="${Safe.attr(pet.name)}">`
    : `<div style="width:108px;height:108px;border-radius:50%;background:${SOFT};border:3px solid ${P};display:flex;align-items:center;justify-content:center;color:${P};">${PDF_ICONS.paw}</div>`;

  const peso = pet.currentWeight ? esc(pet.currentWeight) + ' ' + esc(pet.weightUnit || 'kg') : '—';
  const altura = pet.currentHeight ? esc(pet.currentHeight) + ' ' + esc(pet.heightUnit || 'cm') : '';
  const dato = (label, value) => `<div style="flex:1;min-width:0;"><div style="font-size:11px;font-weight:700;color:${MUTED};text-transform:uppercase;letter-spacing:0.6px;">${label}</div><div style="font-size:15px;font-weight:700;color:${INK};margin-top:4px;">${value}</div></div>`;

  // ── Secciones con datos (las vacías no se imprimen) ──
  let cuerpo = '';
  if (aplicaciones.length) cuerpo += seccion('Vacunas', `${aplicaciones.length} aplicaci${aplicaciones.length === 1 ? 'ón' : 'ones'}`,
    th('Fecha', '110px') + th('Vacuna') + th('Marca', '110px') + th('Próxima', '110px'),
    aplicaciones.map(([fecha, items], i) => {
      const nombres = items.map(i => esc(i.name)).filter(Boolean);
      const nombre = items.length > 1 ? `<b>Polivalente</b><div style="color:${MUTED};font-size:12px;margin-top:2px;">${nombres.join(', ')}</div>` : `<b>${nombres[0] || 'Vacuna'}</b>`;
      const marca = (items.find(i => i.brand) || {}).brand;
      const prox = (items.find(i => i.nextDate) || {}).nextDate;
      return fila(td(fd(fecha)) + td(nombre) + td(marca ? esc(marca) : '—') + td(fd(prox)), i);
    }).join(''));
  if (dew.length) cuerpo += seccion('Desparasitaciones', '',
    th('Fecha', '110px') + th('Producto') + th('Tipo', '110px') + th('Próxima', '110px'),
    dew.map((w, i) => fila(td(fd(w.date)) + td('<b>' + esc(w.product || '—') + '</b>' + (w.dose ? `<div style="color:${MUTED};font-size:12px;">${esc(w.dose)}</div>` : '')) + td(esc(w.type || '—')) + td(fd(w.nextDate)), i)).join(''));
  if (meds.length) cuerpo += seccion('Medicamentos', activos.length ? `${activos.length} activo${activos.length === 1 ? '' : 's'}` : '',
    th('Medicamento') + th('Dosis y frecuencia') + th('Periodo', '170px') + th('Estado', '90px'),
    meds.map((m, i) => fila(td('<b>' + esc(m.name || '—') + '</b>') + td([m.dose, m.frequency].filter(Boolean).map(esc).join(' · ') || '—') +
      td(fd(m.startDate) + (okDate(m.endDate) ? ' – ' + fd(m.endDate) : '')) + td(`<b style="color:${m._active ? OK : MUTED};">${m._active ? 'Activo' : 'Finalizado'}</b>`), i)).join(''));
  if (vets.length) cuerpo += seccion('Visitas veterinarias', '',
    th('Fecha', '110px') + th('Motivo y diagnóstico') + th('Veterinario', '130px') + th('Costo', '90px'),
    vets.map((v, i) => fila(td(fd(v.date)) + td('<b>' + esc(v.reason || '—') + '</b>' + (v.diagnosis ? `<div style="color:${MUTED};font-size:12px;margin-top:2px;">${esc(v.diagnosis)}</div>` : '') + (v.treatment ? `<div style="color:${MUTED};font-size:12px;">Tratamiento: ${esc(v.treatment)}</div>` : '')) +
      td(v.vet ? 'Dr. ' + esc(v.vet) : '—') + td(v.cost ? '$' + esc(v.cost) : '—'), i)).join(''));
  if ((heights || []).length) cuerpo += seccion('Altura (a la cruz)', '',
    th('Fecha', '110px') + th('Altura'),
    heights.slice(-6).reverse().map((h, i) => fila(td(fd(h.date)) + td('<b>' + esc(h.height) + ' ' + esc(h.unit) + '</b>'), i)).join(''));
  if (notes.length) cuerpo += seccion('Notas de comportamiento', 'últimas ' + notes.length,
    th('Fecha', '110px') + th('Ánimo', '110px') + th('Observación'),
    notes.map((n, i) => fila(td(fd(n.date)) + td('<b>' + esc(n.mood || 'Nota') + '</b>') + td(esc(n.text || '—')), i)).join(''));
  const gastos = Object.entries(expByCat || {}).sort(([,a],[,b]) => b - a);
  if (gastos.length) cuerpo += seccion('Gastos ' + thisYear, 'Total: ' + fmtMoney(expTotal),
    th('Categoría') + th('Monto', '160px'),
    gastos.map(([c, a], i) => fila(td(esc(c)) + td(fmtMoney(a)), i)).join(''));
  if (!cuerpo) cuerpo = `<div data-blk style="margin-top:26px;padding:18px;border:1px dashed ${LINE};border-radius:12px;font-size:14px;color:${MUTED};">Aún no hay registros de salud.</div>`;

  const fStr = `${now.getDate()} ${now.toLocaleDateString('es-ES',{month:'short'}).replace('.', '')} ${now.getFullYear()} · ${now.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}`;
  const sub = [pet.breed, pet.sex, pet.birthDate ? calcAge(pet.birthDate) : ''].filter(Boolean).map(esc).join(' · ');

  return `
  <div style="width:800px;background:#FFFFFF;padding:40px 44px 34px;font-family:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:${INK};box-sizing:border-box;">

    <!-- Encabezado -->
    <div data-blk style="display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid ${LINE};">
      <div style="display:flex;align-items:center;gap:10px;">
        <div style="width:34px;height:34px;border-radius:10px;background:${P};display:flex;align-items:center;justify-content:center;color:#fff;transform:scale(0.8);">${PDF_ICONS.paw}</div>
        <div>
          <div style="font-size:16px;font-weight:800;color:${INK};line-height:1.1;">PupCare</div>
          <div style="font-size:12px;color:${MUTED};">Historial de salud</div>
        </div>
      </div>
      <div style="text-align:right;font-size:12px;color:${MUTED};">Generado el<br><b style="font-size:13px;color:${INK};">${fStr}</b></div>
    </div>

    <!-- Identidad -->
    <div data-blk style="display:flex;align-items:center;gap:22px;margin-top:24px;">
      <div style="flex-shrink:0;">${photoHTML}</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:38px;font-weight:800;line-height:1.05;color:${INK};">${esc(pet.name)}</div>
        ${sub ? `<div style="font-size:15px;color:${MUTED};margin-top:6px;">${sub}</div>` : ''}
      </div>
    </div>
    <div data-blk style="display:flex;gap:18px;margin-top:20px;padding:14px 0;border-top:1px solid ${LINE};border-bottom:1px solid ${LINE};">
      ${dato('Nacimiento', pet.birthDate ? formatDate(pet.birthDate) : '—')}
      ${dato('Peso actual', peso)}
      ${altura ? dato('Altura', altura) : ''}
      ${dato('Medicación activa', activos.length ? activos.map(m => esc(m.name)).join(', ') : 'Ninguna')}
    </div>

    <!-- Estado -->
    <div data-blk style="display:flex;gap:12px;margin-top:18px;">
      ${estadoCelda('Vacunas', stVac)}
      ${estadoCelda('Desparasitación', stDew)}
    </div>

    <!-- Peso -->
    ${buildWeightChartHTML(weights)}

    ${cuerpo}

    <!-- Pie -->
    <div data-blk style="display:flex;align-items:center;justify-content:space-between;margin-top:30px;padding-top:14px;border-top:1px solid ${LINE};font-size:11px;color:${MUTED};">
      <div>Datos registrados por el propietario en PupCare. No sustituye la valoración veterinaria.</div>
      <div>${esc(pet.name)} · ${now.toLocaleDateString('es-ES')}</div>
    </div>
  </div>`;
}

function buildWeightChartHTML(weights) {
  const P = THEME.primary, INK = '#14141F', MUTED = '#5E5D70', LINE = '#E6E4EE';
  const head = (extra) => `<div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:6px;">
      <div style="font-size:18px;font-weight:800;color:${INK};">Evolución del peso</div>${extra || ''}</div>`;

  if (weights.length < 2) {
    return `<div data-blk style="margin-top:26px;">${head()}
      <div style="font-size:13px;color:${MUTED};">Se necesitan al menos 2 registros de peso para ver la gráfica.</div>
    </div>`;
  }

  const W=712, H=220, pL=40, pR=20, pT=28, pB=34;
  const cW=W-pL-pR, cH=H-pT-pB;
  const wVals=weights.map(w=>w.weight);
  const maxW=Math.max(...wVals);
  const scaleMax=Math.ceil(maxW/10)*10||10;
  const n=weights.length;

  const pts=weights.map((w,i)=>({
    x: pL+(n===1?cW/2:(i/(n-1))*cW),
    y: pT+cH-((w.weight)/scaleMax)*cH,
    w: w.weight, d: w.date, u: w.unit,
  }));

  const linePath=pts.map((p,i)=>`${i===0?'M':'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath=`${linePath} L${pts[n-1].x.toFixed(1)},${(pT+cH).toFixed(1)} L${pts[0].x.toFixed(1)},${(pT+cH).toFixed(1)} Z`;

  let gridY='';
  const ySteps=4;
  for(let i=0;i<=ySteps;i++){
    const val=(scaleMax/ySteps)*i;
    const ly=pT+cH-(i/ySteps)*cH;
    gridY+=`<line x1="${pL}" y1="${ly}" x2="${W-pR}" y2="${ly}" stroke="${LINE}" stroke-width="1"/>`;
    gridY+=`<text x="${pL-8}" y="${ly+4}" text-anchor="end" font-size="11" fill="${MUTED}">${Math.round(val)}</text>`;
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
    dots+=`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${P}" stroke="#FFFFFF" stroke-width="2"/>`;
    if (conEtiqueta.has(i)) labels+=`<text x="${(p.x+dx(i)).toFixed(1)}" y="${(p.y-11).toFixed(1)}" text-anchor="${ancla(i)}" font-size="12" font-weight="700" fill="${INK}">${num(p.w)} ${sanitize(String(p.u))}</text>`;
    if(p.d && conFecha.has(i)) xLabels+=`<text x="${(p.x+dx(i)).toFixed(1)}" y="${H-10}" text-anchor="${ancla(i)}" font-size="11" fill="${MUTED}">${formatDate(p.d).replace(/ de /g,' ')}</text>`;
  });

  const curW=weights[n-1];

  return `<div data-blk style="margin-top:26px;">
    ${head(`<div style="font-size:12px;color:${MUTED};">Último registro: <b style="color:${INK};">${num(curW.weight)} ${sanitize(String(curW.unit))}</b> · ${n} registros</div>`)}
    <svg width="100%" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${P}" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="${P}" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      ${gridY}
      <path d="${areaPath}" fill="url(#wg)"/>
      <path d="${linePath}" fill="none" stroke="${P}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      ${labels}
      ${xLabels}
    </svg>
  </div>`;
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
