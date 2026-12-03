// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🏠 home.js v4 — Dashboard + Clima + Resumen Mensual
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const Home = {

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🏠 DASHBOARD PREMIUM
  // v52: la mascota es la protagonista. Arriba solo lo de hoy
  // (accesos, clima, próximamente, resumen, un recuerdo); el resto en "Más sobre…".
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async render() {
    const view = document.getElementById('view-inicio');
    if (!view) return;

    if (!PET_ID || !Profile.data) {
      await this.renderWelcome(view);
      return;
    }

    const pet = Profile.data;
    const nombre = sanitize(pet.name || 'tu mascota');
    const esDemo = (typeof isDemoUser === 'function' && isDemoUser());

    view.innerHTML = `
      <div class="home2">
      ${esDemo ? `
        <div class="demo-notice stagger-item">
          <div class="demo-notice-head">${Icon.get('info',17)} Estás en el modo de prueba</div>
          <p class="demo-notice-text">
            Los datos que ves son <strong>de ejemplo</strong> y se comparten entre
            todos los visitantes de la demo — no son un error. Explora libremente:
            nada de lo que hagas aquí afecta a nadie.
          </p>
          <button class="btn-primary btn-sm demo-notice-btn" onclick="logout()">
            ${Icon.get('sparkles',16)} Crear mi cuenta y registrar mi mascota
          </button>
        </div>` : ''}

      <!-- A. La mascota, protagonista -->
      ${this.heroHTML(pet)}

      <!-- Primeros pasos (usuarios nuevos) -->
      <div id="onboardingChecklist"></div>

      <!-- Mensajes inteligentes (solo cuando hay algo que decir) -->
      <div id="smartMessages"></div>

      <!-- B. Accesos rápidos -->
      ${this.quickActionsHTML()}

      <!-- C. Clima (compacto, pintado al instante desde la caché) -->
      ${this.weatherInitialHTML()}

      <!-- D. Próximamente: vacunas, desparasitaciones y tareas juntas -->
      <section class="home-section h2-next" id="upcomingSection">
        <div class="h2-head">
          <h3 class="h2-title">Próximamente</h3>
          <button class="h2-link" onclick="Calendar.open()">Calendario</button>
        </div>
        <div id="upcomingList">${skeletonList(2)}</div>
        <button class="h2-add" onclick="Home.openTaskForm()">${Icon.get('plus',16)} Añadir tarea</button>
      </section>

      <!-- E. Resumen del día -->
      <div id="todayRow"></div>

      <!-- F. Un recuerdo -->
      <div id="memoryCard" class="home-section"></div>

      <!-- G. Asistente -->
      <button class="h2-assist" onclick="Assistant.open()">
        <span class="h2-assist-ic">${Icon.get('sparkles',21)}</span>
        <span class="h2-assist-info">
          <span class="h2-assist-title">Pregúntale al asistente</span>
          <span class="h2-assist-sub">Dudas sobre ${nombre}: salud, comida y ejercicio</span>
        </span>
        ${Icon.get('chevronRight',18)}
      </button>

      <!-- H. Todo lo demás, a un toque (se carga solo al abrirlo) -->
      <section class="h2-more">
        <button class="h2-more-btn" id="homeMoreBtn" aria-expanded="false" aria-controls="homeMore" onclick="Home.toggleMore()">
          <span>Más sobre ${nombre}</span>${Icon.get('chevronDown',18)}
        </button>
        <div id="homeMore" hidden></div>
      </section>

      <!-- Entrada de foto para la acción rápida -->
      <input type="file" id="quickPhotoInput" accept="image/*" style="display:none" onchange="Album.handleUpload(event)">
      </div>
    `;

    // El "+" flotante ya no hace falta: los accesos rápidos y "Más" cubren lo mismo
    if (typeof removeFAB === 'function') removeFAB();

    this.syncWeather();
    this.loadInfoGrid();
    this.loadSmartMessages();
    if (typeof Onboarding !== 'undefined') Onboarding.render();
    this.loadUpcoming();
    this.loadMemory();
    if (this._moreOpen) this.toggleMore(true);
  },

  // Sección plegable "Más sobre…": lo que antes llenaba el Inicio
  toggleMore(forceOpen) {
    const box = document.getElementById('homeMore');
    const btn = document.getElementById('homeMoreBtn');
    if (!box || !btn) return;
    const abrir = forceOpen === true || box.hidden;
    if (!abrir) {
      box.hidden = true; box.innerHTML = '';
      btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('open');
      this._moreOpen = false;
      return;
    }
    this._moreOpen = true;
    btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open');
    const monthName = new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).toUpperCase();
    box.innerHTML = `
      <!-- Salud de un vistazo -->
      <div class="well-grid" id="infoGrid">${this.wellSkeleton()}</div>

      <div id="healthStatusCard" class="health-status-card">
        <div class="skeleton sk-line" style="width:40%;margin:0 auto;"></div>
      </div>

      <!-- Evolución -->
      <div class="ui-card ui-card--elev evo-card" id="evolutionCard">
        <div class="evo-head">
          <span class="ui-section-title">Evolución de peso</span>
          <span id="evoUnitToggle"></span>
        </div>
        <div id="evoDelta" class="evo-delta"></div>
        <div id="evolutionBody"><div class="skeleton sk-line" style="height:110px;border-radius:12px;"></div></div>
        <div class="evo-links">
          <button class="evo-link" onclick="Profile.showWeightChart()">${Icon.get('chart',15)} Ver historial</button>
          <button class="evo-link" onclick="GrowthAI.openStudio()">${Icon.get('sparkles',15)} Growth Studio</button>
        </div>
      </div>

      <!-- Tareas -->
      <div class="home-section">
        <div class="home-sec-header">
          <div class="home-sec-title">Tareas pendientes</div>
          <button class="btn-add" onclick="Home.openTaskForm()">+ Añadir</button>
        </div>
        <div id="tasksList">${skeletonList(2)}</div>
        <div id="completedSection" style="margin-top:12px;">
          <button class="btn-completed-toggle" id="completedToggleBtn" onclick="Home.toggleCompleted()">
            ${Icon.get('clipboard',16)} Ver historial de tareas completadas
          </button>
          <div id="completedList" style="display:none;margin-top:10px;"></div>
        </div>
      </div>

      <!-- Actividad reciente -->
      <div class="home-section">
        <div class="home-sec-header">
          <div class="home-sec-title">Actividad reciente</div>
          <button class="btn-add" onclick="Home.openActivityForm()">+ Registrar</button>
        </div>
        <div id="recentActivity">${skeletonList(3)}</div>
      </div>

      <!-- Consejos por edad y raza -->
      <div id="tipsCard"></div>

      <!-- Resumen mensual -->
      <div class="home-section">
        <div class="home-sec-header">
          <div class="home-sec-title">Este mes</div>
          <span style="font-size:0.74rem;color:var(--text2);font-weight:600;">${monthName}</span>
        </div>
        <div class="monthly-grid" id="monthlyStats">
          <div class="monthly-card"><div class="monthly-icon">${Icon.badge('clock','primary',20)}</div><div class="monthly-info"><div class="monthly-num">—</div><div class="monthly-label">Cargando</div></div></div>
        </div>
        <button class="btn-annual-stats" onclick="Home.showAnnualStats()">
          ${Icon.get('chart',17)} Ver resumen anual
        </button>
      </div>`;
    box.hidden = false;
    this.loadInfoGrid();
    this.loadHealthStatus();
    this.loadEvolution();
    this.loadTasks();
    this.loadRecentActivity();
    if (typeof Tips !== 'undefined') Tips.renderCard();
    this.loadMonthlyStats();
  },

  // Recuerdo del día (lo dibuja diary.js; si ese módulo no cargó, la sección queda vacía)
  loadMemory() {
    if (typeof Diary !== 'undefined' && Diary.loadMemory) Diary.loadMemory();
  },

  // ── A. Hero: la foto de la mascota es la protagonista ──
  heroHTML(pet) {
    const tieneFoto = !!pet.photoUrl;
    const partes = [
      pet.breed ? sanitize(pet.breed) : '',
      pet.birthDate ? calcAge(pet.birthDate) : '',
      pet.currentWeight ? `${sanitize(String(pet.currentWeight))} ${sanitize(String(pet.weightUnit || 'kg'))}` : '',
    ].filter(Boolean);
    return `
      <div class="home-hero${tieneFoto ? '' : ' is-empty'} stagger-item" id="dashHero" onclick="navigate('perfil')" role="button" tabindex="0"
        aria-label="Ver el perfil de ${Safe.attr(pet.name)}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();navigate('perfil');}">
        ${tieneFoto
          ? `<img class="home-hero-img" src="${Safe.url(optimizedUrl(pet.photoUrl, 900))}" alt="">`
          : `<div class="home-hero-paw">${Icon.get('paw', 84)}</div>`}
        <div class="home-hero-shade"></div>
        <div class="home-hero-body">
          <span class="ui-chip home-hero-chip" id="heroStatus">${Icon.get('activity', 14)} Revisando…</span>
          <h2 class="home-hero-name">${sanitize(pet.name)}</h2>
          ${partes.length ? `<p class="home-hero-meta">${partes.join(' · ')}</p>` : ''}
        </div>
      </div>`;
  },

  updateHero() {
    const el = document.getElementById('dashHero');
    if (!el || !Profile.data) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = this.heroHTML(Profile.data).trim();
    const nuevo = tmp.firstElementChild;
    nuevo.classList.remove('stagger-item');   // sin re-animar al refrescar
    el.replaceWith(nuevo);
  },

  wellSkeleton() {
    return Array.from({ length: 4 }, () =>
      `<div class="ui-stat"><div class="skeleton sk-line" style="width:55%"></div><div class="skeleton sk-line" style="width:80%;height:18px"></div><div class="skeleton sk-line" style="width:65%"></div></div>`
    ).join('');
  },

  // ── B. Accesos rápidos: los 3 más usados + "Más" con todo lo demás ──
  QUICK_ALL: [
    ['weight',   'scale',     'Peso'],
    ['height',   'ruler',     'Altura'],
    ['meal',     'bowl',      'Comida'],
    ['walk',     'route',     'Paseo'],
    ['activity', 'activity',  'Actividad'],
    ['vet',      'hospital',  'Veterinario'],
    ['med',      'pill',      'Medicina'],
    ['photo',    'camera',    'Foto'],
    ['task',     'clipboard', 'Tarea'],
  ],
  quickActionsHTML() {
    const top = ['weight', 'meal', 'walk'].map(k => this.QUICK_ALL.find(q => q[0] === k));
    return `
      <nav class="h2-quick" aria-label="Registro rápido">
        ${top.map(([k, ic, label]) => `
          <button class="h2-q" onclick="Home.quick('${k}')">
            <span class="h2-q-ic">${Icon.get(ic, 24)}</span><span>${label}</span>
          </button>`).join('')}
        <button class="h2-q" onclick="Home.openQuickSheet()" aria-haspopup="dialog">
          <span class="h2-q-ic is-main">${Icon.get('plus', 24)}</span><span>Más</span>
        </button>
      </nav>`;
  },

  openQuickSheet() {
    if (typeof haptic === 'function') haptic(6);
    openModal('¿Qué quieres registrar?', `
      <div class="h2-sheet">
        ${this.QUICK_ALL.map(([k, ic, label]) => `
          <button class="h2-sheet-btn" onclick="Home.quick('${k}')">
            <span class="h2-q-ic">${Icon.get(ic, 22)}</span><span>${label}</span>
          </button>`).join('')}
      </div>`);
  },

  quick(kind) {
    this._quickOrigin = true;   // al cerrar el formulario, el dashboard se refresca solo
    const acciones = {
      weight:   () => Profile.openWeight(),
      height:   () => Profile.openHeight(),
      meal:     () => Feeding.openLog(),
      walk:     () => this.openActivityForm(null, null, 'Paseo'),
      activity: () => this.openActivityForm(null, null, 'Juego'),
      vet:      () => Health.openForm('vetVisits'),
      med:      () => Health.openForm('medications'),
      photo:    () => { closeModal(); document.getElementById('quickPhotoInput')?.click(); },
      task:     () => this.openTaskForm(),
    };
    try {
      if (typeof haptic === 'function') haptic(6);
      (acciones[kind] || (() => {}))();
    } catch (e) {
      console.error('Acción rápida:', e);
      showToast('No se pudo abrir el formulario', 'error');
    }
  },

  // Se llama desde closeModal(): vuelve a leer lo que pudo cambiar
  refreshData() {
    if (typeof currentView === 'undefined' || currentView !== 'inicio') return;
    if (!PET_ID || !Profile.data) return;
    // Las escrituras invalidan la caché solas (installWriteInvalidation); si eso no estuviera disponible, se hace a mano
    if (!window.__pcWriteHook) ['vetVisits', 'medications', 'photos', 'activities', 'diary'].forEach(c => invalidateCache(c));
    this.updateHero();
    this.loadInfoGrid();
    this.loadUpcoming();
    this.loadMemory();
    // Lo de "Más sobre…" solo si está abierto (si no, sus elementos no existen y no se lee nada)
    if (document.getElementById('homeMore') && !document.getElementById('homeMore').hidden) {
      this.loadRecentActivity();
      this.loadEvolution();
      this.loadMonthlyStats();
      this.loadHealthStatus();
      this.loadTasks();
    }
  },

  // Saltar a una pestaña concreta de Salud desde un indicador
  goHealth(tab) {
    if (typeof Health !== 'undefined') Health.tab = tab;
    navigate('salud');
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🎉 BIENVENIDA GUIADA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async renderWelcome(view) {
    let hasVaccines = false, hasFeedingPlan = false;
    if (PET_ID) {
      try {
        const [vacSnap, feedDoc] = await Promise.all([
          subRef('vaccines').limit(1).get(),
          cachedPlan(),
        ]);
        hasVaccines    = !vacSnap.empty;
        hasFeedingPlan = feedDoc.exists;
      } catch(e) {}
    }
    const step1Done = !!PET_ID;
    const step2Done = step1Done && hasVaccines;
    const step3Done = step1Done && hasFeedingPlan;

    view.innerHTML = `
      <div class="welcome-screen">
        <div class="welcome-hero">
          <span class="welcome-logo">${Icon.get('paw',46)}</span>
          <h2>¡Bienvenido a PupCare!</h2>
          <p>Tu centro de control para el cuidado de tu mascota.<br>Sigue estos pasos para comenzar:</p>
        </div>
        <p class="welcome-steps-title">Pasos para empezar</p>
        <div class="welcome-step ${step1Done?'done':''}" onclick="navigate('perfil')">
          <div class="step-num">${step1Done?Icon.get('check',15):'1'}</div>
          <div class="step-icon">${Icon.badge('paw','primary',22)}</div>
          <div class="step-body"><div class="step-title">Crea el perfil de tu mascota</div><div class="step-desc">Nombre, raza, fecha de nacimiento y peso actual</div></div>
          <div class="${step1Done?'step-status done-label':'step-chevron'}">${step1Done?Icon.get('check',18):Icon.get('chevronRight',18)}</div>
        </div>
        <div class="welcome-step ${step2Done?'done':step1Done?'':'disabled'}" onclick="${step1Done?"navigate('salud')":""}">
          <div class="step-num">${step2Done?Icon.get('check',15):'2'}</div>
          <div class="step-icon">${Icon.badge('syringe','primary',22)}</div>
          <div class="step-body"><div class="step-title">Registra las vacunas</div><div class="step-desc">Mantén el historial de salud al día con fechas y próximas dosis</div></div>
          <div class="${step2Done?'step-status done-label':'step-chevron'}">${step2Done?Icon.get('check',18):Icon.get('chevronRight',18)}</div>
        </div>
        <div class="welcome-step ${step3Done?'done':step1Done?'':'disabled'}" onclick="${step1Done?"navigate('comida')":""}">
          <div class="step-num">${step3Done?Icon.get('check',15):'3'}</div>
          <div class="step-icon">${Icon.badge('bowl','primary',22)}</div>
          <div class="step-body"><div class="step-title">Configura la alimentación</div><div class="step-desc">Tipo de alimento, cantidad y horarios de comida diarios</div></div>
          <div class="${step3Done?'step-status done-label':'step-chevron'}">${step3Done?Icon.get('check',18):Icon.get('chevronRight',18)}</div>
        </div>
        ${step1Done&&step2Done&&step3Done?`
          <div style="text-align:center;margin-top:20px;padding:20px;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.2);border-radius:var(--radius-sm);">
            <div style="margin-bottom:8px;">${Icon.badge('sparkles','success',28)}</div>
            <div style="font-weight:700;color:var(--secondary);">¡Todo listo!</div>
            <div style="font-size:0.84rem;color:var(--text2);margin-top:4px;">Tu perfil está completo. Explora todas las secciones.</div>
          </div>`:''}
      </div>`;
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🌤️ #18 WIDGET DE CLIMA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🌤️ CLIMA — caché instantánea + sincronización silenciosa
  // El panel se pinta AL INSTANTE con el último clima guardado.
  // Solo se actualiza: (a) una vez al iniciar la app, en silencio,
  // (b) cuando el usuario toca el panel.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  WEATHER_KEY: 'pupcare_weather',
  WEATHER_OFF: 'pupcare_weather_off',
  // Tipo de tarea → ícono SVG (Icon.get). Los nombres de tipo se guardan tal cual en Firestore.
  TASK_ICONS: { 'Baño':'droplet', 'Vacuna':'syringe', 'Desparasitación':'bug', 'Veterinario':'hospital', 'Corte de uñas':'scissors', 'Cepillado':'brush', 'Medicamento':'pill', 'Otro':'clipboard' },
  WEATHER_TTL: 30 * 60 * 1000,   // no refrescar más de 1 vez cada 30 min
  _weatherSynced: false,          // 1 sincronización automática por sesión

  WMO: {
    0:  { icon:'sun',  desc:'Cielo despejado' },
    1:  { icon:'cloudSun', desc:'Mayormente despejado' },
    2:  { icon:'cloudSun',  desc:'Parcialmente nublado' },
    3:  { icon:'cloud',  desc:'Nublado' },
    45: { icon:'fog', desc:'Niebla' },
    48: { icon:'fog', desc:'Niebla helada' },
    51: { icon:'cloudRain', desc:'Llovizna ligera' },
    53: { icon:'cloudRain', desc:'Llovizna moderada' },
    55: { icon:'cloudRain', desc:'Llovizna intensa' },
    61: { icon:'cloudRain', desc:'Lluvia ligera' },
    63: { icon:'cloudRain', desc:'Lluvia moderada' },
    65: { icon:'cloudRain', desc:'Lluvia intensa' },
    71: { icon:'cloudSnow',  desc:'Nieve ligera' },
    73: { icon:'cloudSnow',  desc:'Nieve moderada' },
    75: { icon:'cloudSnow',  desc:'Nieve intensa' },
    80: { icon:'cloudRain', desc:'Chubascos ligeros' },
    81: { icon:'cloudRain', desc:'Chubascos moderados' },
    82: { icon:'cloudLightning',  desc:'Chubascos intensos' },
    95: { icon:'cloudLightning',  desc:'Tormenta eléctrica' },
    96: { icon:'cloudLightning',  desc:'Tormenta con granizo' },
    99: { icon:'cloudLightning',  desc:'Tormenta con granizo fuerte' },
  },

  // Contenido interno de la tarjeta a partir de datos guardados
  weatherCardHTML(temp, code, isNight) {
    const petName = sanitize(Profile.data?.name || 'tu mascota');
    const wInfo = this.WMO[code] || this.WMO[0];

    let tip = '';
    if (code === 0 || code === 1)      tip = `¡Perfecto para un paseo con ${petName}!`;
    else if (code <= 3)                tip = `Buen día para salir con ${petName}`;
    else if (code <= 48)               tip = `Paseo tranquilo, cuida la visibilidad`;
    else if (code <= 67)               tip = `Mejor quedarse en casa hoy`;
    else if (code <= 77)               tip = `¡Mucho frío! Mantén a ${petName} abrigado`;
    else if (code >= 95)               tip = `No es seguro salir con ${petName}`;
    else                               tip = `Revisa el clima antes de salir`;

    if (isNight && !tip.includes('casa') && !tip.includes('seguro')) {
      tip = `Buenas noches. Mañana revisa el clima para ${petName}`;
    }

    return `
      <div class="weather-icon">${Icon.get(isNight && (code===0||code===1) ? 'moon' : wInfo.icon, 34)}</div>
      <div class="weather-info">
        <div class="weather-main"><span class="weather-temp">${temp}°C</span><span class="weather-desc">${wInfo.desc}</span></div>
        <div class="weather-tip">${tip}</div>
      </div>`;
  },

  getWeatherCache() {
    try {
      const c = JSON.parse(localStorage.getItem(this.WEATHER_KEY));
      return (c && c.temp != null) ? c : null;
    } catch(e) { return null; }
  },

  // HTML inicial del widget: SIN estados vacíos
  weatherInitialHTML() {
    if (localStorage.getItem(this.WEATHER_OFF) === '1') return '';

    const cached = this.getWeatherCache();
    if (cached) {
      // Pintado inmediato con el último clima conocido
      return `
        <div id="weatherWidget" class="weather-card" role="button" tabindex="0"
          title="Toca para actualizar" onclick="Home.refreshWeather()">
          ${this.weatherCardHTML(cached.temp, cached.code, cached.isNight)}
        </div>`;
    }

    // Primera vez: invitación discreta (el permiso se pide con el toque)
    return `
      <div id="weatherWidget" class="weather-card weather-activate" role="button" tabindex="0"
        onclick="Home.refreshWeather()">
        <div class="weather-icon">${Icon.get('pin',34)}</div>
        <div class="weather-info">
          <div class="weather-desc">Clima para los paseos</div>
          <div class="weather-tip">Toca para activarlo con tu ubicación</div>
        </div>
      </div>`;
  },

  // Sincronización SILENCIOSA al iniciar: una vez por sesión, solo si la
  // caché tiene más de 30 min, y sin tocar la pantalla hasta tener datos.
  syncWeather() {
    if (localStorage.getItem(this.WEATHER_OFF) === '1') return;
    const cached = this.getWeatherCache();
    if (!cached) return;                 // sin activar aún: esperar al usuario
    if (this._weatherSynced) return;     // ya sincronizado en esta sesión
    if (Date.now() - (cached.ts || 0) < this.WEATHER_TTL) {
      this._weatherSynced = true;        // datos frescos: nada que hacer
      return;
    }
    this._weatherSynced = true;
    this.fetchWeather(false);            // silencioso
  },

  // Actualización manual: al tocar el panel
  async refreshWeather() {
    if (typeof haptic === 'function') haptic(8);
    const w = document.getElementById('weatherWidget');
    if (w) w.classList.add('weather-syncing');
    await this.fetchWeather(true);
    if (w) w.classList.remove('weather-syncing');
  },

  // Obtener ubicación + clima y pintar SOLO cuando hay datos
  fetchWeather(interactive) {
    return new Promise(resolve => {
      if (!navigator.geolocation) { resolve(); return; }

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const { latitude: lat, longitude: lon } = pos.coords;
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&timezone=auto`;
            const res  = await fetch(url);
            const data = await res.json();
            const cw   = data.current_weather;

            const payload = {
              temp: Math.round(cw.temperature),
              code: cw.weathercode,
              isNight: cw.is_day === 0,
              ts: Date.now(),
            };
            localStorage.setItem(this.WEATHER_KEY, JSON.stringify(payload));
            localStorage.removeItem(this.WEATHER_OFF);

            const w = document.getElementById('weatherWidget');
            if (w) {
              w.classList.remove('weather-activate');
              w.innerHTML = this.weatherCardHTML(payload.temp, payload.code, payload.isNight);
              w.onclick = () => Home.refreshWeather();
              w.title = 'Toca para actualizar';
            }
            if (interactive) showToast('Clima actualizado', 'success');
          } catch(e) {
            if (interactive) showToast('No se pudo obtener el clima', 'error');
          }
          resolve();
        },
        (err) => {
          if (err && err.code === 1) {
            // Permiso denegado: ocultar el panel sin insistir
            localStorage.setItem(this.WEATHER_OFF, '1');
            const w = document.getElementById('weatherWidget');
            if (w) w.style.display = 'none';
            if (interactive) showToast('Ubicación denegada. Puedes activarla en los ajustes del sistema.', 'info', 5000);
          } else if (interactive) {
            showToast('No se pudo obtener tu ubicación', 'error');
          }
          resolve();
        },
        { maximumAge: 10 * 60 * 1000, timeout: 10000 }
      );
    });
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📊 BADGES ESTADÍSTICAS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Estadísticas del hero (vacunas, fotos, actividades registradas)
  async loadStats() {
    try {
      const [vacSnap, photoSnap, actSnap] = await Promise.all([
        cachedGet('vaccines'),
        cachedGet('photos'),
        cachedGet('activities'),
      ]);
      const el = document.getElementById('petBadges');
      if (!el) return;
      // Una vacuna polivalente guarda una fila por enfermedad; aquí se cuentan las
      // aplicaciones (fechas distintas), igual que las tarjetas de la pestaña Salud.
      const vacunasAplicadas = new Set(vacSnap.docs.map(d => d.data().date || 'sin-fecha')).size;
      el.innerHTML = `
        <div class="dash-hero-stat"><b>${vacunasAplicadas}</b><span>Vacunas</span></div>
        <div class="dash-hero-stat"><b>${photoSnap.size}</b><span>Fotos</span></div>
        <div class="dash-hero-stat"><b>${actSnap.size}</b><span>Actividades</span></div>`;
    } catch(e) {}
  },

  // "Hace 3 semanas" / "Hace 5 meses": complementa una fecha absoluta sin repetirla
  _haceCuanto(dateStr) {
    const dias = Math.floor((new Date() - new Date(dateStr + 'T00:00:00')) / 86400000);
    if (dias < 0) return '';
    if (dias < 7)   return dias <= 1 ? (dias === 0 ? 'Hoy' : 'Ayer') : `Hace ${dias} días`;
    if (dias < 30)  { const w = Math.floor(dias / 7);  return `Hace ${w} semana${w > 1 ? 's' : ''}`; }
    if (dias < 365) { const m = Math.floor(dias / 30); return `Hace ${m} ${m > 1 ? 'meses' : 'mes'}`; }
    const a = Math.floor(dias / 365); return `Hace ${a} ${a > 1 ? 'años' : 'año'}`;
  },

  // Estado de una lista con fechas "próxima" (vacunas / desparasitación).
  // Misma lógica que "Salud general": una fecha FUTURA cubre las vencidas.
  _nextState(snap, nowD) {
    if (snap.empty) return { st: 'none' };
    let next = null, overdue = false;
    snap.docs.forEach(d => {
      const nd = d.data().nextDate;
      if (!nd) return;
      const dt = new Date(nd + 'T00:00:00');
      if (dt >= nowD) { if (!next || dt < next) next = dt; }
      else overdue = true;
    });
    if (next) {
      const days = Math.ceil((next - nowD) / 86400000);
      const iso = next.getFullYear() + '-' + String(next.getMonth() + 1).padStart(2, '0') + '-' + String(next.getDate()).padStart(2, '0');
      return { st: days <= 15 ? 'soon' : 'ok', days, date: iso };
    }
    if (overdue) return { st: 'overdue' };
    return { st: 'ok', days: null, date: null };
  },

  wellTile({ icon, tone, label, value, sub, action }) {
    const esc = x => String(x).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;');
    return `
      <div class="ui-stat well-tile ui-card--press" onclick="${action}" role="button" tabindex="0" title="${esc(label)}: ${esc(value)} · ${esc(sub)}">
        <span class="well-ic">${Icon.badge(icon, tone, 16)}</span>
        <span class="well-lab">${label}</span>
        <span class="well-val well-${tone}">${value}</span>
        <span class="well-sub">${sub}</span>
      </div>`;
  },

  // B. Resumen de bienestar + fila "Hoy" — todo con datos reales
  async loadInfoGrid() {
    try {
      const [actSnap, feedDoc, careSnap, vacSnap, dewSnap, medSnap, vetSnap] = await Promise.all([
        cachedQuery('activities', 'lastCreated', () => subRef('activities').orderBy('createdAt','desc').limit(1).get()),
        cachedPlan(),
        cachedQuery('care', 'recent40', () => subRef('care').orderBy('createdAt','desc').limit(40).get()),
        cachedGet('vaccines'),
        cachedGet('dewormings'),
        cachedGet('medications'),
        cachedGet('vetVisits'),
      ]);
      const lastAct  = actSnap.empty  ? null : actSnap.docs[0].data();
      // "Último baño": la colección de cuidados también guarda uñas, cepillado, oídos...
      // Se toma el baño más reciente por su fecha, no el último cuidado de cualquier tipo.
      let lastCare = null;
      careSnap.docs.forEach(d => {
        const c = d.data();
        if (c.type === 'Baño' && c.date && (!lastCare || c.date > lastCare.date)) lastCare = c;
      });
      const feedPlan = feedDoc.exists ? feedDoc.data() : null;
      const nowD = new Date(); nowD.setHours(0,0,0,0);
      const hoyISO = nowD.getFullYear() + '-' + String(nowD.getMonth() + 1).padStart(2, '0') + '-' + String(nowD.getDate()).padStart(2, '0');

      const vac = this._nextState(vacSnap, nowD);
      const dew = this._nextState(dewSnap, nowD);

      const textoEstado = (s, vacio, venc) => {
        if (s.st === 'none')    return { tone:'primary', value: vacio, sub: 'Registra el primero' };
        if (s.st === 'overdue') return { tone:'danger',  value: venc,  sub: 'Consulta a tu veterinario' };
        const sub = s.date ? 'Próxima: ' + formatDate(s.date) : 'Sin próxima fecha';
        if (s.st === 'soon')    return { tone:'warning', value: s.days === 0 ? 'Hoy' : `En ${s.days} d`, sub };
        return { tone:'success', value:'Al día', sub };
      };
      const tVac = textoEstado(vac, 'Sin registros', 'Vencida');
      const tDew = textoEstado(dew, 'Sin registros', 'Vencida');

      // Medicamentos activos (sin fecha fin, o fecha fin aún vigente)
      const activos = medSnap.docs.map(d => d.data()).filter(m =>
        m.active !== false && (!m.endDate || m.endDate >= hoyISO));
      const medValue = activos.length ? `${activos.length} activo${activos.length > 1 ? 's' : ''}` : 'Ninguno';
      const medSub = activos.length
        ? sanitize(activos.slice(0, 2).map(m => m.name).filter(Boolean).join(', '))
        : 'Sin tratamiento activo';

      // Última visita veterinaria (por fecha de la visita)
      let ultimaVisita = null;
      vetSnap.docs.forEach(d => {
        const v = d.data();
        if (v.date && (!ultimaVisita || v.date > ultimaVisita.date)) ultimaVisita = v;
      });

      const grid = document.getElementById('infoGrid');
      if (grid) {
        grid.innerHTML =
          this.wellTile({ icon:'syringe',  tone:tVac.tone, label:'Vacunas',         value:tVac.value, sub:tVac.sub, action:"Home.goHealth('vaccines')" }) +
          this.wellTile({ icon:'bug',      tone:tDew.tone, label:'Desparasitación', value:tDew.value, sub:tDew.sub, action:"Home.goHealth('dewormings')" }) +
          this.wellTile({ icon:'pill',     tone:'info',    label:'Medicamentos',    value:medValue,   sub:medSub,    action:"Home.goHealth('medications')" }) +
          this.wellTile({ icon:'hospital', tone:'info',    label:'Veterinario',
            value: ultimaVisita ? formatDate(ultimaVisita.date) : 'Sin visitas',
            sub:   ultimaVisita ? sanitize(ultimaVisita.reason || 'Visita registrada') : 'Registra la primera',
            action:"Home.goHealth('vetVisits')" });
      }

      // Fila "Hoy": alimentación, última actividad, último baño.
      // Los textos largos se muestran completos (hasta 2 líneas) y cada celda
      // lleva a su detalle: nada queda oculto de forma permanente.
      const row = document.getElementById('todayRow');
      if (row) {
        const esc = x => String(x).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;');
        // "21 jun 2026" → "21 jun" si es del año en curso (el detalle ya dice hace cuánto)
        const fechaCorta = (d) => {
          const r = formatDateRelative(d);
          return (/\s\d{4}$/.test(r) && String(d).slice(0, 4) === String(new Date().getFullYear())) ? r.replace(/\s\d{4}$/, '') : r;
        };
        const celda = (cls, ic, label, value, sub, action, hint) => `
          <button class="today-cell ${cls}" onclick="${action}" aria-label="${label}: ${esc(value)}. ${hint}" title="${esc(label)}: ${esc(value)}${sub ? ' · ' + esc(sub) : ''}">
            <span class="today-top"><span class="today-ic">${Icon.get(ic, 14)}</span><span class="today-label">${label}</span></span>
            <span class="today-val">${value}</span>
            <span class="today-sub">${sub}</span>
            <span class="today-go">${Icon.get('chevronRight', 13)}</span>
          </button>`;
        row.innerHTML = `
          <div class="ui-card today-card">
            ${celda('today-food', 'bowl', 'Comida diaria',
                feedPlan ? (feedPlan.amount * (feedPlan.mealsPerDay || 2)) + sanitize(String(feedPlan.unit || 'g')) : '—',
                feedPlan ? sanitize(feedPlan.foodType || '') : 'Sin plan',
                "navigate('comida')", 'Ver plan de alimentación')}
            ${celda('', 'route', 'Última actividad',
                lastAct ? fechaCorta(lastAct.date) : '—',
                lastAct ? sanitize(lastAct.type || '') : 'Sin registros',
                "Home.scrollToRecent()", 'Ver actividad reciente')}
            ${celda('', 'droplet', 'Último baño',
                lastCare ? fechaCorta(lastCare.date) : '—',
                lastCare ? this._haceCuanto(lastCare.date) : 'Sin registros',
                "navigate('cuidados')", 'Ver cuidados')}
          </div>`;
      }

      // Estado general en el hero (a partir de los mismos datos)
      const chip = document.getElementById('heroStatus');
      if (chip) {
        let cls = '', ic = 'check', txt = 'Todo al día';
        if (vac.st === 'overdue' || dew.st === 'overdue') { cls = 'ui-chip--danger';  ic = 'alert'; txt = 'Requiere atención'; }
        else if (vac.st === 'soon' || dew.st === 'soon') { cls = 'ui-chip--warning'; ic = 'bell';  txt = 'Evento próximo'; }
        else if (vac.st === 'none' && dew.st === 'none') { cls = '';                 ic = 'info';  txt = 'Sin registros de salud'; }
        else                                             { cls = 'ui-chip--success'; }
        chip.className = 'ui-chip home-hero-chip ' + cls;
        chip.innerHTML = Icon.get(ic, 14) + ' ' + txt;
      }
    } catch(e) { console.error('Bienestar:', e); }
  },

  // Acción explícita del usuario: pasa el peso del perfil al historial (con fecha de hoy)
  async syncWeight() {
    const pet = Profile.data;
    const w = parseFloat(pet?.currentWeight);
    if (!w) return;
    showLoading(true);
    try {
      await subRef('weightHistory').add({
        weight: w, unit: pet.weightUnit || 'kg', date: today(),
        recordedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      showToast('Peso añadido al historial', 'success');
      await this.loadEvolution();
    } catch (e) { showToast('No se pudo añadir el peso', 'error'); }
    finally { showLoading(false); }
  },

  scrollToRecent() {
    if (!document.getElementById('recentActivity')) this.toggleMore(true);
    const el = document.getElementById('recentActivity');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  },

  // E. Evolución del peso: los ÚLTIMOS registros (misma fuente que el perfil)
  async loadEvolution() {
    const body = document.getElementById('evolutionBody');
    if (!body) return;
    try {
      const snap = await cachedQuery('weightHistory', 'recent8', () => subRef('weightHistory').orderBy('recordedAt', 'desc').limit(8).get());
      const recs = snap.docs.slice().reverse().map(d => ({
        weight: d.data().weight,
        unit:   d.data().unit || 'kg',
        date:   d.data().date || '',
      }));
      const delta = document.getElementById('evoDelta');
      const unit  = Units.prefWeight();                       // unidad elegida con el botón
      const tg = document.getElementById('evoUnitToggle');
      if (tg) tg.innerHTML = Units.toggleHTML('weight');

      if (recs.length < 2) {
        if (delta) delta.innerHTML = '';
        body.innerHTML = `
          <div class="evo-empty">
            <div class="evo-empty-ic">${Icon.get('scale', 26)}</div>
            <div class="evo-empty-title">${recs.length ? 'Falta un registro más' : 'Aún no hay pesos registrados'}</div>
            <p>Con dos o más pesos verás aquí cómo crece ${sanitize(Profile.data?.name || 'tu mascota')}.</p>
            ${(!recs.length && parseFloat(Profile.data?.currentWeight))
              ? `<button class="btn-primary btn-sm" onclick="Home.syncWeight()">Añadir ${sanitize(String(Profile.data.currentWeight))} ${sanitize(String(Profile.data.weightUnit || 'kg'))} al historial</button>`
              : `<button class="btn-primary btn-sm" onclick="Home.quick('weight')">Registrar peso</button>`}
          </div>`;
        return;
      }
      // Cada registro trae su unidad: se compara y se resta SIEMPRE ya convertido
      const actual = parseFloat(Profile.data?.currentWeight);
      const petUnit = Profile.data?.weightUnit || 'kg';
      const ultimo = parseFloat(recs[recs.length - 1].weight);
      const ultimoUnit = recs[recs.length - 1].unit;
      const desfase = actual && !isNaN(ultimo) &&
        Math.abs(Units.weight(actual, petUnit, 'kg') - Units.weight(ultimo, ultimoUnit, 'kg')) > 0.1;
      const diff = Units.weight(ultimo, ultimoUnit, unit) - Units.weight(recs[0].weight, recs[0].unit, unit);
      if (delta) {
        const signo = diff > 0 ? '+' : '';
        delta.innerHTML = `<span class="ui-chip ui-chip--primary">${signo}${Units.fmt(diff)} ${unit} · ${recs.length} registros</span>`;
      }
      body.innerHTML = `<div class="evo-chart" onclick="Profile.showWeightChart()">${Profile.buildSVGChart(recs, 124, true)}</div>` +
        (desfase ? `
          <div class="evo-sync">
            <span>El peso del perfil (<b>${sanitize(String(actual))} ${sanitize(String(Profile.data.weightUnit || 'kg'))}</b>) no coincide con el último registro (<b>${sanitize(String(ultimo))} ${sanitize(String(ultimoUnit))}</b>).</span>
            <button class="evo-sync-btn" onclick="Home.syncWeight()">Añadir ${actual} al historial</button>
          </div>` : '');
    } catch(e) {
      body.innerHTML = '<p style="color:var(--text2);font-size:0.82rem;text-align:center;padding:8px 0;">No se pudo cargar la evolución</p>';
    }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📅 #9 RESUMEN MENSUAL
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 💡 MENSAJES INTELIGENTES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async loadSmartMessages() {
    const cont = document.getElementById('smartMessages');
    if (!cont) return;
    try {
      const messages = [];
      const now = new Date(); now.setHours(0,0,0,0);
      const pet = Profile.data || {};

      // 1. Próximo cumpleaños de meses
      if (pet.birthDate) {
        const birth = new Date(pet.birthDate + 'T00:00:00');
        const months = (now.getFullYear()-birth.getFullYear())*12 + (now.getMonth()-birth.getMonth());
        // Fecha del próximo "cumple-mes"
        const nextMonthDay = new Date(birth);
        nextMonthDay.setMonth(birth.getMonth() + months + 1);
        const daysToBday = Math.ceil((nextMonthDay - now)/86400000);
        if (daysToBday >= 0 && daysToBday <= 15) {
          messages.push({
            icon:'cake',
            text: daysToBday===0 ? `¡Hoy ${pet.name} cumple ${months+1} meses!` : `${pet.name} cumplirá ${months+1} meses en ${daysToBday} día${daysToBday!==1?'s':''}`,
            type:'birthday'
          });
        }
      }

      // 2. Próxima vacuna
      const vacSnap = await cachedGet('vaccines');
      let nextVax = null;
      vacSnap.docs.forEach(d => { const nd=d.data().nextDate; if(nd){ const dd=new Date(nd+'T00:00:00'); if(dd>=now && (!nextVax||dd<nextVax)) nextVax=dd; }});
      if (nextVax) {
        const daysToVax = Math.ceil((nextVax-now)/86400000);
        if (daysToVax <= 30) {
          messages.push({ icon:'syringe', text:`La próxima vacuna es en ${daysToVax} día${daysToVax!==1?'s':''}`, type:'vaccine' });
        }
      }

      // 3. Inactividad (días sin registrar actividad)
      const actSnap = await cachedLastActivity();
      if (!actSnap.empty) {
        const lastAct = new Date(actSnap.docs[0].data().date + 'T00:00:00');
        const daysSince = Math.floor((now-lastAct)/86400000);
        if (daysSince >= 3) {
          messages.push({ icon:'activity', text:`Hace ${daysSince} días que no registras una actividad`, type:'reminder' });
        }
      }

      if (messages.length === 0) { cont.innerHTML=''; return; }

      cont.innerHTML = messages.slice(0,3).map(m => `
        <div class="smart-msg smart-msg-${m.type} stagger-item">
          <span class="smart-msg-icon">${Icon.badge(m.icon, m.type==='birthday'?'primary':m.type==='vaccine'?'info':'warning', 18)}</span>
          <span class="smart-msg-text">${sanitize(m.text)}</span>
        </div>`).join('');
    } catch(e) {
      cont.innerHTML = '';
    }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🩺 SALUD GENERAL (Fase 4)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async loadHealthStatus() {
    const card = document.getElementById('healthStatusCard');
    if (!card) return;
    try {
      const now = new Date();
      const [vacSnap, dewSnap] = await Promise.all([
        cachedGet('vaccines'),
        cachedGet('dewormings'),
      ]);

      // Evaluar estado de vacunas
      // Lógica: si existe alguna próxima fecha FUTURA, está cubierto.
      // Solo hay alerta si todas las fechas programadas ya vencieron.
      let vacStatus = 'ok', vacText = 'Al día';
      let nextVaxFuture = null;   // la próxima futura más cercana
      let anyVaxOverdue = false;  // ¿hay alguna vencida?
      vacSnap.docs.forEach(d => {
        const nd = d.data().nextDate;
        if (!nd) return;
        const dt = new Date(nd + 'T00:00:00');
        if (dt >= now) {
          if (!nextVaxFuture || dt < nextVaxFuture) nextVaxFuture = dt;
        } else {
          anyVaxOverdue = true;
        }
      });
      if (vacSnap.empty) { vacStatus='none'; vacText='Sin registros'; }
      else if (nextVaxFuture) {
        // Hay una futura → está cubierto
        const days = Math.ceil((nextVaxFuture - now)/86400000);
        if (days <= 15) { vacStatus='soon'; vacText=`Vacuna en ${days}d`; }
        else { vacStatus='ok'; vacText='Al día'; }
      }
      else if (anyVaxOverdue) { vacStatus='alert'; vacText='Vacuna vencida'; }

      // Evaluar desparasitación (misma lógica)
      let dewStatus = 'ok', dewText = 'Al día';
      let nextDewFuture = null;
      let anyDewOverdue = false;
      dewSnap.docs.forEach(d => {
        const nd = d.data().nextDate;
        if (!nd) return;
        const dt = new Date(nd + 'T00:00:00');
        if (dt >= now) {
          if (!nextDewFuture || dt < nextDewFuture) nextDewFuture = dt;
        } else {
          anyDewOverdue = true;
        }
      });
      if (dewSnap.empty) { dewStatus='none'; dewText='Sin registros'; }
      else if (nextDewFuture) {
        const days = Math.ceil((nextDewFuture - now)/86400000);
        if (days <= 15) { dewStatus='soon'; dewText=`Próxima en ${days}d`; }
        else { dewStatus='ok'; dewText='Al día'; }
      }
      else if (anyDewOverdue) { dewStatus='alert'; dewText='Desparasitación vencida'; }

      // Determinar estado general
      const statuses = [vacStatus, dewStatus];
      let overall, statusIcon, color, message;
      if (statuses.includes('alert')) {
        overall='Requiere atención'; statusIcon='alert'; color='var(--danger)';
        message='Hay pendientes de salud importantes';
      } else if (statuses.includes('soon')) {
        overall='Atención pronto'; statusIcon='clock'; color='var(--warning)';
        message='Tienes eventos de salud próximos';
      } else if (statuses.every(s => s === 'none')) {
        overall='Sin datos'; statusIcon='clipboard'; color='var(--text2)';
        message='Registra vacunas y desparasitación';
      } else {
        overall='Saludable'; statusIcon='shield'; color='var(--secondary)';
        message=`${sanitize(Profile.data?.name || 'Tu mascota')} está al día`;
      }

      // Calcular puntaje de salud (0-100)
      let score = 100;
      if (vacStatus === 'alert') score -= 30;
      else if (vacStatus === 'soon') score -= 10;
      else if (vacStatus === 'none') score -= 20;
      if (dewStatus === 'alert') score -= 25;
      else if (dewStatus === 'none') score -= 15;
      // Bonus/penalización por actividad reciente
      try {
        const actSnap = await cachedLastActivity();
        if (!actSnap.empty) {
          const lastAct = new Date(actSnap.docs[0].data().date+'T00:00:00');
          const daysSince = Math.floor((now - lastAct)/86400000);
          if (daysSince > 7) score -= 10;
          else if (daysSince > 3) score -= 5;
        } else { score -= 5; }
      } catch(e){}
      score = Math.max(0, Math.min(100, score));
      const scoreColor = score >= 85 ? 'var(--secondary)' : score >= 60 ? 'var(--warning)' : 'var(--danger)';

      card.className = 'health-status-card';
      card.innerHTML = `
        <div class="health-status-main">
          <div class="health-score-ring" style="--score:${score};--ring-color:${scoreColor};">
            <div class="health-score-inner">
              <div class="health-score-num" style="color:${scoreColor};">${score}</div>
              <div class="health-score-max">/100</div>
            </div>
          </div>
          <div class="health-status-info">
            <div class="health-status-title" style="color:${color};">${Icon.get(statusIcon,19)} ${overall}</div>
            <div class="health-status-msg">${message}</div>
          </div>
        </div>
        <div class="health-status-items">
          <div class="health-status-item">
            <span class="hs-dot ${vacStatus}"></span>
            <span class="hs-label">Vacunas</span>
            <span class="hs-value">${vacText}</span>
          </div>
          <div class="health-status-item">
            <span class="hs-dot ${dewStatus}"></span>
            <span class="hs-label">Desparasitación</span>
            <span class="hs-value">${dewText}</span>
          </div>
        </div>`;
    } catch(e) {
      card.style.display = 'none';
    }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📅 PRÓXIMOS EVENTOS (Fase 4)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async loadUpcoming() {
    const list = document.getElementById('upcomingList');
    const section = document.getElementById('upcomingSection');
    if (!list) return;
    try {
      const now = new Date(); now.setHours(0,0,0,0);
      const events = [];

      const [vacSnap, dewSnap, tasksSnap, careSnap] = await Promise.all([
        cachedGet('vaccines'),
        cachedGet('dewormings'),
        cachedQuery('tasks', 'open', () => subRef('tasks').where('completed','==',false).get()).catch(()=>({docs:[]})),
        cachedQuery('care', 'recent40', () => subRef('care').orderBy('createdAt','desc').limit(40).get()).catch(()=>({docs:[]})),
      ]);

      // Próximas vacunas
      vacSnap.docs.forEach(d => {
        const v = d.data();
        if (v.nextDate) {
          const days = Math.ceil((new Date(v.nextDate+'T00:00:00')-now)/86400000);
          if (days >= -30) events.push({ icon:'syringe', title:`Vacuna: ${v.name}`, kind:'Vacuna', detail:v.name, name:v.name, date:v.nextDate, days, type:'salud', tab:'vaccines' });
        }
      });

      // Próxima desparasitación
      dewSnap.docs.forEach(d => {
        const w = d.data();
        if (w.nextDate) {
          const days = Math.ceil((new Date(w.nextDate+'T00:00:00')-now)/86400000);
          if (days >= -30) events.push({ icon:'bug', title:`Desparasitación: ${w.product}`, kind:'Desparasitación', detail:w.product, name:w.product, date:w.nextDate, days, type:'salud', tab:'dewormings' });
        }
      });

      // Tareas pendientes
      (tasksSnap.docs||[]).forEach(d => {
        const t = d.data();
        if (t.dueDate) {
          const days = Math.ceil((new Date(t.dueDate+'T00:00:00')-now)/86400000);
          events.push({ icon:'note', title:t.type, kind:t.type, detail:'Tarea', id:d.id, date:t.dueDate, days, type:'tarea' });
        }
      });

      // Cuidados con rutina y aviso activado (Baño cada 3 semanas…)
      this._careEv = [];
      if (typeof Care !== 'undefined') {
        Care.statuses((careSnap.docs || []).map(d => d.data())).forEach(s => {
          if (s.r.remind === false) return;
          events.push({ icon: Care.TYPES[s.type] || 'sparkles', kind: s.type, detail: Care.everyText(s.r), date: s.next, days: s.days, type: 'cuidado', careType: s.type });
        });
      }

      // Varias vacunas/desparasitaciones con la MISMA fecha (vacuna polivalente) se
      // muestran como un solo recordatorio, para no llenar la lista de repetidos.
      const colapsar = (icon, plural) => {
        const grupos = {};
        events.filter(e => e.icon === icon).forEach(e => (grupos[e.date] = grupos[e.date] || []).push(e));
        Object.values(grupos).forEach(g => {
          if (g.length < 2) return;
          g.slice(1).forEach(e => events.splice(events.indexOf(e), 1));
          const nombres = g.map(e => sanitize(e.name || '')).filter(Boolean);
          const resto = nombres.length - 2;
          g[0].title = `${plural} (${g.length}): ${nombres.slice(0, 2).join(', ')}${resto > 0 ? ` y ${resto} más` : ''}`;
          g[0].kind = `${plural} (${g.length})`;
          g[0].detail = `${nombres.slice(0, 2).join(', ')}${resto > 0 ? ` y ${resto} más` : ''}`;
          g[0].preEscaped = true;
        });
      };
      colapsar('syringe', 'Vacunas');
      colapsar('bug', 'Desparasitaciones');

      // Ordenar por fecha y tomar los 5 más próximos
      events.sort((a,b) => a.days - b.days);

      // Si ya existe un evento FUTURO de vacuna o desparasitación,
      // ocultar los vencidos de ese tipo (ya están cubiertos por el nuevo).
      const hasFutureVaccine = events.some(e => e.icon === 'syringe' && e.days >= 0);
      const hasFutureDeworm  = events.some(e => e.icon === 'bug' && e.days >= 0);
      const filtered = events.filter(e => {
        if (e.days >= 0) return true;              // futuros: siempre mostrar
        if (e.type === 'cuidado') return true;     // un cuidado atrasado sigue pendiente hasta hacerlo
        if (e.icon === 'syringe' && hasFutureVaccine) return false;  // vencida pero ya cubierta
        if (e.icon === 'bug' && hasFutureDeworm)  return false;
        return e.days >= -7;                        // otros vencidos recientes
      });

      const upcoming = filtered.slice(0, 5);

      if (upcoming.length === 0) {
        if (section) section.style.display = '';
        list.innerHTML = `<div class="h2-empty">${Icon.get('check', 20)}<span>Nada pendiente por ahora</span></div>`;
        return;
      }
      if (section) section.style.display = '';

      const MESES = ['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
      list.innerHTML = upcoming.map(e => {
        let badge, badgeClass;
        if (e.days < 0 && e.type === 'cuidado') { badge = 'Atrasado'; badgeClass = 'urgent'; }
        else if (e.days < 0)   { badge = Math.abs(e.days) === 1 ? 'Venció ayer' : `Venció hace ${Math.abs(e.days)} días`; badgeClass = 'urgent'; }
        else if (e.days === 0) { badge = 'Hoy'; badgeClass = 'urgent'; }
        else if (e.days === 1) { badge = 'Mañana'; badgeClass = 'soon'; }
        else if (e.days <= 7)  { badge = `En ${e.days} días`; badgeClass = 'soon'; }
        else                   { badge = `En ${e.days} días`; badgeClass = 'ok'; }
        const dt = new Date(e.date + 'T00:00:00');
        const kind = sanitize(e.kind || e.title || '');
        const detail = e.preEscaped ? (e.detail || '') : sanitize(e.detail || '');
        const go = e.type === 'salud' ? `Home.goHealth('${e.tab}')` : e.type === 'cuidado' ? `navigate('cuidados')` : '';
        const check = e.type === 'tarea' && e.id
          ? `<button class="h2-ev-check" onclick="event.stopPropagation();Home.completeTask('${Safe.id(e.id)}')" aria-label="Marcar ${Safe.attr(e.kind || 'tarea')} como hecha">${Icon.get('check', 18)}</button>`
          : e.type === 'cuidado'
          ? `<button class="h2-ev-check" onclick="event.stopPropagation();Care.markDone(-1, Home._careEv[${Home._careEv.push(e.careType) - 1}])" aria-label="Marcar ${Safe.attr(e.kind)} como hecho hoy">${Icon.get('check', 18)}</button>`
          : '';
        return `
          <div class="upcoming-item h2-ev stagger-item"${go ? ` onclick="${go}" role="button" tabindex="0" onkeydown="if(event.key==='Enter'){${go};}"` : ''}>
            <div class="h2-ev-date"><b>${dt.getDate()}</b><span>${MESES[dt.getMonth()]}</span></div>
            <div class="upcoming-info">
              <div class="upcoming-title">${kind}</div>
              ${detail ? `<div class="upcoming-date">${detail}</div>` : ''}
            </div>
            <span class="upcoming-badge ${badgeClass}">${badge}</span>
            ${check}
          </div>`;
      }).join('');
    } catch(e) {
      if (section) section.style.display = '';
      list.innerHTML = '<p style="color:var(--text2);font-size:0.85rem;padding:4px 0;">No se pudieron cargar los eventos</p>';
    }
  },

  async loadMonthlyStats() {
    const container = document.getElementById('monthlyStats');
    if (!container) return;
    try {
      const now        = new Date();
      const monthStart = localISO(new Date(now.getFullYear(), now.getMonth(), 1));
      const monthEnd   = localISO(new Date(now.getFullYear(), now.getMonth()+1, 0));

      const [actSnap, careSnap, feedSnap, notesSnap, medSnap] = await Promise.all([
        subRef('activities').where('date','>=',monthStart).where('date','<=',monthEnd).get(),
        subRef('care').where('date','>=',monthStart).where('date','<=',monthEnd).get(),
        subRef('feedingLog').where('date','>=',monthStart).where('date','<=',monthEnd).get(),
        subRef('behaviorNotes').where('date','>=',monthStart).where('date','<=',monthEnd).get(),
        subRef('medications').where('active','==',true).get(),
      ]);

      container.innerHTML = `
        <div class="monthly-card"><div class="monthly-icon">${Icon.badge('activity','primary',20)}</div><div class="monthly-info"><div class="monthly-num">${actSnap.size}</div><div class="monthly-label">Actividades</div></div></div>
        <div class="monthly-card"><div class="monthly-icon">${Icon.badge('droplet','info',20)}</div><div class="monthly-info"><div class="monthly-num">${careSnap.size}</div><div class="monthly-label">Cuidados</div></div></div>
        <div class="monthly-card"><div class="monthly-icon">${Icon.badge('bowl','warning',20)}</div><div class="monthly-info"><div class="monthly-num">${feedSnap.size}</div><div class="monthly-label">Comidas</div></div></div>
        <div class="monthly-card"><div class="monthly-icon">${Icon.badge('note','success',20)}</div><div class="monthly-info"><div class="monthly-num">${notesSnap.size}</div><div class="monthly-label">Notas</div></div></div>
        ${medSnap.size > 0 ? `<div class="monthly-card" style="grid-column:1/-1"><div class="monthly-icon">${Icon.badge('pill','primary',20)}</div><div class="monthly-info"><div class="monthly-num">${medSnap.size}</div><div class="monthly-label">Medicamento${medSnap.size!==1?'s':''} activo${medSnap.size!==1?'s':''}</div></div></div>` : ''}
      `;
    } catch(e) {
      if (container) container.innerHTML = '';
    }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📊 #19 RESUMEN ANUAL
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async showAnnualStats(year = null) {
    const currentYear = year || new Date().getFullYear();
    openModal(`Resumen ${currentYear}`, '<div style="text-align:center;padding:30px;color:var(--text2);">Analizando el año...</div>');

    try {
      const yearStart = `${currentYear}-01-01`;
      const yearEnd   = `${currentYear}-12-31`;

      const [actSnap, careSnap, feedSnap, notesSnap, vacSnap, vetSnap, weightSnap, photoSnap, expSnap] = await Promise.all([
        subRef('activities').where('date','>=',yearStart).where('date','<=',yearEnd).get(),
        subRef('care').where('date','>=',yearStart).where('date','<=',yearEnd).get(),
        subRef('feedingLog').where('date','>=',yearStart).where('date','<=',yearEnd).get(),
        subRef('behaviorNotes').where('date','>=',yearStart).where('date','<=',yearEnd).get(),
        subRef('vaccines').where('date','>=',yearStart).where('date','<=',yearEnd).get(),
        subRef('vetVisits').where('date','>=',yearStart).where('date','<=',yearEnd).get(),
        subRef('weightHistory').orderBy('recordedAt','asc').get(),
        cachedGet('photos'),
        subRef('expenses').where('date','>=',yearStart).where('date','<=',yearEnd).get(),
      ]);

      // Gasto total del año
      const totalSpent = expSnap.docs.reduce((t,d) => t + (parseFloat(d.data().amount)||0), 0);

      // Contar actividad por mes (para encontrar el mes más activo)
      const monthCounts = new Array(12).fill(0);
      const addToMonth = (snap) => {
        snap.docs.forEach(d => {
          const date = d.data().date;
          if (date && date.startsWith(String(currentYear))) {
            const mo = parseInt(date.slice(5,7)) - 1;
            if (mo >= 0 && mo < 12) monthCounts[mo]++;
          }
        });
      };
      addToMonth(actSnap); addToMonth(careSnap); addToMonth(notesSnap);

      const maxCount = Math.max(...monthCounts);
      const busiestMonth = maxCount > 0 ? monthCounts.indexOf(maxCount) : -1;
      const monthNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

      // Peso: primer y último registro del año
      const yearWeights = weightSnap.docs
        .map(d => ({ w: parseFloat(d.data().weight), date: d.data().date, unit: d.data().unit||'kg' }))
        .filter(x => x.date && x.date.startsWith(String(currentYear)));
      let weightChange = null; const weightUnit = Units.prefWeight();
      if (yearWeights.length >= 2) {
        const ult = yearWeights[yearWeights.length-1], pri = yearWeights[0];
        weightChange = (Units.weight(ult.w, ult.unit, weightUnit) - Units.weight(pri.w, pri.unit, weightUnit)).toFixed(1);
      }

      // Fotos del año
      const yearPhotos = photoSnap.docs.filter(d => {
        const dt = d.data().date;
        return dt && dt.startsWith(String(currentYear));
      }).length;

      // Total de eventos
      const totalEvents = actSnap.size + careSnap.size + notesSnap.size + vacSnap.size + vetSnap.size;

      // Gráfico de barras por mes
      const chartBars = monthCounts.map((count, i) => {
        const height = maxCount > 0 ? Math.round((count/maxCount)*100) : 0;
        const isMax = i === busiestMonth && maxCount > 0;
        return `
          <div class="annual-bar-col">
            <div class="annual-bar-wrap">
              <div class="annual-bar ${isMax?'max':''}" style="height:${height}%;" title="${count} registros"></div>
            </div>
            <div class="annual-bar-label">${['E','F','M','A','M','J','J','A','S','O','N','D'][i]}</div>
          </div>`;
      }).join('');

      // Comparación de años disponibles
      const birthYear = Profile.data?.birthDate ? parseInt(Profile.data.birthDate.slice(0,4)) : currentYear;
      const yearOptions = [];
      for (let yr = new Date().getFullYear(); yr >= birthYear; yr--) yearOptions.push(yr);

      document.getElementById('modalBody').innerHTML = `
        <div class="annual-stats">
          ${yearOptions.length > 1 ? `
            <div class="annual-year-selector">
              ${yearOptions.map(yr => `
                <button class="annual-year-btn ${yr===currentYear?'active':''}" onclick="Home.showAnnualStats(${yr})">${yr}</button>
              `).join('')}
            </div>` : ''}

          <!-- Total destacado -->
          <div class="annual-hero">
            <div class="annual-hero-num">${totalEvents}</div>
            <div class="annual-hero-label">eventos registrados en ${currentYear}</div>
          </div>

          ${totalSpent > 0 ? `
            <div class="annual-spent" onclick="closeModal();setTimeout(()=>Expenses.open(),300);" role="button" tabindex="0">
              <span class="annual-spent-icon">${Icon.badge('wallet','success',22)}</span>
              <div class="annual-spent-info">
                <div class="annual-spent-label">Invertido en ${currentYear}</div>
                <div class="annual-spent-num">${typeof Expenses!=='undefined'?Expenses.fmt(totalSpent):totalSpent}</div>
              </div>
              <span class="setting-arrow">${Icon.get('chevronRight',18)}</span>
            </div>` : ''}

          <!-- Grid de métricas -->
          <div class="annual-grid">
            <div class="annual-card"><div class="annual-icon">${Icon.badge('activity','primary',20)}</div><div class="annual-num">${actSnap.size}</div><div class="annual-label">Actividades</div></div>
            <div class="annual-card"><div class="annual-icon">${Icon.badge('droplet','info',20)}</div><div class="annual-num">${careSnap.size}</div><div class="annual-label">Cuidados</div></div>
            <div class="annual-card"><div class="annual-icon">${Icon.badge('syringe','success',20)}</div><div class="annual-num">${vacSnap.size}</div><div class="annual-label">Vacunas</div></div>
            <div class="annual-card"><div class="annual-icon">${Icon.badge('hospital','info',20)}</div><div class="annual-num">${vetSnap.size}</div><div class="annual-label">Visitas vet</div></div>
            <div class="annual-card"><div class="annual-icon">${Icon.badge('note','warning',20)}</div><div class="annual-num">${notesSnap.size}</div><div class="annual-label">Notas</div></div>
            <div class="annual-card"><div class="annual-icon">${Icon.badge('camera','primary',20)}</div><div class="annual-num">${yearPhotos}</div><div class="annual-label">Fotos</div></div>
          </div>

          <!-- Gráfico de actividad por mes -->
          <div class="annual-section-title">Actividad por mes</div>
          <div class="annual-chart">${chartBars}</div>

          <!-- Destacados -->
          <div class="annual-section-title">Destacados del año</div>
          <div class="annual-highlights">
            ${busiestMonth >= 0 ? `
              <div class="annual-highlight">
                <span class="annual-highlight-icon">${Icon.badge('trophy','warning',20)}</span>
                <div><div class="annual-highlight-title">Mes más activo</div><div class="annual-highlight-val">${monthNames[busiestMonth]} (${maxCount} registros)</div></div>
              </div>` : ''}
            ${weightChange !== null ? `
              <div class="annual-highlight">
                <span class="annual-highlight-icon">${Icon.badge('scale','info',20)}</span>
                <div><div class="annual-highlight-title">Cambio de peso</div><div class="annual-highlight-val" style="color:${weightChange>=0?'var(--secondary)':'var(--info)'}">${weightChange>=0?'+':''}${weightChange} ${weightUnit} en el año</div></div>
              </div>` : ''}
            <div class="annual-highlight">
              <span class="annual-highlight-icon">${Icon.badge('calendar','primary',20)}</span>
              <div><div class="annual-highlight-title">Promedio mensual</div><div class="annual-highlight-val">${(totalEvents/12).toFixed(1)} eventos/mes</div></div>
            </div>
          </div>

          ${totalEvents === 0 ? `<p style="text-align:center;color:var(--text2);font-size:0.85rem;margin-top:16px;">No hay registros para ${currentYear}. ¡Empieza a registrar la vida de ${sanitize(Profile.data?.name||'tu mascota')}!</p>` : ''}
        </div>
      `;

    } catch(e) {
      console.error('Error en resumen anual:', e);
      document.getElementById('modalBody').innerHTML = '<p style="text-align:center;color:var(--text2);padding:20px;">Error al cargar el resumen anual</p>';
    }
  },
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async loadTasks() {
    const c = document.getElementById('tasksList');
    if (!c) return;
    try {
      let snap;
      try { snap = await cachedQuery('tasks', 'top10', () => subRef('tasks').where('completed','==',false).orderBy('dueDate','asc').limit(10).get()); }
      catch { snap = await subRef('tasks').where('completed','==',false).limit(10).get(); }
      if (snap.empty) { c.innerHTML='<p style="color:var(--text2);font-size:0.85rem;padding:4px 0;">Sin tareas pendientes</p>'; return; }
      const ICONS=Home.TASK_ICONS;
      const today_=new Date(); today_.setHours(0,0,0,0);
      c.innerHTML = snap.docs.map(doc=>{
        const d=doc.data(); const due=new Date(d.dueDate+'T00:00:00');
        const diff=Math.ceil((due-today_)/86400000);
        const pct=Math.min(100,Math.max(0,Math.round((1-diff/30)*100)));
        const urg=diff<0?'urgent':diff<=3?'soon':'ok';
        const txt=diff<0?Math.abs(diff)+'d atrás':diff===0?'Hoy':diff+'d';
        const col=urg==='urgent'?'var(--danger)':urg==='soon'?'var(--warning)':'var(--secondary)';
        const prio=['baja','media','alta'].includes(d.priority)?d.priority:'media';
        const prioLabel={baja:'Baja',media:'Media',alta:'Alta'}[prio];
        return `<div class="task-card stagger-item"><div class="task-card-top"><div class="task-icon">${Icon.get(ICONS[d.type]||'clipboard',18)}</div><div class="task-info"><div class="task-name">${sanitize(d.type)} <span class="task-priority ${prio}">${prioLabel}</span></div><div class="task-date">${formatDate(d.dueDate)}</div></div><div class="task-actions"><span class="task-badge ${urg}">${txt}</span><button class="task-btn check" onclick="Home.completeTask('${Safe.id(doc.id)}')" aria-label="Completar tarea" title="Completar">${Icon.get('check',17)}</button><button class="task-btn del" onclick="Home.deleteTask('${Safe.id(doc.id)}')" aria-label="Eliminar tarea" title="Eliminar">${Icon.get('trash',17)}</button></div></div><div class="task-progress"><div class="task-progress-fill" style="width:${pct}%;background:${col};"></div></div></div>`;
      }).join('');
    } catch(e) { if(c) c.innerHTML='<p style="color:var(--text2);font-size:0.85rem;">Sin tareas</p>'; }
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🏃 ACTIVIDAD RECIENTE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async loadRecentActivity() {
    const c=document.getElementById('recentActivity'); if(!c) return;
    try {
      const snap=await cachedQuery('activities', 'recent5', () => subRef('activities').orderBy('createdAt','desc').limit(5).get());
      const ICONS={'Paseo':'route','Entrenamiento':'star','Juego':'bone','Natación':'droplet','Otro':'sparkles'};
      if(snap.empty){c.innerHTML='<p style="color:var(--text2);font-size:0.85rem;padding:4px 0;">Sin actividades registradas</p>';return;}
      c.innerHTML=snap.docs.map(doc=>{const d=doc.data();const det=[d.duration,d.distance].filter(Boolean).join(' · ');return`<div class="swipe-card stagger-item" data-swipe-delete><div class="swipe-bg"><button onclick="Home.deleteActivity('${Safe.id(doc.id)}')" aria-label="Eliminar actividad">${Icon.get('trash',17)}</button></div><div class="activity-card swipe-inner"><div class="activity-icon">${Icon.get(ICONS[d.type]||'sparkles', 20)}</div><div class="activity-info"><div class="activity-title">${sanitize(d.type)}</div><div class="activity-sub">${formatDateRelative(d.date)}${det?' · '+sanitize(det):''}</div></div><button class="btn-edit" onclick="Home.editActivity('${Safe.id(doc.id)}')" aria-label="Editar actividad" title="Editar">${Icon.get('edit',17)}</button><button class="activity-del" onclick="Home.deleteActivity('${Safe.id(doc.id)}')" aria-label="Eliminar actividad" title="Eliminar">${Icon.get('trash',17)}</button></div></div>`;}).join('');
      if (typeof setupSwipeToDelete === 'function') setupSwipeToDelete(c);
    } catch(e){if(c) c.innerHTML='<p style="color:var(--text2);font-size:0.85rem;">Sin actividades</p>';}
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📋 HISTORIAL COMPLETADAS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async toggleCompleted() {
    const list=document.getElementById('completedList'); const btn=document.getElementById('completedToggleBtn');
    if(!list||!btn) return;
    if(list.style.display!=='none'){list.style.display='none';btn.innerHTML=Icon.get('clipboard',16)+' Ver historial de tareas completadas';btn.classList.remove('active');return;}
    list.style.display='block'; btn.innerHTML=Icon.get('clipboard',16)+' Ocultar historial'; btn.classList.add('active');
    await this.loadCompletedTasks();
  },

  async loadCompletedTasks() {
    const list=document.getElementById('completedList'); if(!list) return;
    list.innerHTML='<p style="color:var(--text2);font-size:0.85rem;padding:4px 0;">Cargando...</p>';
    const ICONS=Home.TASK_ICONS;
    try {
      let snap;
      try{snap=await subRef('tasks').where('completed','==',true).orderBy('completedAt','desc').limit(20).get();}
      catch{snap=await subRef('tasks').where('completed','==',true).limit(20).get();}
      if(snap.empty){list.innerHTML='<p style="color:var(--text2);font-size:0.85rem;padding:4px 0;">Sin tareas completadas todavía</p>';return;}
      list.innerHTML=snap.docs.map(doc=>{
        const d=doc.data();
        let cs='—'; if(d.completedAt&&d.completedAt.toDate) cs=formatDateRelative(localISO(d.completedAt.toDate()));
        return`<div class="completed-task-card"><div class="completed-task-icon">${Icon.get(ICONS[d.type]||'clipboard',17)}</div><div class="completed-task-info"><div class="completed-task-name">${sanitize(d.type)}</div><div class="completed-task-date">Completada: ${cs}</div>${d.dueDate?`<div class="completed-task-date">Programada: ${formatDate(d.dueDate)}</div>`:''}</div><div style="color:var(--secondary);display:grid;place-items:center;">${Icon.get('check',20)}</div></div>`;
      }).join('');
    } catch(e){list.innerHTML='<p style="color:var(--text2);font-size:0.85rem;">Error al cargar</p>';}
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 📝 FORMULARIOS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  openTaskForm(presetDate) {
    if (!presetDate && typeof Calendar !== 'undefined') Calendar._back = null;   // no viene del calendario
    openModal('Nueva Tarea',`<div class="field"><label>Tipo</label><select id="tType"><option>Baño</option><option>Vacuna</option><option>Desparasitación</option><option>Veterinario</option><option>Corte de uñas</option><option>Cepillado</option><option>Medicamento</option><option>Otro</option></select></div><div class="field"><label>Prioridad</label><div class="priority-picker" id="tPriorityPicker"><button type="button" class="priority-opt low" data-priority="baja" onclick="Home.pickPriority(this)"><span class="prio-dot"></span>Baja</button><button type="button" class="priority-opt med selected" data-priority="media" onclick="Home.pickPriority(this)"><span class="prio-dot"></span>Media</button><button type="button" class="priority-opt high" data-priority="alta" onclick="Home.pickPriority(this)"><span class="prio-dot"></span>Alta</button></div><input type="hidden" id="tPriority" value="media"></div><div class="field"><label>Fecha programada</label><input type="date" id="tDate" value="${/^\d{4}-\d{2}-\d{2}$/.test(presetDate||'') ? presetDate : today()}"></div><div class="field"><label>Notas (opcional)</label><textarea id="tNotes" placeholder="Observaciones..."></textarea></div><button class="btn-primary btn-full" onclick="Home.saveTask()" style="margin-bottom:16px;">${Icon.get('check',17)} Agregar Tarea</button>`);
  },
  pickPriority(el){
    document.querySelectorAll('#tPriorityPicker .priority-opt').forEach(b=>b.classList.remove('selected'));
    el.classList.add('selected');
    document.getElementById('tPriority').value = el.dataset.priority;
  },
  async saveTask(){
    const type=document.getElementById('tType').value; const date=document.getElementById('tDate').value;
    const priority=document.getElementById('tPriority')?.value||'media';
    if(!date){markInvalid('tDate','La fecha es requerida');return;} showLoading(true);
    try{await subRef('tasks').add({type,dueDate:date,priority,notes:sanitize(document.getElementById('tNotes').value.trim()),completed:false,createdAt:firebase.firestore.FieldValue.serverTimestamp()});invalidateCache('tasks');closeModal();showToast('Tarea agregada','success');await this.loadTasks();this.loadUpcoming();
      if (typeof Calendar !== 'undefined' && Calendar._back) { const back = Calendar._back; Calendar._back = null; setTimeout(() => Calendar.open(back), 320); }}
    catch(e){showToast('Error al guardar','error');}finally{showLoading(false);}
  },
  async completeTask(id){
    showLoading(true);
    try{await subRef('tasks').doc(id).update({completed:true,completedAt:firebase.firestore.FieldValue.serverTimestamp()});invalidateCache('tasks');showToast('Tarea completada','success');await this.loadTasks();this.loadUpcoming();}
    catch(e){showToast('Error','error');}finally{showLoading(false);}
  },
  async deleteTask(id){
    showConfirm('¿Eliminar tarea?','Esta acción no se puede deshacer.',async()=>{showLoading(true);try{await subRef('tasks').doc(id).delete();invalidateCache('tasks');showToast('Eliminada','info');await this.loadTasks();this.loadUpcoming();}catch(e){showToast('Error','error');}finally{showLoading(false);}});
  },

  openActivityForm(editId=null, editData=null, presetType=null){
    this._editActId = editId;
    const d = editData || {};
    const vv = (x) => Safe.attr(x);
    const types = ['Paseo','Entrenamiento','Juego','Natación','Otro'];
    openModal(editId?'Editar Actividad':'Registrar Actividad',`<div class="field"><label>Tipo</label><select id="aType">${types.map(t=>`<option ${(d.type||presetType)&&t.includes(d.type||presetType)?'selected':''}>${t}</option>`).join('')}</select></div><div class="field-row"><div class="field"><label>Fecha</label><input type="date" id="aDate" value="${Safe.attr(d.date||today())}"></div><div class="field"><label>Duración</label><input type="text" id="aDur" placeholder="30 min" value="${vv(d.duration)}"></div></div><div class="field"><label>Distancia (opcional)</label><input type="text" id="aDist" placeholder="2 km" value="${vv(d.distance)}"></div><div class="field"><label>Notas</label><textarea id="aNote" placeholder="Observaciones...">${vv(d.note)}</textarea></div><button class="btn-primary btn-full" onclick="Home.saveActivity()" style="margin-bottom:16px;">${Icon.get('check',17)} ${editId?'Actualizar':'Registrar'}</button>`);
  },
  async editActivity(id){
    showLoading(true);
    try{const doc=await subRef('activities').doc(id).get();if(doc.exists)this.openActivityForm(id,doc.data());}
    catch(e){showToast('Error','error');}finally{showLoading(false);}
  },
  async saveActivity(){
    const type=document.getElementById('aType').value.trim();
    const date=document.getElementById('aDate').value; if(!date){markInvalid('aDate','La fecha es requerida');return;} showLoading(true);
    const data={type,date,duration:document.getElementById('aDur').value.trim(),distance:document.getElementById('aDist').value.trim(),note:sanitize(document.getElementById('aNote').value.trim())};
    try{
      if(this._editActId){await subRef('activities').doc(this._editActId).update(data);this._editActId=null;}
      else{data.createdAt=firebase.firestore.FieldValue.serverTimestamp();await subRef('activities').add(data);}
      invalidateCache('activities');closeModal();showToast('Guardado','success');this.loadStats();this.loadInfoGrid();this.loadRecentActivity();this.loadMonthlyStats();}
    catch(e){showToast('Error al guardar','error');}finally{showLoading(false);}
  },
  async deleteActivity(id){
    showConfirm('¿Eliminar actividad?','Esta acción no se puede deshacer.',async()=>{showLoading(true);try{await subRef('activities').doc(id).delete();invalidateCache('activities');showToast('Eliminada','info');this.loadStats();this.loadRecentActivity();this.loadMonthlyStats();}catch(e){showToast('Error','error');}finally{showLoading(false);}});
  },
};
