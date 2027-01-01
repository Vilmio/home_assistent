/** Vilmio EVSE HLC • HA sidebar panel and dashboard card. */
const CARD = "vilmio-evse-card";
const PANEL = "vilmio-evse-panel";
const MODES = ["plan", "eco", "fast", "manual"];
const labels = {
  cs: {
    title: "Nabíjecí stanice",
    empty: "Čekám na data stanice",
    choose: "Vybrat stanici",
    offline: "Nedostupná",
    disconnected: "Spojení s Home Assistantem přerušeno",
    offlineHint: "Stanice neodpovídá.",
    plug: "Připojte auto",
    ready: "Stanice je připravená.",
    charging: "Nabíjím",
    paused: "Pozastaveno",
    stopped: "Zastaveno",
    stopping: "Ukončuji nabíjení",
    fault: "Porucha",
    off: "Vypnuto",
    battery: "Baterie auta",
    duration: "Doba nabíjení",
    power: "Výkon teď",
    max: "Výkon nejvýš",
    supplied: "Dobito",
    estimate: "Dobito asi",
    limit: "Povolený proud",
    session: "Toto nabíjení",
    total: "Energie celkem",
    mode: "Režim nabíjení",
    manualA: "Ruční proud",
    vehicle: "Vozidlo",
    connected: "Připojeno",
    away: "Odpojeno",
    stop: "Zastavit nabíjení",
    resume: "Povolit nabíjení",
    permitted: "Nabíjení povoleno",
    locked: "Nabíjení zakázáno",
    unavailable: "Ovládání nedostupné",
    manualWarning: "Ruční režim nehlídá hlavní jistič domu.",
    change: "Změnit režim",
    confirm: "Potvrdit",
    cancel: "Zrušit",
    failed: "Příkaz se nezdařil. Zkontrolujte stav stanice.",
    pending: "Čekám na stanici…",
    modes: {
      plan: ["Plán", "Podle odjezdu"],
      eco: ["ECO", "Z přebytků"],
      fast: ["FAST", "Co nejrychleji"],
      manual: ["Ručně", "Vlastní proud"],
    },
    details: "Detail zařízení",
    history: "Zobrazit historii",
    powerNote: "Bez MID je zobrazen horní limit výkonu.",
    changed: "Stav se změnil. Zkontrolujte výběr.",
    save: "Nastavit",
    adjust: "Upravit proud",
    dashboard: "Grafický přehled a ovládání nabíjecí stanice Vilmio.",
  },
  en: {
    title: "Charging station",
    empty: "Waiting for station data",
    choose: "Select station",
    offline: "Unavailable",
    disconnected: "Home Assistant disconnected",
    offlineHint: "The station is not responding.",
    plug: "Plug in your car",
    ready: "The station is ready.",
    charging: "Charging",
    paused: "Paused",
    stopped: "Stopped",
    stopping: "Stopping charge",
    fault: "Fault",
    off: "Switched off",
    battery: "Car battery",
    duration: "Charging time",
    power: "Power now",
    max: "Power limit",
    supplied: "Charged",
    estimate: "Est. charge",
    limit: "Current limit",
    session: "This session",
    total: "Total energy",
    mode: "Charging mode",
    manualA: "Manual current",
    vehicle: "Vehicle",
    connected: "Connected",
    away: "Disconnected",
    stop: "Stop charging",
    resume: "Allow charging",
    permitted: "Charging allowed",
    locked: "Charging disabled",
    unavailable: "Controls unavailable",
    manualWarning: "Manual mode does not protect the main breaker.",
    change: "Change mode",
    confirm: "Confirm",
    cancel: "Cancel",
    failed: "Command failed. Check the station.",
    pending: "Waiting for station…",
    modes: {
      plan: ["Plan", "By departure"],
      eco: ["ECO", "Solar surplus"],
      fast: ["FAST", "Maximum speed"],
      manual: ["Manual", "Custom current"],
    },
    details: "Device details",
    history: "Show history",
    powerNote: "Without a MID meter, the power shown is an upper limit.",
    changed: "State changed. Review your selection.",
    save: "Set",
    adjust: "Adjust current",
    dashboard: "Live status and controls for a Vilmio charging station.",
  },
};
const locale = (hass) => (hass?.language?.startsWith("cs") ? "cs" : "en");
const paths = {
  "ev-station":
    "M3 21h12 M5 21V4q0-2 2-2h6q2 0 2 2v17 M8 6h4 M15 9h1q2 0 2 2v5q0 3 2 3t2-3V7l-3-3 M11 10l-3 4h4l-3 4",
  "open-in-new": "M14 3h7v7m0-7L10 14 M10 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-5",
  "calendar-clock-outline":
    "M10 21H5q-2 0-2-2V6q0-2 2-2h13q2 0 2 2v4 M7 2v4m9-4v4M3 9h16 M22 17a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M17 14.5V17l2 1",
  leaf: "M3 21 15 9 M6 18C-2 6 13 5 21 3c-1 9-2 22-15 15Z",
  "lightning-bolt": "M14 2 4 14h7l-1 8 10-13h-7z",
  "tune-variant":
    "M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  "car-electric-outline": "M3 16v-5l3-6h12l3 6v5q0 1-1 1H4q-1 0-1-1 M3 11h18M6 14h1m10 0h1M5 18v2m14-2v2",
  "timer-outline": "M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 14l3-4 M9 2h6m-3 0v3m6 3 2-2",
  counter: "M3 19a10 10 0 1 1 18 0H3Z M12 15l4-6M5 14h1m12 0h1M7 9l1 1m4-4v1",
  menu: "M3 6h18M3 12h18M3 18h18",
  pause: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M10 9v6m4-6v6",
  play: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M10 8l6 4-6 4z",
};
const icon = (name) =>
  `<svg class="symbol" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const badges = {
  bolt: "M1 -8L-5 1H0L-1 8L5 -1H0Z",
  bang: "M0 -7V2M0 7V7.01",
  pause: "M-3 -5V5M3 -5V5",
  plug: "M-3 -7V-3M3 -7V-3M-6 -3H6V0A6 6 0 0 1 -6 0ZM0 6V9",
  card: "M-7 -5H7V5H-7ZM-7 -1H7",
};
const known = (value) =>
  value !== undefined && value !== null && value !== "" && value !== "unavailable" && value !== "unknown";
const numeric = (value) => (known(value) && Number.isFinite(Number(value)) ? Number(value) : null);
const time = (minutes) =>
  minutes == null ? "—" : Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");

// Mapovani podle zarizeni a role prezije zmenu jmena i entity_id.
function stations(hass) {
  const found = new Map();
  if (!hass?.states) return [];
  for (const [id, entity] of Object.entries(hass.entities || {})) {
    if (!entity.device_id) continue;
    const device = hass.devices?.[entity.device_id];
    const role = hass.states[id]?.attributes?.vilmio_role;
    if (entity.platform !== "vilmio" && entity.platform != null) continue;
    if (!role && (device?.model !== "EVSE HLC" || entity.platform !== "vilmio")) continue;
    if (!found.has(entity.device_id)) {
      found.set(entity.device_id, {
        id: entity.device_id,
        name: device?.name_by_user || device?.name || "EVSE HLC",
        ids: Object.create(null),
      });
    }
    const key = role || entity.translation_key;
    if (key) found.get(entity.device_id).ids[key] = id;
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

const style = `
:host{display:block;container-type:inline-size;min-width:0;color-scheme:dark;--accent:#34ece1;--muted:#a9b3bf;--box:#222731;
  --surface:#11151b;--stroke:#343a45;--text:#f7f9fc;--icon:#ced6e0;--selection:#123738;--main-button:#333c49;
  --on-accent:#04211f;--warning:#ffce4a;--danger:#ff9da5;--dialog:#181e26;--hover:#ffffff0d;--hover-brightness:1.19;
  --ha-card-border-width:0;--ha-card-box-shadow:none;
  font-family:var(--ha-font-family-body,Roboto,system-ui,sans-serif);font-variant-numeric:tabular-nums}
:host([data-theme=light]){color-scheme:light;--surface:#fff;--stroke:#dbe5e8;--text:#183a4a;--muted:#4e6875;
  --box:#eff4f6;--icon:#406070;--selection:#d8f6f1;--main-button:#dce7ec;--accent:#00675e;--on-accent:white;
  --warning:#934010;--danger:#a12716;--dialog:white;--hover:#e9f1f5;--hover-brightness:.95}
:host([data-theme=light]) .hero[data-tone=idle],:host([data-theme=light]) .hero[data-tone=offline]{--bg:#e6edf2;--ink:#203b4a}
*{box-sizing:border-box}
[hidden]{display:none!important}
ha-card{display:block;overflow:hidden;padding:14px;background:var(--surface);color:var(--text);border-radius:26px;
  line-height:1.35;box-shadow:0 12px 32px rgb(3 14 29 / 12%);font-size:15px}
button,input,select{font:inherit;color:inherit}
button,select{border:0;cursor:pointer;background:transparent;padding:0;touch-action:manipulation}
button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid currentColor;outline-offset:2px}
button{transition:background .18s,transform .15s,opacity .18s}
button:not(:disabled):active{transform:scale(.975)}
button:disabled,select:disabled{cursor:default}
button:disabled:not([aria-pressed=true]):not(.stat):not(.row){opacity:.55}
.symbol{--mdc-icon-size:21px;width:var(--mdc-icon-size);height:var(--mdc-icon-size);display:inline-flex;flex:none;align-items:center;justify-content:center}
.head,.heading,.row,.top,.metric,.edit,.dialog-actions{display:flex;align-items:center;justify-content:space-between;gap:10px}
.head{padding:0 5px 11px 6px;min-height:44px}
.identity{flex:1;display:flex;align-items:center;gap:10px;min-width:0}
.identity .symbol{color:var(--accent);--mdc-icon-size:25px}
.name{font-size:17px;font-weight:650;letter-spacing:-.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
vilmio-appearance{flex:none}
.more{color:var(--muted);height:38px;min-width:38px;display:grid;place-items:center;border-radius:50%}
select{max-width:100%;background:var(--surface);font-size:16px;font-weight:600;min-height:40px}
.content{display:grid;gap:17px}
.hero{--bg:#34ece1;--ink:#04211f;min-width:0;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);
  padding:18px 17px 17px;border-radius:19px;transition:background .4s,color .3s;justify-content:space-between;position:relative}
.hero[data-tone=conn]{--bg:#8db8ff;--ink:#06183a}
.hero[data-tone=wait]{--bg:#ffce4a;--ink:#2a1e00}
.hero[data-tone=fault]{--bg:#ff7a86;--ink:#2d0207}
.hero[data-tone=stop]{--bg:#c3c9d2;--ink:#14181f}
.hero[data-tone=idle],.hero[data-tone=offline]{--bg:#222933;--ink:#f4f7fc}
.top{align-items:flex-start}
h2,h3,p{margin:0}
h2{font-size:clamp(23px,7.3cqw,32px);font-weight:770;line-height:1.09;letter-spacing:-.7px;overflow-wrap:anywhere}
#reason{margin-top:5px;font-size:15px;line-height:1.35;font-weight:500;opacity:.87}
#proto{margin-top:2px;font-size:11px;line-height:1.2;font-weight:700;white-space:nowrap;border:1.5px solid;border-radius:25px;padding:4px 8px}
.ring{position:relative;width:min(60cqw,198px);aspect-ratio:1;margin:13px auto 19px}
.ring>svg{display:block;width:100%;height:100%;overflow:visible}
.track,.value,.flow{fill:none;stroke:var(--ink);stroke-width:17;stroke-linecap:round}
.track{opacity:.17}.value{transition:stroke-dasharray .6s ease}
.flow{display:none;stroke-width:6.5;stroke-dasharray:.5 54.792}
.charging .flow{display:block;animation:travel 2.4s linear infinite}
.soc .flow{stroke:var(--bg);stroke-width:4;stroke-dasharray:.5 27.146;animation-duration:1.2s}
@keyframes travel{to{stroke-dashoffset:-55.292}}
.center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
#number{font-size:clamp(31px,10.5cqw,43px);font-weight:780;line-height:1;letter-spacing:-.04em}
#suffix{font-size:19px;font-weight:650}
.car{width:42%;margin:6px 0 3px}
.blank .car{width:60%;margin:0}
[data-tone=idle] .car,[data-tone=offline] .car{opacity:.59}
#basis{font-size:13px;font-weight:600}
.badge{position:absolute;left:50%;bottom:-7px;transform:translateX(-50%);border-radius:50%;border:3px solid var(--bg);
  background:#fff;color:#13191f;width:36px;height:36px;display:grid;place-items:center}
.figures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin:2px -10px -6px}
.stat{display:flex;align-items:center;flex-direction:column;gap:3px;min-height:48px;justify-content:center;border-radius:10px}
.stat b{font-size:clamp(17px,5.3cqw,23px);line-height:1.1;white-space:nowrap;letter-spacing:-.4px}
.stat small{font-size:13px;font-weight:600;letter-spacing:0}
.stat span{font-size:12px;font-weight:500;line-height:1.2;opacity:.88}
.controls{min-width:0;display:flex;flex-direction:column;justify-content:center;gap:13px}
h3{font-size:16px;font-weight:650;letter-spacing:-.2px;margin:0 2px}
.modes{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.mode{display:flex;align-items:center;gap:12px;text-align:left;background:var(--box);min-height:61px;
  padding:10px 13px;border-radius:15px;box-shadow:inset 0 0 0 1px transparent;min-width:0}
.mode .symbol{color:var(--icon);--mdc-icon-size:22px}
.mode b{display:block;font-size:15px;line-height:1.28}
.mode small{display:block;font-size:12px;line-height:1.3;color:var(--muted);margin-top:2px}
.mode[aria-pressed=true]{background:var(--selection);color:var(--accent);box-shadow:inset 0 0 0 1.5px var(--accent)}
.mode[aria-pressed=true] small,.mode[aria-pressed=true] .symbol{color:inherit}
.mode[aria-pressed=true] small{opacity:.88}
.primary,.secondary{width:100%;border-radius:24px;min-height:48px;display:flex;align-items:center;justify-content:center;
  gap:8px;font-size:15px;font-weight:670;background:var(--main-button)}
.primary.go,.apply{background:var(--accent);color:var(--on-accent)}
.secondary{background:var(--box)}
#notice,#warning,#error,.note{font-size:13px;line-height:1.4;color:var(--muted);margin:0 2px}
#warning{color:var(--warning)}
#error{color:var(--danger)}
.session{border-top:1px solid var(--stroke);padding-top:14px}
.session h3{margin-bottom:5px}
.row{width:100%;border-radius:9px;min-height:40px;font-size:14px;padding:4px;text-align:left;color:var(--muted)}
.row>span{display:flex;align-items:center;gap:9px}
.row .symbol{--mdc-icon-size:18px}
.row b{color:var(--text);font-weight:550;text-align:right}
#edit{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px}
#edit output{font-weight:650;min-width:42px}
input{width:100%;height:38px;min-width:0;accent-color:var(--accent);cursor:pointer}
#edit button{min-height:38px;color:var(--accent);font-weight:600}
dialog{background:var(--dialog);color:var(--text);border:1px solid var(--stroke);padding:22px;border-radius:22px;
  width:min(370px,calc(100vw - 30px));box-shadow:0 22px 70px #0005;font-size:16px}
dialog::backdrop{background:#070b13a3}
dialog h3{font-size:19px;margin:0 0 8px}
dialog p{margin:8px 0 0}
#caution{color:var(--warning);font-size:14px}
.dialog-actions{margin-top:20px}
@media (hover:hover){.mode:not(:disabled):hover,.primary:not(:disabled):hover,.secondary:hover{filter:brightness(var(--hover-brightness))}
.row:not(:disabled):hover,.more:hover{background:var(--hover)}.stat:not(:disabled):hover{background:#0000000c}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
@container (min-width:710px){
  ha-card{padding:23px 25px 26px;border-radius:30px}
  .head{padding:0 1px 17px}.name{font-size:20px}
  .content{grid-template-columns:1.07fr 1fr;gap:26px}
  .controls{gap:16px;padding:4px 0}
  .hero{padding:26px 23px 23px;border-radius:23px}
  .ring{width:min(29cqw,254px);margin:24px auto}
  .badge{width:42px;height:42px;bottom:-6px}
  .stat span{font-size:13px}
  #basis{font-size:15px}
  #number{font-size:49px}
  .figures{margin:0 -10px}
  .mode{min-height:69px}
  .row{min-height:42px}
  .session{padding-top:20px}
}
@container(max-width:355px){
  ha-card{padding:10px;border-radius:22px}
  .hero{padding:16px 13px}
  .mode{gap:8px;padding:9px}
  .mode small{font-size:11px}
  .stat span{font-size:11px}
  .stat small{font-size:11px}
  .figures{margin-inline:-6px}
  .stat b{font-size:16px}
  .top{flex-wrap:wrap}
  #proto{margin:0}
}
`;

const modeIcons = {
  plan: "calendar-clock-outline",
  eco: "leaf",
  fast: "lightning-bolt",
  manual: "tune-variant",
};
const rows = {
  vehicle_connected: "car-electric-outline",
  duration: "timer-outline",
  total_energy: "counter",
};
const template = `
<style>${style}</style>
<ha-card>
  <div class="head">
    <div class="identity">${icon("ev-station")}<span class="name" id="name"></span></div>
    <vilmio-appearance></vilmio-appearance>
    <button class="more" id="more">${icon("open-in-new")}</button>
  </div>
  <div class="content">
    <section class="hero" data-tone="idle">
      <div aria-live="polite">
        <div class="top"><h2 id="status"></h2><span id="proto" hidden></span></div>
        <p id="reason"></p>
      </div>
      <div class="ring blank" role="img">
        <svg viewBox="0 0 196 196" aria-hidden="true">
          <circle class="track" cx="98" cy="98" r="88"/>
          <g transform="rotate(-90 98 98)">
            <circle class="value" cx="98" cy="98" r="88" opacity="0"/>
            <path class="flow"/>
          </g>
        </svg>
        <div class="center">
          <div><b id="number"></b> <span id="suffix"></span></div>
          <svg class="car" viewBox="0 0 322 116" aria-hidden="true">
          <path fill="var(--ink)" d="M20 92C14 92 12 86 13 76C14 62 18 56 30 52L62 47C82 28 100 16 132 14L178 14C204 14 222 24 244 44L282 51C300 55 308 64 309 78L309 84C309 90 305 92 300 92L282 92A27 27 0 0 0 228 92L104 92A27 27 0 0 0 50 92Z"/>
          <path fill="var(--bg)" d="M80 46C96 32 110 24 134 23L152 23L152 46ZM160 23L178 23C198 23 212 30 228 44L228 46L160 46Z"/>
          <circle cx="77" cy="94" r="21" fill="var(--ink)"/><circle cx="255" cy="94" r="21" fill="var(--ink)"/>
          <circle cx="77" cy="94" r="9" fill="var(--bg)"/><circle cx="255" cy="94" r="9" fill="var(--bg)"/></svg>
          <div id="basis"></div>
        </div>
        <div class="badge"><svg width="20" height="20" viewBox="-10 -10 20 20" fill="none" stroke="currentColor"
          stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path id="badge"/></svg></div>
      </div>
      <div class="figures">
        ${["power", "session_energy", "allowed_current"].map((k) => `<button class="stat" data-history="${k}"><b></b><span></span></button>`).join("")}
      </div>
    </section>
    <section class="controls">
      <h3 id="modeTitle"></h3>
      <div class="modes" role="group" aria-labelledby="modeTitle">
        ${MODES.map((m) => `<button class="mode" data-mode="${m}">${icon(modeIcons[m])}<span><b></b><small></small></span></button>`).join("")}
      </div>
      <div id="edit" hidden>
        <output for="amps"></output><input id="amps" type="range" min="6" step="1"><button id="save"></button>
      </div>
      <p id="warning" hidden></p>
      <button class="primary" id="toggle">${icon("pause")}<span></span></button>
      <p id="error" role="alert" hidden></p>
      <section class="session">
        <h3 id="sessionTitle"></h3>
        ${Object.entries(rows)
          .map(
            ([k, i]) =>
              `<button class="row" data-history="${k}"><span>${icon(i)}<span></span></span><b></b></button>`,
          )
          .join("")}
        <p class="note" id="notice"></p>
      </section>
    </section>
  </div>
  <dialog aria-labelledby="question">
    <h3 id="question"></h3><p id="detail"></p><p id="caution" hidden></p>
    <div class="dialog-actions"><button class="secondary" id="cancel" autofocus></button>
      <button class="primary apply" id="confirm"></button></div>
  </dialog>
</ha-card>`;

// Vykresleni stavu stejne jako v Prehledu stanice.
function presentation(read, t, connected, display, attrs) {
  const phase = read("state"),
    reason = read("reason");
  const why = display("reason");
  const offered = numeric(attrs.offered_current);
  if (!connected || !known(phase) || reason === "offline") {
    return ["offline", "bang", t.offline, !connected ? t.disconnected : why || t.offlineHint];
  }
  if (phase === "fault" || read("fault") === "on") return ["fault", "bang", t.fault, why];
  if (reason === "off") return ["stop", "pause", t.off, why];
  if (phase === "authorization" || reason === "ocpp_auth") return ["wait", "card", display("state"), why];
  if (phase === "stopping" || (read("charging_allowed") === "off" && (offered > 0 || phase === "charging"))) {
    return ["wait", "pause", t.stopping, why];
  }
  if (read("charging_allowed") === "off") return ["stop", "pause", t.stopped, why || t.locked];
  if (phase === "free" || read("vehicle_connected") === "off") return ["idle", "plug", t.plug, t.ready];
  if (phase === "charging" && offered !== 0) return ["on", "bolt", t.charging, why];
  if (["paused", "charging"].includes(phase)) return ["wait", "pause", t.paused, why];
  return ["conn", "plug", display("state"), why];
}

class VilmioEvseCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = template;
    this.$ = (selector) => this.shadowRoot.querySelector(selector);
    this.$all = (selector) => this.shadowRoot.querySelectorAll(selector);
    this.$("#more").onclick = () => {
      if (!this.station) return;
      history.pushState(null, "", "/config/devices/device/" + encodeURIComponent(this.station.id));
      window.dispatchEvent(new CustomEvent("location-changed"));
    };
    this.$all("[data-history]").forEach(
      (el) =>
        (el.onclick = () => {
          const entityId =
            this.station?.ids[el.dataset.history === "duration" ? "state" : el.dataset.history];
          if (entityId)
            this.dispatchEvent(
              new CustomEvent("hass-more-info", {
                detail: { entityId },
                bubbles: true,
                composed: true,
              }),
            );
        }),
    );
    this.$all("[data-mode]").forEach((b) => (b.onclick = () => this.ask("mode", b.dataset.mode)));
    this.$("#toggle").onclick = () =>
      this.ask("charging_allowed", this.read("charging_allowed") === "on" ? "off" : "on");
    this.$("#amps").oninput = (e) => {
      this.draft = e.target.valueAsNumber;
      this.$("output").textContent = this.draft + " A";
      this.$("#save").disabled = !this.allowed("manual_current", this.draft);
    };
    this.$("#save").onclick = () => this.ask("manual_current", this.draft);
    this.$("#cancel").onclick = () => this.$("dialog").close();
    this.$("dialog").onclose = () => {
      // Udalost close muze prijit az po dalsim vstupu.
      if (this.$("dialog").open || !this.request) return;
      this.request = null;
      this.draft = null;
      this.update();
    };
    this.$("#confirm").onclick = () => this.send();
  }

  static getStubConfig(hass) {
    const device = stations(hass)[0];
    return device ? { device_id: device.id } : {};
  }
  static getConfigElement() {
    return document.createElement("vilmio-evse-editor");
  }
  getCardSize() {
    return 13;
  }
  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  connectedCallback() {
    this.update();
  }

  disconnectedCallback() {
    this.request = null;
    this.draft = null;
    this.$("dialog").close();
  }

  setConfig(config) {
    this.request = null;
    this.$("dialog").close();
    this.config = config || {};
    this.lastError = null;
    this.$("#error").hidden = true;
    this.draft = null;
    this.update();
  }

  set hass(hass) {
    this.$("vilmio-appearance").hass = hass;
    const old = this._hass;
    this._hass = hass;
    if (
      old &&
      old.entities === hass.entities &&
      old.devices === hass.devices &&
      old.language === hass.language &&
      old.connected === hass.connected &&
      old.user?.id === hass.user?.id &&
      this.station &&
      this.watched.every((id) => old.states[id] === hass.states[id])
    )
      return;
    this.update();
  }

  read(key) {
    return this.entity(key)?.state;
  }
  entity(key) {
    return this._hass?.states[this.station?.ids[key]];
  }
  text(selector, value) {
    const el = this.$(selector);
    if (el.textContent !== value) el.textContent = value;
  }

  update() {
    const hass = this._hass;
    if (!hass || !this.config) return;
    if (this.lastError && this.signature() !== this.lastError) this.$("#error").hidden = true;
    const lang = locale(hass);
    const t = labels[lang];
    const devices = stations(hass);
    const selected = this.config.device_id;
    const next = selected ? devices.find((d) => d.id === selected) : devices.length === 1 ? devices[0] : null;
    if (this.station?.id !== next?.id) {
      this.draft = null;
      this.request = null;
      this.$("dialog").close();
    }
    this.station = next;
    // Sledujeme i registr bez dostupneho stavu. Role se muze objevit az po prvnim odectu.
    this.watched = next
      ? Object.keys(hass.entities).filter((id) => hass.entities[id].device_id === next.id)
      : [];
    if (
      this.request &&
      (this.signature() !== this.request.signature || !this.allowed(this.request.key, this.request.value))
    )
      this.request.stale = true;
    this.text("#name", this.config.name || next?.name || t.title);
    this.$("#more").hidden = !next;
    this.$("#more").title = t.details;
    this.$("#more").setAttribute("aria-label", t.details);
    this.$(".content").hidden = !next;
    if (!next) {
      this.text("#name", devices.length > 1 && !selected ? t.choose : t.empty);
      return;
    }
    const display = (key) => {
      const e = this.entity(key);
      if (!known(e?.state)) return "";
      return hass.formatEntityState?.(e) || e.state;
    };
    const number = (v, digits = 1) =>
      v == null
        ? "—"
        : v.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const attrs = this.entity("state")?.attributes || {};
    const [tone, badge, title, reason] = presentation(
      (k) => this.read(k),
      t,
      hass.connected !== false,
      display,
      attrs,
    );
    const offline = tone === "offline";
    const frozen =
      this.busy ||
      offline ||
      tone === "fault" ||
      this.read("fault") !== "off" ||
      this.read("reason") === "off" ||
      this.config.read_only;
    const hero = this.$(".hero");
    hero.dataset.tone = tone;
    this.text("#status", title);
    this.text("#reason", reason === title ? "" : reason);
    this.text("#proto", attrs.charging_protocol || "");
    this.$("#proto").hidden = !attrs.charging_protocol || offline || tone === "fault";
    this.$("#badge").setAttribute("d", badges[badge]);
    const plugged = this.read("vehicle_connected") === "on";
    const soc = numeric(this.read("vehicle_soc"));
    const minutes = numeric(attrs.charging_minutes);
    const valid = plugged && !offline && tone !== "fault";
    const showSoc = valid && soc !== null && soc >= 0 && soc <= 100;
    const showTime = valid && !showSoc && minutes !== null && (minutes > 0 || tone === "on");
    const level = showSoc ? soc : 0;
    this.text("#number", showSoc ? String(soc) : showTime ? time(minutes) : "");
    this.text("#suffix", showSoc ? "%" : showTime ? "h" : "");
    this.text("#basis", showSoc ? t.battery : showTime ? t.duration : "");
    this.$(".ring").classList.toggle("blank", !showTime && !showSoc);
    this.$(".ring").setAttribute(
      "aria-label",
      showSoc ? t.battery + " " + soc + "%" : showTime ? t.duration + " " + time(minutes) : title,
    );
    this.$(".ring").classList.toggle("charging", tone === "on");
    this.$(".ring").classList.toggle("soc", showSoc && level > 0);
    this.$(".value").style.strokeDasharray = level * 5.5292 + " 1106";
    this.$(".value").setAttribute("opacity", level > 0 ? "1" : "0");
    const angle = (Math.PI * level) / 50;
    this.$(".flow").setAttribute(
      "d",
      !level || level === 100
        ? "M186 98A88 88 0 1 1 10 98A88 88 0 1 1 186 98"
        : `M186 98A88 88 0 ${level > 50 ? 1 : 0} 1 ${98 + 88 * Math.cos(angle)} ${98 + 88 * Math.sin(angle)}`,
    );

    const scaled = (key) => {
      const v = numeric(this.read(key));
      const unit = this.entity(key)?.attributes.unit_of_measurement;
      const scale = { W: 0.001, kW: 1, MW: 1000, Wh: 0.001, kWh: 1, MWh: 1000 }[unit];
      return !offline && v !== null && scale ? v * scale : null;
    };
    const stat = (k, label, v, unit, precision = 1) => {
      const el = this.$(`[data-history="${k}"]`);
      el.disabled = !next.ids[k];
      el.title = t.history;
      const b = el.querySelector("b");
      const formatted = number(v, precision);
      if (b.dataset.value !== formatted) {
        const small = document.createElement("small");
        small.textContent = unit;
        b.replaceChildren(formatted + " ", small);
        b.dataset.value = formatted;
      }
      el.querySelector("span").textContent = label;
    };
    const power = scaled("power");
    stat("power", attrs.power_measured === false ? t.max : t.power, power, "kW");
    stat(
      "session_energy",
      attrs.session_measured === false ? t.estimate : t.supplied,
      scaled("session_energy"),
      "kWh",
    );
    const raw = numeric(this.read("allowed_current"));
    const unit = this.entity("allowed_current")?.attributes?.unit_of_measurement || "A";
    const current = offline || raw == null ? null : unit === "mA" ? raw / 1000 : unit === "A" ? raw : null;
    stat("allowed_current", t.limit, current, "A", Number.isInteger(current) ? 0 : 3);
    this.text("#modeTitle", t.mode);
    const mode = this.read("mode");
    this.$all(".mode").forEach((el) => {
      const key = el.dataset.mode;
      const active = key === mode;
      el.setAttribute("aria-pressed", String(active));
      el.disabled = !this.allowed("mode", key);
      el.querySelector("b").textContent = t.modes[key][0];
      el.querySelector("small").textContent = t.modes[key][1];
    });
    const amps = this.$("#amps");
    const manual = numeric(this.read("manual_current"));
    const max = numeric(this.entity("manual_current")?.attributes.max);
    if (manual !== this.manual || !this.validCurrent(this.draft) || frozen) this.draft = null;
    this.manual = manual;
    this.$("#edit").hidden = mode !== "manual" || !this.validCurrent(manual) || this.config.read_only;
    amps.min = Math.max(6, Number(this.entity("manual_current")?.attributes.min) || 6);
    amps.max = max || 6;
    amps.value = this.draft ?? manual ?? 6;
    amps.disabled = !!frozen || !this.validCurrent(manual);
    amps.setAttribute("aria-label", t.manualA);
    this.text("output", (this.draft ?? manual ?? "—") + " A");
    this.text("#save", t.save);
    this.$("#save").disabled = !this.allowed("manual_current", this.draft);
    this.text("#warning", t.manualWarning);
    this.$("#warning").hidden = mode !== "manual";
    const enabled = this.read("charging_allowed") === "on";
    const toggle = this.$("#toggle");
    toggle.disabled = !this.allowed("charging_allowed", enabled ? "off" : "on");
    toggle.classList.toggle("go", !enabled && !toggle.disabled);
    toggle.querySelector(".symbol path").setAttribute("d", enabled ? paths.pause : paths.play);
    this.text(
      "#toggle span",
      this.busy
        ? t.pending
        : !known(this.read("charging_allowed")) || offline
          ? t.unavailable
          : this.config.read_only
            ? enabled
              ? t.permitted
              : t.locked
            : enabled
              ? plugged
                ? t.stop
                : lang === "cs"
                  ? "Zakázat nabíjení"
                  : "Disable charging"
              : t.resume,
    );
    this.text("#sessionTitle", t.session);
    const row = (key, label, value) => {
      const el = this.$(`[data-history="${key}"]`);
      el.disabled = !next.ids[key === "duration" ? "state" : key];
      el.querySelector("span span").textContent = label;
      el.querySelector("b").textContent = value;
    };
    row(
      "vehicle_connected",
      t.vehicle,
      offline || !known(this.read("vehicle_connected")) ? "—" : plugged ? t.connected : t.away,
    );
    row("duration", t.duration, offline || minutes == null ? "—" : time(minutes) + " h");
    const total = scaled("total_energy");
    row("total_energy", t.total, total == null ? "—" : number(total) + " kWh");
    this.$("#notice").hidden = offline || attrs.power_measured !== false;
    this.text("#notice", t.powerNote);
  }

  validCurrent(value) {
    const attrs = this.entity("manual_current")?.attributes;
    const max = numeric(attrs?.max);
    return (
      Number.isInteger(value) &&
      Number.isInteger(max) &&
      max <= 80 &&
      value >= Math.max(6, Number(attrs?.min) || 6) &&
      value <= max
    );
  }

  allowed(key, value) {
    if (
      !this.isConnected ||
      !this.station ||
      this.config.read_only ||
      this.busy ||
      this._hass.connected === false ||
      !known(this.read("state")) ||
      this.read("state") === "fault" ||
      this.read("fault") !== "off" ||
      ["offline", "off"].includes(this.read("reason"))
    )
      return false;
    const id = this.station.ids[key];
    const domain = { mode: "select", charging_allowed: "switch", manual_current: "number" }[key];
    const record = this._hass.entities?.[id];
    if (
      !id?.startsWith(domain + ".") ||
      record?.device_id !== this.station.id ||
      (record.platform != null && record.platform !== "vilmio") ||
      this.entity(key)?.attributes?.vilmio_role !== key
    )
      return false;
    const mode = this.read("mode");
    const manual = numeric(this.read("manual_current"));
    if (key === "mode")
      return (
        MODES.includes(mode) &&
        MODES.includes(value) &&
        mode !== value &&
        this.entity(key).attributes.options?.includes(value) &&
        (value !== "manual" || this.validCurrent(manual))
      );
    if (key === "manual_current")
      return mode === "manual" && this.validCurrent(manual) && this.validCurrent(value) && value !== manual;
    return (
      key === "charging_allowed" &&
      ((this.read(key) === "on" && value === "off") ||
        (this.read(key) === "off" &&
          value === "on" &&
          MODES.includes(mode) &&
          (mode !== "manual" || this.validCurrent(manual))))
    );
  }

  signature() {
    return JSON.stringify([
      this.station?.id,
      this.station?.ids,
      this._hass?.connected,
      this._hass?.user?.id,
      this.read("reason"),
      this.entity("manual_current")?.attributes?.min,
      this.read("state"),
      this.read("fault"),
      this.read("vehicle_connected"),
      this.read("mode"),
      this.read("charging_allowed"),
      this.read("manual_current"),
      this.entity("manual_current")?.attributes.max,
    ]);
  }

  ask(key, value) {
    if (this.request || !this.allowed(key, value)) return;
    const t = labels[locale(this._hass)];
    const manual =
      key === "manual_current" || value === "manual" || (value === "on" && this.read("mode") === "manual");
    const title =
      key === "mode"
        ? t.change + " → " + t.modes[value][0]
        : key === "manual_current"
          ? t.manualA + " → " + value + " A"
          : this.$("#toggle span").textContent;
    this.text("#question", title + "?");
    this.text(
      "#detail",
      this.station.name + (manual && key !== "manual_current" ? " · " + (this.manual ?? "—") + " A" : ""),
    );
    this.text("#caution", t.manualWarning);
    this.$("#caution").hidden = !manual;
    this.text("#cancel", t.cancel);
    this.text("#confirm", t.confirm);
    this.$("#error").hidden = true;
    this.request = { key, value, signature: this.signature() };
    this.$("dialog").showModal();
  }

  async send() {
    if (this.busy || !this.request || !this.$("dialog").open) return;
    const t = labels[locale(this._hass)];
    const { key, value, signature, stale } = this.request;
    this.request = null;
    this.$("dialog").close();
    const id = this.station?.ids[key];
    const button =
      key === "mode"
        ? this.$(`[data-mode="${value}"]`)
        : this.$(key === "manual_current" ? "#save" : "#toggle");
    const changed =
      stale ||
      signature !== this.signature() ||
      button.disabled ||
      (key === "manual_current" && value !== this.draft) ||
      !this.allowed(key, value);
    this.draft = null;
    if (changed) {
      this.update();
      this.text("#error", t.changed);
      this.lastError = this.signature();
      this.$("#error").hidden = false;
      return;
    }
    const services = {
      mode: ["select", "select_option", { option: value }],
      charging_allowed: ["switch", value === "on" ? "turn_on" : "turn_off", {}],
      manual_current: ["number", "set_value", { value }],
    };
    const [domain, service, data] = services[key];
    const stationId = this.station.id;
    this.busy = true;
    this.update();
    try {
      await this._hass.callService(domain, service, { entity_id: id, ...data });
    } catch {
      if (this.station?.id !== stationId) return;
      this.text("#error", t.failed);
      this.lastError = this.signature();
      this.$("#error").hidden = false;
    } finally {
      this.busy = false;
      this.update();
    }
  }
}

class VilmioPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `
      <style>
        :host{display:block;height:100%;color:var(--primary-text-color);background:var(--primary-background-color);overflow:auto}
        header{display:flex;align-items:center;gap:12px;padding:4px 16px 4px 10px;
          min-height:48px;background:var(--app-header-background-color,var(--card-background-color));color:var(--app-header-text-color,var(--primary-text-color));
          font:bold 20px/1.2 var(--ha-font-family-body,Roboto,system-ui,sans-serif);border-bottom:1px solid var(--divider-color)}
        button{cursor:pointer;background:none;border:none;color:inherit;width:42px;height:42px;display:grid;place-items:center}
        :host([data-theme=dark]){background:#10151d;color:#f7f9fc;color-scheme:dark;--card-background-color:#222731;--divider-color:#343a45}
        :host([data-theme=light]){background:#edf2f4;color:#183a4a;color-scheme:light;--card-background-color:#fff;--divider-color:#dbe5e8}
        :host([data-theme=dark]) header,:host([data-theme=light]) header{background:var(--card-background-color);color:inherit}
        main{width:min(920px,calc(100% - 48px));margin:clamp(20px,6vh,72px) auto;padding-bottom:30px}
        select{display:block;margin:0 0 16px auto;padding:10px;border-radius:10px;max-width:100%;
          font:inherit;background:var(--card-background-color);color:inherit;border:1px solid var(--divider-color)}
        [hidden]{display:none}
        @media(max-width:757px){main{width:min(480px,calc(100% - 18px));margin:12px auto}}
      </style>
      <header><button aria-label="Menu">${icon("menu")}</button>EVSE</header>
      <main><select hidden></select><vilmio-evse-card></vilmio-evse-card></main>`;
    this.card = this.shadowRoot.querySelector(CARD);
    this.select = this.shadowRoot.querySelector("select");
    this.shadowRoot.querySelector("button").onclick = () =>
      this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
    this.select.onchange = () => this.card.setConfig({ device_id: this.select.value });
  }
  set hass(hass) {
    if (this.lastEntities !== hass.entities || this.lastDevices !== hass.devices || !this.list?.length) {
      this.list = stations(hass);
      this.lastEntities = hass.entities;
      this.lastDevices = hass.devices;
      const previous = this.select.value;
      this.select.replaceChildren(...this.list.map((d) => new Option(d.name, d.id)));
      this.select.hidden = this.list.length < 2;
      if (this.list.some((d) => d.id === previous)) this.select.value = previous;
      if (!this.card.config || this.card.config.device_id !== this.select.value)
        this.card.setConfig({ device_id: this.select.value });
    }
    this.select.setAttribute("aria-label", labels[locale(hass)].choose);
    this.card.hass = hass;
  }
}

class VilmioEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `
      <style>label{display:block;margin:14px 0;font:inherit}select{font:inherit;width:100%;padding:12px;
      border-radius:8px;background:var(--card-background-color);color:inherit;border:1px solid var(--divider-color)}</style>
      <label><span></span><select></select></label>
      <label><input type="checkbox"> <span></span></label>`;
    this.select = this.shadowRoot.querySelector("select");
    this.check = this.shadowRoot.querySelector("input");
    this.check.onchange = this.select.onchange = () => {
      if (!this.select.value) return;
      this.config = { ...this.config, device_id: this.select.value, read_only: this.check.checked };
      this.dispatchEvent(
        new CustomEvent("config-changed", { detail: { config: this.config }, bubbles: true, composed: true }),
      );
    };
  }
  setConfig(config) {
    this.config = config;
    this.render();
  }
  set hass(hass) {
    if (
      this._hass &&
      this._hass.entities === hass.entities &&
      this._hass.devices === hass.devices &&
      this._hass.language === hass.language
    )
      return;
    this._hass = hass;
    this.render();
  }
  render() {
    if (!this._hass || !this.config) return;
    const lang = locale(this._hass);
    const spans = this.shadowRoot.querySelectorAll("span");
    spans[0].textContent = labels[lang].choose;
    spans[1].textContent = lang === "cs" ? "Pouze čtení" : "Read only";
    this.select.replaceChildren(...stations(this._hass).map((d) => new Option(d.name, d.id)));
    if (this.config.device_id) this.select.value = this.config.device_id;
    this.check.checked = !!this.config.read_only;
  }
}

for (const [name, component] of [
  [CARD, VilmioEvseCard],
  [PANEL, VilmioPanel],
  ["vilmio-evse-editor", VilmioEditor],
]) {
  if (!customElements.get(name)) customElements.define(name, component);
}
window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD)) {
  window.customCards.push({
    type: CARD,
    name: "EVSE",
    preview: true,
    description: labels[navigator.language?.startsWith("cs") ? "cs" : "en"].dashboard,
  });
}
