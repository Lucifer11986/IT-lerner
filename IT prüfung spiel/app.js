
/* ===========================
   STATE + STORAGE
=========================== */
const STORAGE_KEY = "itmaster_state_v4";

/* Legacy migration helpers */
function migrateSpacedToSRS(spaced){
  // Accept old {stage,due} and new {due, ef, interval, reps}
  const out = {};
  const stageToInterval = [1,3,7];
  for(const [qid, obj] of Object.entries(spaced || {})){
    if(!obj || typeof obj !== "object") continue;

    if(typeof obj.ef === "number" || typeof obj.intervalDays === "number" || typeof obj.reps === "number"){
      // new format already (or partially)
      out[qid] = {
        due: Number(obj.due||0),
        ef: typeof obj.ef==="number" ? obj.ef : 2.5,
        intervalDays: typeof obj.intervalDays==="number" ? obj.intervalDays : 1,
        reps: typeof obj.reps==="number" ? obj.reps : 0,
        last: Number(obj.last||0)
      };
      continue;
    }

    // old format
    const stage = Math.max(0, Math.min(2, Number(obj.stage||0)));
    out[qid] = {
      due: Number(obj.due||0),
      ef: 2.5,
      intervalDays: stageToInterval[stage] || 1,
      reps: stage,        // rough mapping
      last: 0
    };
  }
  return out;
}

const DEFAULT_STATE = {
  settings: {
    examQuestions: 40,
    examTimeLimitMin: 45,
    perQuestionTimerSec: 0,
    trainingPerQuestionTimerSec: 0,
    randomize: true,

    confidenceTraining: true,
    confidenceExam: true,
    requireJustificationTraining: false,
    requireJustificationExam: false,
    stressExam: false,
    trapOnlyWithFlag: false,

    // New exam-ish behavior
    allowMarkInExam: true,        // mark/flag during exam without revisiting
    readLockMsExam: 1500,         // "erst lesen" Sperre
    readLockMsTraining: 0,        // optional
    slowSingleSec: 45,            // used in SRS quality
    slowOtherSec: 75              // used in SRS quality
  },
  stats: {
    byCat: { Netz:{a:0,c:0,t:[]}, Dev:{a:0,c:0,t:[]}, Projekt:{a:0,c:0,t:[]}, WISO:{a:0,c:0,t:[]} },
    byProfile: { AP1:{a:0,c:0}, AP2:{a:0,c:0} },
    termWrong: {},
    errClass: {},
    mistakeReason: {},           // NEW: { reason: count }
    wrongChoice: {},             // NEW: { qid: { "chosen|||correct": count } }
    confidence: {
      picks: {1:0,2:0,3:0,4:0,5:0},
      rightButLow: 0,
      wrongButHigh: 0,
      rightTotal: 0,
      wrongTotal: 0
    },
    bestExam: 0
  },
  spaced: {
    // SRS format: qid: { due, ef, intervalDays, reps, last }
  },
  favorites: {},
  customQuestions: []
};

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(raw){
      const s = JSON.parse(raw);
      const merged = {
        ...structuredClone(DEFAULT_STATE),
        ...s,
        settings: { ...structuredClone(DEFAULT_STATE.settings), ...(s.settings||{}) },
        stats: {
          ...structuredClone(DEFAULT_STATE.stats),
          ...(s.stats||{}),
          byCat: { ...structuredClone(DEFAULT_STATE.stats.byCat), ...((s.stats||{}).byCat||{}) },
          byProfile: { ...structuredClone(DEFAULT_STATE.stats.byProfile), ...((s.stats||{}).byProfile||{}) },
          termWrong: { ...((s.stats||{}).termWrong||{}) },
          errClass: { ...((s.stats||{}).errClass||{}) },
          mistakeReason: { ...((s.stats||{}).mistakeReason||{}) },
          wrongChoice: { ...((s.stats||{}).wrongChoice||{}) },
          confidence: {
            ...structuredClone(DEFAULT_STATE.stats.confidence),
            ...((s.stats||{}).confidence||{}),
            picks: { ...structuredClone(DEFAULT_STATE.stats.confidence.picks), ...(((s.stats||{}).confidence||{}).picks||{}) }
          }
        },
        spaced: migrateSpacedToSRS(s.spaced || {}),
        favorites: { ...(s.favorites||{}) },
        customQuestions: Array.isArray(s.customQuestions) ? s.customQuestions : []
      };
      return merged;
    }

    // Try old key v3 if present
    const oldRaw = localStorage.getItem("itmaster_state_v3");
    if(oldRaw){
      const s = JSON.parse(oldRaw);
      const merged = {
        ...structuredClone(DEFAULT_STATE),
        ...s,
        settings: { ...structuredClone(DEFAULT_STATE.settings), ...(s.settings||{}) },
        stats: {
          ...structuredClone(DEFAULT_STATE.stats),
          ...(s.stats||{}),
          byCat: { ...structuredClone(DEFAULT_STATE.stats.byCat), ...((s.stats||{}).byCat||{}) },
          byProfile: { ...structuredClone(DEFAULT_STATE.stats.byProfile), ...((s.stats||{}).byProfile||{}) },
          termWrong: { ...((s.stats||{}).termWrong||{}) },
          errClass: { ...((s.stats||{}).errClass||{}) },
          confidence: {
            ...structuredClone(DEFAULT_STATE.stats.confidence),
            ...((s.stats||{}).confidence||{}),
            picks: { ...structuredClone(DEFAULT_STATE.stats.confidence.picks), ...(((s.stats||{}).confidence||{}).picks||{}) }
          }
        },
        spaced: migrateSpacedToSRS(s.spaced || {}),
        favorites: { ...(s.favorites||{}) },
        customQuestions: Array.isArray(s.customQuestions) ? s.customQuestions : []
      };
      // persist migrated into v4
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      return merged;
    }

    return structuredClone(DEFAULT_STATE);
  }catch(e){
    return structuredClone(DEFAULT_STATE);
  }
}
function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
let state = loadState();
let confAutoTimer = null;


/* ===========================
   UI ELEMENTS
=========================== */
const screens = {
  home: document.getElementById("screen-home"),
  quiz: document.getElementById("screen-quiz"),
  results: document.getElementById("screen-results"),
  review: document.getElementById("screen-review"),
  explain: document.getElementById("screen-explain"),
  wiki: document.getElementById("screen-wiki"),
  editor: document.getElementById("screen-editor"),
  top: document.getElementById("top-bar")
};

const el = {
  bar: document.getElementById("bar"),
  qText: document.getElementById("q-text"),
  options: document.getElementById("options"),
  submitRow: document.getElementById("submitRow"),
  feedback: document.getElementById("feedback"),
  fbTitle: document.getElementById("fb-title"),
  fbText: document.getElementById("fb-text"),
  fbWhy: document.getElementById("fb-why"),
  nextBtn: document.getElementById("nextBtn"),

  readLock: document.getElementById("readLock"),

  confBox: document.getElementById("confBox"),
  justBox: document.getElementById("justBox"),
  justInput: document.getElementById("justInput"),
  errBox: document.getElementById("errBox"),
  errHint: document.getElementById("errHint"),

  reasonBox: document.getElementById("reasonBox"),
  reasonHint: document.getElementById("reasonHint"),

  finalScore: document.getElementById("final-score"),
  finalMsg: document.getElementById("final-msg"),
  statsSummary: document.getElementById("stats-summary"),
  weakSummary: document.getElementById("weakSummary"),
  wrongList: document.getElementById("wrongList"),
  statsBreakdown: document.getElementById("statsBreakdown"),
  ihkProfile: document.getElementById("ihkProfile"),
  confStats: document.getElementById("confStats"),
  reasonStats: document.getElementById("reasonStats"),
  topTerms: document.getElementById("topTerms"),
  errStats: document.getElementById("errStats"),
  confuseStats: document.getElementById("confuseStats"),

  reviewContent: document.getElementById("reviewContent"),

  speakWrap: document.getElementById("speakWrap"),

  wikiContent: document.getElementById("wiki-content"),
  wikiSearch: document.getElementById("wikiSearch"),
  wikiTagFilter: document.getElementById("wikiTagFilter"),
  toggleFav: document.getElementById("toggleFav"),
  toggleExamples: document.getElementById("toggleExamples"),
  togglePitfalls: document.getElementById("togglePitfalls"),
  toggleCheat: document.getElementById("toggleCheat"),
  toggleFlash: document.getElementById("toggleFlash"),

  flashWrap: document.getElementById("flashWrap"),
  flashQ: document.getElementById("flashQ"),
  flashA: document.getElementById("flashA"),
  flashPos: document.getElementById("flashPos"),

  timer: document.getElementById("timer-display"),
  qTimer: document.getElementById("question-timer-display"),
  grade: document.getElementById("live-grade"),
  passDisplay: document.getElementById("pass-display"),

  bestExamBadge: document.getElementById("bestExamBadge"),
  dueBadge: document.getElementById("dueBadge"),
  favBadge: document.getElementById("favBadge"),
  customBadge: document.getElementById("customBadge"),
  strategyBadge: document.getElementById("strategyBadge"),
  trapBadge: document.getElementById("trapBadge"),
  planBadge: document.getElementById("planBadge"),
  confuseBadge: document.getElementById("confuseBadge"),

  homeStats: document.getElementById("homeStats"),
  settingsPreview: document.getElementById("settingsPreview"),

  overlay: document.getElementById("overlay"),
  modalTitle: document.getElementById("modalTitle"),
  modalBody: document.getElementById("modalBody"),

  caseBox: document.getElementById("caseBox"),
  caseTitle: document.getElementById("caseTitle"),
  caseText: document.getElementById("caseText"),

  jsonArea: document.getElementById("jsonArea"),
  exportInfo: document.getElementById("exportInfo"),
  importInfo: document.getElementById("importInfo"),

  markBtn: document.getElementById("markBtn")
};

function showScreen(key){
  Object.values(screens).forEach(s=>s.classList.add("hidden"));
  screens[key].classList.remove("hidden");
}

/* ===========================
   UTIL
=========================== */
function shuffle(arr){
  const a = [...arr];
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
function now(){ return Date.now(); }
function clamp(n,min,max){ return Math.max(min, Math.min(max,n)); }
function escapeHtml(str){
  return String(str)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}
function norm(str){ return String(str||"").trim().toLowerCase(); }
function formatTime(sec){
  const m = Math.floor(sec/60), s = sec%60;
  return `${m<10?"0"+m:m}:${s<10?"0"+s:s}`;
}
function formatMs(ms){
  const sec = Math.round(ms/1000);
  return formatTime(sec);
}
function uniq(arr){ return [...new Set(arr)]; }

/* ===========================
   WIKI DATA + LINKING
=========================== */
const wikiDB = [
  { id:"w_iaas_paas_saas", section:"Cloud & Netz", tags:["cloud","grundlagen"], cheat:false,
    t:"IaaS / PaaS / SaaS",
    summary:"Service-Modelle in der Cloud. Unterschied: Wer betreibt was (Hardware, OS, Runtime, App)?",
    corePoints:[
      "IaaS: Provider liefert Infrastruktur (VM, Netzwerk, Storage). Du betreibst OS/Middleware/App.",
      "PaaS: Provider liefert Plattform (Runtime, DB, Middleware). Du lieferst Code + Konfig.",
      "SaaS: Fertige Software. Du nutzt/administrierst – Betrieb liegt beim Anbieter."
    ],
    examples:[
      "IaaS: VM mieten, Linux + Nginx + App selbst installieren.",
      "PaaS: Code deployen, Plattform skaliert/patcht Runtime.",
      "SaaS: Microsoft 365 / Google Workspace – fertig als Dienst."
    ],
    pitfalls:[
      "PaaS ≠ SaaS. PaaS = du bringst Code mit, SaaS = fertige App.",
      "IaaS ist nicht automatisch billig: Patchen/Monitoring/Security bleiben bei dir."
    ],
    quickCheck:{ q:"Du willst nur Code deployen, aber keine Server patchen. Was passt?", a:"PaaS" }
  },
  { id:"w_ipv6", section:"Cloud & Netz", tags:["netzwerk","ipv6"], cheat:true,
    t:"IPv6 – Kurzüberblick",
    summary:"IPv6 = 128 Bit, hexadezimal. Riesiger Adressraum + Autokonfiguration.",
    corePoints:[
      "Schreibweise: 8 Gruppen à 16 Bit (Hex), z.B. 2001:db8::1",
      "Kürzen: führende Nullen weg + einmalig :: für Nullgruppen",
      "Bereiche: Link-Local fe80::/10, Global 2000::/3, Unique Local fc00::/7"
    ],
    examples:[
      "2001:0db8:0000:0000:0000:0000:0000:0001 → 2001:db8::1",
      "Link-Local: fe80::.... gilt nur im lokalen Segment"
    ],
    pitfalls:[
      ":: nur einmal erlaubt.",
      "IPv6-Security = Firewall/Policies, nicht NAT als Standard-Krücke."
    ],
    quickCheck:{ q:"Wie viele Bit hat IPv6?", a:"128 Bit" }
  },
  { id:"w_dual_stack", section:"Cloud & Netz", tags:["netzwerk","ipv6","migration"], cheat:false,
    t:"Dual Stack",
    summary:"Parallelbetrieb von IPv4 und IPv6 – typische Migrationsstrategie.",
    corePoints:[
      "Host hat IPv4 + IPv6 parallel.",
      "DNS: A-Record + AAAA-Record.",
      "Monitoring/Firewall muss beide Protokolle sauber abdecken."
    ],
    examples:[
      "Client bevorzugt IPv6, fällt bei Problemen auf IPv4 zurück (Happy Eyeballs)."
    ],
    pitfalls:[
      "IPv6 halb konfiguriert = gefühlt 'Internet langsam'.",
      "Doppelte Regelwerke/Fehlersuche."
    ],
    quickCheck:{ q:"Dual Stack bedeutet…", a:"IPv4 und IPv6 parallel" }
  },
  { id:"w_sip_rtp", section:"Cloud & Netz", tags:["voip","netzwerk"], cheat:true,
    t:"SIP vs RTP (VoIP)",
    summary:"SIP steuert Aufbau/Änderung/Abbau der Verbindung. RTP transportiert die Medien (Sprache).",
    corePoints:[
      "SIP: INVITE/200 OK/ACK, BYE usw. (Signalisierung)",
      "RTP: Audio/Video-Datenstrom",
      "NAT/Firewall: SIP allein reicht nicht – RTP muss auch durchkommen"
    ],
    examples:[
      "A sendet INVITE → B 200 OK → A ACK → RTP startet."
    ],
    pitfalls:[
      "SIP ≠ Sprachdaten. Das ist RTP."
    ],
    quickCheck:{ q:"Was transportiert typischerweise Sprache?", a:"RTP" }
  },
  { id:"w_wpa3", section:"Cloud & Netz", tags:["wlan","security"], cheat:false,
    t:"WPA2 vs WPA3",
    summary:"WPA3 nutzt SAE und ist deutlich robuster gegen Offline-Bruteforce als WPA2-PSK.",
    corePoints:[
      "WPA2-PSK: Handshake → offline Wörterbuchangriffe möglich.",
      "WPA3-Personal: SAE → Offline-Raten stark erschwert.",
      "Transition-Mode kann Sicherheit wieder verwässern (Kompatibilität)."
    ],
    examples:[
      "Schwaches WPA2-Passwort + Mitschnitt = offline raten.",
      "WPA3 erschwert genau das massiv."
    ],
    pitfalls:[
      "Standard ersetzt keine starken Passphrasen/Updates/Netztrennung."
    ],
    quickCheck:{ q:"Was ist aktueller Standard (sicherer)?", a:"WPA3" }
  },

  { id:"w_tco", section:"Wirtschaft", tags:["wirtschaft","kalkulation"], cheat:true,
    t:"TCO – Total Cost of Ownership",
    summary:"Gesamtkosten über die Lebensdauer, nicht nur Kaufpreis.",
    corePoints:[
      "Einmalig: Anschaffung, Migration, Implementierung, Schulung.",
      "Laufend: Wartung, Lizenzen, Support, Energie, Personalzeit.",
      "Optional: Risiko-/Ausfallkosten (SLA, Downtime)."
    ],
    examples:[
      "Server on-prem wirkt billig, aber Admin-Zeit + Strom + Support → hohe TCO.",
      "Cloud reduziert CapEx, kann aber Opex erhöhen (Traffic/Storage)."
    ],
    pitfalls:[
      "Personalzeit wird oft vergessen – klassische IHK-Falle."
    ],
    quickCheck:{ q:"Nenne 2 laufende Kosten in TCO.", a:"z.B. Wartung, Lizenzen, Strom, Support" }
  },
  { id:"w_nutzwert", section:"Wirtschaft", tags:["wirtschaft","entscheidung"], cheat:false,
    t:"Nutzwertanalyse",
    summary:"Gewichtete Kriterien + Punkte → objektiviertere Entscheidung.",
    corePoints:[
      "Kriterien definieren + gewichten (Summe 100%).",
      "Anbieter pro Kriterium bewerten (Punkte).",
      "Gewichtung × Punkte = Teilnutzen, dann summieren."
    ],
    examples:[
      "Preis 30%, Support 30%, Sicherheit 40% → Gesamtwerte vergleichen."
    ],
    pitfalls:[
      "Gewichtungen ohne Stakeholder = später Ärger.",
      "Punkte ohne Begründung = 'Deko'."
    ],
    quickCheck:{ q:"Warum Gewichtung?", a:"Nicht alles ist gleich wichtig." }
  },
  { id:"w_outsourcing", section:"Wirtschaft", tags:["wirtschaft","outsourcing","dsgvo"], cheat:false,
    t:"Outsourcing",
    summary:"Auslagerung von Leistungen an Dritte – Ziel: Fokus, Kosten, Skalierung, Know-how.",
    corePoints:[
      "Wichtig: SLA, Verantwortlichkeiten (RACI), Exit-Strategie, Datenschutz (AVV).",
      "Formen: Onshore/Nearshore/Offshore, komplett/teilweise."
    ],
    examples:[
      "Managed Firewall: Provider patcht/betreibt, Firma steuert Policies.",
      "Helpdesk extern (1st), intern (2nd/3rd)."
    ],
    pitfalls:[
      "Vendor Lock-in.",
      "DSGVO/AVV vergessen."
    ],
    quickCheck:{ q:"Nenne 1 Risiko.", a:"z.B. Lock-in, Abhängigkeit, Datenschutzrisiko" }
  },

  { id:"w_distinct", section:"Software", tags:["sql","datenbank"], cheat:true,
    t:"SQL DISTINCT",
    summary:"Entfernt Duplikate aus dem Resultset.",
    corePoints:[
      "SELECT DISTINCT spalte(n) FROM ...",
      "DISTINCT wirkt auf komplette Zeile (Kombination der Spalten)."
    ],
    examples:[
      "SELECT DISTINCT city FROM customers;"
    ],
    pitfalls:[
      "DISTINCT kann teuer werden (Sort/Hash) bei großen Datenmengen."
    ],
    quickCheck:{ q:"Welches Keyword entfernt Duplikate?", a:"DISTINCT" }
  },
  { id:"w_solid", section:"Software", tags:["oop","solid","clean-code"], cheat:true,
    t:"SOLID – Überblick",
    summary:"Fünf Prinzipien für wartbaren OOP-Code.",
    corePoints:[
      "S: Single Responsibility",
      "O: Open/Closed",
      "L: Liskov Substitution",
      "I: Interface Segregation",
      "D: Dependency Inversion"
    ],
    examples:[
      "SRP: Report-Daten ≠ Report-Export (trennen).",
      "OCP: neue PaymentMethod via Interface hinzufügen."
    ],
    pitfalls:[
      "Overengineering: SOLID heißt nicht 50 Klassen pro Feature."
    ],
    quickCheck:{ q:"Wofür steht das S?", a:"Single Responsibility" }
  },
  { id:"w_unit_test", section:"Software", tags:["testing","qa"], cheat:false,
    t:"Unit Tests",
    summary:"Testen kleinste Einheiten isoliert (ohne echte DB/Netz).",
    corePoints:[
      "AAA: Arrange → Act → Assert.",
      "Mocks/Stubs ersetzen Abhängigkeiten."
    ],
    examples:[
      "Validator('Abc123!!') -> true, Validator('abc') -> false."
    ],
    pitfalls:[
      "Integrationstests als Unit Tests → langsam/instabil."
    ],
    quickCheck:{ q:"Wozu Unit Tests?", a:"Regressionen früh erkennen" }
  },
  { id:"w_normalisierung", section:"Software", tags:["datenbank","modellierung"], cheat:false,
    t:"Normalisierung (1NF/2NF/3NF)",
    summary:"Redundanz reduzieren und Anomalien vermeiden.",
    corePoints:[
      "1NF: atomare Werte (keine Listen in Feldern).",
      "2NF: keine partiellen Abhängigkeiten (bei zusammengesetztem Schlüssel).",
      "3NF: keine transitiven Abhängigkeiten."
    ],
    examples:[
      "Bestellung + Bestellpositionen trennen statt 'ArtikelListe' in einer Spalte."
    ],
    pitfalls:[
      "Zu hart normalisiert kann Komplexität/Performance erhöhen → bewusst abwägen."
    ],
    quickCheck:{ q:"Welche Anomalien vermeidest du?", a:"Update/Insert/Delete-Anomalien" }
  },

  { id:"w_dsgvo", section:"WISO & Recht", tags:["dsgvo","recht"], cheat:true,
    t:"DSGVO – Basics",
    summary:"Regelt Verarbeitung personenbezogener Daten in der EU.",
    corePoints:[
      "Rechtsgrundlagen (z.B. Vertrag, Einwilligung, berechtigtes Interesse).",
      "Betroffenenrechte (Auskunft, Löschung, Berichtigung).",
      "AVV bei Auftragsverarbeitung (Dienstleister)."
    ],
    examples:[
      "Cloud-Mail Provider verarbeitet Daten → AVV nötig."
    ],
    pitfalls:[
      "Einwilligung ist nicht immer die beste/sauberste Rechtsgrundlage.",
      "Fehlende Dokumentation (Verzeichnis, TOMs)."
    ],
    quickCheck:{ q:"Was braucht man bei Auftragsverarbeitung?", a:"AVV" }
  },
  { id:"w_werkvertrag", section:"WISO & Recht", tags:["recht","vertrag"], cheat:false,
    t:"Werkvertrag",
    summary:"Geschuldet wird ein konkreter Erfolg/Ergebnis, nicht nur Tätigkeit.",
    corePoints:[
      "Werk = abnahmefähig, definiertes Ergebnis.",
      "Risiko: Mängel/Nacherfüllung spielen eine große Rolle."
    ],
    examples:[
      "Lieferung eines fertigen Webshops (abnahmefähig) statt 'Programmierstunden'."
    ],
    pitfalls:[
      "Unklare Leistungsbeschreibung → Streit bei Abnahme."
    ],
    quickCheck:{ q:"Werkvertrag: bezahlt wird für…", a:"konkretes Ergebnis/Erfolg" }
  },

  { id:"c_osi", section:"Cheat-Sheets", tags:["netzwerk","osi"], cheat:true,
    t:"OSI Layer – Merksatz",
    summary:"7 Schichten + typische Geräte/Protokolle.",
    corePoints:[
      "7 Anwendung (HTTP, DNS), 6 Darstellung, 5 Sitzung",
      "4 Transport (TCP/UDP), 3 Netzwerk (IP, Router)",
      "2 Sicherung (Ethernet, Switch), 1 Bitübertragung (Kabel)"
    ],
    examples:[
      "Router = Layer 3, Switch = Layer 2 (klassisch)."
    ],
    pitfalls:[
      "Moderne Switches können L3 – aber Grundmodell bleibt."
    ],
    quickCheck:{ q:"Router arbeitet auf Layer…", a:"3" }
  },
  { id:"c_subnet", section:"Cheat-Sheets", tags:["netzwerk","subnetting"], cheat:true,
    t:"Subnetting – Quicksteps",
    summary:"Schnellrezept für IPv4-Subnetze.",
    corePoints:[
      "1) Hosts → benötigte Adressen (inkl. Netz/Broadcast).",
      "2) Nächstgrößere 2^n wählen → ergibt Hostbits.",
      "3) Prefix = 32 - Hostbits.",
      "4) Blockgröße = 2^(Hostbits) (im betroffenen Oktett)."
    ],
    examples:[
      "50 Hosts → 64 Adressen → Hostbits=6 → /26."
    ],
    pitfalls:[
      "Broadcast/Netzadresse vergessen."
    ],
    quickCheck:{ q:"50 Hosts → welches Prefix?", a:"/26" }
  }
];

const wikiIndexByTitle = new Map();
wikiDB.forEach(e => wikiIndexByTitle.set(e.t, e));

function buildWikiTagOptions(){
  const tags = new Set();
  wikiDB.forEach(e => (e.tags||[]).forEach(t=>tags.add(t)));
  const sorted = [...tags].sort((a,b)=>a.localeCompare(b));
  el.wikiTagFilter.innerHTML = `<option value="">Alle Tags</option>` + sorted.map(t=>`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
}
function wikiIsFav(id){ return !!state.favorites[id]; }
function toggleFav(id){
  if(state.favorites[id]) delete state.favorites[id];
  else state.favorites[id] = true;
  saveState();
  refreshHomeBadges();
  applyWikiFilters();
}

function openModal(title, html){
  el.modalTitle.innerText = title;
  el.modalBody.innerHTML = html;
  el.overlay.classList.remove("hidden");
}
function closeModal(){
  el.overlay.classList.add("hidden");
  el.modalBody.innerHTML = "";
}

function renderWikiEntry(entry){
  const star = wikiIsFav(entry.id) ? "on" : "";
  const tags = (entry.tags||[]).map(t=>`<span class="wiki-tag">${escapeHtml(t)}</span>`).join(" ");
  const cheat = entry.cheat ? `<span class="wiki-tag" style="background:rgba(34,211,238,.12); border-color:rgba(34,211,238,.35);">Cheat</span>` : "";
  const parts = [];
  parts.push(`<div class="row" style="justify-content:space-between; align-items:center;">
    <div>${tags} ${cheat}</div>
    <div class="star ${star}" onclick="toggleFav('${entry.id}')">⭐</div>
  </div>`);
  parts.push(`<div style="font-weight:900; font-size:1.05rem; margin-top:6px;">${escapeHtml(entry.t)}</div>`);
  if(entry.summary) parts.push(`<p class="muted" style="margin-top:6px;">${escapeHtml(entry.summary)}</p>`);
  if(entry.corePoints?.length){
    parts.push(`<div class="wiki-block"><div class="wiki-block-title">Kernaussagen</div><ul class="wiki-list">${entry.corePoints.map(x=>`<li>${escapeHtml(x)}</li>`).join("")}</ul></div>`);
  }
  if(entry.examples?.length){
    parts.push(`<div class="wiki-block"><div class="wiki-block-title">Beispiele</div><ul class="wiki-list">${entry.examples.map(x=>`<li>${escapeHtml(x)}</li>`).join("")}</ul></div>`);
  }
  if(entry.pitfalls?.length){
    parts.push(`<div class="wiki-block"><div class="wiki-block-title">Typische Fehler</div><ul class="wiki-list">${entry.pitfalls.map(x=>`<li>${escapeHtml(x)}</li>`).join("")}</ul></div>`);
  }
  if(entry.quickCheck){
    parts.push(`<div class="wiki-block"><div class="wiki-block-title">Mini-Check</div>
      <div class="wiki-kv">
        <div>Frage</div><div>${escapeHtml(entry.quickCheck.q)}</div>
        <div>Antwort</div><div>${escapeHtml(entry.quickCheck.a)}</div>
      </div>
    </div>`);
  }
  return parts.join("");
}

function buildWiki(){
  el.wikiContent.innerHTML = "";
  const bySection = new Map();
  wikiDB.forEach(e=>{
    if(!bySection.has(e.section)) bySection.set(e.section, []);
    bySection.get(e.section).push(e);
  });

  [...bySection.keys()].sort((a,b)=>a.localeCompare(b)).forEach(section=>{
    const h = document.createElement("h3");
    h.innerText = section;
    h.style.color = "var(--primary)";
    el.wikiContent.appendChild(h);

    bySection.get(section).forEach(entry=>{
      const d = document.createElement("div");
      d.className = "wiki-entry";
      d.dataset.wikiId = entry.id;
      d.dataset.tags = (entry.tags||[]).join(" ");
      d.dataset.section = entry.section;
      d.dataset.cheat = entry.cheat ? "1" : "0";
      d.innerHTML = renderWikiEntry(entry);
      el.wikiContent.appendChild(d);
    });
  });

  attachGlossClicks();
  applyWikiFilters();
}

const wikiFilterFlags = { fav:false, examples:false, pitfalls:false, cheat:false };
function toggleWikiFlag(flag){
  wikiFilterFlags[flag] = !wikiFilterFlags[flag];
  const elMap = { fav: el.toggleFav, examples: el.toggleExamples, pitfalls: el.togglePitfalls, cheat: el.toggleCheat };
  elMap[flag].classList.toggle("on", wikiFilterFlags[flag]);
  applyWikiFilters();
}

let flashMode = false;
let flashList = [];
let flashIdx = 0;
function toggleFlashMode(){
  flashMode = !flashMode;
  el.toggleFlash.classList.toggle("on", flashMode);
  el.flashWrap.classList.toggle("hidden", !flashMode);
  el.wikiContent.classList.toggle("hidden", flashMode);
  if(flashMode){
    flashList = getFilteredWikiEntries();
    flashIdx = 0;
    renderFlash();
  }
}
function getFilteredWikiEntries(){
  const q = norm(el.wikiSearch.value);
  const tag = el.wikiTagFilter.value;
  return wikiDB.filter(entry=>{
    if(tag && !(entry.tags||[]).includes(tag)) return false;
    if(wikiFilterFlags.cheat && !entry.cheat) return false;
    if(wikiFilterFlags.fav && !wikiIsFav(entry.id)) return false;
    if(wikiFilterFlags.examples && !(entry.examples?.length)) return false;
    if(wikiFilterFlags.pitfalls && !(entry.pitfalls?.length)) return false;

    if(!q) return true;
    const blob = `${entry.section} ${entry.t} ${(entry.tags||[]).join(" ")} ${entry.summary||""} ${(entry.corePoints||[]).join(" ")} ${(entry.examples||[]).join(" ")} ${(entry.pitfalls||[]).join(" ")}`.toLowerCase();
    return blob.includes(q);
  });
}
function renderFlash(){
  if(!flashList.length){
    el.flashQ.innerText = "Keine Einträge im Filter.";
    el.flashA.classList.add("hidden");
    el.flashPos.innerText = "";
    return;
  }
  flashIdx = clamp(flashIdx, 0, flashList.length-1);
  const e = flashList[flashIdx];
  el.flashQ.innerText = `${e.t}`;
  el.flashA.innerText = e.summary || (e.corePoints?.[0] || "");
  el.flashA.classList.add("hidden");
  el.flashPos.innerText = `${flashIdx+1} / ${flashList.length}`;
}
function flipFlash(){ el.flashA.classList.toggle("hidden"); }
function prevFlash(){ flashIdx--; renderFlash(); }
function nextFlash(){ flashIdx++; renderFlash(); }
function favCurrentFlash(){
  if(!flashList.length) return;
  toggleFav(flashList[flashIdx].id);
  renderFlash();
}
function applyWikiFilters(){
  if(flashMode){
    flashList = getFilteredWikiEntries();
    flashIdx = 0;
    renderFlash();
    return;
  }

  const q = norm(el.wikiSearch.value);
  const tag = el.wikiTagFilter.value;

  document.querySelectorAll(".wiki-entry").forEach(node=>{
    const id = node.dataset.wikiId;
    const entry = wikiDB.find(x=>x.id===id);
    let show = true;

    if(tag && !(entry.tags||[]).includes(tag)) show = false;
    if(wikiFilterFlags.cheat && !entry.cheat) show = false;
    if(wikiFilterFlags.fav && !wikiIsFav(entry.id)) show = false;
    if(wikiFilterFlags.examples && !(entry.examples?.length)) show = false;
    if(wikiFilterFlags.pitfalls && !(entry.pitfalls?.length)) show = false;

    if(show && q){
      const blob = `${entry.section} ${entry.t} ${(entry.tags||[]).join(" ")} ${entry.summary||""} ${(entry.corePoints||[]).join(" ")} ${(entry.examples||[]).join(" ")} ${(entry.pitfalls||[]).join(" ")}`.toLowerCase();
      show = blob.includes(q);
    }

    node.style.display = show ? "block" : "none";
  });

  refreshHomeBadges();
}

function exportFavorites(){
  const favIds = Object.keys(state.favorites||{});
  openModal("Favoriten Export", `<div class="muted">Kopiere das JSON:</div>
    <pre style="white-space:pre-wrap; word-break:break-word; margin-top:10px;">${escapeHtml(JSON.stringify(favIds, null, 2))}</pre>`);
}

/* Linkify */
function linkify(text){
  const raw = String(text || "");
  let safe = escapeHtml(raw);
  const titles = [...wikiIndexByTitle.keys()].sort((a,b)=>b.length-a.length);
  for(const t of titles){
    const escapedTitle = escapeHtml(t);
    const re = new RegExp(escapedTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    safe = safe.replace(re, `<span class="gloss-link" data-term="${escapeHtml(t)}">${escapedTitle}</span>`);
  }
  return safe;
}
function attachGlossClicks(){
  document.querySelectorAll(".gloss-link").forEach(n=>{
    n.onclick = ()=>{
      const term = n.dataset.term;
      const entry = wikiIndexByTitle.get(term);
      if(entry){
        openModal(`Wiki: ${entry.t}`, renderWikiEntry(entry));
      }
    };
  });
}

/* ===========================
   QUESTION BANK (SEED + TYPES)
=========================== */
const seed = [
  { id:"n_cloud_model", cat:"Netz", type:"single",
    profile:"AP1",
    trap:true,
    q:"Welches Cloud-Modell bietet primär nur die Laufzeitumgebung/Plattform für eigene Software?",
    options:[
      {t:"IaaS", correct:false, why:"IaaS liefert Infrastruktur (VM/Netz/Storage). OS + Runtime betreibst du selbst."},
      {t:"PaaS", correct:true,  why:"PaaS liefert Runtime/Plattform (z.B. App-Host, DB-Services). Du lieferst Code + Config."},
      {t:"SaaS", correct:false, why:"SaaS ist fertige Software (du nutzt die App, betreibst sie nicht)."},
      {t:"On-Premise", correct:false, why:"On-Premise ist keine Cloud-Service-Kategorie, sondern Betrieb im eigenen Rechenzentrum."}
    ],
    explanation:"PaaS (Platform as a Service) stellt eine Plattform bereit (Runtime/Services), damit du dich auf Code konzentrierst.",
    tags:["cloud","grundlagen"]
  },
  { id:"n_ipv6_adv", cat:"Netz", type:"single",
    profile:"AP1",
    q:"Was ist der Hauptvorteil von IPv6 gegenüber IPv4?",
    options:[
      {t:"Schnellere Übertragung", correct:false, why:"IPv6 macht nicht automatisch schneller. Performance hängt von Netz/Stack ab."},
      {t:"Größerer Adressraum", correct:true,  why:"IPv6 hat 128 Bit → sehr großer Adressraum."},
      {t:"Integrierte Verschlüsselung", correct:false, why:"IPsec ist möglich, aber nicht automatisch überall aktiv."},
      {t:"Einfachere Subnetze", correct:false, why:"Kann einfacher sein (z.B. /64), aber ist nicht der Hauptgrund."}
    ],
    explanation:"IPv6 löst den IPv4-Adressmangel durch 128-Bit-Adressen.",
    tags:["ipv6","netzwerk"]
  },
  { id:"n_voip_sip", cat:"Netz", type:"single",
    profile:"AP1",
    trap:true,
    q:"Welches VoIP-Protokoll ist typischerweise für den Verbindungsaufbau (Signalisierung) zuständig?",
    options:[
      {t:"RTP", correct:false, why:"RTP transportiert Medien (Sprache/Video), nicht die Signalisierung."},
      {t:"SIP", correct:true,  why:"SIP ist Signalisierung (INVITE/ACK/BYE)."},
      {t:"TCP", correct:false, why:"TCP ist Transport, aber kein VoIP-Signalisierungsprotokoll."},
      {t:"HTTP", correct:false, why:"HTTP ist Web, nicht Standard für VoIP-Signalisierung."}
    ],
    explanation:"SIP = Signalisierung. RTP = Sprachdaten.",
    tags:["voip","netzwerk"]
  },
  { id:"d_sql_distinct", cat:"Dev", type:"single",
    profile:"AP1",
    q:"Welches SQL-Keyword entfernt Duplikate aus der Ergebnismenge?",
    options:[
      {t:"UNIQUE", correct:false, why:"UNIQUE ist Constraint/Index-Konzept, nicht Resultset-Operator."},
      {t:"DISTINCT", correct:true,  why:"DISTINCT filtert doppelte Zeilen im Resultset."},
      {t:"ORDER BY", correct:false, why:"Sortiert nur, entfernt keine Duplikate."},
      {t:"GROUP BY", correct:false, why:"Gruppiert – kann Duplikate indirekt bündeln, ist aber nicht 'Duplikate entfernen' per se."}
    ],
    explanation:"SELECT DISTINCT … gibt nur eindeutige Zeilen zurück.",
    tags:["sql","datenbank"]
  },
  { id:"p_tco", cat:"Projekt", type:"single",
    profile:"AP2",
    q:"Was bedeutet 'TCO'?",
    options:[
      {t:"Total Cost of Ownership", correct:true, why:"TCO betrachtet alle Kosten über den Lebenszyklus."},
      {t:"Technical Core Office", correct:false, why:"Kein Standardbegriff im Projektcontrolling."},
      {t:"Time Calculation Option", correct:false, why:"Kein gängiger Begriff."},
      {t:"Total Coding Operation", correct:false, why:"Kein gängiger Begriff."}
    ],
    explanation:"TCO = alle Kosten über die Lebensdauer (inkl. Betrieb, Wartung, Personalzeit).",
    tags:["wirtschaft","kalkulation"]
  },
  { id:"w_dsgvo_law", cat:"WISO", type:"single",
    profile:"AP2",
    q:"Welches Regelwerk ist zentral für den Umgang mit personenbezogenen Daten (EU)?",
    options:[
      {t:"UWG", correct:false, why:"UWG = Wettbewerbsrecht (Werbung/Abmahnung)."},
      {t:"BGB", correct:false, why:"BGB regelt Zivilrecht allgemein, nicht speziell Datenschutz."},
      {t:"DSGVO", correct:true,  why:"DSGVO = Datenschutz-Grundverordnung."},
      {t:"StGB", correct:false, why:"StGB = Strafrecht. Datenschutzverstöße können strafbar sein, aber DSGVO ist das Kernwerk."}
    ],
    explanation:"DSGVO ist die zentrale EU-Regelung für personenbezogene Daten.",
    tags:["dsgvo","recht"]
  },
  { id:"n_wlan_security_multi", cat:"Netz", type:"multi",
    profile:"AP1",
    trap:true,
    q:"Welche Aussagen zu WLAN-Sicherheit sind richtig? (Mehrfachauswahl)",
    options:[
      {t:"WEP gilt als unsicher und sollte nicht genutzt werden.", correct:true,  why:"WEP ist gebrochen (kurzer IV, schwache Kryptografie)."},
      {t:"WPA3-Personal nutzt SAE und erschwert Offline-Bruteforce.", correct:true,  why:"SAE verbessert den Handshake gegen Wörterbuchangriffe."},
      {t:"WPA2-PSK verhindert grundsätzlich Offline-Angriffe auf Passphrasen.", correct:false, why:"Handshake-Mitschnitt + Offline-Raten ist möglich."},
      {t:"Ein starkes Passwort ersetzt Updates des Access Points vollständig.", correct:false, why:"Firmware-Lücken bleiben trotzdem Lücken."}
    ],
    explanation:"WPA3 ist in der Regel sicherer als WPA2-PSK. WEP ist obsolet.",
    tags:["wlan","security"]
  },
  { id:"n_osi_order", cat:"Netz", type:"order",
    profile:"AP1",
    q:"Bringe die OSI-Schichten in die richtige Reihenfolge (oben → unten).",
    items:["Transport","Bitübertragung","Anwendung","Netzwerk","Sicherung","Sitzung","Darstellung"],
    correct:["Anwendung","Darstellung","Sitzung","Transport","Netzwerk","Sicherung","Bitübertragung"],
    explanation:"OSI: 7 Anwendung, 6 Darstellung, 5 Sitzung, 4 Transport, 3 Netzwerk, 2 Sicherung, 1 Bitübertragung.",
    tags:["osi","netzwerk"]
  },
  { id:"d_match_solid", cat:"Dev", type:"match",
    profile:"AP1",
    q:"Ordne den SOLID-Buchstaben zur Bedeutung zu.",
    pairs:[
      {left:"S", right:"Single Responsibility"},
      {left:"O", right:"Open/Closed"},
      {left:"L", right:"Liskov Substitution"},
      {left:"I", right:"Interface Segregation"},
      {left:"D", right:"Dependency Inversion"}
    ],
    explanation:"SOLID = fünf OOP-Prinzipien für wartbaren Code.",
    tags:["solid","oop"]
  },
  { id:"p_blank_min_goal", cat:"Projekt", type:"blank",
    profile:"AP2",
    q:"In vielen IHK-Kontexten gilt: Bestehensziel häufig ab ____ % (Faustregel im Training).",
    answers:["67","67%"],
    explanation:"Im Training wird oft 67% als Zielmarke genutzt (keine offizielle Gesetzeszahl, aber gute Orientierung).",
    tags:["pruefung","ziel"]
  },
  { id:"case_cloud_dsgvo_1", cat:"Projekt", type:"case",
    profile:"AP2",
    caseTitle:"Mini-Case: Cloud-Mail für 30 MA",
    caseText:"Eine Firma (30 Mitarbeitende) möchte von einem On-Prem Mailserver zu einem Cloud-Mail-Dienst wechseln. Es gibt personenbezogene Daten (Kundendaten, HR). Es soll schnell gehen, aber Compliance muss passen.",
    questions:[
      { id:"c1_avv", cat:"WISO", type:"single",
        profile:"AP2",
        trap:true,
        q:"Welches Dokument ist bei Auftragsverarbeitung durch einen Cloud-Anbieter typischerweise erforderlich?",
        options:[
          {t:"AVV (Auftragsverarbeitungsvertrag)", correct:true, why:"AVV regelt Pflichten/Weisungen/TOMs bei Auftragsverarbeitung."},
          {t:"Werkvertrag", correct:false, why:"Kann vorkommen, aber Datenschutz wird nicht dadurch abgedeckt."},
          {t:"Geheimhaltungsvereinbarung allein", correct:false, why:"NDA reicht nicht für DSGVO-Anforderungen."},
          {t:"Gar nichts – Cloud ist immer DSGVO-konform", correct:false, why:"Falsch. Verantwortung bleibt beim Verantwortlichen."}
        ],
        explanation:"Bei Auftragsverarbeitung ist ein AVV erforderlich.",
        tags:["dsgvo","cloud"]
      },
      { id:"c1_tco_vs_price", cat:"Projekt", type:"single",
        profile:"AP2",
        q:"Welche Betrachtung ist sinnvoller als nur der Lizenzpreis, um On-Prem vs Cloud zu vergleichen?",
        options:[
          {t:"TCO", correct:true, why:"TCO berücksichtigt Betrieb, Wartung, Personalzeit, Energie, Support."},
          {t:"Nur Anschaffungskosten", correct:false, why:"Blendet Betriebskosten aus."},
          {t:"Nur Supportkosten", correct:false, why:"Unvollständig."},
          {t:"Nur Stromkosten", correct:false, why:"Unvollständig."}
        ],
        explanation:"TCO liefert ein realistisches Kostenbild.",
        tags:["tco","cloud"]
      },
      { id:"c1_outsourcing_risk", cat:"Projekt", type:"multi",
        profile:"AP2",
        q:"Welche Risiken sind bei Outsourcing/Cloud typischerweise relevant? (Mehrfachauswahl)",
        options:[
          {t:"Vendor Lock-in", correct:true,  why:"Wechsel kann teuer/komplex werden."},
          {t:"Datenschutz-/Compliance-Risiken", correct:true,  why:"AVV/TOMs/Standort/Prozesse müssen passen."},
          {t:"Kein Risiko, weil Cloud immer sicherer ist", correct:false, why:"Falsch. Sicherheit hängt an Konfiguration/Prozessen."},
          {t:"Unklare SLAs/Verfügbarkeit", correct:true,  why:"SLA muss zu Business-Anforderungen passen."}
        ],
        explanation:"Outsourcing kann Vorteile bringen, aber Risiken müssen vertraglich/organisatorisch kontrolliert werden.",
        tags:["outsourcing","dsgvo","sla"]
      }
    ]
  }
];

function getAllQuestionsFlat(){
  const custom = Array.isArray(state.customQuestions) ? state.customQuestions : [];
  const combined = [...seed, ...custom];

  const flat = [];
  for(const item of combined){
    if(item.type === "case"){
      const caseId = item.id;
      (item.questions||[]).forEach((q, i)=>{
        flat.push({
          ...q,
          __case: { id: caseId, title: item.caseTitle, text: item.caseText, cat: item.cat },
          id: q.id || (caseId + "_q" + (i+1))
        });
      });
    }else{
      flat.push(item);
    }
  }

  return flat.map(q=>{
    if(!q.tags) q.tags = [];
    if(!q.cat) q.cat = "Projekt";
    if(!q.profile) q.profile = (q.cat==="Netz" || q.cat==="Dev") ? "AP1" : "AP2";
    return q;
  });
}

/* ===========================
   SESSION ENGINE
=========================== */
let session = {
  mode: "training",      // training|exam|strategy|spaced|repeatWrong|trap|confusion
  cat: null,
  list: [],
  idx: 0,
  score: 0,
  wrong: [],
  answers: [],
  answerIndex: {},
  startedAt: 0,
  timerSec: 0,
  timerHandle: null,
  qTimerSec: 0,
  qTimerHandle: null,
  qStartedAt: 0,
  aborted: false,

  pass: 1,
  passTotal: 1,
  marked: new Set(),     // qids (exam + strategy)
  pending: new Set(),
  passList2: [],

  awaitingConfidence: false,
  pendingFinalize: null,
  lastErrorClass: null,
  lastMistakeReason: null,

  readLocked: false
};

let previousScreenForWiki = "home";

function askConfidenceThen(finalizeFn){
  if(!wantsConfidence()){
    finalizeFn(null);
    return;
  }

  session.awaitingConfidence = true;
  session.pendingFinalize = finalizeFn;

  el.confBox.classList.remove("hidden");
  el.nextBtn.disabled = true;
  el.nextBtn.style.opacity = .6;

  // 🔥 AUTO-FIX: In exam/strategy nicht hängen bleiben → Default nach kurzer Zeit
  const isExamLike = (session.mode === "exam" || session.mode === "strategy");
  if(isExamLike){
    if(confAutoTimer) clearTimeout(confAutoTimer);
    confAutoTimer = setTimeout(()=>{
      // Wenn der User nichts gewählt hat, nehmen wir "3" (= ok)
      if(session.awaitingConfidence){
        setConfidence(3);
      }
    }, 900); // 0.9s ist schnell genug, wirkt „automatisch“, aber lässt noch Klick zu
  }
}


/* ===========================
   START MODES
=========================== */
function resetSession(){
  session = {
    mode: "training",
    cat: null,
    list: [],
    idx: 0,
    score: 0,
    wrong: [],
    answers: [],
    answerIndex: {},
    startedAt: 0,
    timerSec: 0,
    timerHandle: null,
    qTimerSec: 0,
    qTimerHandle: null,
    qStartedAt: 0,
    aborted: false,

    pass: 1,
    passTotal: 1,
    marked: new Set(),
    pending: new Set(),
    passList2: [],

    awaitingConfidence: false,
    pendingFinalize: null,
    lastErrorClass: null,
    lastMistakeReason: null,

    readLocked: false
  };
}

function startTraining(cat){
  resetSession();
  session.mode = "training";
  session.cat = cat;

  const all = getAllQuestionsFlat();
  const list = all.filter(q=>q.cat === cat);
  session.list = state.settings.randomize ? shuffle(list) : [...list];
  startRun();
}

function getExamPool(){
  const all = getAllQuestionsFlat();
  // Exam: NUR single-choice + MUSS exam:true sein (damit du bewusst nur legale/echte Pools nutzt)
  const pool = all.filter(q => q.type === "single" && q.exam === true);
  return pool;
}


function startExam(){
  resetSession();
  session.mode = "exam";
  session.cat = "EXAM";

  const pool = getExamPool();
  if(!pool.length){
    openModal("Exam-Pool fehlt", `
      <div class="muted">
        Für den Exam-Modus werden <b>nur Single-Choice Fragen</b> genutzt, die als <b>exam:true</b> markiert sind.<br><br>
        Importiere einen lizenzierten Fragenpool (z.B. aus deinen Unterlagen) im Fragen-Editor
        und setze bei diesen Fragen <b>"exam": true</b>.
      </div>
    `);
    showHome();
    return;
  }

  const list = state.settings.randomize ? shuffle(pool) : [...pool];
  session.list = list.slice(0, state.settings.examQuestions || 40);
  startRun();
}


function startStrategyExam(){
  resetSession();
  session.mode = "strategy";
  session.cat = "EXAM";

  const pool = getExamPool();
  if(!pool.length){
    openModal("Exam-Pool fehlt", `
      <div class="muted">
        Strategy-Exam nutzt denselben Exam-Pool: <b>Single-Choice + exam:true</b>.<br><br>
        Importiere lizenzierten Content und markiere ihn.
      </div>
    `);
    showHome();
    return;
  }

  const list = state.settings.randomize ? shuffle(pool) : [...pool];
  session.list = list.slice(0, state.settings.examQuestions || 40);

  session.pass = 1;
  session.passTotal = 2;
  session.pending = new Set(session.list.map(q=>q.id));
  updatePassDisplay();
  startRun();
}


function startSpacedReview(){
  resetSession();
  session.mode = "spaced";
  session.cat = "DUE";

  const all = getAllQuestionsFlat();
  const dueIds = Object.entries(state.spaced || {}).filter(([qid, obj]) => (obj?.due || 0) <= now()).map(([qid])=>qid);
  const due = all.filter(q => dueIds.includes(q.id));

  if(!due.length){
    openModal("Spaced Review (SRS)", `<div class="muted">Keine fälligen Fragen. Gut so. 👍</div>`);
    refreshHomeBadges();
    return;
  }

  session.list = state.settings.randomize ? shuffle(due) : [...due];
  startRun();
}

function startTrapTraining(){
  resetSession();
  session.mode = "trap";
  session.cat = "TRAP";

  const all = getAllQuestionsFlat();
  const traps = all.filter(q=>{
    if(state.settings.trapOnlyWithFlag) return q.trap === true;
    const hasWhy = !!(q.options && q.options.length && q.options.every(o=>o.why && o.why.length >= 12));
    const tagTrap = (q.tags||[]).includes("falle") || (q.tags||[]).includes("pitfall") || q.trap === true;
    return tagTrap || hasWhy;
  });

  if(!traps.length){
    openModal("Fallen-Training", `<div class="muted">Keine Fallenfragen gefunden. Tipp: setze <b>trap:true</b> oder Tag <b>falle</b> in deinen Custom-Fragen.</div>`);
    return;
  }

  session.list = state.settings.randomize ? shuffle(traps) : [...traps];
  startRun();
}

function startConfusionTrainer(){
  resetSession();
  session.mode = "confusion";
  session.cat = "CONFUSE";

  const all = getAllQuestionsFlat();
  const hot = getTopConfusions(24).map(x=>x.qid);
  const list = all.filter(q=>hot.includes(q.id));

  if(!list.length){
    openModal("Verwechslungs-Trainer", `<div class="muted">Noch keine Daten. Mach ein paar Exams/Trainings und mach bei falschen Antworten wirklich Fehlerdiagnose im Review.</div>`);
    return;
  }

  session.list = state.settings.randomize ? shuffle(list) : [...list];
  startRun();
}

/* ===========================
   RUN CONTROL + TIMERS
=========================== */
function startRun(){
  session.idx = 0;
  session.score = 0;
  session.wrong = [];
  session.answers = [];
  session.answerIndex = {};
  session.startedAt = now();
  session.timerSec = 0;
  session.aborted = false;

  const stress = (session.mode==="exam" || session.mode==="strategy") && state.settings.stressExam;
  document.body.classList.toggle("stress", !!stress);

  screens.top.classList.remove("hidden");
  showScreen("quiz");
  startMainTimer();
  renderQuestion();

  refreshMarkButton();

  if(stress && (session.mode==="exam" || session.mode==="strategy")){
    scheduleStressAnnouncements();
  }
}

function startMainTimer(){
  clearInterval(session.timerHandle);
  session.timerHandle = setInterval(()=>{
    session.timerSec++;
    el.timer.innerText = "Zeit: " + formatTime(session.timerSec);

    if(session.mode === "exam" || session.mode === "strategy"){
      const limitMin = Number(state.settings.examTimeLimitMin || 0);
      if(limitMin > 0){
        const limitSec = limitMin * 60;
        if(session.timerSec >= limitSec){
          finishRun("Zeitlimit erreicht");
        }
      }
    }
  }, 1000);
}

function startQuestionTimer(sec){
  clearInterval(session.qTimerHandle);
  session.qTimerSec = sec;
  if(!sec || sec <= 0){
    el.qTimer.innerText = "Frage: --";
    return;
  }
  el.qTimer.innerText = "Frage: " + formatTime(session.qTimerSec);
  session.qTimerHandle = setInterval(()=>{
    session.qTimerSec--;
    el.qTimer.innerText = "Frage: " + formatTime(Math.max(0, session.qTimerSec));
    if(session.qTimerSec <= 0){
      clearInterval(session.qTimerHandle);
      skipQuestion(true);
    }
  }, 1000);
}

function stopQuestionTimer(){
  clearInterval(session.qTimerHandle);
  session.qTimerHandle = null;
  el.qTimer.innerText = "Frage: --";
}

function currentQuestion(){
  return session.list[session.idx];
}

function updateProgressBar(){
  const pct = (session.idx / Math.max(1, session.list.length)) * 100;
  el.bar.style.width = pct + "%";
}

function calculateGrade(p){
  if (p >= 92) return "1";
  if (p >= 81) return "2";
  if (p >= 67) return "3";
  if (p >= 50) return "4";
  if (p >= 30) return "5";
  return "6";
}

function updateGradeDisplay(){
  const total = session.list.length || 1;
  const answeredCount = (session.mode==="strategy")
    ? (total - session.pending.size)
    : session.answers.length;

  const denom = (session.mode==="strategy") ? total : Math.max(1, answeredCount);
  const p = Math.round((session.score / denom) * 100);
  el.grade.innerText = `Note: ${calculateGrade(p)} (${p}%)`;
}

function updatePassDisplay(){
  if(session.mode !== "strategy"){
    el.passDisplay.style.display = "none";
    return;
  }
  el.passDisplay.style.display = "inline-flex";
  el.passDisplay.innerText = `Pass: ${session.pass}/${session.passTotal}`;
}

function canMarkNow(){
  if(session.mode==="strategy") return session.pass===1;
  if(session.mode==="exam") return !!state.settings.allowMarkInExam;
  return false;
}

function refreshMarkButton(){
  const enabled = canMarkNow();
  el.markBtn.classList.toggle("disabled", !enabled);

  const q = currentQuestion();
  const isMarked = q ? session.marked.has(q.id) : false;

  if(!enabled){
    el.markBtn.innerText = "🏷️ Markieren";
    el.markBtn.title = "Markieren / Unsicher";
    return;
  }

  el.markBtn.innerText = isMarked ? "🏷️ Markiert" : "🏷️ Markieren";
  el.markBtn.title = (session.mode==="strategy")
    ? "Pass 1: Markieren (geht in Runde 2)"
    : "Exam: Markieren (im Review/Wiederholen sichtbar)";
}

/* ===========================
   STRESS ANNOUNCEMENTS
=========================== */
let stressTimers = [];
function clearStressAnnouncements(){
  stressTimers.forEach(t=>clearTimeout(t));
  stressTimers = [];
}
function scheduleStressAnnouncements(){
  clearStressAnnouncements();
  const limitMin = Number(state.settings.examTimeLimitMin || 0);
  if(!limitMin || limitMin <= 0) return;

  const limitSec = limitMin * 60;
  const checkpoints = [10*60, 5*60, 2*60, 60].filter(x=>x < limitSec);
  checkpoints.forEach(rem=>{
    const at = (limitSec - rem) * 1000;
    stressTimers.push(setTimeout(()=>{
      openModal("Zeitansage", `<div class="muted">Noch <b>${Math.round(rem/60)} Minute(n)</b>.</div>
        <div class="row" style="margin-top:12px;"><button class="mini-btn primary" onclick="closeModal()">OK</button></div>`);
    }, at));
  });

  for(let i=0;i<3;i++){
    const at = Math.floor((Math.random()*0.7 + 0.15) * limitSec) * 1000;
    stressTimers.push(setTimeout(()=>{
      openModal("Unterbrechung", `<div class="muted">Kurze Unterbrechung. Fokus halten.</div>
        <div class="row" style="margin-top:12px;"><button class="mini-btn primary" onclick="closeModal()">Weiter</button></div>`);
    }, at));
  }
}

/* ===========================
   WHAT-IF (Case)
=========================== */
function openWhatIf(){
  const q = currentQuestion();
  if(!q || !q.__case){
    openModal("Was wäre wenn…?", `<div class="muted">Nur verfügbar bei Case-Fragen.</div>`);
    return;
  }
  const base = q.__case.text;
  const variations = [
    { title:"Was wäre, wenn es 300 MA wären?", text:"Mehr Nutzer, mehr Rollen, mehr Prozesse: Identity-Management, Rollenkonzepte, Schulungen, Support-SLAs." },
    { title:"Was wäre, wenn KRITIS?", text:"Höhere Anforderungen: Dokumentation, Notfallmanagement, strengere SLAs, evtl. zusätzliche Compliance-Auflagen." },
    { title:"Was wäre, wenn besonders schützenswerte Daten (Gesundheit)?", text:"Höhere Schutzbedarfsanalyse: strengere TOMs, Zugriffskontrolle, Protokollierung, evtl. DPIA." },
    { title:"Was wäre, wenn Hybrid (On-Prem + Cloud)?", text:"Mehr Komplexität: Sync, Identity-Federation, Doppelbetrieb, Monitoring beider Welten." }
  ];
  openModal("Was wäre wenn…? (Variationen)", `
    <div class="muted"><b>Basis:</b> ${escapeHtml(base)}</div>
    <div style="margin-top:12px;">
      ${variations.map(v=>`
        <div class="why-item">
          <b>${escapeHtml(v.title)}</b>
          <div class="muted">${escapeHtml(v.text)}</div>
        </div>
      `).join("")}
    </div>
  `);
}

/* ===========================
   READ LOCK
=========================== */
function applyReadLockIfNeeded(){
  session.readLocked = false;
  el.readLock.classList.add("hidden");

  const isExamLike = (session.mode==="exam" || session.mode==="strategy");
  const ms = isExamLike ? Number(state.settings.readLockMsExam||0) : Number(state.settings.readLockMsTraining||0);
  if(!ms || ms <= 0) return;

  session.readLocked = true;
  el.readLock.classList.remove("hidden");

  setTimeout(()=>{
    session.readLocked = false;
    el.readLock.classList.add("hidden");
  }, ms);
}

/* ===========================
   RENDER QUESTION TYPES
=========================== */
function renderQuestion(){
  updateProgressBar();
  el.feedback.classList.add("hidden");
  el.fbWhy.innerHTML = "";
  el.options.innerHTML = "";
  el.submitRow.classList.add("hidden");
  el.confBox.classList.add("hidden");
  el.justBox.classList.add("hidden");
  el.errBox.classList.add("hidden");
  el.reasonBox.classList.add("hidden");
  el.errHint.innerText = "—";
  el.reasonHint.innerText = "—";
  if(el.justInput) el.justInput.value = "";
  session.lastErrorClass = null;
  session.lastMistakeReason = null;

  // reset reason buttons highlight
  document.querySelectorAll(".reason-btn").forEach(b=>b.classList.remove("on"));
  document.querySelectorAll(".err-btn").forEach(b=>b.classList.remove("on"));

  const q = currentQuestion();
  if(!q){ finishRun("Fertig"); return; }

  if(q.__case){
    el.caseBox.classList.remove("hidden");
    el.caseTitle.innerText = q.__case.title;
    el.caseText.innerText = q.__case.text;
  }else{
    el.caseBox.classList.add("hidden");
    el.caseTitle.innerText = "";
    el.caseText.innerText = "";
  }

  session.qStartedAt = now();
  const qTimer = (session.mode==="exam" || session.mode==="strategy")
    ? Number(state.settings.perQuestionTimerSec||0)
    : Number(state.settings.trainingPerQuestionTimerSec||0);

  startQuestionTimer(qTimer);

  el.qText.innerHTML = linkify(q.q);

  // read lock
  applyReadLockIfNeeded();

  if(q.type === "single"){
    renderSingle(q);
  } else if(q.type === "multi"){
    renderMulti(q);
  } else if(q.type === "order"){
    renderOrder(q);
  } else if(q.type === "match"){
    renderMatch(q);
  } else if(q.type === "blank"){
    renderBlank(q);
  } else {
    const d = document.createElement("div");
    d.className = "card";
    d.innerHTML = `<b>Unbekannter Fragetyp:</b> <span class="muted">${escapeHtml(q.type)}</span>`;
    el.options.appendChild(d);
    el.submitRow.classList.remove("hidden");
  }

  attachGlossClicks();
  updateGradeDisplay();
  updatePassDisplay();
  refreshMarkButton();
}

function renderSingle(q){
  q.options.forEach((opt, i)=>{
    const d = document.createElement("div");
    d.className = "option-item";
    d.innerText = opt.t;
    d.onclick = () => chooseSingle(i, d);
    el.options.appendChild(d);
  });
}
function renderMulti(q){
  q.options.forEach((opt, i)=>{
    const d = document.createElement("div");
    d.className = "option-item";
    d.dataset.idx = i;
    d.dataset.sel = "0";
    d.innerHTML = `<b>${escapeHtml(opt.t)}</b><div class="muted" style="margin-top:6px;">Klick zum Auswählen</div>`;
    d.onclick = ()=>{
      if(session.readLocked) return;
      const sel = d.dataset.sel === "1";
      d.dataset.sel = sel ? "0" : "1";
      d.style.borderColor = sel ? "var(--border)" : "rgba(34,211,238,.55)";
      d.style.background = sel ? "rgba(255,255,255,.02)" : "rgba(34,211,238,.08)";
    };
    el.options.appendChild(d);
  });
  el.submitRow.classList.remove("hidden");
}
function renderOrder(q){
  const list = [...q.items];
  const wrap = document.createElement("div");
  wrap.id = "orderWrap";
  el.options.appendChild(wrap);

  function render(){
    wrap.innerHTML = "";
    list.forEach((txt, idx)=>{
      const row = document.createElement("div");
      row.className = "order-item";
      row.innerHTML = `<div><b>${idx+1}.</b> ${escapeHtml(txt)}</div>`;
      const controls = document.createElement("div");
      controls.className = "order-controls";
      const up = document.createElement("button");
      up.innerText = "↑";
      up.onclick = ()=>{
        if(session.readLocked) return;
        if(idx<=0) return;
        [list[idx-1], list[idx]] = [list[idx], list[idx-1]];
        render();
      };
      const down = document.createElement("button");
      down.innerText = "↓";
      down.onclick = ()=>{
        if(session.readLocked) return;
        if(idx>=list.length-1) return;
        [list[idx+1], list[idx]] = [list[idx], list[idx+1]];
        render();
      };
      controls.appendChild(up);
      controls.appendChild(down);
      row.appendChild(controls);
      wrap.appendChild(row);
    });
  }
  render();
  q.__runtimeOrder = list;
  el.submitRow.classList.remove("hidden");
}
function renderMatch(q){
  const rights = shuffle(q.pairs.map(p=>p.right));
  const wrap = document.createElement("div");
  wrap.id = "matchWrap";

  q.pairs.forEach((p, i)=>{
    const row = document.createElement("div");
    row.className = "match-row";
    const left = document.createElement("div");
    left.innerHTML = `<b>${escapeHtml(p.left)}</b>`;
    const sel = document.createElement("select");
    sel.className = "select";
    sel.dataset.idx = i;
    sel.innerHTML = `<option value="">Auswählen…</option>` + rights.map(r=>`<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
    sel.onchange = ()=>{
      if(session.readLocked){
        sel.value = "";
      }
    };
    row.appendChild(left);
    row.appendChild(sel);
    wrap.appendChild(row);
  });

  el.options.appendChild(wrap);
  el.submitRow.classList.remove("hidden");
}
function renderBlank(q){
  const wrap = document.createElement("div");
  wrap.className = "card";
  wrap.innerHTML = `<div class="muted">Antwort (1–2 Wörter/Zahl):</div>
    <input class="input" id="blankInput" placeholder="Deine Antwort…">`;
  el.options.appendChild(wrap);
  el.submitRow.classList.remove("hidden");
}

/* ===========================
   CONFIDENCE GATE
=========================== */
function wantsConfidence(){
  if(session.mode==="training" || session.mode==="trap" || session.mode==="confusion") return !!state.settings.confidenceTraining;
  if(session.mode==="exam" || session.mode==="strategy") return !!state.settings.confidenceExam;
  if(session.mode==="spaced" || session.mode==="repeatWrong") return !!state.settings.confidenceTraining;
  return false;
}

function setConfidence(value){
  if(!session.awaitingConfidence || !session.pendingFinalize) return;

  if(confAutoTimer){
    clearTimeout(confAutoTimer);
    confAutoTimer = null;
  }

  const fn = session.pendingFinalize;
  session.awaitingConfidence = false;
  session.pendingFinalize = null;

  el.confBox.classList.add("hidden");
  el.nextBtn.disabled = false;
  el.nextBtn.style.opacity = 1;

  fn(Number(value));
}

document.addEventListener("keydown", (e)=>{
  if(!session.awaitingConfidence) return;
  const k = e.key;
  if(["1","2","3","4","5"].includes(k)){
    setConfidence(Number(k));
  }
});

/* ===========================
   ANSWER STORAGE (upsert)
=========================== */
function getProfileForQuestion(q){
  return q.profile || ((q.cat==="Netz"||q.cat==="Dev") ? "AP1" : "AP2");
}
function collectTermsFromQuestion(q){
  const blob = [
    q.q||"",
    q.explanation||"",
    ...(q.options||[]).map(o=>o.t + " " + (o.why||"")),
    ...(q.pairs||[]).map(p=>p.left + " " + p.right),
    ...(q.items||[]),
    ...(q.answers||[])
  ].join(" ").toLowerCase();

  const found = [];
  for(const t of wikiIndexByTitle.keys()){
    if(blob.includes(t.toLowerCase())) found.push(t);
  }
  return found;
}

function getSlowThresholdMs(qtype){
  const sec = (qtype==="single")
    ? Number(state.settings.slowSingleSec||45)
    : Number(state.settings.slowOtherSec||75);
  return Math.max(5, sec) * 1000;
}

function upsertAnswer(ans){
  const existingIdx = session.answerIndex[ans.qid];
  if(existingIdx !== undefined){
    const prev = session.answers[existingIdx];
    if(prev.correct && !ans.correct) session.score = Math.max(0, session.score-1);
    if(!prev.correct && ans.correct) session.score += 1;
    session.answers[existingIdx] = { ...prev, ...ans };
    return;
  }
  session.answerIndex[ans.qid] = session.answers.length;
  session.answers.push(ans);
  if(ans.correct) session.score += 1;
}

function recordAnswer({ q, correct, userAnswer, correctAnswer, confidence, timeOut=false }){
  const ms = now() - session.qStartedAt;
  const cat = q.cat || (q.__case?.cat) || "Projekt";
  const profile = getProfileForQuestion(q);
  const termsHit = collectTermsFromQuestion(q);
  const slow = ms >= getSlowThresholdMs(q.type);

  const entry = {
    qid: q.id,
    correct,
    userAnswer,
    correctAnswer,
    ms,
    cat,
    profile,
    qtype: q.type,
    termsHit,
    confidence: confidence ?? null,
    errorClass: null,
    mistakeReason: null,
    justification: null,
    marked: session.marked.has(q.id),
    timeOut: !!timeOut,
    slow: !!slow
  };

  // Heuristic defaults (optional but helpful)
  if(timeOut){
    entry.errorClass = "Zeitdruck";
    entry.mistakeReason = "Zeitmanagement";
  } else if(slow && (session.mode==="exam" || session.mode==="strategy")){
    // exam-like: slow = weak signal
    entry.mistakeReason = entry.mistakeReason || "Zeitmanagement";
  }

  upsertAnswer(entry);

  if(session.mode==="strategy"){
    session.pending.delete(q.id);
  }

  updateGradeDisplay();
}

function getLastAnswer(){
  return session.answers.length ? session.answers[session.answers.length-1] : null;
}

/* ===========================
   DIAGNOSE + ERROR CLASS
=========================== */
function setErrorClass(cls){
  const last = getLastAnswer();
  if(!last) return;
  last.errorClass = cls;
  session.lastErrorClass = cls;

  document.querySelectorAll(".err-btn").forEach(b=>{
    b.classList.toggle("on", b.textContent.trim() === cls || b.innerText.trim()===cls);
  });
  el.errHint.innerText = `Gesetzt: ${cls}`;
}

function setMistakeReason(reason){
  const last = getLastAnswer();
  if(!last) return;
  last.mistakeReason = reason;
  session.lastMistakeReason = reason;

  document.querySelectorAll(".reason-btn").forEach(b=>{
    b.classList.toggle("on", b.textContent.trim() === reason);
  });
  el.reasonHint.innerText = `Gesetzt: ${reason}`;
}

/* ===========================
   FEEDBACK + JUSTIFICATION
=========================== */
function requiresJustification(){
  if(session.mode==="training" || session.mode==="trap" || session.mode==="confusion") return !!state.settings.requireJustificationTraining;
  if(session.mode==="exam" || session.mode==="strategy") return !!state.settings.requireJustificationExam;
  if(session.mode==="spaced" || session.mode==="repeatWrong") return !!state.settings.requireJustificationTraining;
  return false;
}

function enforceJustificationGate(){
  if(!requiresJustification()) return;
  el.justBox.classList.remove("hidden");
  el.nextBtn.disabled = true;
  el.nextBtn.style.opacity = .6;

  const handler = ()=>{
    const v = (el.justInput?.value || "").trim();
    const ok = v.length >= 8;
    el.nextBtn.disabled = !ok;
    el.nextBtn.style.opacity = ok ? 1 : .6;
    const last = getLastAnswer();
    if(last) last.justification = v || null;
  };
  el.justInput.oninput = handler;
  handler();
}

function showTrainingFeedback(q, correct, chosenIndexes){
  el.fbTitle.innerText = correct ? "✓ Korrekt!" : "✗ Nicht ganz...";
  el.fbText.innerHTML = linkify(q.explanation || "");

  el.fbWhy.innerHTML = "";
  if(q.options?.length){
    q.options.forEach((opt, i)=>{
      const box = document.createElement("div");
      const isCorrect = !!opt.correct;
      const isChosen = Array.isArray(chosenIndexes) ? chosenIndexes.includes(i) : (chosenIndexes === i);
      box.className = "why-item " + (isCorrect ? "good" : (isChosen && !isCorrect ? "bad" : ""));
      box.innerHTML = `<b>${escapeHtml(opt.t)}</b><div class="muted">${escapeHtml(opt.why || "")}</div>`;
      el.fbWhy.appendChild(box);
    });
  } else {
    const box = document.createElement("div");
    box.className = "why-item";
    box.innerHTML = `<b>Hinweis</b><div class="muted">Siehe Erklärung oben. (Für diesen Fragetyp gibt es keine Antwortoptionen.)</div>`;
    el.fbWhy.appendChild(box);
  }

  // Diagnose + error class visible in training modes
  el.reasonBox.classList.remove("hidden");
  el.reasonHint.innerText = "Wähle einen Grund (auch wenn richtig, wenn es geraten war).";

  el.errBox.classList.remove("hidden");
  el.errHint.innerText = "Optional: Fehlerklasse setzen (hilft bei Statistik).";

  if(requiresJustification()){
    enforceJustificationGate();
  } else {
    el.nextBtn.disabled = false;
    el.nextBtn.style.opacity = 1;
  }

  el.feedback.classList.remove("hidden");
  attachGlossClicks();
}

/* ===========================
   ANSWER HANDLING
=========================== */
function isStressHiddenFeedback(){
  return (session.mode==="exam" || session.mode==="strategy") && state.settings.stressExam;
}

function chooseSingle(i, element){
  if(session.readLocked) return;

  const q = currentQuestion();
  stopQuestionTimer();

  const items = document.querySelectorAll(".option-item");
  const correctIdx = q.options.findIndex(o=>o.correct);
  const correct = (i === correctIdx);

  items.forEach((it, idx)=>{
    it.classList.add("neutral");
    it.onclick = null;
    if(!isStressHiddenFeedback()){
      if(idx === correctIdx) it.classList.add("correct");
      else if(idx === i && !correct) it.classList.add("wrong");
    }
  });

  askConfidenceThen((conf)=>{
    recordAnswer({
      q,
      correct,
      userAnswer: q.options[i]?.t ?? "(keine)",
      correctAnswer: q.options[correctIdx]?.t ?? "(unbekannt)",
      confidence: conf
    });

    // store confusion pattern (single-choice only)
    if(!correct){
      const key = `${q.options[i]?.t || "(leer)"}|||${q.options[correctIdx]?.t || "(unbekannt)"}`;
      state.stats.wrongChoice[q.id] = state.stats.wrongChoice[q.id] || {};
      state.stats.wrongChoice[q.id][key] = (state.stats.wrongChoice[q.id][key] || 0) + 1;
    }

    afterAnsweredFlow(q, correct, i, conf);
  });
}

function submitNonSingle(){
  if(session.readLocked) return;

  const q = currentQuestion();
  stopQuestionTimer();

  // MULTI
  if(q.type === "multi"){
    const selected = [...document.querySelectorAll(".option-item")]
      .filter(n=>n.dataset.sel==="1")
      .map(n=>Number(n.dataset.idx));

    const correctSet = new Set(q.options.map((o, idx)=>o.correct ? idx : -1).filter(x=>x>=0));
    const selectedSet = new Set(selected);

    let correct = (correctSet.size === selectedSet.size);
    if(correct){
      for(const idx of correctSet){
        if(!selectedSet.has(idx)){ correct=false; break; }
      }
    }

    const items = document.querySelectorAll(".option-item");
    items.forEach((it, idx)=>{
      it.classList.add("neutral");
      it.onclick = null;
      if(!isStressHiddenFeedback()){
        if(correctSet.has(idx)) it.classList.add("correct");
        else if(selectedSet.has(idx) && !correctSet.has(idx)) it.classList.add("wrong");
      }
    });

    askConfidenceThen((conf)=>{
      recordAnswer({
        q,
        correct,
        userAnswer: selected.map(i=>q.options[i].t).join(", ") || "(nichts ausgewählt)",
        correctAnswer: [...correctSet].map(i=>q.options[i].t).join(", "),
        confidence: conf
      });
      afterAnsweredFlow(q, correct, selected, conf);
    });
    return;
  }

  // ORDER
  if(q.type === "order"){
    const userOrder = q.__runtimeOrder || q.items;
    const correctOrder = q.correct || q.items;
    const correct = JSON.stringify(userOrder) === JSON.stringify(correctOrder);

    el.options.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "card";
    wrap.innerHTML = `<b>Deine Reihenfolge</b><div class="muted" style="margin-top:6px;">${escapeHtml(userOrder.join(" → "))}</div>
      <div style="margin-top:10px;"><b>Richtige Reihenfolge</b><div class="muted" style="margin-top:6px;">${escapeHtml(correctOrder.join(" → "))}</div></div>`;
    el.options.appendChild(wrap);
    el.submitRow.classList.add("hidden");

    askConfidenceThen((conf)=>{
      recordAnswer({
        q,
        correct,
        userAnswer: userOrder.join(" → "),
        correctAnswer: correctOrder.join(" → "),
        confidence: conf
      });
      afterAnsweredFlow(q, correct, [], conf);
    });
    return;
  }

  // MATCH
  if(q.type === "match"){
    const selects = [...document.querySelectorAll("#matchWrap select")];
    const mapping = {};
    selects.forEach((s, i)=>{
      mapping[q.pairs[i].left] = s.value || "";
      s.disabled = true;
    });

    let correct = true;
    q.pairs.forEach(p=>{
      if(mapping[p.left] !== p.right) correct = false;
    });

    const wrap = document.createElement("div");
    wrap.className = "card";
    wrap.innerHTML = `<b>Zuordnung</b><div class="muted" style="margin-top:8px;"></div>`;
    const list = document.createElement("div");
    list.style.marginTop = "10px";
    q.pairs.forEach(p=>{
      const ok = mapping[p.left] === p.right;
      const row = document.createElement("div");
      row.className = "why-item " + (ok ? "good" : "bad");
      row.innerHTML = `<b>${escapeHtml(p.left)} → ${escapeHtml(mapping[p.left] || "(leer)")}</b>
        <div class="muted">Richtig wäre: ${escapeHtml(p.right)}</div>`;
      list.appendChild(row);
    });

    el.options.innerHTML = "";
    el.options.appendChild(wrap);
    el.options.appendChild(list);
    el.submitRow.classList.add("hidden");

    askConfidenceThen((conf)=>{
      recordAnswer({
        q,
        correct,
        userAnswer: Object.entries(mapping).map(([l,r])=>`${l}→${r||"(leer)"}`).join(", "),
        correctAnswer: q.pairs.map(p=>`${p.left}→${p.right}`).join(", "),
        confidence: conf
      });
      afterAnsweredFlow(q, correct, [], conf);
    });
    return;
  }

  // BLANK
  if(q.type === "blank"){
    const inp = document.getElementById("blankInput");
    const ua = norm(inp?.value || "");
    const correct = (q.answers||[]).some(a => norm(a) === ua);

    const wrap = document.createElement("div");
    wrap.className = "card";
    wrap.innerHTML = `<b>Deine Antwort</b><div class="muted" style="margin-top:6px;">${escapeHtml(inp?.value || "(leer)")}</div>
      <div style="margin-top:10px;"><b>Akzeptierte Antwort(en)</b><div class="muted" style="margin-top:6px;">${escapeHtml((q.answers||[]).join(", "))}</div></div>`;
    el.options.innerHTML = "";
    el.options.appendChild(wrap);
    el.submitRow.classList.add("hidden");

    askConfidenceThen((conf)=>{
      recordAnswer({
        q,
        correct,
        userAnswer: inp?.value || "(leer)",
        correctAnswer: (q.answers||[]).join(", "),
        confidence: conf
      });
      afterAnsweredFlow(q, correct, [], conf);
    });
    return;
  }

  askConfidenceThen((conf)=>{
    recordAnswer({ q, correct:false, userAnswer:"(nicht unterstützt)", correctAnswer:"-", confidence: conf });
    afterAnsweredFlow(q, false, [], conf);
  });
}

function getCorrectAnswerText(q){
  if(q.type==="single"){
    const idx = q.options.findIndex(o=>o.correct);
    return q.options[idx]?.t || "-";
  }
  if(q.type==="multi"){
    return q.options.map((o)=>o.correct ? o.t : null).filter(Boolean).join(", ");
  }
  if(q.type==="order"){
    return (q.correct||q.items||[]).join(" → ");
  }
  if(q.type==="match"){
    return (q.pairs||[]).map(p=>`${p.left}→${p.right}`).join(", ");
  }
  if(q.type==="blank"){
    return (q.answers||[]).join(", ");
  }
  return "-";
}

function skipQuestion(fromTimer=false){
  const q = currentQuestion();
  stopQuestionTimer();

  if(session.mode==="strategy" && session.pass===1){
    // pass1: treat as "marked/open", no record
    session.marked.add(q.id);
    setTimeout(next, 150);
    return;
  }

  askConfidenceThen((conf)=>{
    recordAnswer({
      q,
      correct:false,
      userAnswer: fromTimer ? "(Zeit abgelaufen)" : "(übersprungen)",
      correctAnswer: getCorrectAnswerText(q),
      confidence: conf,
      timeOut: fromTimer
    });

    if(session.mode === "exam" || session.mode === "strategy"){
      setTimeout(next, 250);
    } else {
      showTrainingFeedback(q, false, []);
    }
  });
}

/* After answer: handle modes */
function afterAnsweredFlow(q, correct, chosenIndexes, conf){
  if(session.mode === "exam" || session.mode === "strategy"){
    setTimeout(next, 250);
    return;
  }
  showTrainingFeedback(q, correct, chosenIndexes);
}

/* ===========================
   MARKING
=========================== */
function markAction(){
  if(!canMarkNow()) return;
  const q = currentQuestion();
  if(!q) return;

  if(session.mode==="strategy" && session.pass===1){
    // mark and jump next (like original)
    session.marked.add(q.id);
    refreshMarkButton();
    setTimeout(next, 150);
    return;
  }

  // exam: toggle mark, stay
  if(session.mode==="exam"){
    if(session.marked.has(q.id)) session.marked.delete(q.id);
    else session.marked.add(q.id);
    refreshMarkButton();
  }
}

function repeatMarked(){
  const ids = [...session.marked];
  if(!ids.length){
    openModal("Markierte Fragen", `<div class="muted">Keine markierten Fragen in dieser Session.</div>`);
    return;
  }
  resetSession();
  session.mode = "repeatWrong"; // reuse flow
  session.cat = "MARKED";
  const all = getAllQuestionsFlat();
  session.list = state.settings.randomize ? shuffle(all.filter(q=>ids.includes(q.id))) : all.filter(q=>ids.includes(q.id));
  startRun();
}

/* ===========================
   STRATEGY-EXAM: PASS SWITCH
=========================== */
function maybeStartPass2(){
  if(session.mode!=="strategy") return false;
  if(session.pass===2) return false;

  const all = getAllQuestionsFlat();
  const openIds = [...session.pending];
  const markedIds = [...session.marked];
  const pass2Ids = uniq([...openIds, ...markedIds]);

  session.passList2 = all.filter(q=>pass2Ids.includes(q.id));
  if(!session.passList2.length){
    return false;
  }

  session.pass = 2;
  session.list = state.settings.randomize ? shuffle(session.passList2) : [...session.passList2];
  session.idx = 0;
  session.passTotal = 2;
  updatePassDisplay();
  refreshMarkButton();

  openModal("Pass 2", `<div class="muted">
    Runde 2: ${pass2Ids.length} offene/markierte Frage(n). Jetzt beantworten.
  </div><div class="row" style="margin-top:12px;">
    <button class="mini-btn primary" onclick="closeModal()">Start</button>
  </div>`);
  renderQuestion();
  return true;
}

/* ===========================
   NEXT / FINISH
=========================== */
function next(){
  if(session.awaitingConfidence) return;

  const last = getLastAnswer();
  if(last && el.justBox && !el.justBox.classList.contains("hidden")){
    const v = (el.justInput?.value || "").trim();
    last.justification = v || null;
  }

  el.feedback.classList.add("hidden");
  el.fbWhy.innerHTML = "";
  el.options.innerHTML = "";
  el.submitRow.classList.add("hidden");
  el.confBox.classList.add("hidden");
  el.justBox.classList.add("hidden");
  el.errBox.classList.add("hidden");
  el.reasonBox.classList.add("hidden");

  session.idx++;

  if(session.idx < session.list.length){
    renderQuestion();
    return;
  }

  if(session.mode==="strategy" && session.pass===1){
    const did = maybeStartPass2();
    if(did) return;
  }

  finishRun("Fertig");
}

function confirmAbort(){
  openModal("Session abbrechen?", `
    <div class="muted">Wenn du abbrichst, wird diese Session beendet. Fortschritt bis hier bleibt im Review sichtbar.</div>
    <div class="row" style="margin-top:12px;">
      <button class="mini-btn danger-btn" onclick="abortRun()">Ja, abbrechen</button>
      <button class="mini-btn" onclick="closeModal()">Nein</button>
    </div>
  `);
}
function abortRun(){
  closeModal();
  finishRun("Abgebrochen");
}

/* ===========================
   SRS (Adaptive SM-2 light)
=========================== */
function ensureSrsEntry(qid){
  if(!state.spaced[qid]){
    state.spaced[qid] = { due: now()+24*60*60*1000, ef: 2.5, intervalDays: 1, reps: 0, last: 0 };
  } else {
    const e = state.spaced[qid];
    state.spaced[qid] = {
      due: Number(e.due||0),
      ef: typeof e.ef==="number" ? e.ef : 2.5,
      intervalDays: typeof e.intervalDays==="number" ? e.intervalDays : 1,
      reps: typeof e.reps==="number" ? e.reps : 0,
      last: Number(e.last||0)
    };
  }
  return state.spaced[qid];
}
function clampEf(ef){ return Math.max(1.3, Math.min(3.2, ef)); }
function computeQuality(ans){
  // 0..5 (SM-2 style). We'll use 2 for wrong, 3..5 for correct.
  if(!ans.correct) return 2;

  const slow = !!ans.slow || (ans.ms >= getSlowThresholdMs(ans.qtype));
  const c = ans.confidence ? Number(ans.confidence) : 3;

  // base by confidence
  let q = 4;
  if(c <= 2) q = 3;        // correct but unsure
  if(c >= 4) q = 5;        // confident

  // penalize slow a bit
  if(slow && q > 3) q -= 1;

  // if timed out but somehow correct (rare), punish
  if(ans.timeOut) q = 2;

  return clamp(q, 0, 5);
}
function srsUpdateFromAnswer(ans){
  // Only update when practicing SRS or repeating wrong/marked/confusion/trap/training if user wants.
  // We do it for spaced + repeatWrong only to avoid polluting early training sessions.
  if(!(session.mode==="spaced" || session.mode==="repeatWrong")) return;

  const e = ensureSrsEntry(ans.qid);
  const quality = computeQuality(ans);

  const nowMs = now();
  e.last = nowMs;

  if(quality < 3){
    e.reps = 0;
    e.intervalDays = 1;
    e.ef = clampEf((e.ef || 2.5) - 0.2);
    e.due = nowMs + 1*24*60*60*1000;
    saveState();
    return;
  }

  // SM-2 EF update
  const ef = (e.ef || 2.5) + (0.1 - (5-quality)*(0.08 + (5-quality)*0.02));
  e.ef = clampEf(ef);

  // interval update
  if((e.reps || 0) === 0) e.intervalDays = 1;
  else if((e.reps || 0) === 1) e.intervalDays = 3;
  else e.intervalDays = Math.round((e.intervalDays || 1) * e.ef);

  // cap
  e.intervalDays = clamp(e.intervalDays, 1, 60);

  e.reps = (e.reps || 0) + 1;
  e.due = nowMs + e.intervalDays*24*60*60*1000;
  saveState();
}

function scheduleWrong(){
  const wrongIds = getWrongIdsFinal();
  if(!wrongIds.length){
    openModal("SRS", `<div class="muted">Keine falschen Fragen – nichts zu planen.</div>`);
    return;
  }

  wrongIds.forEach(qid=>{
    const e = ensureSrsEntry(qid);
    e.reps = 0;
    e.intervalDays = 1;
    e.ef = clampEf(e.ef || 2.5);
    e.due = now() + 1*24*60*60*1000;
    e.last = 0;
  });

  saveState();
  refreshHomeBadges();

  openModal("SRS geplant", `
    <div class="muted">Falsche Fragen wurden auf <b>+1 Tag</b> gesetzt. Ab dann adaptiv (Zeit + Confidence) statt stumpf 1/3/7.</div>
  `);
}

function getWrongIdsFinal(){
  const totalIds = session.list.map(q=>q.id);
  const answeredIds = new Set(session.answers.map(a=>a.qid));
  const unanswered = totalIds.filter(id=>!answeredIds.has(id));
  const wrongAnswered = session.answers.filter(a=>!a.correct).map(a=>a.qid);
  return uniq([...unanswered, ...wrongAnswered]);
}

/* ===========================
   FINISH + STATS
=========================== */
function finishRun(reason){
  clearInterval(session.timerHandle);
  clearInterval(session.qTimerHandle);
  clearStressAnnouncements();
  screens.top.classList.add("hidden");

  const total = session.list.length || 1;

  if(session.mode==="strategy"){
    const answeredIds = new Set(session.answers.map(a=>a.qid));
    session.list.forEach(q=>{
      if(!answeredIds.has(q.id)){
        upsertAnswer({
          qid: q.id,
          correct: false,
          userAnswer: "(nicht beantwortet)",
          correctAnswer: getCorrectAnswerText(q),
          ms: 0,
          cat: q.cat,
          profile: getProfileForQuestion(q),
          qtype: q.type,
          termsHit: collectTermsFromQuestion(q),
          confidence: null,
          errorClass: "Zeitdruck",
          mistakeReason: "Zeitmanagement",
          justification: null,
          marked: session.marked.has(q.id),
          timeOut: true,
          slow: true
        });
      }
    });
  }

  const p = Math.round((session.score / total) * 100);

  persistStats();

  if(session.mode === "exam" || session.mode === "strategy"){
    if(p > (state.stats.bestExam || 0)){
      state.stats.bestExam = p;
      saveState();
    }
  }

  showScreen("results");
  document.getElementById("result-title").innerText = `Session beendet (${reason})`;
  el.finalScore.innerText = p + "%";
  el.finalMsg.innerText = `Note: ${calculateGrade(p)} | Ziel (Training): 67%+`;
  el.statsSummary.innerText = `Dauer: ${formatTime(session.timerSec)} | Richtig: ${session.score}/${total} | Modus: ${session.mode}`;

  buildWeaknessUI();
  buildStatsUI();
  refreshHomeBadges();

  document.body.classList.remove("stress");
}

function persistStats(){
  const byCat = state.stats.byCat;
  const byProfile = state.stats.byProfile;
  const conf = state.stats.confidence;

  for(const ans of session.answers){
    const c = ans.cat in byCat ? ans.cat : "Projekt";
    byCat[c].a += 1;
    if(ans.correct) byCat[c].c += 1;
    byCat[c].t.push(ans.ms || 0);

    const pr = ans.profile || "AP2";
    if(!byProfile[pr]) byProfile[pr] = {a:0,c:0};
    byProfile[pr].a += 1;
    if(ans.correct) byProfile[pr].c += 1;

    if(ans.confidence){
      conf.picks[String(ans.confidence)] = (conf.picks[String(ans.confidence)] || 0) + 1;
      if(ans.correct) conf.rightTotal += 1;
      else conf.wrongTotal += 1;

      if(ans.correct && ans.confidence <= 2) conf.rightButLow += 1;
      if(!ans.correct && ans.confidence >= 4) conf.wrongButHigh += 1;
    } else {
      if(ans.correct) conf.rightTotal += 1;
      else conf.wrongTotal += 1;
    }

    if(!ans.correct){
      for(const term of ans.termsHit || []){
        state.stats.termWrong[term] = (state.stats.termWrong[term] || 0) + 1;
      }
    }

    if(ans.errorClass){
      state.stats.errClass[ans.errorClass] = (state.stats.errClass[ans.errorClass] || 0) + 1;
    }

    if(ans.mistakeReason){
      state.stats.mistakeReason[ans.mistakeReason] = (state.stats.mistakeReason[ans.mistakeReason] || 0) + 1;
    }

    // SRS update only in spaced/repeatWrong
    srsUpdateFromAnswer(ans);
  }

  saveState();
}

function buildWeaknessUI(){
  const wrongIds = getWrongIdsFinal();
  el.weakSummary.innerText = wrongIds.length
    ? `${wrongIds.length} falsch/übersprungen/nicht beantwortet. Wiederholen oder SRS planen.`
    : "Keine Fehler. (Oder du hattest Glück.)";

  el.wrongList.innerHTML = "";
  const wrongAnswers = session.answers.filter(a=>wrongIds.includes(a.qid));
  wrongAnswers.slice(0, 12).forEach(a=>{
    const q = session.list.find(x=>x.id===a.qid) || getAllQuestionsFlat().find(x=>x.id===a.qid);
    const div = document.createElement("div");
    div.className = "why-item bad";
    const mark = a.marked ? `<span class="pill warn">Markiert</span>` : "";
    div.innerHTML = `<b>${escapeHtml(q?.q || a.qid)}</b>
      <div class="muted">Deine Antwort: ${escapeHtml(a.userAnswer)} | Richtig: ${escapeHtml(a.correctAnswer)} ${mark}</div>`;
    el.wrongList.appendChild(div);
  });
  if(wrongAnswers.length > 12){
    const div = document.createElement("div");
    div.className = "muted";
    div.style.marginTop = "8px";
    div.innerText = `+ ${wrongAnswers.length - 12} weitere… (siehe Review)`;
    el.wrongList.appendChild(div);
  }
}

function getTopConfusions(limit=5){
  const entries = [];
  for(const [qid, map] of Object.entries(state.stats.wrongChoice || {})){
    const best = Object.entries(map || {}).sort((a,b)=>b[1]-a[1])[0];
    if(!best) continue;
    const [pair, cnt] = best;
    const [chosen, correct] = pair.split("|||");
    entries.push({ qid, chosen, correct, cnt });
  }
  return entries.sort((a,b)=>b.cnt-a.cnt).slice(0, limit);
}

function buildStatsUI(){
  // per category
  const byCat = state.stats.byCat;
  const cats = ["Netz","Dev","Projekt","WISO"];
  const catLines = cats.map(c=>{
    const a = byCat[c].a, ok = byCat[c].c;
    const pct = a ? Math.round(ok/a*100) : 0;
    const avg = byCat[c].t.length ? Math.round(byCat[c].t.reduce((x,y)=>x+y,0)/byCat[c].t.length) : 0;
    const slow = byCat[c].t.length ? Math.max(...byCat[c].t) : 0;
    return `<div class="why-item">
      <b>${c}</b>
      <div class="muted">Trefferquote: ${pct}% (${ok}/${a})</div>
      <div class="muted">Ø Zeit/Frage: ${avg?formatMs(avg):"--"} | Langsamste: ${slow?formatMs(slow):"--"}</div>
    </div>`;
  }).join("");
  el.statsBreakdown.innerHTML = catLines;

  // AP profile
  const ap1 = state.stats.byProfile.AP1 || {a:0,c:0};
  const ap2 = state.stats.byProfile.AP2 || {a:0,c:0};
  const ap1p = ap1.a ? Math.round(ap1.c/ap1.a*100) : 0;
  const ap2p = ap2.a ? Math.round(ap2.c/ap2.a*100) : 0;
  el.ihkProfile.innerHTML = `
    <div class="why-item">
      <b>Wenn morgen AP1 wäre…</b>
      <div class="muted">${ap1p}% (${ap1.c}/${ap1.a})</div>
    </div>
    <div class="why-item">
      <b>Wenn morgen AP2 wäre…</b>
      <div class="muted">${ap2p}% (${ap2.c}/${ap2.a})</div>
    </div>
  `;

  // Confidence stats
  const conf = state.stats.confidence;
  const picks = conf.picks || {};
  const totalPicks = Object.values(picks).reduce((a,b)=>a+Number(b||0), 0);
  const guessedRight = conf.rightButLow || 0;
  const dangerousWrong = conf.wrongButHigh || 0;
  el.confStats.innerHTML = `
    <div class="why-item">
      <b>Verteilung (1–5)</b>
      <div class="muted">1:${picks["1"]||0} · 2:${picks["2"]||0} · 3:${picks["3"]||0} · 4:${picks["4"]||0} · 5:${picks["5"]||0} (n=${totalPicks})</div>
    </div>
    <div class="why-item bad">
      <b>Risiko: richtig aber unsicher (1/2)</b>
      <div class="muted">${guessedRight}</div>
    </div>
    <div class="why-item bad">
      <b>Gefährlich: falsch aber sicher (4/5)</b>
      <div class="muted">${dangerousWrong}</div>
    </div>
  `;

  // Mistake reason stats
  const mr = Object.entries(state.stats.mistakeReason || {}).sort((a,b)=>b[1]-a[1]).slice(0,6);
  if(!mr.length){
    el.reasonStats.innerText = "Noch keine Diagnose-Daten (mach’s im Review).";
  } else {
    el.reasonStats.innerHTML = mr.map(([k,v])=>`<div class="why-item"><b>${escapeHtml(k)}</b><div class="muted">${v}</div></div>`).join("");
  }

  // Top 5 wrong terms
  const terms = Object.entries(state.stats.termWrong || {}).sort((a,b)=>b[1]-a[1]).slice(0,5);
  if(!terms.length){
    el.topTerms.innerText = "Noch keine Daten. Mach ein paar Sessions.";
  } else {
    el.topTerms.innerHTML = terms.map(([t, n])=>`<div class="why-item bad"><b>${escapeHtml(t)}</b><div class="muted">Falsch gezählt: ${n}</div></div>`).join("");
  }

  // Error class stats
  const ec = Object.entries(state.stats.errClass || {}).sort((a,b)=>b[1]-a[1]);
  if(!ec.length){
    el.errStats.innerText = "Noch keine Fehlerklassen erfasst.";
  } else {
    el.errStats.innerHTML = ec.slice(0,10).map(([k,v])=>`<div class="why-item"><b>${escapeHtml(k)}</b><div class="muted">${v}</div></div>`).join("");
  }

  // Confusions
  const confusions = getTopConfusions(5);
  if(!confusions.length){
    el.confuseStats.innerText = "Noch keine Muster. (Braucht ein paar falsche Singles.)";
  } else {
    const all = getAllQuestionsFlat();
    el.confuseStats.innerHTML = confusions.map(x=>{
      const q = all.find(q=>q.id===x.qid);
      return `<div class="why-item bad">
        <b>${escapeHtml(q?.q || x.qid)}</b>
        <div class="muted">Du klickst oft: <b>${escapeHtml(x.chosen)}</b> → richtig wäre: <b>${escapeHtml(x.correct)}</b> (${x.cnt}×)</div>
      </div>`;
    }).join("");
  }
}

/* ===========================
   REVIEW + POST-EDIT
=========================== */
function openReview(){
  showScreen("review");
  buildReview();
}
function showResults(){ showScreen("results"); }

function buildReview(){
  el.reviewContent.innerHTML = "";
  if(!session.answers.length){
    el.reviewContent.innerHTML = `<div class="card"><b>Keine Antworten</b><div class="muted">Diese Session hat keine Daten.</div></div>`;
    return;
  }

  const all = getAllQuestionsFlat();
  session.answers.forEach((a, idx)=>{
    const q = session.list.find(x=>x.id===a.qid) || all.find(x=>x.id===a.qid);
    const ok = a.correct;
    const div = document.createElement("div");
    div.className = "review-item";
    const badge = ok ? `<span class="pill good">✓ richtig</span>` : `<span class="pill bad">✗ falsch</span>`;
    const caseInfo = q?.__case ? `<span class="pill muted">Case: ${escapeHtml(q.__case.title)}</span>` : "";
    const cat = `<span class="pill muted">${escapeHtml(a.cat)}</span>`;
    const time = `<span class="pill muted">Zeit: ${formatMs(a.ms||0)}</span>`;
    const slowP = a.slow ? `<span class="pill warn">Langsam</span>` : "";
    const markP = (a.marked || session.marked.has(a.qid)) ? `<span class="pill warn">Markiert</span>` : "";
    const confP = a.confidence ? `<span class="pill muted">Conf: ${a.confidence}/5</span>` : `<span class="pill muted">Conf: -</span>`;
    const wikiLinks = (a.termsHit||[]).slice(0,6).map(t=>`<span class="gloss-link" data-term="${escapeHtml(t)}">${escapeHtml(t)}</span>`).join(" · ");

    div.innerHTML = `
      <div class="review-top">
        <div class="row" style="margin:0;">
          ${badge} ${cat} ${time} ${confP} ${slowP} ${markP} ${caseInfo}
        </div>
        <div class="muted">#${idx+1}</div>
      </div>
      <div class="review-q">${linkify(q?.q || "(Frage fehlt)")}</div>
      <div class="review-ans">
        <div><b>Deine Antwort:</b> ${escapeHtml(a.userAnswer)}</div>
        <div><b>Richtig:</b> ${escapeHtml(a.correctAnswer)}</div>
      </div>

      <details style="margin-top:10px;">
        <summary>Erklärung + Diagnose</summary>
        <div style="margin-top:10px;" class="muted">${linkify(q?.explanation || "")}</div>

        <div style="margin-top:10px;">
          ${q?.options?.length ? `
            <div class="why-grid">
              ${q.options.map(o=>{
                const cls = o.correct ? "why-item good" : "why-item";
                return `<div class="${cls}">
                  <b>${escapeHtml(o.t)}</b>
                  <div class="muted">${escapeHtml(o.why||"")}</div>
                </div>`;
              }).join("")}
            </div>` : `<div class="muted">Kein Options-„Warum“ für diesen Typ.</div>`
          }
        </div>

        <div style="margin-top:12px;" class="why-item">
          <b>Fehlerdiagnose (warum?)</b>
          <div class="muted" style="margin-top:6px;">Aktuell: <b>${escapeHtml(a.mistakeReason || "—")}</b></div>
          <div class="row" style="margin-top:10px;">
            ${["Begriff nicht gekannt","Verwechslung","Zu schnell gelesen","MC-Falle","Rechenweg verkackt","Zeitmanagement"].map(r=>`
              <button class="mini-btn" onclick="setReviewMistakeReason('${escapeHtml(a.qid)}','${escapeHtml(r)}')">${escapeHtml(r)}</button>
            `).join("")}
          </div>
        </div>

        <div style="margin-top:12px;" class="why-item">
          <b>Fehlerklasse</b>
          <div class="muted" style="margin-top:6px;">Aktuell: <b>${escapeHtml(a.errorClass || "—")}</b></div>
          <div class="row" style="margin-top:10px;">
            ${["Verständnisfehler","Begriffsverwechslung","Rechenfehler","Unaufmerksam","Geraten","Zeitdruck"].map(cls=>`
              <button class="mini-btn" onclick="setReviewErrorClass('${escapeHtml(a.qid)}','${escapeHtml(cls)}')">${escapeHtml(cls)}</button>
            `).join("")}
          </div>
        </div>

        <div style="margin-top:12px;" class="why-item">
          <b>Begründung (Notiz)</b>
          <div class="muted" style="margin-top:6px;">Kurz + konkret.</div>
          <input class="input" value="${escapeHtml(a.justification || "")}"
            oninput="setReviewJustification('${escapeHtml(a.qid)}', this.value)" style="margin-top:10px;">
        </div>

        <div style="margin-top:10px;">
          <b>Wiki-Links:</b>
          <div class="muted" style="margin-top:6px;">${wikiLinks || "—"}</div>
        </div>
      </details>
    `;
    el.reviewContent.appendChild(div);
  });

  attachGlossClicks();
}

function setReviewErrorClass(qid, cls){
  const idx = session.answerIndex[qid];
  if(idx === undefined) return;

  const prev = session.answers[idx].errorClass;
  session.answers[idx].errorClass = cls;

  if(!prev || prev !== cls){
    state.stats.errClass[cls] = (state.stats.errClass[cls] || 0) + 1;
    saveState();
  }
  buildReview();
}

function setReviewMistakeReason(qid, reason){
  const idx = session.answerIndex[qid];
  if(idx === undefined) return;

  const prev = session.answers[idx].mistakeReason;
  session.answers[idx].mistakeReason = reason;

  if(!prev || prev !== reason){
    state.stats.mistakeReason[reason] = (state.stats.mistakeReason[reason] || 0) + 1;
    saveState();
  }
  buildReview();
}

function setReviewJustification(qid, txt){
  const idx = session.answerIndex[qid];
  if(idx === undefined) return;
  session.answers[idx].justification = (txt||"").trim() || null;
}

/* ===========================
   REPEAT WRONG
=========================== */
function repeatWrong(){
  const wrongIds = getWrongIdsFinal();
  if(!wrongIds.length){
    openModal("Wiederholen", `<div class
="muted">Keine falschen Fragen in dieser Session.</div>`);
    return;
  }
  resetSession();
  session.mode = "repeatWrong";
  session.cat = "WRONG";
  const all = getAllQuestionsFlat();
  session.list = state.settings.randomize ? shuffle(all.filter(q=>wrongIds.includes(q.id))) : all.filter(q=>wrongIds.includes(q.id));
  startRun();
}

function postAnswerSpacedUpdate(qid, correct){
  if(session.mode !== "spaced" && session.mode !== "repeatWrong") return;
  if(correct) spacedPromote(qid);
  else spacedDemote(qid);
  saveState();
}


/* Hook spaced update after each recorded answer (only in spaced/repeatWrong) */
const _upsertAnswer = upsertAnswer;
upsertAnswer = function(ans){
  _upsertAnswer(ans);
  postAnswerSpacedUpdate(ans.qid, ans.correct);
};

/* ===========================
   EXPLAIN TRAINER
=========================== */
let speakList = [];
let speakIdx = 0;

function openExplainTrainer(){
  showScreen("explain");
  regenSpeak();
}

function regenSpeak(){
  speakIdx = 0;
  speakList = buildSpeakPrompts();
  renderSpeak();
}

function buildSpeakPrompts(){
  // prefer wrong answers, then low-confidence correct, then top wrong terms
  const wrong = session.answers.filter(a=>!a.correct);
  const lowConfCorrect = session.answers.filter(a=>a.correct && a.confidence && a.confidence<=2);

  const pickQids = uniq([
    ...wrong.map(a=>a.qid),
    ...lowConfCorrect.map(a=>a.qid)
  ]).slice(0, 8);

  const all = getAllQuestionsFlat();
  const qObjs = pickQids.map(id => all.find(q=>q.id===id)).filter(Boolean);

  // also add term prompts
  const termTop = Object.entries(state.stats.termWrong||{}).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([t])=>t);
  const termEntries = termTop.map(t => wikiIndexByTitle.get(t)).filter(Boolean);

  const prompts = [];

  qObjs.forEach(q=>{
    const bullets = [];
    if(q.explanation) bullets.push(q.explanation);
    if(q.options && q.options.length){
      const correctOpt = q.options.find(o=>o.correct);
      if(correctOpt) bullets.push(`Richtig: ${correctOpt.t}`);
      const commonWrong = q.options.filter(o=>!o.correct).slice(0,2).map(o=>`Falle: ${o.t} (${o.why||"verlockend"})`);
      bullets.push(...commonWrong);
    }
    prompts.push({
      title: "Erkläre diese Frage laut",
      q: q.q,
      bullets: bullets.slice(0,5).map(x=>String(x))
    });
  });

  termEntries.forEach(w=>{
    prompts.push({
      title: "Erkläre den Begriff laut",
      q: w.t,
      bullets: [
        w.summary || "",
        ...(w.corePoints||[]).slice(0,3),
        ...(w.pitfalls||[]).slice(0,2).map(p=>"Fehlerquelle: "+p)
      ].filter(Boolean)
    });
  });

  if(!prompts.length){
    prompts.push({
      title:"Startpunkt",
      q:"Mach eine Session oder ein Exam, dann bekommst du hier echte Schwachstellen-Prompts.",
      bullets:["Fokus: laut erklären, nicht nur lesen."]
    });
  }

  return state.settings.randomize ? shuffle(prompts) : prompts;
}

function renderSpeak(){
  el.speakWrap.innerHTML = "";
  if(!speakList.length){
    el.speakWrap.innerHTML = `<div class="card"><b>Keine Prompts</b><div class="muted">—</div></div>`;
    return;
  }
  speakIdx = clamp(speakIdx, 0, speakList.length-1);
  const p = speakList[speakIdx];
  const card = document.createElement("div");
  card.className = "speak-card";
  card.innerHTML = `
    <div class="speak-title">${escapeHtml(p.title)}</div>
    <div style="margin-top:10px; font-weight:900;">${linkify(p.q)}</div>
    <ul class="speak-points">${(p.bullets||[]).map(b=>`<li>${escapeHtml(b)}</li>`).join("")}</ul>
    <div class="muted" style="margin-top:10px;">Prompt ${speakIdx+1}/${speakList.length} · Tipp: 30–60 Sekunden sprechen.</div>
  `;
  el.speakWrap.appendChild(card);
  attachGlossClicks();
}
function nextSpeak(){ speakIdx++; if(speakIdx>=speakList.length) speakIdx=0; renderSpeak(); }

/* ===========================
   HOME + BADGES + PLAN
=========================== */
function refreshHomeBadges(){
  el.bestExamBadge.innerText = `Best: ${(state.stats.bestExam||0)}%`;

  const dueCount = Object.values(state.spaced||{}).filter(x => (x?.due||0) <= now()).length;
  el.dueBadge.innerText = `Fällig: ${dueCount}`;

  el.favBadge.innerText = `Favoriten: ${Object.keys(state.favorites||{}).length}`;
  el.customBadge.innerText = `Custom: ${(state.customQuestions||[]).length}`;

  const traps = getAllQuestionsFlat().filter(q=>{
    if(state.settings.trapOnlyWithFlag) return q.trap === true;
    const hasWhy = !!(q.options && q.options.length && q.options.every(o=>o.why && o.why.length >= 12));
    const tagTrap = (q.tags||[]).includes("falle") || (q.tags||[]).includes("pitfall") || q.trap === true;
    return tagTrap || hasWhy;
  }).length;
  el.trapBadge.innerText = `Fallen: ${traps}`;

  const openStrategy = Object.values(state.spaced||{}).filter(x => (x?.due||0) <= now()).length;
  el.strategyBadge.innerText = `Offen: ${openStrategy}`;

  el.planBadge.innerText = `Plan: 7 Tage`;

  el.homeStats.innerHTML = buildHomeStatsText();
  el.settingsPreview.innerHTML = buildSettingsPreview();
}
function buildHomeStatsText(){
  const byCat = state.stats.byCat;
  const cats = ["Netz","Dev","Projekt","WISO"];
  const parts = cats.map(c=>{
    const a = byCat[c].a, ok = byCat[c].c;
    const pct = a ? Math.round(ok/a*100) : 0;
    return `<div class="muted"><b>${c}:</b> ${pct}% (${ok}/${a})</div>`;
  }).join("");
  const ap1 = state.stats.byProfile.AP1 || {a:0,c:0};
  const ap2 = state.stats.byProfile.AP2 || {a:0,c:0};
  const ap1p = ap1.a ? Math.round(ap1.c/ap1.a*100) : 0;
  const ap2p = ap2.a ? Math.round(ap2.c/ap2.a*100) : 0;
  return parts
    + `<div class="muted" style="margin-top:8px;"><b>AP1:</b> ${ap1p}% · <b>AP2:</b> ${ap2p}%</div>`
    + `<div class="muted" style="margin-top:6px;"><b>Best Exam:</b> ${(state.stats.bestExam||0)}%</div>`;
}
function buildSettingsPreview(){
  const s = state.settings;
  const exam = `Exam: ${s.examQuestions} Fragen, ${s.examTimeLimitMin} min, Frage-Timer: ${s.perQuestionTimerSec ? s.perQuestionTimerSec+"s" : "aus"}`;
  const train = `Training Frage-Timer: ${s.trainingPerQuestionTimerSec ? s.trainingPerQuestionTimerSec+"s" : "aus"}`;
  const rnd = `Randomize: ${s.randomize ? "an" : "aus"}`;
  const conf = `Confidence: Training ${s.confidenceTraining?"an":"aus"} · Exam ${s.confidenceExam?"an":"aus"}`;
  const just = `Begründung: Training ${s.requireJustificationTraining?"an":"aus"} · Exam ${s.requireJustificationExam?"an":"aus"}`;
  const stress = `Stress-Exam: ${s.stressExam?"an":"aus"}`;
  return `<div class="muted">${exam}</div><div class="muted">${train}</div><div class="muted">${rnd}</div><div class="muted">${conf}</div><div class="muted">${just}</div><div class="muted">${stress}</div>`;
}

function openPlan(){
  const plan = generatePlan7Days();
  openModal("Lernplan (7 Tage)", `
    <div class="muted">Datenbasiert: schwächste Kategorien + fällige Wiederholungen. Ziel: stabil 67%+.</div>
    <div style="margin-top:12px;">
      ${plan.days.map(d=>`
        <div class="why-item">
          <b>${escapeHtml(d.label)}</b>
          <div class="muted">Fokus: ${escapeHtml(d.focus.join(", "))}</div>
          <div class="muted">Aufgaben: ${escapeHtml(d.tasks.join(" · "))}</div>
        </div>
      `).join("")}
    </div>
    <div class="why-item" style="margin-top:12px;">
      <b>Hinweise</b>
      <div class="muted">1) Spaced Review zuerst. 2) Dann Schwach-Kategorie. 3) Zum Schluss 10 Fallenfragen.</div>
    </div>
  `);
}

function generatePlan7Days(){
  const cats = ["Netz","Dev","Projekt","WISO"];
  const byCat = state.stats.byCat;

  const catScores = cats.map(c=>{
    const a = byCat[c].a, ok = byCat[c].c;
    const pct = a ? (ok/a*100) : 0;
    return { c, pct };
  }).sort((x,y)=>x.pct-y.pct); // weakest first

  const dueCount = Object.values(state.spaced||{}).filter(x => (x?.due||0) <= now()).length;
  const weak1 = catScores[0]?.c || "Netz";
  const weak2 = catScores[1]?.c || "Dev";

  const days = [];
  for(let i=0;i<7;i++){
    const label = `Tag ${i+1}`;
    const focus = i%2===0 ? [weak1, "Fallen"] : [weak2, "Spaced"];
    const tasks = [];
    if(dueCount>0) tasks.push(`Spaced Review: ${Math.min(25, dueCount)} Fragen`);
    tasks.push(`Kategorie ${focus[0]}: 25 Fragen`);
    tasks.push(`Fallen-Training: 10 Fragen`);
    tasks.push(`Review: Top 5 Fehler (5 Min)`);
    days.push({ label, focus, tasks });
  }

  return { days, meta:{weak1, weak2, dueCount} };
}

/* ===========================
   SETTINGS
=========================== */
function openSettings(){
  const s = state.settings;
  openModal("Einstellungen", `
    <div class="card">
      <h3>Exam / Strategy</h3>
      <div class="muted">Fragenanzahl</div>
      <input id="setExamQ" class="input" value="${escapeHtml(s.examQuestions)}" style="margin-top:8px;">
      <div class="muted" style="margin-top:10px;">Gesamtzeitlimit (Minuten, 0 = aus)</div>
      <input id="setExamTime" class="input" value="${escapeHtml(s.examTimeLimitMin)}" style="margin-top:8px;">
      <div class="muted" style="margin-top:10px;">Frage-Timer (Sekunden, 0 = aus)</div>
      <input id="setExamQT" class="input" value="${escapeHtml(s.perQuestionTimerSec)}" style="margin-top:8px;">

      <div class="row" style="margin-top:12px;">
        <div class="toggle ${s.stressExam?"on":""}" id="setStress" onclick="toggleSettingUI('stress')">😈 Stress-Exam</div>
        <div class="toggle ${s.confidenceExam?"on":""}" id="setConfExam" onclick="toggleSettingUI('confExam')">🎯 Confidence (Exam)</div>
        <div class="toggle ${s.requireJustificationExam?"on":""}" id="setJustExam" onclick="toggleSettingUI('justExam')">✍️ Begründung (Exam)</div>
      </div>
    </div>

    <div class="card" style="margin-top:12px;">
      <h3>Training</h3>
      <div class="muted">Frage-Timer (Sekunden, 0 = aus)</div>
      <input id="setTrainQT" class="input" value="${escapeHtml(s.trainingPerQuestionTimerSec)}" style="margin-top:8px;">

      <div class="row" style="margin-top:12px;">
        <div class="toggle ${s.confidenceTraining?"on":""}" id="setConfTrain" onclick="toggleSettingUI('confTrain')">🎯 Confidence (Training)</div>
        <div class="toggle ${s.requireJustificationTraining?"on":""}" id="setJustTrain" onclick="toggleSettingUI('justTrain')">✍️ Begründung (Training)</div>
        <div class="toggle ${s.randomize?"on":""}" id="setRandom" onclick="toggleSettingUI('random')">🔀 Randomize</div>
      </div>

      <div class="row" style="margin-top:12px;">
        <div class="toggle ${s.trapOnlyWithFlag?"on":""}" id="setTrapFlag" onclick="toggleSettingUI('trapFlag')">🪤 Fallen nur mit trap:true</div>
      </div>
    </div>

    <div class="row" style="margin-top:12px;">
      <button class="mini-btn primary" onclick="saveSettings()">Speichern</button>
      <button class="mini-btn" onclick="closeModal()">Abbrechen</button>
    </div>
  `);
}

function toggleSettingUI(key){
  const map = {
    stress: "setStress",
    confExam: "setConfExam",
    justExam: "setJustExam",
    confTrain: "setConfTrain",
    justTrain: "setJustTrain",
    random: "setRandom",
    trapFlag: "setTrapFlag"
  };
  const id = map[key];
  const node = document.getElementById(id);
  if(node) node.classList.toggle("on");
}

function saveSettings(){
  const vQ = Number(document.getElementById("setExamQ").value || 40);
  const vT = Number(document.getElementById("setExamTime").value || 0);
  const vQT = Number(document.getElementById("setExamQT").value || 0);
  const vTrain = Number(document.getElementById("setTrainQT").value || 0);

  state.settings.examQuestions = clamp(vQ, 10, 120);
  state.settings.examTimeLimitMin = clamp(vT, 0, 240);
  state.settings.perQuestionTimerSec = clamp(vQT, 0, 600);
  state.settings.trainingPerQuestionTimerSec = clamp(vTrain, 0, 600);

  const isOn = (id)=> document.getElementById(id)?.classList.contains("on");

  state.settings.stressExam = isOn("setStress");
  state.settings.confidenceExam = isOn("setConfExam");
  state.settings.requireJustificationExam = isOn("setJustExam");
  state.settings.confidenceTraining = isOn("setConfTrain");
  state.settings.requireJustificationTraining = isOn("setJustTrain");
  state.settings.randomize = isOn("setRandom");
  state.settings.trapOnlyWithFlag = isOn("setTrapFlag");

  saveState();
  closeModal();
  refreshHomeBadges();
}

/* ===========================
   WIKI NAV
=========================== */
function openWiki(){
  previousScreenForWiki = getCurrentScreenKey();
  showScreen("wiki");
  buildWikiTagOptions();
  buildWiki();
}
function closeWikiToPrevious(){
  showScreen(previousScreenForWiki || "home");
  if(previousScreenForWiki === "quiz") screens.top.classList.remove("hidden");
}
function getCurrentScreenKey(){
  for(const [k, node] of Object.entries(screens)){
    if(!node.classList.contains("hidden")) return k;
  }
  return "home";
}

/* ===========================
   EDITOR: IMPORT/EXPORT QUESTIONS
=========================== */
function openEditor(){
  showScreen("editor");
  const all = getAllQuestionsFlat();
  el.exportInfo.innerText = `Aktuell: ${all.length} Fragen (inkl. Cases aufgelöst). Custom: ${(state.customQuestions||[]).length}`;
  el.importInfo.innerText = "Bereit.";
  el.jsonArea.value = "";
}
function exportQuestions(){
  const payload = JSON.stringify({ version:3, exportedAt: new Date().toISOString(), customQuestions: state.customQuestions }, null, 2);
  el.jsonArea.value = payload;
  el.exportInfo.innerText = `Export erstellt. (Nur Custom-Fragen werden exportiert – Seed ist fest im Code.)`;
}
function copyQuestions(){
  const txt = el.jsonArea.value || "";
  if(!txt){ el.exportInfo.innerText = "Nichts zu kopieren."; return; }
  navigator.clipboard.writeText(txt).then(()=>{
    el.exportInfo.innerText = "In Zwischenablage kopiert.";
  }).catch(()=>{
    el.exportInfo.innerText = "Kopieren fehlgeschlagen (Browser-Rechte).";
  });
}
function loadTemplate(){
  const template = {
    version:3,
    customQuestions:[
      {
        id:"my_single_1",
        cat:"Netz",
        type:"single",
        profile:"AP1",
        trap:true,
        q:"Beispiel-Frage: Was ist Dual Stack?",
        options:[
          { t:"IPv4 und IPv6 parallel", correct:true, why:"Dual Stack = beide Protokolle parallel aktiv." },
          { t:"Zwei Firewalls", correct:false, why:"Das wäre eher Redundanz/HA, nicht Dual Stack." }
        ],
        explanation:"Dual Stack bedeutet, dass IPv4 und IPv6 gleichzeitig genutzt werden.",
        tags:["ipv6","migration","falle"]
      },
      {
        id:"my_case_1",
        cat:"Projekt",
        type:"case",
        profile:"AP2",
        caseTitle:"Mini-Case (Beispiel)",
        caseText:"Kurzer Szenariotext…",
        questions:[
          {
            id:"my_case_1_q1",
            cat:"Projekt",
            type:"blank",
            profile:"AP2",
            q:"Die Abkürzung TCO steht für ____.",
            answers:["Total Cost of Ownership","total cost of ownership"],
            explanation:"TCO = Total Cost of Ownership.",
            tags:["tco","wirtschaft"]
          }
        ]
      }
    ]
  };
  el.jsonArea.value = JSON.stringify(template, null, 2);
  el.importInfo.innerText = "Template geladen.";
}
function importQuestions(){
  const raw = el.jsonArea.value;
  if(!raw){ el.importInfo.innerText = "Kein JSON eingefügt."; return; }

  try{
    const obj = JSON.parse(raw);
    const incoming = Array.isArray(obj.customQuestions) ? obj.customQuestions : (Array.isArray(obj) ? obj : []);
    if(!incoming.length){
      el.importInfo.innerText = "Keine customQuestions gefunden.";
      return;
    }

    const existing = Array.isArray(state.customQuestions) ? state.customQuestions : [];
    const map = new Map(existing.map(q=>[q.id, q]));

    for(const q of incoming){
      if(!q || !q.id || !q.type) continue;
      map.set(q.id, q);
    }

    state.customQuestions = [...map.values()];
    saveState();

    el.importInfo.innerText = `Import OK. Custom-Fragen: ${state.customQuestions.length}`;
    refreshHomeBadges();
  }catch(e){
    el.importInfo.innerText = "Import fehlgeschlagen: ungültiges JSON.";
  }
}
function resetCustomQuestions(){
  openModal("Custom-Fragen löschen?", `
    <div class="muted">Das löscht nur deine importierten/selbst erstellten Fragen. Seed bleibt.</div>
    <div class="row" style="margin-top:12px;">
      <button class="mini-btn danger-btn" onclick="doResetCustom()">Ja, löschen</button>
      <button class="mini-btn" onclick="closeModal()">Abbrechen</button>
    </div>
  `);
}
function doResetCustom(){
  closeModal();
  state.customQuestions = [];
  saveState();
  el.importInfo.innerText = "Custom-Fragen gelöscht.";
  refreshHomeBadges();
}

/* ===========================
   PROGRESS EXPORT/IMPORT
=========================== */
function resetProgress(){
  openModal("Reset Fortschritt", `
    <div class="muted">Das löscht Stats, Spaced-Plan, Favoriten und Custom-Fragen. (Seed bleibt.)</div>
    <div class="row" style="margin-top:12px;">
      <button class="mini-btn danger-btn" onclick="doReset()">Ja, löschen</button>
      <button class="mini-btn" onclick="closeModal()">Abbrechen</button>
    </div>
  `);
}
function doReset(){
  closeModal();
  state = structuredClone(DEFAULT_STATE);
  saveState();
  refreshHomeBadges();
  openModal("Reset", `<div class="muted">Zurückgesetzt.</div>`);
}
function exportProgress(){
  const payload = JSON.stringify(state, null, 2);
  openModal("Export Fortschritt", `<div class="muted">Kopiere das JSON:</div>
    <pre style="white-space:pre-wrap; word-break:break-word; margin-top:10px;">${escapeHtml(payload)}</pre>`);
}
function importProgress(){
  openModal("Import Fortschritt", `
    <div class="muted">Füge dein exportiertes JSON ein:</div>
    <textarea id="impProgArea" class="input" style="margin-top:10px;"></textarea>
    <div class="row" style="margin-top:12px;">
      <button class="mini-btn primary" onclick="doImportProgress()">Import</button>
      <button class="mini-btn" onclick="closeModal()">Abbrechen</button>
    </div>
  `);
}
function doImportProgress(){
  const area = document.getElementById("impProgArea");
  try{
    const obj = JSON.parse(area.value);
    state = {
      ...structuredClone(DEFAULT_STATE),
      ...obj
    };
    saveState();
    closeModal();
    refreshHomeBadges();
    openModal("Import", `<div class="muted">Import erfolgreich.</div>`);
  }catch(e){
    openModal("Import fehlgeschlagen", `<div class="muted">JSON ungültig.</div>`);
  }
}

/* ===========================
   NAV
=========================== */
function showHome(){
  screens.top.classList.add("hidden");
  showScreen("home");
  document.body.classList.remove("stress");
  refreshHomeBadges();
}

/* ===========================
   INIT
=========================== */
refreshHomeBadges();

/* ===========================
   Global click glossary
=========================== */
document.addEventListener("click", (e)=>{
  const t = e.target;
  if(t && t.classList && t.classList.contains("gloss-link")){
    const term = t.dataset.term;
    const entry = wikiIndexByTitle.get(term);
    if(entry) openModal(`Wiki: ${entry.t}`, renderWikiEntry(entry));
  }
});
