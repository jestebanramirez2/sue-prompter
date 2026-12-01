/* Sué Prompter · motor de seguimiento de voz.
   Mismo algoritmo que la app de iPhone, con mejoras para el reconocimiento del navegador:
   - comparación fonética en español (b/v, s/c/z, ll/y, h muda, qu/k…)
   - las palabras comunes valen menos que las distintivas
   - avanzar poco es inmediato; saltos grandes o hacia atrás se confirman dos veces
   - se elige la mejor de las alternativas que entrega el reconocedor */
(function (root) {
  "use strict";

  const NUMBERS = {
    cero: "0", un: "1", uno: "1", una: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5",
    seis: "6", siete: "7", ocho: "8", nueve: "9", diez: "10", once: "11", doce: "12",
    veinte: "20", cien: "100", mil: "1000"
  };

  const STOPWORDS = new Set((
    "a al algo ante asi aun bien cada como con cual cuando de del desde donde el ella ellas ellos " +
    "en entre era eres es esa ese eso esta estas este esto estos fue ha hay la las le les lo los " +
    "mas me mi mis muy nada ni no nos o otra otro para pero por porque pues que se sea ser si sin " +
    "sobre son su sus tambien te ti tu tus y ya yo 1 eh bueno entonces osea va vamos voy todo " +
    "todos hoy aqui ahi ahora solo tan tanto usted ustedes"
  ).split(" "));

  const WORD_RE = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
  const CUE_RE = /\[[^\]]*\]/g;

  function normalize(word) {
    const w = word.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/’/g, "'");
    return NUMBERS[w] || w;
  }

  /** Clave fonética: dos palabras que suenan igual en español dan la misma clave. */
  function phonetic(w) {
    let s = w;
    s = s.replace(/ch/g, "X");
    s = s.replace(/h/g, "");
    s = s.replace(/qu/g, "k").replace(/c(?=[ei])/g, "s").replace(/c/g, "k");
    s = s.replace(/gu(?=[ei])/g, "g").replace(/g(?=[ei])/g, "j");
    s = s.replace(/z/g, "s").replace(/v/g, "b").replace(/w/g, "u");
    s = s.replace(/ll/g, "y").replace(/x/g, "ks").replace(/X/g, "ch");
    s = s.replace(/(.)\1+/g, "$1");
    s = s.replace(/^y$/, "i");
    return s;
  }

  function words(text) {
    const cues = [];
    let m;
    CUE_RE.lastIndex = 0;
    while ((m = CUE_RE.exec(text))) cues.push([m.index, m.index + m[0].length]);
    const out = [];
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(text))) {
      const start = m.index;
      const inCue = cues.some(([a, b]) => start >= a && start < b);
      out.push({ start, end: start + m[0].length, text: m[0], key: normalize(m[0]), cue: inCue });
    }
    return { all: out, cues };
  }

  function keys(text) {
    const out = [];
    let m;
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(text))) out.push(normalize(m[0]));
    return out;
  }

  function levenshtein(a, b) {
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prevDiag = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = row[j];
        row[j] = a[i - 1] === b[j - 1] ? prevDiag : Math.min(prevDiag, row[j], row[j - 1]) + 1;
        prevDiag = tmp;
      }
    }
    return row[b.length];
  }

  class Aligner {
    constructor(scriptKeys) {
      this.words = scriptKeys;
      this.phon = scriptKeys.map(phonetic);
      this.weights = scriptKeys.map((k) => (STOPWORDS.has(k) ? 0.45 : 1));
      this.cache = new Map();
    }

    similarity(spoken, spokenPhon, idx) {
      const b = this.words[idx];
      if (spoken === b) return 1;
      if (spokenPhon === this.phon[idx] && spokenPhon.length >= 2) return 0.95;
      const la = spoken.length, lb = b.length;
      if (la < 3 || lb < 3 || Math.abs(la - lb) > 3) return 0;
      if (Math.min(la, lb) >= 4 && (spoken.startsWith(b) || b.startsWith(spoken))) return 0.8;
      const pa = spokenPhon, pb = this.phon[idx];
      const d = levenshtein(pa, pb);
      const ratio = 1 - d / Math.max(pa.length, pb.length, 1);
      return ratio >= 0.7 ? ratio * 0.9 : 0;
    }

    align(tail, lo, hi, position, distanceWeight) {
      const m = tail.length, n = hi - lo;
      if (!m || n <= 0) return null;
      const tailPhon = tail.map(phonetic);
      let prevS = new Float64Array(n + 1), prevM = new Int32Array(n + 1);
      let curS = new Float64Array(n + 1), curM = new Int32Array(n + 1);
      let best = null;
      for (let i = 1; i <= m; i++) {
        curS[0] = 0; curM[0] = 0;
        const sp = tail[i - 1], spP = tailPhon[i - 1];
        for (let j = 1; j <= n; j++) {
          const idx = lo + j - 1;
          const s = this.similarity(sp, spP, idx);
          let sc = 0, mc = 0;
          if (s > 0) {
            sc = prevS[j - 1] + 2 * s * this.weights[idx];
            mc = prevM[j - 1] + (this.weights[idx] >= 1 ? 1 : 0);
          } else if (prevS[j - 1] - 1 > 0) {
            sc = prevS[j - 1] - 1; mc = prevM[j - 1];
          }
          if (prevS[j] - 0.8 > sc) { sc = prevS[j] - 0.8; mc = prevM[j]; }   // palabra dicha que no está en el guion
          if (curS[j - 1] - 0.6 > sc) { sc = curS[j - 1] - 0.6; mc = curM[j - 1]; } // palabra del guion saltada
          curS[j] = sc; curM[j] = mc;
        }
        if (i >= m - 1) {
          const rowPenalty = i === m ? 0 : 0.7;
          for (let j = 1; j <= n; j++) {
            if (curS[j] <= 0) continue;
            const end = lo + j - 1;
            const score = curS[j] - rowPenalty - distanceWeight * Math.max(0, Math.abs(end - position) - 6);
            if (!best || score > best.score) best = { end, score, matched: curM[j] };
          }
        }
        [prevS, curS] = [curS, prevS];
        [prevM, curM] = [curM, prevM];
      }
      return best;
    }

    near(tail, position) {
      const lo = Math.max(0, position - 40), hi = Math.min(this.words.length, position + 60);
      return this.align(tail, lo, hi, position, 0.05);
    }

    global(tail, position) {
      if (tail.length < 6) return null;
      return this.align(tail, 0, this.words.length, position, 0.002);
    }
  }

  class Follower {
    constructor(aligner) {
      this.aligner = aligner;
      this.position = 0;
      this.misses = 0;
      this.pending = null;
    }

    reset(i) {
      this.position = Math.max(0, Math.min(i, this.aligner.words.length));
      this.misses = 0;
      this.pending = null;
    }

    /** Puntaje de un candidato sin cambiar el estado (para elegir entre alternativas). */
    peek(tail) {
      const t = tail.slice(-10);
      const m = this.aligner.near(t, this.position);
      return m ? m.score : -1;
    }

    update(fullTail) {
      const tail = fullTail.slice(-10);
      if (!tail.length) return { type: "same" };
      const m = this.aligner.near(tail, this.position);
      if (m) {
        const target = m.end + 1, delta = target - this.position;
        if (delta >= -3 && delta <= 0 && m.score >= 2) {
          this.misses = 0; this.pending = null;
          return { type: "same" };
        }
        if (delta >= 1 && delta <= 15 && m.score >= 3 && m.matched >= 1) return this.move(target, "cerca", m);
        if (delta > 15 && m.score >= 6 && m.matched >= 3) return this.confirm(m, "salto");
        if (delta < -3 && m.score >= 7 && m.matched >= 3) return this.confirm(m, "atras");
        this.misses++;
        if (m.score >= 2 && this.misses < 3) return { type: "rejected", to: target, score: m.score, matched: m.matched };
      } else {
        this.misses++;
      }
      if (this.misses >= 3) {
        const g = this.aligner.global(tail, this.position);
        if (g && g.score >= 9 && g.matched >= 4 && Math.abs(g.end + 1 - this.position) > 3) return this.confirm(g, "global");
      }
      return { type: "miss" };
    }

    confirm(m, kind) {
      const p = this.pending;
      if (p && m.end >= p.end - 1 && m.end <= p.end + 8) return this.move(m.end + 1, kind, m);
      this.pending = { end: m.end, kind };
      return { type: "pending", to: m.end + 1, kind, score: m.score, matched: m.matched };
    }

    move(target, kind, m) {
      const from = this.position;
      this.position = Math.max(0, Math.min(target, this.aligner.words.length));
      this.misses = 0; this.pending = null;
      return { type: "moved", from, to: this.position, kind, score: m.score, matched: m.matched };
    }
  }

  const api = { normalize, phonetic, words, keys, Aligner, Follower, STOPWORDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SueTrack = api;
})(typeof self !== "undefined" ? self : this);
