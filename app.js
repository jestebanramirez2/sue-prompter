/* Sué Prompter (web) */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const T = window.SueTrack;

  // ---------- Almacenamiento ----------
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
    }
  };

  const DEFAULTS = {
    font: 52, line: 1.35, margin: 6, reading: 30, highlight: true,
    mirrorH: false, mirrorV: false, lang: "es-CO", predict: true, countdown: true,
    wpm: 140, diag: true, engine: "local"
  };
  const prefs = Object.assign({}, DEFAULTS, store.get("sp.prefs", {}));
  const savePrefs = () => store.set("sp.prefs", prefs);

  const SAMPLE = `Hola, bienvenido a Sué Prompter. Este es un guion de prueba para que veas cómo funciona el seguimiento de voz.

Lee este texto en voz alta, a tu ritmo. El guion avanza mientras hablas y se detiene cuando haces una pausa.

[PAUSA]

Si te equivocas o improvisas una frase, no pasa nada: cuando vuelvas al texto, la app te encuentra de nuevo. Si repites una frase completa, el guion regresa con ella.

Lo que escribas entre corchetes, como la indicación de arriba, aparece en otro color y no hace falta decirlo.

Puedes arrastrar el texto con el dedo para saltar a otra parte, y tocar la pantalla para mostrar u ocultar los controles.`;

  let scripts = store.get("sp.scripts", null);
  if (!Array.isArray(scripts)) {
    scripts = [{ id: uid(), title: "Prueba de Sué Prompter", text: SAMPLE, updated: Date.now(), sample: true }];
    store.set("sp.scripts", scripts);
  }
  const saveScripts = () => {
    if (!store.set("sp.scripts", scripts)) toast("No se pudo guardar en este dispositivo.");
  };

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // ---------- Utilidades ----------
  function wordCount(text) { return T.words(text).all.filter((w) => !w.cue).length; }
  function duration(n) {
    const s = Math.round((n / 150) * 60);
    return s < 60 ? `≈ ${Math.max(1, s)} s` : `≈ ${Math.round(s / 60)} min`;
  }
  function fmtDate(t) {
    try { return new Date(t).toLocaleDateString("es-CO", { day: "numeric", month: "short" }); } catch { return ""; }
  }
  function downloadText(name, text, type = "text/plain") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  let toastTimer;
  function toast(msg, isError) {
    const n = $("notice");
    n.textContent = msg;
    n.classList.toggle("err", !!isError);
    n.hidden = false;
    clearTimeout(toastTimer);
    if (!isError) toastTimer = setTimeout(() => (n.hidden = true), 3500);
    if ($("prompter").hidden) alertInline(msg);
  }
  function alertInline(msg) { $("logInfo").textContent = msg; }

  // ---------- Vistas ----------
  function show(view) {
    $("library").hidden = view !== "library";
    $("editorView").hidden = view !== "editor";
  }

  function renderList() {
    const list = $("list");
    list.textContent = "";
    if (!scripts.length) {
      const e = document.createElement("div");
      e.className = "empty";
      e.textContent = "Aún no tienes guiones. Crea uno, pégalo o importa un .txt.";
      list.appendChild(e);
      return;
    }
    scripts.slice().sort((a, b) => b.updated - a.updated).forEach((s) => {
      const n = wordCount(s.text);
      const item = document.createElement("article");
      item.className = "item";
      const open = document.createElement("button");
      open.className = "open";
      const h = document.createElement("h2");
      h.textContent = s.title || "Sin título";
      if (s.sample) { const t = document.createElement("span"); t.className = "tag"; t.textContent = "Ejemplo"; h.appendChild(t); }
      const p = document.createElement("p");
      p.textContent = s.text.replace(/\s+/g, " ").trim().slice(0, 160);
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = `${n} palabras · ${duration(n)} · ${fmtDate(s.updated)}`;
      open.append(h, p, meta);
      open.addEventListener("click", () => openEditor(s.id));
      const play = document.createElement("button");
      play.className = "play";
      play.setAttribute("aria-label", "Leer " + (s.title || "guion"));
      play.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
      play.addEventListener("click", () => openPrompter(s));
      item.append(open, play);
      list.appendChild(item);
    });
  }

  // ---------- Editor ----------
  let editing = null;
  let saveTimer;
  function openEditor(id, initialText) {
    if (id) editing = scripts.find((s) => s.id === id);
    else {
      editing = { id: uid(), title: "", text: initialText || "", updated: Date.now() };
      scripts.push(editing);
    }
    $("titleInput").value = editing.title;
    $("textInput").value = editing.text;
    updateCount();
    show("editor");
    if (!id) $("textInput").focus();
  }
  function updateCount() {
    const n = wordCount($("textInput").value);
    $("countLabel").textContent = `${n} palabras · ${duration(n)} a ritmo normal`;
    $("startFromEditor").disabled = n === 0;
  }
  function persistEditor() {
    if (!editing) return;
    const title = $("titleInput").value.trim();
    const text = $("textInput").value;
    if (title === editing.title && text === editing.text) return;
    editing.title = title;
    editing.text = text;
    editing.updated = Date.now();
    delete editing.sample;
    saveScripts();
  }
  function closeEditor() {
    persistEditor();
    if (editing && !editing.text.trim() && !editing.title) {
      scripts = scripts.filter((s) => s !== editing);
      saveScripts();
    } else if (editing && !editing.title) {
      editing.title = "Guion " + fmtDate(Date.now());
      saveScripts();
    }
    editing = null;
    renderList();
    show("library");
  }
  $("titleInput").addEventListener("input", () => { clearTimeout(saveTimer); saveTimer = setTimeout(persistEditor, 600); });
  $("textInput").addEventListener("input", () => { updateCount(); clearTimeout(saveTimer); saveTimer = setTimeout(persistEditor, 600); });
  $("backToList").addEventListener("click", closeEditor);
  let deleteArmed = false;
  $("deleteScript").addEventListener("click", () => {
    if (!deleteArmed) {
      deleteArmed = true;
      $("deleteScript").style.color = "var(--danger)";
      $("deleteScript").setAttribute("aria-label", "Toca otra vez para eliminar");
      $("countLabel").textContent = "Toca otra vez la papelera para eliminar este guion.";
      setTimeout(() => { deleteArmed = false; $("deleteScript").style.color = ""; updateCount(); }, 3000);
      return;
    }
    deleteArmed = false;
    $("deleteScript").style.color = "";
    scripts = scripts.filter((s) => s !== editing);
    saveScripts();
    editing = null;
    renderList();
    show("library");
  });
  $("startFromEditor").addEventListener("click", () => {
    persistEditor();
    if (!editing.title) { editing.title = "Guion " + fmtDate(Date.now()); saveScripts(); }
    openPrompter(editing);
  });

  $("newScript").addEventListener("click", () => openEditor(null));
  $("pasteScript").addEventListener("click", async () => {
    let text = "";
    try { text = await navigator.clipboard.readText(); } catch { /* sin permiso */ }
    openEditor(null, text);
    if (!text) $("countLabel").textContent = "Pega tu guion aquí (mantén presionado › Pegar).";
  });
  $("importFile").addEventListener("change", async (e) => {
    for (const f of e.target.files) {
      const text = await f.text();
      if (!text.trim()) continue;
      scripts.push({ id: uid(), title: f.name.replace(/\.[^.]+$/, ""), text, updated: Date.now() });
    }
    saveScripts();
    renderList();
    e.target.value = "";
  });

  // ---------- Ajustes ----------
  const settingsMap = [
    ["sFont", "font", "oFont", (v) => `${v} pt`],
    ["sLine", "line", "oLine", (v) => Number(v).toFixed(2)],
    ["sMargin", "margin", "oMargin", (v) => `${v} %`],
    ["sReading", "reading", "oReading", (v) => `${v} %`],
    ["sWpm", "wpm", "oWpm", (v) => `${v} ppm`]
  ];
  const toggles = [["sHighlight", "highlight"], ["sMirrorH", "mirrorH"], ["sMirrorV", "mirrorV"], ["sPredict", "predict"], ["sCountdown", "countdown"], ["sDiag", "diag"]];
  function syncSettingsUI() {
    for (const [id, key, out, fmt] of settingsMap) { $(id).value = prefs[key]; $(out).textContent = fmt(prefs[key]); }
    for (const [id, key] of toggles) $(id).checked = !!prefs[key];
    $("sLang").value = prefs.lang;
    $("sEngine").value = prefs.engine;
    const last = store.get("sp.log.last", null);
    $("logInfo").textContent = last ? `Último registro: ${last.title} · ${new Date(last.at).toLocaleString("es-CO")}` : "Aún no hay registros.";
  }
  for (const [id, key, out, fmt] of settingsMap) {
    $(id).addEventListener("input", (e) => {
      prefs[key] = Number(e.target.value);
      $(out).textContent = fmt(prefs[key]);
      savePrefs();
      if (P.open) P.applyStyle();
    });
  }
  for (const [id, key] of toggles) {
    $(id).addEventListener("change", (e) => {
      prefs[key] = e.target.checked;
      savePrefs();
      if (P.open) P.applyStyle();
    });
  }
  $("sLang").addEventListener("change", (e) => { prefs.lang = e.target.value; savePrefs(); });
  $("sEngine").addEventListener("change", (e) => { prefs.engine = e.target.value; savePrefs(); });
  function openSettings() { syncSettingsUI(); $("sheetBack").hidden = false; }
  $("openSettings").addEventListener("click", openSettings);
  $("pSettings").addEventListener("click", openSettings);
  $("closeSettings").addEventListener("click", () => ($("sheetBack").hidden = true));
  $("sheetBack").addEventListener("click", (e) => { if (e.target === $("sheetBack")) $("sheetBack").hidden = true; });
  $("downloadLog").addEventListener("click", () => {
    const last = store.get("sp.log.last", null);
    if (!last) return alertInline("Aún no hay registros. Haz una toma con el micrófono primero.");
    const stamp = new Date(last.at).toISOString().slice(0, 16).replace(/[T:]/g, "-");
    downloadText(`Sue-Prompter_${stamp}.txt`, last.text);
  });
  $("copyLog").addEventListener("click", async () => {
    const last = store.get("sp.log.last", null);
    if (!last) return alertInline("Aún no hay registros.");
    try { await navigator.clipboard.writeText(last.text); alertInline("Registro copiado. Pégalo en el chat con Claude."); }
    catch { alertInline("No se pudo copiar; usa Descargar."); }
  });
  $("exportAll").addEventListener("click", () => {
    downloadText(`Sue-Prompter-guiones_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: "sue-prompter", scripts }, null, 1), "application/json");
  });
  $("importBackup").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      let added = 0;
      for (const s of data.scripts || []) {
        if (!s || typeof s.text !== "string") continue;
        const existing = scripts.find((x) => x.id === s.id);
        if (existing) { if ((s.updated || 0) > existing.updated) Object.assign(existing, s); }
        else { scripts.push({ id: s.id || uid(), title: s.title || "Guion", text: s.text, updated: s.updated || Date.now() }); added++; }
      }
      saveScripts(); renderList();
      alertInline(`Respaldo restaurado: ${added} guiones nuevos.`);
    } catch { alertInline("Ese archivo no es un respaldo de Sué Prompter."); }
    e.target.value = "";
  });

  // ---------- Registro de diagnóstico ----------
  const Log = {
    lines: [], start: 0, meta: null,
    begin(title, text) {
      if (!prefs.diag) { this.meta = null; return; }
      this.start = performance.now();
      this.meta = { title, at: Date.now() };
      this.lines = [
        "=== SUE PROMPTER WEB · DIAGNOSTICO ===",
        `navegador: ${navigator.userAgent}`,
        `pantalla_inicio: ${isStandalone()} · idioma: ${prefs.lang} · anticipar: ${prefs.predict}`,
        `fecha: ${new Date().toString()}`,
        `titulo: ${title}`,
        "=== GUION ===", text, "=== FIN GUION ===", ""
      ];
    },
    ev(kind, detail) {
      if (!this.meta) return;
      const t = ((performance.now() - this.start) / 1000).toFixed(2).padStart(8);
      this.lines.push(`${t} ${kind} ${detail}`);
      if (this.lines.length % 25 === 0) this.flush();
    },
    flush() {
      if (!this.meta) return;
      let text = this.lines.join("\n");
      if (text.length > 400000) text = text.slice(0, 400000) + "\n[recortado]";
      store.set("sp.log.last", { title: this.meta.title, at: this.meta.at, text });
    }
  };
  function isStandalone() { return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; }

  // ---------- Teleprompter ----------
  const P = {
    open: false, script: null, words: [], spans: [], wordY: [], follower: null,
    confirmed: 0, displayPos: 0, scrollY: 0, targetY: 0, lastFrame: 0,
    listening: false, rhythm: false, rec: null, history: [], current: [], ignoreUntilEnd: false,
    lastResultAt: 0, lastMoveAt: 0, moves: [], recStartedAt: 0, quickEnds: 0, misses: 0,
    bridge: null, failStreak: 0, everHeard: false, lastRecEventAt: 0, langIndex: 0, watchdog: null, netToastAt: 0,
    controlsVisible: true, wakeLock: null, dragging: null, wheelTimer: null, raf: 0,

    build(script) {
      this.script = script;
      const { all } = T.words(script.text);
      const text = script.text;
      const frag = document.createDocumentFragment();
      let cursor = 0;
      this.spans = [];
      this.words = [];
      const cueSpans = [];
      // Indicaciones completas [ ... ] como un solo bloque de color
      const cueRe = /\[[^\]]*\]/g;
      const cues = [];
      let m;
      while ((m = cueRe.exec(text))) cues.push([m.index, m.index + m[0].length]);
      let ci = 0;
      for (const w of all) {
        if (w.cue) continue;
        while (ci < cues.length && cues[ci][1] <= w.start) {
          const [a, b] = cues[ci];
          if (a >= cursor) {
            frag.appendChild(document.createTextNode(text.slice(cursor, a)));
            const s = document.createElement("span");
            s.className = "cue";
            s.dataset.before = String(this.words.length);
            s.textContent = text.slice(a, b);
            frag.appendChild(s);
            cueSpans.push(s);
            cursor = b;
          }
          ci++;
        }
        frag.appendChild(document.createTextNode(text.slice(cursor, w.start)));
        const span = document.createElement("span");
        span.className = "w";
        span.textContent = w.text;
        frag.appendChild(span);
        this.spans.push(span);
        this.words.push(w.key);
        cursor = w.end;
      }
      while (ci < cues.length) {
        const [a, b] = cues[ci++];
        if (a < cursor) continue;
        frag.appendChild(document.createTextNode(text.slice(cursor, a)));
        const s = document.createElement("span");
        s.className = "cue"; s.dataset.before = String(this.words.length); s.textContent = text.slice(a, b);
        frag.appendChild(s); cueSpans.push(s); cursor = b;
      }
      frag.appendChild(document.createTextNode(text.slice(cursor)));
      this.cueSpans = cueSpans;
      const pt = $("ptext");
      pt.textContent = "";
      pt.appendChild(frag);
      this.follower = new T.Follower(new T.Aligner(this.words));
      this.confirmed = 0; this.displayPos = 0; this.painted = -1;
      this.history = []; this.current = []; this.moves = [];
    },

    applyStyle() {
      const pt = $("ptext");
      pt.style.fontSize = prefs.font + "px";
      pt.style.lineHeight = String(prefs.line);
      const marginPct = prefs.margin;
      pt.style.paddingLeft = `max(calc(${marginPct}vw + 28px), calc(env(safe-area-inset-left, 0px) + 28px))`;
      pt.style.paddingRight = `max(calc(${marginPct}vw + 12px), calc(env(safe-area-inset-right, 0px) + 12px))`;
      pt.style.maxWidth = "1400px";
      $("stage").style.transform = `scale(${prefs.mirrorH ? -1 : 1}, ${prefs.mirrorV ? -1 : 1})`;
      $("mirrorBtn").classList.toggle("on", prefs.mirrorH);
      $("marker").style.top = prefs.reading + "%";
      $("ptext").classList.toggle("nohl", !prefs.highlight);
      this.painted = -1;
      this.paint();
      requestAnimationFrame(() => { this.measure(); this.scrollY = this.posToY(this.displayPos); this.targetY = this.scrollY; this.render(0); });
    },

    measure() {
      const n = this.spans.length;
      this.wordY = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) {
        const s = this.spans[i];
        this.wordY[i] = s.offsetTop + s.offsetHeight / 2;
      }
      this.wordY[n] = n ? this.wordY[n - 1] + prefs.font * prefs.line : 0;
    },

    posToY(pos) {
      const n = this.spans.length;
      if (!n) return 0;
      const p = Math.max(0, Math.min(pos, n));
      const i = Math.floor(p), f = p - i;
      const a = this.wordY[i], b = this.wordY[Math.min(i + 1, n)];
      // Dentro de la misma línea no hay movimiento; entre líneas, transición proporcional.
      return a + (b - a) * f;
    },

    yToWord(y) {
      let lo = 0, hi = this.spans.length;
      let best = 0, bestD = Infinity;
      // primera palabra de la línea más cercana a y
      for (let i = 0; i < this.spans.length; i++) {
        const d = Math.abs(this.wordY[i] - y);
        if (d < bestD - 1) { bestD = d; best = i; }
      }
      return best;
    },

    paint() {
      const c = this.confirmed, old = this.painted;
      const n = this.spans.length;
      if (old < 0) {
        for (let i = 0; i < n; i++) {
          this.spans[i].classList.toggle("r", i < c);
          this.spans[i].classList.toggle("c", prefs.highlight && i === c);
        }
      } else if (old !== c) {
        const a = Math.min(old, c), b = Math.min(Math.max(old, c), n - 1);
        for (let i = a; i <= b; i++) {
          this.spans[i].classList.toggle("r", i < c);
          this.spans[i].classList.toggle("c", prefs.highlight && i === c);
        }
      }
      for (const s of this.cueSpans) s.classList.toggle("r", Number(s.dataset.before) <= c && c > 0 && Number(s.dataset.before) < c + 0);
      this.painted = c;
      $("pProgress").style.width = (n ? (100 * c) / n : 0) + "%";
    },

    setConfirmed(i, reason) {
      const n = this.spans.length;
      i = Math.max(0, Math.min(i, n));
      if (i === this.confirmed) return;
      const now = performance.now();
      if (i < this.confirmed - 3 || i > this.confirmed + 15) this.displayPos = i; // salto: sin anticipación
      this.confirmed = i;
      this.lastMoveAt = now;
      this.moves.push({ t: now, pos: i });
      if (this.moves.length > 30) this.moves.shift();
      if (reason === "manual") { this.moves = []; this.displayPos = i; }
      this.paint();
      if (i >= n && n) this.status("Fin del guion");
    },

    rate() {
      const now = performance.now();
      const recent = this.moves.filter((m) => now - m.t < 4000);
      if (recent.length < 2) return 2.4;
      const first = recent[0], last = recent[recent.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt < 0.6) return 2.4;
      return Math.max(1, Math.min(4.5, (last.pos - first.pos) / dt));
    },

    frame(ts) {
      if (!this.open) return;
      const dt = this.lastFrame ? Math.min(0.05, (ts - this.lastFrame) / 1000) : 1 / 60;
      this.lastFrame = ts;
      const now = performance.now();
      const n = this.spans.length;

      if (this.rhythm) {
        this.displayPos = Math.min(n, this.displayPos + (prefs.wpm / 60) * dt);
        const c = Math.floor(this.displayPos);
        if (c !== this.confirmed) { this.confirmed = c; this.paint(); }
        if (this.displayPos >= n) this.toggleRhythm(false);
      } else if (this.bridge && this.listening && now - this.bridge.at > 900) {
        // El micrófono se está reconectando: el texto sigue a tu último ritmo para no frenarte.
        if (now - this.bridge.at > 25000) { this.bridge = null; Log.ev("PUENTE", "fin sin voz"); }
        else {
          if (!this.bridge.shown) { this.bridge.shown = true; this.status("Reconectando micrófono · sigo a tu ritmo"); }
          // Como máximo ~12 palabras sin oírte: si paraste, no se va lejos.
          const cap = Math.min(n, this.bridge.from + 12);
          this.displayPos = Math.min(cap, Math.max(this.displayPos, this.confirmed) + this.bridge.rate * dt);
          const c = Math.floor(this.displayPos);
          if (c > this.confirmed) { this.confirmed = c; this.paint(); }
        }
      } else {
        let target = this.confirmed;
        const speaking = this.listening && now - this.lastResultAt < 1100 && now - this.lastMoveAt < 2200;
        if (prefs.predict && speaking) {
          target = this.confirmed + Math.min(2, this.rate() * ((now - this.lastMoveAt) / 1000));
        }
        if (this.displayPos > this.confirmed + 3 || this.displayPos < this.confirmed - 0.01 && this.displayPos < this.confirmed - 3) {
          this.displayPos = this.confirmed;
        }
        if (target > this.displayPos) {
          const k = 1 - Math.exp(-dt / 0.12);
          this.displayPos += (target - this.displayPos) * k;
        } else if (this.displayPos < this.confirmed) {
          this.displayPos = this.confirmed;
        }
      }

      if (!this.dragging) {
        this.targetY = this.posToY(this.displayPos);
        const k = 1 - Math.exp(-dt / 0.22);
        this.scrollY += (this.targetY - this.scrollY) * k;
      }
      this.render();
      this.raf = requestAnimationFrame((t) => this.frame(t));
    },

    render() {
      const h = $("stage").clientHeight;
      const y = h * (prefs.reading / 100) - this.scrollY;
      $("track").style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    },

    status(text) { $("pStatus").textContent = text; },

    // ----- Voz -----
    speechSupported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },

    // ----- Reconocedor dentro del iPhone (Vosk): el micrófono se abre una vez y no se suelta -----
    localSupported() {
      return !!(window.Vosk && window.WebAssembly && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
    },

    loadModel() {
      if (this.modelPromise) return this.modelPromise;
      this.modelPromise = (async () => {
        const url = "model-es.tar.gz";
        let blob = null;
        try { const c = await caches.open("sue-voz"); const hit = await c.match(url); if (hit) blob = await hit.blob(); } catch {}
        if (!blob) {
          const res = await fetch(url, { cache: "no-store" });
          if (!res.ok) throw new Error("modelo " + res.status);
          const total = +res.headers.get("content-length") || 0;
          const reader = res.body.getReader(); const parts = []; let got = 0;
          for (;;) {
            const { done, value } = await reader.read(); if (done) break;
            parts.push(value); got += value.length;
            if (this.open) this.status(`Descargando la voz en español (solo la primera vez)… ${total ? Math.round(got * 100 / total) + " %" : Math.round(got / 1e6) + " MB"}`);
          }
          blob = new Blob(parts, { type: "application/gzip" });
          try { const c = await caches.open("sue-voz"); await c.put(url, new Response(blob)); } catch {}
        }
        if (this.open) this.status("Preparando el reconocedor…");
        const model = await Vosk.createModel(URL.createObjectURL(blob));
        model.setLogLevel(-1);
        return model;
      })();
      this.modelPromise.catch(() => { this.modelPromise = null; });
      return this.modelPromise;
    },

    grammar() {
      // Solo las palabras del guion: así el reconocedor no inventa otras y el seguimiento es más preciso.
      const text = this.script.text.toLowerCase().replace(/\[[^\]]*\]/g, " ");
      const words = new Set(text.match(/[a-záéíóúüñ]+/g) || []);
      return JSON.stringify([...words, "[unk]"]);
    },

    async startLocal() {
      this.listening = true; this.engine = "local";
      this.quickEnds = 0; this.failStreak = 0; this.everHeard = false;
      $("micBtn").classList.add("live"); $("dot").classList.add("live");
      if (!Log.meta) Log.begin(this.script.title, this.script.text);
      Log.ev("INICIO", `motor=iphone posicion=${this.confirmed}`);
      this.history = []; this.current = [];
      this.requestWake();
      // El audio y el micrófono se piden dentro del toque (iOS lo exige); el modelo carga después.
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = this.ctx && this.ctx.state !== "closed" ? this.ctx : new AC();
      this.ctx = ctx;
      ctx.resume().catch(() => {});
      let stream;
      try {
        stream = this.stream && this.stream.active ? this.stream
          : await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (err) {
        Log.ev("ERROR", "micrófono: " + err.name);
        return this.fatal(err.name === "NotAllowedError"
          ? "Permite el micrófono para esta página (Ajustes › Safari › Micrófono)."
          : "No se pudo abrir el micrófono. Cierra otras apps que lo usen y vuelve a intentar.");
      }
      if (!this.listening) { return; }
      this.stream = stream;
      this.status(this.modelPromise ? "Preparando el reconocedor…" : "Cargando la voz en español…");
      let model;
      try { model = await this.loadModel(); }
      catch (err) {
        Log.ev("ERROR", "modelo: " + err.message);
        toast("No se pudo cargar el reconocedor del iPhone. Uso el de Safari.", true);
        this.releaseLocal();
        this.listening = false;
        return this.startSafari();
      }
      if (!this.listening) return;
      const rec = new model.KaldiRecognizer(ctx.sampleRate, this.grammar());
      rec.on("partialresult", (m) => this.onLocalText(m.result.partial, false));
      rec.on("result", (m) => this.onLocalText(m.result.text, true));
      const src = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => { if (this.listening) { try { rec.acceptWaveform(e.inputBuffer); } catch {} } };
      src.connect(node); node.connect(ctx.destination);
      this.local = { rec, src, node };
      // Si una llamada o Siri interrumpen el audio, se retoma solo.
      ctx.onstatechange = () => {
        Log.ev("AUDIO", ctx.state);
        if (this.listening && ctx.state !== "running") { this.status("Retomando el micrófono…"); ctx.resume().catch(() => {}); }
        else if (this.listening) this.status("Escuchando…");
      };
      stream.getTracks().forEach((t) => { t.onended = () => { if (this.listening) { Log.ev("AUDIO", "micrófono cerrado por iOS"); this.restartLocal(); } }; });
      this.status("Escuchando…");
      Log.ev("LISTO", `reconocedor iPhone ${ctx.sampleRate} Hz`);
    },

    onLocalText(text, isFinal) {
      if (!this.listening) return;
      const keys = T.keys(text || "");
      if (!keys.length) return;
      this.lastResultAt = performance.now();
      this.everHeard = true;
      this.current = keys;
      Log.ev("VOZ", `[${keys.length}] ${keys.slice(-14).join(" ")}${isFinal ? " (final)" : ""}`);
      this.follow();
      if (isFinal) { this.history = this.history.concat(this.current).slice(-30); this.current = []; }
    },

    releaseLocal(full) {
      const l = this.local; this.local = null;
      if (l) { try { l.node.disconnect(); l.src.disconnect(); l.rec.remove(); } catch {} }
      if (full && this.stream) { this.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.stream = null; }
    },

    restartLocal() {
      this.releaseLocal(true);
      this.listening = false;
      setTimeout(() => this.startLocal(), 400);
    },

    startListening() {
      if (prefs.engine !== "safari" && this.localSupported()) return this.startLocal();
      return this.startSafari();
    },

    startSafari() {
      this.engine = "safari";
      if (!this.speechSupported()) {
        toast("Este navegador no tiene reconocimiento de voz. Usa Safari o Chrome, o el modo ritmo.", true);
        this.toggleRhythm(true);
        return;
      }
      this.listening = true;
      this.quickEnds = 0;
      this.failStreak = 0;
      this.everHeard = false;
      this.langIndex = 0;
      clearInterval(this.watchdog);
      // Vigilante: a veces Safari deja de escuchar sin avisar. Si en 15 s no pasó nada, se reinicia.
      this.watchdog = setInterval(() => {
        if (!this.listening || !this.rec) return;
        if (performance.now() - this.lastRecEventAt > 15000) {
          Log.ev("VIGILANTE", "sin señales del micrófono, reiniciando");
          this.beginBridge();
          this.restartSoon(this.rec, 300);
        }
      }, 3000);
      $("micBtn").classList.add("live");
      $("dot").classList.add("live");
      this.status("Escuchando…");
      if (!Log.meta) Log.begin(this.script.title, this.script.text);
      Log.ev("INICIO", `posicion=${this.confirmed}`);
      this.history = []; this.current = [];
      this.spawn();
      this.requestWake();
    },

    stopListening(reason = "pausa") {
      if (this.listening) Log.ev("PAUSA", `${reason} posicion=${this.confirmed}`);
      this.listening = false;
      clearInterval(this.watchdog); this.watchdog = null;
      this.bridge = null;
      this.releaseLocal(true); // suelta el micrófono al pausar (el punto naranja de iOS se apaga)
      $("micBtn").classList.remove("live");
      $("dot").classList.remove("live");
      if (this.rec) { const r = this.rec; this.rec = null; try { r.abort(); } catch {} }
      this.status(this.confirmed >= this.spans.length && this.spans.length ? "Fin del guion" : "En pausa");
      Log.flush();
    },

    spawn() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = new SR();
      rec.lang = this.langs()[this.langIndex] || prefs.lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      this.rec = rec;
      this.ignoreUntilEnd = false;
      this.recStartedAt = performance.now();
      let gotResult = false;
      let failed = false;
      this.lastRecEventAt = performance.now();
      const alive = () => { if (rec === this.rec) this.lastRecEventAt = performance.now(); };
      rec.onstart = alive; rec.onaudiostart = alive; rec.onsoundstart = alive; rec.onspeechstart = alive;

      rec.onresult = (e) => {
        if (rec !== this.rec || this.ignoreUntilEnd) return;
        alive();
        gotResult = true;
        this.everHeard = true;
        if (this.failStreak) { this.failStreak = 0; this.status("Escuchando…"); }
        if (this.bridge) this.endBridge();
        this.lastResultAt = performance.now();
        let base = "";
        let alts = [""];
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (i < e.results.length - 1) { base += " " + r[0].transcript; continue; }
          alts = [];
          for (let k = 0; k < r.length; k++) alts.push(r[k].transcript);
        }
        const candidates = alts.map((a) => T.keys(base + " " + a));
        let chosen = candidates[0];
        if (candidates.length > 1) {
          let best = -Infinity;
          for (const c of candidates) {
            const s = this.follower.peek(this.history.concat(c));
            if (s > best) { best = s; chosen = c; }
          }
        }
        if (chosen.length === this.current.length && chosen.every((w, i) => w === this.current[i])) return;
        this.current = chosen;
        Log.ev("VOZ", `[${chosen.length}] ${chosen.slice(-14).join(" ")}${candidates.length > 1 ? ` (alt ${alts.length})` : ""}`);
        this.follow();
      };

      rec.onerror = (e) => {
        if (rec !== this.rec) return;
        alive();
        const err = e.error || "desconocido";
        Log.ev("ERROR", err);
        if (err === "no-speech" || err === "aborted") return; // silencio: onend lo reinicia
        failed = true;
        if ((err === "not-allowed" || err === "service-not-allowed") && !this.everHeard && this.failStreak === 0) {
          return this.fatal(isStandalone()
            ? "El navegador no permite el micrófono en la app de inicio. Ábrela en Safari, o permite el micrófono en Ajustes › Safari › Micrófono."
            : "Permite el micrófono para esta página (Ajustes › Safari › Micrófono).");
        }
        if (err === "language-not-supported") {
          // Prueba sola otra variante de español (México, EE. UU., España).
          if (this.langIndex < this.langs().length - 1) { this.langIndex++; Log.ev("IDIOMA", this.langs()[this.langIndex]); return; }
          return this.fatal("Safari no reconoce el idioma elegido. Cambia el idioma en Ajustes.");
        }
        if (err === "network" && performance.now() - this.netToastAt > 15000) {
          this.netToastAt = performance.now();
          toast("Sin internet: el seguimiento de voz se reanuda solo cuando vuelva la conexión.", true);
        }
        // audio-capture, network y demás: el micrófono quedó ocupado un instante. Se reconecta solo.
        this.status("Reconectando micrófono…");
        this.beginBridge();
      };

      rec.onend = () => {
        if (rec !== this.rec) return;
        if (this.current.length) {
          Log.ev("REINICIO", `conserva: ${this.current.join(" ")}`);
          this.history = this.history.concat(this.current).slice(-30);
        } else Log.ev("REINICIO", gotResult ? "sin palabras" : "sin resultados");
        this.current = [];
        if (!this.listening) return;
        const lived = performance.now() - this.recStartedAt;
        this.quickEnds = lived < 800 && !gotResult ? this.quickEnds + 1 : 0;
        if (failed || this.quickEnds > 3) { this.failStreak++; this.beginBridge(); }
        if (this.failStreak >= 20) {
          // Más de un minuto sin poder usar el micrófono: se avisa en vez de insistir para siempre.
          return this.fatal("Safari no deja usar el micrófono ahora. Cierra otras apps que lo usen (llamadas, notas de voz, cámara) y toca el micrófono otra vez.");
        }
        // En el iPhone el micrófono tarda en liberarse: esperar un poco evita «No se encontró un micrófono».
        const wait = this.failStreak ? Math.min(400 * 2 ** Math.min(this.failStreak - 1, 3), 3200) : 250;
        this.restartSoon(rec, wait);
      };

      try { rec.start(); }
      catch (err) {
        Log.ev("ERROR", "start: " + err.message);
        this.failStreak++;
        this.restartSoon(rec, 600);
      }
    },

    langs() {
      const list = [prefs.lang, "es-MX", "es-US", "es-ES"];
      return prefs.lang.startsWith("es") ? [...new Set(list)] : [prefs.lang];
    },

    beginBridge() {
      const now = performance.now();
      if (this.bridge || !this.listening || now - this.lastResultAt > 2500) return; // si estabas en pausa, no se mueve
      this.bridge = { rate: this.rate(), at: now, from: this.confirmed };
      Log.ev("PUENTE", `inicio a ${this.bridge.rate.toFixed(2)} palabras/s desde ${this.confirmed}`);
    },

    endBridge() {
      if (!this.bridge) return;
      const from = this.bridge.from;
      Log.ev("PUENTE", `voz de nuevo en ${this.confirmed} (desde ${from})`);
      this.bridge = null;
      this.history = []; // lo dicho antes del corte ya no sirve para ubicarte
      // Busca desde donde se te oyó por última vez: corrige hacia adelante o hacia atrás.
      this.follower.reset(from);
      this.status("Escuchando…");
    },

    restartSoon(rec, wait) {
      if (rec._restarting) return;
      rec._restarting = true;
      try { rec.onend = null; rec.abort(); } catch {}
      setTimeout(() => { if (this.listening && this.rec === rec) this.spawn(); }, wait);
    },

    fatal(msg) {
      this.stopListening("error");
      toast(msg, true);
      this.status("Sin micrófono · toca ⏱ para el modo ritmo");
    },

    follow() {
      const r = this.follower.update(this.history.concat(this.current));
      if (r.type === "moved") {
        Log.ev("MUEVE", `${r.from} -> ${r.to} ${r.kind} puntaje=${r.score.toFixed(1)} palabras=${r.matched}`);
        this.setConfirmed(r.to, r.kind);
        this.misses = 0;
        $("notice").hidden = true;
      } else if (r.type === "pending") {
        Log.ev("ESPERA", `${r.kind} a ${r.to} (desde ${this.confirmed}) puntaje=${r.score.toFixed(1)}`);
      } else if (r.type === "rejected") {
        Log.ev("IGNORA", `a ${r.to} (desde ${this.confirmed}) puntaje=${r.score.toFixed(1)}`);
      } else if (r.type === "same") {
        this.lastMoveAt = Math.max(this.lastMoveAt, performance.now() - 600);
        this.misses = 0;
      } else {
        this.misses++;
      }
    },

    manualJump(i) {
      this.follower.reset(i);
      Log.ev("MANUAL", `${this.confirmed} -> ${i}`);
      this.setConfirmed(i, "manual");
      this.displayPos = i;
      this.history = []; this.current = [];
      if (this.listening && this.rec) { this.ignoreUntilEnd = true; try { this.rec.abort(); } catch {} }
    },

    lineStep(dir) {
      const n = this.spans.length;
      if (!n) return;
      const y = this.wordY[Math.min(this.confirmed, n - 1)];
      let i = this.confirmed;
      if (dir > 0) { while (i < n && this.wordY[i] <= y + 1) i++; }
      else {
        while (i > 0 && this.wordY[i - 1] >= y - 1) i--;
        if (i > 0) { const py = this.wordY[i - 1]; i--; while (i > 0 && this.wordY[i - 1] >= py - 1) i--; }
      }
      if (this.rhythm) this.displayPos = i;
      this.manualJump(i);
    },

    toggleRhythm(on) {
      this.rhythm = on;
      if (on) {
        if (this.listening) this.stopListening("modo ritmo");
        this.displayPos = this.confirmed;
        this.status(`Modo ritmo · ${prefs.wpm} palabras por minuto`);
        $("rhythmBtn").classList.add("on");
        this.requestWake();
      } else {
        $("rhythmBtn").classList.remove("on");
        this.follower.reset(this.confirmed);
        this.status("En pausa");
      }
    },

    async requestWake() {
      try { if ("wakeLock" in navigator && !this.wakeLock) this.wakeLock = await navigator.wakeLock.request("screen"); this.wakeLock && this.wakeLock.addEventListener("release", () => (this.wakeLock = null)); } catch { /* opcional */ }
    },

    countdown(then) {
      if (!prefs.countdown) return then();
      const el = $("countdown");
      let k = 3;
      el.hidden = false;
      el.textContent = k;
      const tick = setInterval(() => {
        k--;
        if (k <= 0) { clearInterval(tick); el.hidden = true; then(); }
        else el.textContent = k;
      }, 800);
    },

    setControls(v) {
      this.controlsVisible = v;
      $("prompter").classList.toggle("hidden-ui", !v);
    }
  };

  function openPrompter(script) {
    P.open = true;
    $("prompter").hidden = false;
    $("pTitle").textContent = script.title || "Guion";
    P.build(script);
    P.setControls(true);
    P.status(P.speechSupported() ? "Toca el micrófono para empezar" : "Sin reconocimiento de voz · usa el modo ritmo");
    Log.meta = null;
    P.applyStyle();
    P.lastFrame = 0;
    cancelAnimationFrame(P.raf);
    P.raf = requestAnimationFrame((t) => P.frame(t));
    P.requestWake();
    try { document.documentElement.requestFullscreen && window.innerWidth > 900 && document.documentElement.requestFullscreen().catch(() => {}); } catch {}
  }

  function closePrompter() {
    P.stopListening("cerrar");
    P.rhythm = false;
    P.open = false;
    cancelAnimationFrame(P.raf);
    $("prompter").hidden = true;
    $("notice").hidden = true;
    if (P.wakeLock) { P.wakeLock.release().catch(() => {}); P.wakeLock = null; }
    try { document.fullscreenElement && document.exitFullscreen(); } catch {}
    renderList();
  }

  $("closePrompter").addEventListener("click", closePrompter);
  $("micBtn").addEventListener("click", () => {
    if (P.listening) return P.stopListening();
    if (P.rhythm) return P.toggleRhythm(false);
    P.setControls(false);
    if (!P.speechSupported() && !P.localSupported()) return P.countdown(() => P.toggleRhythm(true));
    // El reconocimiento arranca enseguida (iOS exige que salga del toque) y la cuenta corre encima.
    P.startListening();
    P.countdown(() => {});
  });
  $("micBtn").addEventListener("contextmenu", (e) => { e.preventDefault(); P.toggleRhythm(!P.rhythm); });
  $("rhythmBtn").addEventListener("click", () => {
    if (P.rhythm) return P.toggleRhythm(false);
    P.setControls(false);
    P.countdown(() => P.toggleRhythm(true));
  });
  $("toStart").addEventListener("click", () => P.manualJump(0));
  $("lineUp").addEventListener("click", () => P.lineStep(-1));
  $("lineDown").addEventListener("click", () => P.lineStep(1));
  $("mirrorBtn").addEventListener("click", () => { prefs.mirrorH = !prefs.mirrorH; savePrefs(); P.applyStyle(); });

  // Arrastrar el texto para saltar; tocar para mostrar/ocultar controles.
  const stage = $("stage");
  stage.addEventListener("pointerdown", (e) => {
    if (!$("sheetBack").hidden) return;
    P.dragging = { y0: e.clientY, s0: P.scrollY, moved: false };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    const d = P.dragging;
    if (!d) return;
    let dy = e.clientY - d.y0;
    if (prefs.mirrorV) dy = -dy;
    if (Math.abs(dy) > 6) d.moved = true;
    if (d.moved) P.scrollY = Math.max(-50, d.s0 - dy);
  });
  const endDrag = () => {
    const d = P.dragging;
    if (!d) return;
    P.dragging = null;
    if (!d.moved) { P.setControls(!P.controlsVisible); return; }
    const i = P.yToWord(P.scrollY);
    P.manualJump(i);
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!P.dragging) P.dragging = { y0: 0, s0: P.scrollY, moved: true, wheel: true };
    P.scrollY = Math.max(-50, P.scrollY + e.deltaY * (prefs.mirrorV ? -1 : 1));
    clearTimeout(P.wheelTimer);
    P.wheelTimer = setTimeout(() => { P.dragging = null; P.manualJump(P.yToWord(P.scrollY)); }, 350);
  }, { passive: false });

  // Teclado y controles Bluetooth (envían flechas, espacio o avance de página).
  document.addEventListener("keydown", (e) => {
    if (!P.open || !$("sheetBack").hidden) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); $("micBtn").click(); }
    else if (["ArrowDown", "PageDown", "ArrowRight"].includes(e.key)) { e.preventDefault(); P.lineStep(1); }
    else if (["ArrowUp", "PageUp", "ArrowLeft"].includes(e.key)) { e.preventDefault(); P.lineStep(-1); }
    else if (e.key === "Escape") closePrompter();
    else if (e.key === "r" || e.key === "R") P.toggleRhythm(!P.rhythm);
  });

  window.addEventListener("resize", () => { if (P.open) P.applyStyle(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (P.listening) P.stopListening("app en segundo plano"); Log.flush(); }
    else if (P.open) P.requestWake();
  });
  window.addEventListener("pagehide", () => Log.flush());

  // Prueba sin micrófono: window.__sueSimulate("texto reconocido", esFinal)
  window.__sueSimulate = (text, isFinal) => {
    if (!P.open) return;
    if (!P.listening) { P.listening = true; if (!Log.meta) Log.begin(P.script.title, P.script.text); }
    P.lastResultAt = performance.now();
    P.current = T.keys(text);
    Log.ev("VOZ", `[${P.current.length}] ${P.current.slice(-14).join(" ")}`);
    P.follow();
    if (isFinal) { P.history = P.history.concat(P.current).slice(-30); P.current = []; Log.ev("REINICIO", "final"); }
    return P.confirmed;
  };
  window.__sueState = () => ({ confirmed: P.confirmed, displayPos: P.displayPos, scrollY: P.scrollY, words: P.spans.length });

  // ---------- Inicio ----------
  renderList();
  show("library");
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
