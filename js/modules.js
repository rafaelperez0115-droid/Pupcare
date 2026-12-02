// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 💉 Health — Salud
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const Health = {
  // Estado de ánimo → [carita SVG, tono]. Lo que se guarda en Firestore es el NOMBRE ('Feliz', …).
  MOOD_ICONS: {
    'Feliz':['moodHappy','success'], 'Normal':['moodCalm','info'], 'Juguetón':['moodPlayful','primary'], 'Ansioso':['moodAnxious','warning'],
    'Cansado':['moodTired','info'], 'Enfermo':['moodSick','warning'], 'Agresivo':['moodAngry','danger'], 'Asustado':['moodScared','warning'],
  },
  tab: 'vaccines',

  async render() {
    document.getElementById('view-salud').innerHTML = `
      ${wellnessSwitchHTML('salud')}
      <div class="sec-header"><h2 class="sec-title">Salud</h2></div>
      <div class="sub-tabs">
        <button class="sub-tab ${this.tab==='vaccines'?'active':''}"    onclick="Health.switchTab('vaccines')">${Icon.get('syringe',15)} Vacunas</button>
        <button class="sub-tab ${this.tab==='dewormings'?'active':''}"  onclick="Health.switchTab('dewormings')">${Icon.get('bug',15)} Desparasitación</button>
        <button class="sub-tab ${this.tab==='vetVisits'?'active':''}"   onclick="Health.switchTab('vetVisits')">${Icon.get('hospital',15)} Veterinario</button>
        <button class="sub-tab ${this.tab==='medications'?'active':''}" onclick="Health.switchTab('medications')">${Icon.get('pill',15)} Medicamentos</button>
        <button class="sub-tab ${this.tab==='behaviorNotes'?'active':''}" onclick="Health.switchTab('behaviorNotes')">${Icon.get('note',15)} Notas</button>
      </div>
      <div id="healthContent"></div>`;
    this.setupFAB(this.tab);
    await this.loadTab(this.tab);
  },

  // FAB: menú con escaneo IA en vacunas/desparasitación, simple en el resto
  setupFAB(tab) {
    removeFAB();
    const escaneable = (tab === 'vaccines' || tab === 'dewormings');
    if (escaneable && typeof addFABMenu === 'function') {
      addFABMenu([
        { icon:Icon.get('camera',22), label:'Escanear con IA', onClick:()=>ScanAI.start(tab) },
        { icon:Icon.get('edit',22), label:'Registrar manual', onClick:()=>this.openForm(tab) },
      ]);
    } else {
      addFAB(() => this.openForm(tab));
    }
  },

  async switchTab(tab) {
    this.tab = tab;
    document.querySelectorAll('.sub-tab').forEach((b,i) =>
      b.classList.toggle('active', i===['vaccines','dewormings','vetVisits','medications','behaviorNotes'].indexOf(tab))
    );
    this.setupFAB(tab);
    await this.loadTab(tab);
  },

  async loadTab(tab) {
    const c = document.getElementById('healthContent');
    if (!c) return;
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
      if (snap.empty) {
        c.innerHTML = Empty.html(vacios[tab]);
        return;
      }
      // Las vacunas se agrupan por fecha: una aplicación puede cubrir
      // varias enfermedades (vacunas polivalentes).
      if (tab === 'vaccines') {
        c.innerHTML = this.renderVaccineGroups(snap.docs);
        return;
      }

      c.innerHTML = snap.docs.map(doc => {
        const d = doc.data();
        if (tab==='dewormings')    return this.dewormCard(doc.id,d);
        if (tab==='medications')   return this.medicationCard(doc.id,d);
        if (tab==='behaviorNotes') return this.noteCard(doc.id,d);
        return this.vetCard(doc.id,d);
      }).join('');
    } catch(e) { c.innerHTML='<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>'; }
  },

  // ── Agrupar vacunas por fecha de aplicación ──
  // Una misma aplicación puede cubrir varias enfermedades (vacuna polivalente).
  renderVaccineGroups(docs) {
    const groups = {};
    docs.forEach(doc => {
      const d = doc.data();
      const key = d.date || 'sin-fecha';
      if (!groups[key]) groups[key] = [];
      groups[key].push({ id: doc.id, ...d });
    });

    const sorted = Object.entries(groups).sort(([a],[b]) => b.localeCompare(a));

    return sorted.map(([date, items]) => {
      const brand    = items.find(i => i.brand)?.brand || '';
      const nextDate = items.find(i => i.nextDate)?.nextDate || '';
      const isMulti  = items.length > 1;

      const diseases = items.map(i => `
        <div class="vax-disease">
          <span class="vax-disease-name">${sanitize(i.name)}</span>
          <span class="vax-disease-actions">
            <button class="btn-edit" onclick="event.stopPropagation();Health.edit('vaccines','${i.id}')" aria-label="Editar" title="Editar">${Icon.get('edit',17)}</button>
            <button class="btn-delete" onclick="Health.delete('vaccines','${i.id}')" aria-label="Eliminar" title="Eliminar">${Icon.get('trash',17)}</button>
          </span>
        </div>`).join('');

      return `
        <div class="card stagger-item vax-group">
          <div class="card-row">
            <div class="card-icon">${Icon.badge('syringe','primary',22)}</div>
            <div class="card-info">
              <div class="card-title">
                ${isMulti ? 'Vacuna polivalente' : sanitize(items[0].name)}
                ${isMulti ? `<span class="vax-count">${items.length} enfermedades</span>` : ''}
              </div>
              <div class="card-sub">${date!=='sin-fecha'?formatDate(date):'Sin fecha'}${brand?' · '+sanitize(brand):''}</div>
            </div>
            ${!isMulti ? `
              <button class="btn-edit" onclick="event.stopPropagation();Health.edit('vaccines','${Safe.id(items[0].id)}')" aria-label="Editar" title="Editar">${Icon.get('edit',17)}</button>
              <button class="btn-delete" onclick="Health.delete('vaccines','${Safe.id(items[0].id)}')" aria-label="Eliminar" title="Eliminar">${Icon.get('trash',17)}</button>` : ''}
          </div>
          ${isMulti ? `<div class="vax-diseases">${diseases}</div>` : ''}
          ${nextDate ? `<span class="badge badge-primary">${Icon.get('calendar',13)} Próxima: ${formatDate(nextDate)}</span>` : ''}
        </div>`;
    }).join('');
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
  async render() {
    document.getElementById('view-comida').innerHTML = `
      <div class="sec-header">
        <h2 class="sec-title">Alimentación</h2>
        <button class="btn-primary btn-sm" onclick="Feeding.openPlan()">${Icon.get('settings',16)} Plan</button>
      </div>
      <div id="feedContent">${skeletonList(2)}</div>`;
    addFAB(()=>this.openLog());
    await this.load();
  },

  async load() {
    const c=document.getElementById('feedContent');
    if(!c) return;
    try {
      const [planDoc,logSnap]=await Promise.all([subRef('feedingPlan').doc('current').get(),subRef('feedingLog').orderBy('createdAt','desc').limit(30).get()]);
      let html='';
      if(planDoc.exists){
        const p=planDoc.data();
        html+=`<div class="plan-card"><div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">${Icon.badge('bowl','primary',22)}<div><div style="font-weight:700;">${sanitize(p.foodType)}</div>${p.brand?`<div style="font-size:0.8rem;color:var(--text2);">${sanitize(p.brand)}</div>`:''}</div></div><div class="plan-grid"><div class="plan-item"><span>Cantidad</span>${sanitize(String(p.amount))} ${sanitize(String(p.unit||'g'))}</div><div class="plan-item"><span>Comidas/día</span>${sanitize(String(p.mealsPerDay))}</div>${p.schedule?.length?`<div class="plan-item" style="grid-column:1/-1"><span>Horarios</span>${sanitize(p.schedule.join(' · '))}</div>`:''}</div></div>`;
      } else {
        html+=`<div class="card" style="text-align:center;padding:20px;"><p style="color:var(--text2);margin-bottom:12px;">Sin plan de alimentación</p><button class="btn-primary" onclick="Feeding.openPlan()">${Icon.get('settings',16)} Configurar Plan</button></div>`;
      }
      html+=`<h3 style="font-size:0.85rem;font-weight:700;margin:14px 0 10px;color:var(--text2);text-transform:uppercase;letter-spacing:0.5px;">Historial</h3>`;
      if(logSnap.empty){html+=Empty.html({icon:'bowl',title:'Aún no hay comidas registradas',text:'Anota lo que come para ver su rutina y detectar cambios de apetito.',cta:'Registrar comida',action:'Feeding.openLog()'});}
      else{html+=logSnap.docs.map(doc=>{const d=doc.data();return`<div class="card stagger-item"><div class="card-row"><div class="card-icon">${d.ate!==false?Icon.badge('check','success',22):Icon.badge('close','danger',22)}</div><div class="card-info"><div class="card-title">${sanitize(d.foodType||'Comida')}</div><div class="card-sub">${formatDateRelative(d.date)}${d.amount?' · '+sanitize(String(d.amount))+' '+sanitize(String(d.unit||'g')):''}</div></div><button class="btn-delete" onclick="Feeding.delete('${Safe.id(doc.id)}')">${Icon.get('trash',17)}</button></div></div>`;}).join('');}
      c.innerHTML=html;
    } catch(e){c.innerHTML='<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>';}
  },

  openPlan(){openModal('Plan de Alimentación',`<div class="field"><label>Tipo de alimento</label><input type="text" id="fType" placeholder="Ej: Croquetas premium"></div><div class="field"><label>Marca</label><input type="text" id="fBrand" placeholder="Ej: Royal Canin"></div><div class="field-row"><div class="field"><label>Cantidad</label><input type="number" id="fAmount" placeholder="200" min="0"></div><div class="field"><label>Unidad</label><select id="fUnit"><option>g</option><option>ml</option><option>tazas</option></select></div></div><div class="field"><label>Comidas por día</label><input type="number" id="fMeals" value="2" min="1" max="6"></div><div class="field"><label>Horarios (separados por coma)</label><input type="text" id="fSched" placeholder="7:00 AM, 6:00 PM"></div><button class="btn-primary btn-full" onclick="Feeding.savePlan()" style="margin-bottom:16px;">${Icon.get('check',17)} Guardar Plan</button>`);},

  async savePlan(){const type=document.getElementById('fType').value.trim();if(!type){markInvalid('fType','El tipo de alimento es requerido');return;}const s=document.getElementById('fSched').value;showLoading(true);try{await subRef('feedingPlan').doc('current').set({foodType:sanitize(type),brand:sanitize(document.getElementById('fBrand').value.trim()),amount:parseFloat(document.getElementById('fAmount').value)||0,unit:document.getElementById('fUnit').value,mealsPerDay:parseInt(document.getElementById('fMeals').value)||2,schedule:s?s.split(',').map(x=>x.trim()).filter(Boolean):[],updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});closeModal();showToast('Plan guardado','success');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}},

  openLog(){openModal('Registrar Comida',`<div class="field"><label>Alimento</label><input type="text" id="flType" placeholder="Ej: Croquetas"></div><div class="field-row"><div class="field"><label>Cantidad</label><input type="number" id="flAmt" placeholder="200" min="0"></div><div class="field"><label>Unidad</label><select id="flUnit"><option>g</option><option>ml</option><option>tazas</option></select></div></div><div class="field"><label>Fecha</label><input type="date" id="flDate" value="${today()}"></div><div class="field"><label>¿Comió todo?</label><select id="flAte"><option value="true">Sí, comió todo</option><option value="false">No comió todo</option></select></div><button class="btn-primary btn-full" onclick="Feeding.saveLog()" style="margin-bottom:16px;">${Icon.get('check',17)} Registrar</button>`);},

  async saveLog(){showLoading(true);try{await subRef('feedingLog').add({foodType:sanitize(document.getElementById('flType').value.trim())||'Comida',amount:parseFloat(document.getElementById('flAmt').value)||null,unit:document.getElementById('flUnit').value,date:document.getElementById('flDate').value,ate:document.getElementById('flAte').value==='true',createdAt:firebase.firestore.FieldValue.serverTimestamp()});closeModal();showToast('Registrado','success');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}},

  delete(id){showConfirm('¿Eliminar?','No se puede deshacer.',async()=>{showLoading(true);try{await subRef('feedingLog').doc(id).delete();showToast('Eliminado','info');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}});},
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🛁 Care — Cuidados
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const Care = {
  TYPES:{'Baño':'droplet','Corte de uñas':'scissors','Cepillado':'brush','Limpieza de oídos':'ear','Limpieza dental':'tooth','Otro':'sparkles'},

  async render() {
    document.getElementById('view-cuidados').innerHTML=`${wellnessSwitchHTML('cuidados')}<div class="sec-header"><h2 class="sec-title">Cuidados</h2></div><div id="careList">${skeletonList(3)}</div>`;
    addFAB(()=>this.openForm());
    await this.load();
  },

  async load() {
    const c=document.getElementById('careList');if(!c)return;
    try{const snap=await subRef('care').orderBy('createdAt','desc').limit(50).get();
    if(snap.empty){c.innerHTML=Empty.html({icon:'droplet',title:'Sin registros de cuidado',text:'Baños, corte de uñas, cepillado y más, con su historial.',cta:'Registrar primer cuidado',action:'Care.openForm()'});return;}
    c.innerHTML=snap.docs.map(doc=>{const d=doc.data();return`<div class="card stagger-item"><div class="card-row"><div class="card-icon">${Icon.badge(this.TYPES[d.type]||'sparkles','info',22)}</div><div class="card-info"><div class="card-title">${sanitize(d.type)}</div><div class="card-sub">${formatDateRelative(d.date)}${d.product?' · '+sanitize(d.product):''}</div></div><button class="btn-delete" onclick="Care.delete('${Safe.id(doc.id)}')">${Icon.get('trash',17)}</button></div>${d.notes?`<p class="card-note">${sanitize(d.notes)}</p>`:''}</div>`;}).join('');}
    catch(e){c.innerHTML='<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>';}
  },

  openForm(){openModal('Nuevo Cuidado',`<div class="field"><label>Tipo</label><select id="cType">${Object.keys(this.TYPES).map(t=>`<option value="${t}">${t}</option>`).join('')}</select></div><div class="field"><label>Fecha</label><input type="date" id="cDate" value="${today()}"></div><div class="field"><label>Producto (opcional)</label><input type="text" id="cProd" placeholder="Ej: Shampoo neutro"></div><div class="field"><label>Notas</label><textarea id="cNotes" placeholder="Observaciones..."></textarea></div><button class="btn-primary btn-full" onclick="Care.save()" style="margin-bottom:16px;">${Icon.get('check',17)} Guardar</button>`);},

  async save(){showLoading(true);try{await subRef('care').add({type:document.getElementById('cType').value,date:document.getElementById('cDate').value,product:sanitize(document.getElementById('cProd').value.trim()),notes:sanitize(document.getElementById('cNotes').value.trim()),createdAt:firebase.firestore.FieldValue.serverTimestamp()});closeModal();showToast('Registro guardado','success');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}},

  delete(id){showConfirm('¿Eliminar?','No se puede deshacer.',async()=>{showLoading(true);try{await subRef('care').doc(id).delete();showToast('Eliminado','info');await this.load();}catch(e){showToast('Error','error');}finally{showLoading(false);}});},
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📸 Album — Álbum con visor y borrado
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const Album = {
  photos: [],
  currentIndex: 0,

  async render() {
    document.getElementById('view-album').innerHTML = `
      <div class="sec-header">
        <h2 class="sec-title">Álbum de ${sanitize(Profile.data?.name||'tu mascota')}</h2>
      </div>
      <div class="album-tools" role="group" aria-label="Herramientas del álbum">
        <button type="button" class="btn-compare" onclick="Album.openCompare()">${Icon.get('compare',16)} Comparar</button>
        <button type="button" class="btn-compare" onclick="GrowthAI.showTimeline()">${Icon.get('timeline',16)} Línea de tiempo</button>
        <button type="button" class="btn-compare" onclick="GrowthAI.showHistory()">${Icon.get('chart',16)} Análisis</button>
      </div>
      <input type="file" id="albumInput" accept="image/*" style="display:none" onchange="Album.handleUpload(event)">
      <div id="albumGrid">${skeletonAlbum(9)}</div>
    `;
    addFAB(() => document.getElementById('albumInput').click());
    await this.load();
  },

  async load() {
    const c = document.getElementById('albumGrid');
    if (!c) return;
    try {
      const snap = await subRef('photos').orderBy('createdAt','desc').limit(60).get();
      if (snap.empty) {
        this.photos = [];
        c.innerHTML = Empty.html({icon:'image',title:'Tu álbum está esperando su primera foto',text:'Sube fotos cada mes y la IA analizará cómo crece.',cta:'Añadir foto',action:"document.getElementById('albumInput').click()"});
        return;
      }

      // Guardar fotos en memoria para la navegación
      this.photos = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

      // Agrupar por mes
      const groups = {};
      this.photos.forEach((p, idx) => {
        const m = (p.date||'').slice(0,7) || localISO().slice(0,7);
        if (!groups[m]) groups[m] = [];
        groups[m].push({ ...p, idx });
      });

      const sortedMonths = Object.entries(groups)
        .sort(([a],[b]) => b.localeCompare(a));

      // El visor (flechas siguiente/anterior) debe recorrer las fotos en el MISMO orden en
      // que se ven en la cuadrícula: meses de más nuevo a más antiguo y, dentro de cada
      // mes, tal como aparecen. Antes seguía el orden de subida y saltaba de un mes a otro.
      const enOrden = sortedMonths.flatMap(([, arr]) => arr);
      enOrden.forEach((p, i) => { p.idx = i; });
      this.photos = enOrden.map(({ idx, ...foto }) => foto);

      // Conjunto de meses que tienen fotos (para saber si hay mes anterior)
      const monthsWithPhotos = new Set(sortedMonths.map(([m]) => m));

      c.innerHTML = sortedMonths
        .map(([month, photos]) => {
          const [y,m] = month.split('-');
          const label = new Date(parseInt(y),parseInt(m)-1,1)
            .toLocaleDateString('es-ES',{month:'long',year:'numeric'})
            .toUpperCase();

          // Calcular el mes anterior
          const prevDate = new Date(parseInt(y), parseInt(m)-2, 1);
          const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth()+1).padStart(2,'0')}`;
          const hasPreviousMonth = monthsWithPhotos.has(prevKey);

          return `
            <div class="album-month-header">${label}</div>
            <div class="album-grid">
              ${photos.map(p => `
                <div class="album-item stagger-item" onclick="Album.openViewer(${p.idx})">
                  <img src="${Safe.url(thumbUrl(p.url, 400))}" alt="${Safe.attr(p.caption||'Foto')}" loading="lazy" decoding="async" onload="this.classList.add('img-loaded')">
                </div>
              `).join('')}
            </div>
            ${hasPreviousMonth ? `
            <button class="btn-growth-ai" onclick="GrowthAI.analyze('${Safe.id(month)}')">
              ${Icon.get('sparkles',17)} Analizar crecimiento con IA
            </button>` : ''}`;
        }).join('');
    } catch(e) {
      c.innerHTML = '<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar</p>';
    }
  },

  // ── Abrir visor ──
  openViewer(index) {
    this.currentIndex = index;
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
    if (e.key==='ArrowLeft')  Album.prevPhoto();
    if (e.key==='ArrowRight') Album.nextPhoto();
    if (e.key==='Escape')     Album.closeViewer();
  },

  renderViewer() {
    const viewer = document.getElementById('photoViewer');
    if (!viewer) return;
    const photo = this.photos[this.currentIndex];
    if (!photo) return;
    const total = this.photos.length;
    const idx   = this.currentIndex;

    // Dots de navegación (máx 7 para no saturar)
    const showDots = total <= 10;
    const dotsHtml = showDots
      ? this.photos.map((_,i) => `<div style="width:${i===idx?'18px':'6px'};height:6px;border-radius:3px;background:${i===idx?'var(--primary)':'rgba(255,255,255,0.3)'};transition:all 0.3s;"></div>`).join('')
      : `<span style="color:rgba(255,255,255,0.6);font-size:0.82rem;">${idx+1} de ${total}</span>`;

    viewer.innerHTML = `
      <!-- Barra superior -->
      <div style="position:absolute;top:0;left:0;right:0;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;background:linear-gradient(to bottom,rgba(0,0,0,0.85),transparent);z-index:10;">
        <button onclick="Album.closeViewer()" aria-label="Volver" style="width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,0.12);color:#fff;font-size:1.4rem;display:flex;align-items:center;justify-content:center;">${Icon.get('arrowLeft',20)}</button>
        <span style="color:rgba(255,255,255,0.8);font-size:0.82rem;font-weight:600;">${idx+1} / ${total}</span>
        <div style="display:flex;gap:8px;">
          <button onclick="Album.sharePhoto()" style="width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,0.12);color:#fff;font-size:1rem;display:flex;align-items:center;justify-content:center;" title="Compartir foto">${Icon.get('share',17)}</button>
          <button onclick="Album.deletePhoto('${Safe.id(photo.id)}',${idx})" style="width:38px;height:38px;border-radius:50%;background:rgba(var(--danger-rgb),0.2);color:var(--danger);font-size:1rem;display:flex;align-items:center;justify-content:center;" title="Eliminar foto">${Icon.get('trash',17)}</button>
        </div>
      </div>

      <!-- Foto -->
      <div id="photoZoomWrap" style="flex:1;display:flex;align-items:center;justify-content:center;width:100%;padding:70px 12px 12px;overflow:hidden;">
        <img id="viewerImg" src="${Safe.url(optimizedUrl(photo.url, 1200))}" alt="${Safe.attr(photo.caption||'Foto')}"
          style="max-width:100%;max-height:100%;object-fit:contain;border-radius:10px;transition:transform 0.25s ease;touch-action:none;">
      </div>

      <!-- Caption -->
      ${photo.caption ? `<p style="color:rgba(255,255,255,0.7);font-size:0.85rem;text-align:center;padding:4px 24px;margin-bottom:4px;">${sanitize(photo.caption)}</p>` : ''}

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
    if (this.currentIndex > 0) { this.currentIndex--; this.renderViewer(); }
  },
  nextPhoto() {
    if (this.currentIndex < this.photos.length - 1) { this.currentIndex++; this.renderViewer(); }
  },

  closeViewer() {
    document.removeEventListener('keydown', this._keyHandler);
    const v = document.getElementById('photoViewer');
    if (v) v.style.display = 'none';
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
    if (url === undefined) { const ph = this.photos && this.photos[this.currentIndex]; url = ph ? ph.url : ''; caption = ph ? (ph.caption || '') : ''; }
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
