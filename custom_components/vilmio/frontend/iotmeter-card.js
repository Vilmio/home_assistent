// Panel cte pouze entity Home Assistantu.
const CARD = "vilmio-iotmeter-card";
const EDITOR = CARD + "-editor";
const cs = {
  choose: "Vybrat měřič",
  all: "Všechny měřiče s přepínačem",
  add: "Přidat IoTMeter",
  empty: "Měřič není k dispozici.",
  import: "Odběr ze sítě",
  export: "Dodávka do sítě",
  idle: "Bez toku",
  offline: "Nedostupné",
  phases: "Jednotlivé fáze",
  power: "Výkon",
  current: "Proud",
  voltage: "Napětí",
  power_factor: "Účiník",
  energy: "Energie",
  today: "Dnes",
  yesterday: "Včera",
  total: "Celkem",
  received: "Odběr",
  sent: "Dodávka",
  ac_in: "Vstup HDO",
  relay: "Relé",
  on: "Zapnuto",
  off: "Vypnuto",
  description: "Dům, měření sítě, ohřev vody, nabíjení a historie výkonu.",
};
const en = {
  choose: "Choose meter",
  all: "All meters with selector",
  add: "Add IoTMeter",
  empty: "Meter unavailable.",
  import: "Import from grid",
  export: "Export to grid",
  idle: "No flow",
  offline: "Unavailable",
  phases: "Phases",
  power: "Power",
  current: "Current",
  voltage: "Voltage",
  power_factor: "Power factor",
  energy: "Energy",
  today: "Today",
  yesterday: "Yesterday",
  total: "Total",
  received: "Import",
  sent: "Export",
  ac_in: "AC input",
  relay: "Relay",
  on: "On",
  off: "Off",
  description: "Home energy, metering, water heating, charging and power history.",
};
const labels = (language) => (language?.startsWith("cs") ? cs : en);
const phases = [1, 2, 3];
const rows = { power: ["W", 0], current: ["A", 2], voltage: ["V", 0], power_factor: ["%", 0] };
const periods = { today: "_today", yesterday: "_yesterday", total: "" };

function numeric(state, unit) {
  if (state?.state == null || String(state.state).trim() === "") return null;
  const n = Number(state.state);
  if (!Number.isFinite(n)) return null;
  const actual = state.attributes.unit_of_measurement;
  if (!actual || actual === unit) return n;
  // Respektujeme jednotky nastavene v registru entit.
  const scale = {
    kW: { W: 1000 },
    MW: { W: 1e6 },
    mW: { W: 0.001 },
    Wh: { kWh: 0.001 },
    MWh: { kWh: 1000 },
    mA: { A: 0.001 },
    mV: { V: 0.001 },
  }[actual]?.[unit];
  return scale ? n * scale : null;
}

// Pri aktualizaci nesmime docasne zmensit obsah. WebKit by zkratil i posun panelu.
function setLabel(el, value) {
  const text = String(value);
  if (el.textContent === text) return;
  if (el.firstChild?.nodeType === Node.TEXT_NODE && !el.firstChild.nextSibling) el.firstChild.data = text;
  else el.textContent = text;
}

class PowerHistory extends HTMLElement {
  static span = 12 * 60 * 60 * 1000;

  constructor() {
    super();
    this.cache = new Map();
    this.attachShadow({ mode: "open" }).innerHTML = `
      <style>
        :host{display:block;min-width:0;container-type:inline-size;color:var(--fg,#23475c);font-variant-numeric:tabular-nums}
        [hidden]{display:none!important}
        header,.times{display:flex;align-items:baseline;justify-content:space-between;gap:6px;flex-wrap:wrap}
        header{font-size:14px;line-height:1.35}
        header b{font-weight:620}
        span,.times,output{font-size:12px;color:var(--muted,#547082)}
        .chart{position:relative;margin:10px 4px 3px;cursor:crosshair;touch-action:pan-y}
        .chart:focus-visible{outline:2px solid var(--accent,#bd490f);outline-offset:3px}
        svg{display:block;height:68px;width:100%;overflow:visible}
        path{vector-effect:non-scaling-stroke}
        .times{font-size:11px;margin:0 2px}
        output{display:grid;place-items:center;min-height:84px}
        .last{position:absolute;right:-3px;width:7px;height:7px;background:#f57b34;border-radius:50%;transform:translateY(-50%);pointer-events:none}
        .probe{position:absolute;inset-block:0;border-left:1px solid var(--accent,#ab430b);pointer-events:none}
        .probe b{position:absolute;top:-3px;white-space:nowrap;transform:translateX(-50%);padding:4px 7px;
          color:white;background:#23475c;border-radius:6px;font-size:12px;font-weight:550}
        .probe.left b{transform:none}
        .probe.right b{transform:translateX(-100%)}
        @container(max-width:500px){
          header{font-size:13px}span,.times{font-size:11px}.chart{margin-top:7px}svg{height:55px}
        }
      </style>
      <header><b></b><span></span></header>
      <output></output>
      <div class="plot" hidden>
        <div class="chart" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="720" aria-valuenow="720">
         <svg viewBox="0 0 720 64" aria-hidden="true" fill="none" preserveAspectRatio="none">
          <defs><linearGradient id="orange-fade" x2="0" y2="1"><stop stop-color="#f67b32" stop-opacity=".29"/><stop offset="1" stop-color="#f67b32" stop-opacity=".05"/></linearGradient></defs>
          <path stroke="var(--grid-line,#d7e3e7)" stroke-width="1" stroke-dasharray="3 4" d="M0 5H720M0 32H720M0 59H720"/>
          <path class="area" fill="url(#orange-fade)"/>
          <path class="zero" stroke="#91a9b5" stroke-width="1"/>
          <path class="line" stroke="#e86a23" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>
         </svg>
         <span class="last" hidden></span><div class="probe" hidden><b></b></div>
        </div>
        <div class="times">${"<span></span>".repeat(5)}</div>
      </div>`;
    this.$ = (s) => this.shadowRoot.querySelector(s);
    const chart = this.$(".chart");
    const move = (e) => {
      const rect = chart.getBoundingClientRect();
      if (rect.width) this.inspect((720 * (e.clientX - rect.x)) / rect.width);
    };
    chart.onpointerdown = chart.onpointermove = move;
    chart.onpointerleave = chart.onblur = () => this.inspect(null);
    chart.onfocus = () => this.inspect(720);
    chart.onkeydown = (e) => {
      const keys = {
        ArrowLeft: this.position - 1,
        ArrowRight: this.position + 1,
        Home: 0,
        End: 720,
        PageUp: this.position + 60,
        PageDown: this.position - 60,
        Escape: null,
      };
      if (Object.hasOwn(keys, e.key)) {
        e.preventDefault();
        this.inspect(keys[e.key]);
      }
    };
  }

  connectedCallback() {
    if (!this.timer) this.timer = setInterval(() => this.update(), 60000);
    this.update();
  }
  disconnectedCallback() {
    clearInterval(this.timer);
    this.timer = null;
  }

  set source(value) {
    this.input = value;
    this.update();
  }

  static watts(row, unit) {
    const value = row?.state;
    if (value == null || String(value).trim() === "") return null;
    const factor = { W: 1, kW: 1000, MW: 1e6, mW: 0.001 }[unit || "W"];
    const watts = Number(value) * factor;
    return Number.isFinite(watts) ? watts : null;
  }

  // U hustych rad zachovame krajni body, minimum, maximum a mezery v kazde minute.
  static compact(points) {
    if (points.length <= 4200) return points;
    const out = [];
    let minute, first, low, high, last;
    const flush = () => {
      if (!first) return;
      out.push(...[...new Set([first, low, high, last])].sort((a, b) => a[0] - b[0]));
      first = null;
    };
    for (const point of points) {
      const bucket = Math.floor(point[0] / 60000);
      if (bucket !== minute || point[1] === null) flush();
      minute = bucket;
      if (point[1] === null) {
        if (out.at(-1)?.[1] !== null) out.push(point);
        continue;
      }
      if (!first) first = low = high = point;
      if (point[1] < low[1]) low = point;
      if (point[1] > high[1]) high = point;
      last = point;
    }
    flush();
    return out;
  }

  async load(entry, id) {
    const { hass } = this.input;
    const from = new Date(entry.time - PowerHistory.span).toISOString();
    // minimal_response by skryl jednotky uvnitr rady, i kdyz se mezi odecty zmenily.
    const params = new URLSearchParams({ filter_entity_id: id });
    try {
      const result = await hass.callApi("GET", `history/period/${from}?${params}`);
      const rows =
        result.find((series) => series.length && (!series[0].entity_id || series[0].entity_id === id)) || [];
      entry.data = [];
      for (const row of rows) {
        if (row.entity_id && row.entity_id !== id) continue;
        const t = Date.parse(row.last_changed || row.last_updated);
        if (!Number.isFinite(t)) continue;
        const unit = row.attributes?.unit_of_measurement;
        entry.data.push([t, unit ? PowerHistory.watts(row, unit) : null]);
      }
      entry.data = PowerHistory.compact(entry.data);
    } catch {
      entry.error = true;
    }
    entry.pending = false;
    // Po prepnuti zalozky muze jeste dorazit odpoved pro predchozi zarizeni.
    if (this.current === entry && this.isConnected) this.update();
  }

  update() {
    if (!this.isConnected || !this.input) return;
    const { hass, id, title, lang } = this.input;
    const row = hass?.states?.[id];
    const cs = lang === "cs";
    const unit = row?.attributes?.unit_of_measurement;
    setLabel(this.$("header b"), title);
    const range = cs ? "Posledních 12 hodin" : "Last 12 hours";
    setLabel(this.$("header span"), range);
    const notice = (text) => {
      this.samples = null;
      this.$(".probe").hidden = true;
      setLabel(this.$("output"), text);
      this.$("output").hidden = false;
      this.$(".plot").hidden = true;
    };
    if (!id || !row || hass.connected === false || !hass.callApi) {
      this.current = null;
      this.cache.clear();
      notice(cs ? "Historie není dostupná" : "History unavailable");
      return;
    }
    const now = Date.now();
    const key = JSON.stringify([hass.user?.id, id, unit]);
    let entry = this.cache.get(key);
    if (!entry || (!entry.pending && now - entry.time >= (entry.data?.length ? 300000 : 60000))) {
      if (this.cache.size >= 8) this.cache.delete(this.cache.keys().next().value);
      entry = { time: now, pending: true };
      this.cache.set(key, entry);
      this.current = entry;
      this.load(entry, id);
    }
    this.current = entry;
    // Pri obnove stejne rady zustava graf viditelny, dokud neprijdou nova data.
    if (entry.pending && this.displayed === key && !this.$(".plot").hidden) return;
    if (entry.pending || entry.error || !entry.data.length) {
      if (entry.pending) notice(cs ? "Načítám historii…" : "Loading history…");
      else if (entry.error) notice(cs ? "Historie není dostupná" : "History unavailable");
      else notice(cs ? "Zatím bez záznamů" : "No history yet");
      return;
    }
    const stamp = Date.parse(row.last_changed || row.last_updated);
    const value = PowerHistory.watts(row, unit);
    if (Number.isFinite(stamp) && stamp > entry.data.at(-1)[0]) entry.data.push([stamp, value]);
    const signature = [key, lang, title, entry.time, entry.data.length, value, Math.floor(now / 60000)].join(
      "|",
    );
    if (signature === this.signature && !this.$(".plot").hidden) return;
    this.signature = signature;
    this.now = now;
    this.latest = value;
    this.samples = entry.data;
    const locale = cs ? "cs-CZ" : "en-GB";
    const zone = hass.locale?.time_zone === "server" ? hass.config?.time_zone : undefined;
    this.clock = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: zone,
      hourCycle: "h23",
    });
    this.format = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
    const from = now - PowerHistory.span;
    let low = 0,
      high = 0,
      active = false;
    // Recorder uklada zmeny, takze stala hodnota muze platit i delsi dobu.
    // Stavy unknown a unavailable prerusuji krivku.
    const runs = [];
    let run = [];
    for (const [t, w] of [...entry.data, [now, value]]) {
      const x = Math.min(720, Math.max(0, (t - from) / 60000));
      if (active) run.push([x, run.at(-1)[1]]);
      active = w !== null;
      if (active) {
        low = Math.min(low, w);
        high = Math.max(high, w);
        run.push([x, w]);
      } else if (run.length) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    if (!runs.length) {
      notice(cs ? "Zatím bez měření" : "No readings yet");
      return;
    }
    const y = (w) => (59 - (54 * (w - low)) / (high - low || 1)).toFixed(2);
    const base = y(0);
    this.$(".last").hidden = value === null;
    if (value !== null) this.$(".last").style.top = (100 * y(value)) / 64 + "%";
    const paths = runs.map((points) => "M" + points.map(([x, w]) => x.toFixed(2) + " " + y(w)).join("L"));
    this.$(".zero").setAttribute("d", `M0 ${base}H720`);
    this.$(".line").setAttribute("d", paths.join(""));
    this.$(".area").setAttribute(
      "d",
      paths.map((path, i) => `${path}V${base}H${runs[i][0][0].toFixed(2)}Z`).join(""),
    );
    this.$(".times")
      .querySelectorAll("span")
      .forEach((el, i) => {
        setLabel(el, i === 4 ? (cs ? "Teď" : "Now") : this.clock.format(from + (i * PowerHistory.span) / 4));
      });
    this.$(".chart").setAttribute("aria-label", `${title}, ${this.describe(low)} – ${this.describe(high)}`);
    this.displayed = key;
    this.$(".plot").hidden = false;
    this.$("output").hidden = true;
    this.inspect(this.$(".probe").hidden ? null : this.position);
  }

  describe(w) {
    return w == null
      ? "—"
      : Math.abs(w) < 1000
        ? this.format.format(w) + " W"
        : this.format.format(w / 1000) + " kW";
  }

  inspect(at) {
    if (!this.samples) return;
    const probe = this.$(".probe");
    probe.hidden = at === null;
    const pos = (this.position = Math.min(720, Math.max(0, Math.round(at ?? 720))));
    const time = this.now - (720 - pos) * 60000;
    const value = pos === 720 ? this.latest : this.samples.findLast((sample) => sample[0] <= time)?.[1];
    const text = `${this.clock.format(time)} · ${this.describe(value)}`;
    this.$(".chart").setAttribute("aria-valuenow", pos);
    this.$(".chart").setAttribute("aria-valuetext", text);
    probe.style.left = pos / 7.2 + "%";
    probe.classList.toggle("left", pos < 165);
    probe.classList.toggle("right", pos > 555);
    setLabel(probe.querySelector("b"), text);
  }
}
if (!customElements.get("vilmio-power-history")) customElements.define("vilmio-power-history", PowerHistory);

// Ovladani patri vybrane stanici. Zmena stavu sama neposila prikaz.
(() => {
  const tag = "vilmio-evse-detail";
  if (customElements.get(tag)) return;
  const modes = ["eco", "fast", "manual", "plan"];
  const labels = {
    cs: {
      offline: "Nedostupná",
      disconnected: "Spojení s Home Assistantem přerušeno",
      offlineHint: "Stanice neodpovídá.",
      plug: "Připojte auto",
      ready: "Stanice je připravená.",
      charging: "Nabíjí",
      paused: "Pozastaveno",
      stopped: "Zastaveno",
      stopping: "Ukončuji nabíjení",
      fault: "Porucha",
      off: "Vypnuto",
      battery: "Baterie vozu",
      duration: "Doba nabíjení",
      supplied: "Nabito",
      estimate: "Odhad nabité energie",
      limit: "Povolený proud",
      total: "Energie celkem",
      mode: "Režim nabíjení",
      help: {
        eco: "Využívá přebytky z fotovoltaiky, nízký tarif nebo pravidla IoTMeteru.",
        fast: "Nabíjí nejvyšším povoleným proudem, i ze sítě.",
        manual: "Proud nastavíte sami. Stanice nehlídá hlavní jistič domu.",
        plan: "Řídí nabíjení podle času odjezdu a požadované energie v kWh.",
      },
      manualA: "Ruční proud",
      connected: "Vozidlo připojeno",
      away: "Vozidlo odpojeno",
      stop: "Zastavit nabíjení",
      disable: "Zakázat nabíjení",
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
      modes: { eco: "ECO", fast: "FAST", manual: "Ručně", plan: "Plán" },
      history: "Zobrazit historii",
      powerNote: "Bez měření MID je zobrazen horní limit výkonu.",
      changed: "Stav se změnil. Zkontrolujte výběr.",
      save: "Nastavit",
    },
    en: {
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
      supplied: "Charged",
      estimate: "Estimated charge",
      limit: "Current limit",
      total: "Total energy",
      mode: "Charging mode",
      help: {
        eco: "Uses surplus solar power, off-peak rates or the rules set on your IoTMeter.",
        fast: "Uses the maximum allowed current, including grid power.",
        manual: "You set the current. The station does not monitor the main breaker.",
        plan: "Schedules charging based on your departure time and energy target in kWh.",
      },
      manualA: "Manual current",
      connected: "Vehicle connected",
      away: "Vehicle disconnected",
      stop: "Stop charging",
      disable: "Disable charging",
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
      modes: { eco: "ECO", fast: "FAST", manual: "Manual", plan: "Plan" },
      history: "Show history",
      powerNote: "Without a MID meter, the power shown is an upper limit.",
      changed: "State changed. Review your selection.",
      save: "Set",
    },
  };
  const known = (x) => x != null && x !== "" && x !== "unknown" && x !== "unavailable";
  const scalar = (x) => (known(x) && Number.isFinite(Number(x)) ? Number(x) : null);
  const clock = (minutes) =>
    Math.floor(minutes / 60) + " h " + String(minutes % 60).padStart(2, "0") + " min";
  const style = `
 :host{display:block;min-width:0;container-type:inline-size;color:var(--fg,#23475c);background:var(--base,#fff);line-height:1.4;font-size:15px;
 --line:var(--edge,#dce6e9);--red:var(--danger,#a02f1d);--orange:var(--accent,#b7450c);font-variant-numeric:tabular-nums}
 *{box-sizing:border-box}[hidden]{display:none!important}
 .layout{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 6%;align-items:center}
 h2,h3,p{margin:0}h2,h3{font-size:17px;font-weight:650;letter-spacing:-.02em}
 button,input,output{font:inherit;color:inherit}button{background:none;border:0;padding:0;cursor:pointer;touch-action:manipulation}
 button:disabled{cursor:default}
 button:focus-visible,input:focus-visible{outline:2px solid var(--orange,#bc480d);outline-offset:2px}
 button:hover:enabled{background:var(--over,#f1f5f7)}
 .summary{display:flex;justify-content:space-between;align-items:center;gap:12px}
 .reading{border-radius:8px;display:flex;align-items:baseline;gap:6px;margin:6px 0 3px}
 #power{font-size:40px;font-weight:650;letter-spacing:-.05em;line-height:1.2}
 .reading small{font-size:18px;color:var(--muted,#547082)}
 .meta{font-size:13px;color:var(--muted,#547082)}
 #vehicle:before{content:"";display:inline-block;width:7px;height:7px;margin:0 6px 1px 0;border-radius:50%;background:#839aa7}
 #vehicle[data-plugged=true]:before{background:var(--okay,#48735e)}
 #reason,#notice{margin-top:5px;font-size:13px;color:var(--muted,#547082)}
 #notice,#help-manual.manual-active,#caution{color:var(--orange,#934010)}
 .ring{flex:none;width:110px;aspect-ratio:1;border-radius:50%;position:relative;display:grid;place-items:center;
 background:conic-gradient(var(--green,#355c4b) var(--level,0%),var(--line) 0)}
 .ring:before{content:"";position:absolute;inset:7px;border-radius:50%;background:var(--base,#fff)}
 .ring span{display:grid;gap:2px;position:relative;text-align:center;line-height:1.25}
 .ring b{font-size:22px;letter-spacing:-.025em}
 .ring small{color:var(--muted,#547082);max-width:76px;font-size:12px}
 .measurements{grid-column:2;grid-row:1/3}
 .row{display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid var(--line);font-size:14px;padding:11px 0}
 .row span{color:var(--muted,#547082);text-align:left}.row b{font-weight:600;white-space:nowrap}
 .mode-group{grid-column:1/-1}
 .modes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px;margin-top:11px}
 .modes p{margin:8px 2px 0;color:var(--muted,#547082);font-size:13px;line-height:1.45;text-wrap:pretty}
 .modes [aria-pressed=true]+p{color:var(--fg,#23475c);font-weight:510}
 .action{padding:9px 7px;font-size:14px;font-weight:560;border-radius:11px;min-height:44px;background:var(--base,white);border:1px solid var(--line)}
 .modes button{width:100%}
 .modes [aria-pressed=true],.modes [aria-pressed=true]:hover:enabled{color:var(--orange);background:var(--accent-bg,#fff0e6);border-color:var(--orange,#f67b32)}
 .action:disabled:not([aria-pressed=true]){background:var(--panel,#f5f7f8);color:var(--muted,#657b88)}
 #edit{display:flex;gap:10px;align-items:center;margin-top:10px;font-size:14px}
 #edit output{font-weight:620;white-space:nowrap}#amps{min-width:36px;width:100%;accent-color:var(--green,#355c4b)}
 #toggle{grid-column:1;grid-row:2;width:100%}
 .primary{background:var(--solid,#355c4b);color:white;border-color:transparent}
 .primary:hover:enabled{background:#244e3b}
 #error,.fault #status,.fault #reason{color:var(--red)}
 #error{margin-top:12px}
 dialog{position:fixed;inset:0;width:min(410px,calc(100vw - 28px));border-radius:18px;border:1px solid var(--line);
 background:var(--base,white);color:var(--fg,#23475c);padding:23px;margin:auto;box-shadow:0 18px 50px #122f4950}
 dialog::backdrop{background:#11243388}
 dialog p{margin:11px 0;overflow-wrap:anywhere}
 .actions{display:flex;margin-top:20px;gap:12px}.actions button{flex:1}
 @container(max-width:740px){.layout{grid-template-columns:100%;gap:16px}.measurements,#toggle{grid-row:auto;grid-column:auto}
 .modes{grid-template-columns:repeat(2,minmax(0,1fr));gap:15px 14px}.action{font-size:13px}h2{font-size:16px}.ring{width:103px}}
 @container(max-width:345px){.modes{gap:12px 10px}.action{padding-inline:6px;font-size:12px}.row{font-size:13px}
 #power{font-size:33px}.reading small{font-size:16px}#edit label{display:none}.summary{gap:7px}}
 `;
  const template = `<style>${style}</style>
 <div class="layout">
 <section class="summary">
  <div>
   <h2 id="status"></h2>
   <button class="reading" data-history="power"><b id="power"></b><small>kW</small></button>
   <p class="meta"><span id="vehicle"></span><span id="protocol"></span></p>
   <p id="reason"></p>
   <p id="notice"></p>
  </div>
  <div class="ring"><span><b id="number"></b><small id="basis"></small></span></div>
 </section>
 <div class="measurements">
 ${["duration", "session_energy", "allowed_current", "total_energy"].map((k) => `<button class="row" data-history="${k}"><span></span><b></b></button>`).join("")}
 </div>
 <button class="action primary" id="toggle" disabled></button>
 <section class="mode-group" aria-labelledby="modeTitle">
  <h2 id="modeTitle"></h2>
  <div class="modes">${modes.map((k) => `<div><button class="action" disabled data-mode="${k}" aria-describedby="help-${k}"></button><p id="help-${k}"></p></div>`).join("")}</div>
  <div id="edit" hidden><label for="amps"></label><input disabled id="amps" type="range" min="6" step="1"><output for="amps"></output><button class="action" disabled id="save"></button></div>

 </section>
 </div>
 <p id="error" role="alert" hidden></p>
 <dialog aria-labelledby="question" aria-describedby="target caution">
  <h3 id="question"></h3><p id="target"></p><p id="caution" hidden></p>
  <div class="actions"><button class="action" id="cancel" autofocus></button><button class="action primary" id="confirm"></button></div>
 </dialog>`;

  class EvseDetail extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = template;
      this.$ = (s) => this.shadowRoot.querySelector(s);
      this.t = labels.en;
      this.shadowRoot.querySelectorAll("[data-history]").forEach(
        (b) =>
          (b.onclick = () => {
            const k = b.dataset.history;
            const entityId = this.station?.ids[k === "duration" ? "state" : k];
            if (entityId && this.hass?.states?.[entityId])
              this.dispatchEvent(
                new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }),
              );
          }),
      );
      this.shadowRoot
        .querySelectorAll("[data-mode]")
        .forEach((b) => (b.onclick = () => this.ask("mode", b.dataset.mode)));
      this.$("#toggle").onclick = () =>
        this.ask("charging_allowed", this.read("charging_allowed") === "on" ? "off" : "on");
      this.$("#amps").oninput = (e) => {
        this.draft = e.target.valueAsNumber;
        this.text("output", this.draft + " A");
        this.$("#save").disabled = !this.allowed("manual_current", this.draft);
      };
      this.$("#save").onclick = () => this.ask("manual_current", this.draft);
      this.$("#cancel").onclick = () => this.cancel();
      this.$("dialog").oncancel = () => this.cancel();
      this.$("#confirm").onclick = () => this.send();
    }

    set source({ hass, device, lang, readOnly }) {
      if (device?.id !== this.station?.id || !hass || !!readOnly !== this.readOnly || lang !== this.lang)
        this.cancel();
      this.hass = hass;
      this.station = device;
      this.lang = lang === "cs" ? "cs" : "en";
      this.t = labels[this.lang];
      this.readOnly = !!readOnly;
      if (this.request && this.signature() !== this.request.signature) this.request.stale = true;
      this.update();
    }
    disconnectedCallback() {
      this.cancel();
    }
    cancel() {
      this.request = null;
      this.draft = null;
      this.$("dialog").close();
      if (this.hass) this.update();
    }
    text(s, v) {
      const el = this.$(s);
      setLabel(el, v);
    }
    entity(k) {
      return this.hass?.states?.[this.station?.ids[k]];
    }
    read(k) {
      return this.entity(k)?.state;
    }
    offline() {
      return (
        !this.station ||
        this.hass?.connected === false ||
        !known(this.read("state")) ||
        this.read("reason") === "offline"
      );
    }
    fault() {
      return this.read("state") === "fault" || this.read("fault") === "on";
    }
    validCurrent(value) {
      const attrs = this.entity("manual_current")?.attributes;
      const limit = scalar(attrs?.max);
      return (
        known(this.read("manual_current")) &&
        Number.isInteger(limit) &&
        limit >= 6 &&
        limit <= 80 &&
        Number.isInteger(value) &&
        value >= Math.max(6, Number(attrs?.min) || 6) &&
        value <= limit
      );
    }
    allowed(key, value) {
      if (
        !this.isConnected ||
        this.readOnly ||
        this.busy ||
        this.offline() ||
        this.fault() ||
        this.read("fault") !== "off" ||
        this.read("reason") === "off"
      )
        return false;
      const mode = this.read("mode");
      const id = this.station.ids[key];
      const domain = { mode: "select", charging_allowed: "switch", manual_current: "number" }[key];
      const record = this.hass.entities?.[id];
      if (
        !id?.startsWith(domain + ".") ||
        !record ||
        record.device_id !== this.station.id ||
        (record.platform != null && record.platform !== "vilmio") ||
        this.entity(key)?.attributes?.vilmio_role !== key
      )
        return false;
      if (key === "mode") {
        return (
          modes.includes(mode) &&
          modes.includes(value) &&
          mode !== value &&
          this.entity(key).attributes.options?.includes(value) &&
          (value !== "manual" || this.validCurrent(scalar(this.read("manual_current"))))
        );
      }
      if (key === "manual_current") {
        return (
          mode === "manual" &&
          known(this.read(key)) &&
          this.validCurrent(value) &&
          value !== scalar(this.read(key))
        );
      }
      return (
        key === "charging_allowed" &&
        ((this.read(key) === "on" && value === "off") ||
          (this.read(key) === "off" &&
            value === "on" &&
            modes.includes(mode) &&
            (mode !== "manual" || this.validCurrent(scalar(this.read("manual_current"))))))
      );
    }

    connectedCallback() {
      this.update();
    }
    update() {
      const t = this.t;
      const attrs = this.entity("state")?.attributes || {};
      const state = this.read("state"),
        reason = this.read("reason"),
        mode = this.read("mode");
      const plugged = this.read("vehicle_connected") === "on",
        on = this.read("charging_allowed") === "on";
      const offline = this.offline(),
        fault = this.fault();
      const offered = scalar(attrs.offered_current);
      const display = (k) =>
        known(this.read(k)) ? this.hass?.formatEntityState?.(this.entity(k)) || this.read(k) : "";
      let title = display("state"),
        why = display("reason");
      if (offline) {
        title = t.offline;
        why = this.hass?.connected === false ? t.disconnected : t.offlineHint;
      } else if (fault) title = t.fault;
      else if (reason === "off") title = t.off;
      else if (state === "authorization" || reason === "ocpp_auth") title = display("state");
      else if (
        state === "stopping" ||
        (!on && this.read("charging_allowed") === "off" && (offered > 0 || state === "charging"))
      )
        title = t.stopping;
      else if (this.read("charging_allowed") === "off") title = t.stopped;
      else if (state === "free" || this.read("vehicle_connected") === "off") {
        title = t.plug;
        why = t.ready;
      } else if (state === "charging" && offered !== 0) title = t.charging;
      else if (state === "paused" || state === "charging") title = t.paused;
      this.$(".summary").classList.toggle("fault", fault && !offline);
      this.text("#status", title);
      this.text("#reason", why === title ? "" : why);
      this.$("#reason").hidden = !why || why === title;
      this.$(".meta").hidden = offline || !known(this.read("vehicle_connected"));
      this.text("#vehicle", plugged ? t.connected : t.away);
      this.$("#vehicle").dataset.plugged = String(plugged);
      this.text(
        "#protocol",
        plugged && !fault && !offline && attrs.charging_protocol ? " · " + attrs.charging_protocol : "",
      );
      const minutes = scalar(attrs.charging_minutes),
        soc = scalar(this.read("vehicle_soc"));
      const valid = plugged && !offline && !fault,
        battery = valid && soc != null && soc >= 0 && soc <= 100;
      const showTime = valid && !battery && minutes != null && minutes >= 0;
      this.$(".ring").hidden = !(battery || showTime);
      this.$(".ring").style.setProperty("--level", (battery ? soc : 0) + "%");
      this.text(
        "#number",
        battery
          ? soc + " %"
          : showTime
            ? Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0")
            : "",
      );
      this.text("#basis", battery ? t.battery : t.duration);
      const scaled = (key) => {
        const value = scalar(this.read(key)),
          unit = this.entity(key)?.attributes?.unit_of_measurement;
        const scale = (key === "power" ? { W: 0.001, kW: 1, MW: 1000 } : { Wh: 0.001, kWh: 1, MWh: 1000 })[
          unit
        ];
        return !offline && value != null && scale ? value * scale : null;
      };
      const number = (v, d = 2) =>
        v == null ? "—" : v.toLocaleString(this.lang, { minimumFractionDigits: d, maximumFractionDigits: d });
      const power = scaled("power");
      this.text("#power", number(power));
      this.$(".reading small").hidden = power == null;
      this.$(".reading").disabled = !this.entity("power");
      this.$(".reading").title = t.history;
      this.$("#notice").hidden = offline || power == null || attrs.power_measured !== false;
      this.text("#notice", t.powerNote);
      const row = (role, label, value) => {
        const selector = `[data-history="${role}"]`,
          el = this.$(selector);
        el.title = t.history;
        el.disabled = !this.entity(role === "duration" ? "state" : role);
        this.text(selector + " span", label);
        this.text(selector + " b", value);
      };
      const current = numeric(this.entity("allowed_current"), "A");
      const session = scaled("session_energy"),
        total = scaled("total_energy");
      row("duration", t.duration, offline || minutes == null ? "—" : clock(minutes));
      row(
        "session_energy",
        attrs.session_measured === false ? t.estimate : t.supplied,
        session == null ? "—" : number(session) + " kWh",
      );
      row("allowed_current", t.limit, offline || current == null ? "—" : current + " A");
      row("total_energy", t.total, total == null ? "—" : number(total) + " kWh");
      this.text("#modeTitle", t.mode);
      for (const key of modes) {
        const b = this.$(`[data-mode="${key}"]`);
        setLabel(b, t.modes[key]);
        this.text("#help-" + key, t.help[key]);
        b.setAttribute("aria-pressed", String(key === mode));
        b.disabled = !this.allowed("mode", key);
      }
      const manual = scalar(this.read("manual_current")),
        range = this.entity("manual_current")?.attributes;
      const amps = this.$("#amps");
      if (manual !== this.manual || !this.allowed("manual_current", this.draft)) this.draft = null;
      this.manual = manual;
      this.$("#edit").hidden = mode !== "manual" || this.readOnly || !this.validCurrent(manual);
      this.text("#edit label", t.manualA);
      amps.setAttribute("aria-label", t.manualA);
      amps.min = Math.max(6, Number(range?.min) || 6);
      amps.max = scalar(range?.max) || 6;
      amps.value = this.draft ?? manual ?? 6;
      amps.disabled =
        this.$("#edit").hidden ||
        offline ||
        fault ||
        this.busy ||
        reason === "off" ||
        this.read("fault") !== "off";
      this.text("output", (this.draft ?? manual ?? "—") + " A");
      this.text("#save", t.save);
      this.$("#save").disabled = !this.allowed("manual_current", this.draft);
      this.$("#help-manual").classList.toggle("manual-active", mode === "manual");
      const toggle = this.$("#toggle");
      toggle.disabled = !this.allowed("charging_allowed", on ? "off" : "on");
      this.text(
        "#toggle",
        this.busy
          ? t.pending
          : offline || !known(this.read("charging_allowed"))
            ? t.unavailable
            : this.readOnly
              ? on
                ? t.permitted
                : t.locked
              : toggle.disabled
                ? t.unavailable
                : on
                  ? plugged && state === "charging" && offered !== 0
                    ? t.stop
                    : t.disable
                  : t.resume,
      );
      if (this.lastError !== this.signature()) this.$("#error").hidden = true;
    }
    signature() {
      return JSON.stringify([
        this.station?.id,
        this.station?.ids,
        this.hass?.connected,
        this.readOnly,
        this.read("state"),
        this.read("reason"),
        this.read("fault"),
        this.read("vehicle_connected"),
        this.read("mode"),
        this.read("charging_allowed"),
        this.read("manual_current"),
        this.entity("manual_current")?.attributes?.min,
        this.entity("manual_current")?.attributes?.max,
      ]);
    }
    ask(key, value) {
      if (this.request || !this.allowed(key, value)) return;
      const t = this.t;
      const manual =
        key === "manual_current" || value === "manual" || (value === "on" && this.read("mode") === "manual");
      const question =
        key === "mode"
          ? t.change + " → " + t.modes[value]
          : key === "manual_current"
            ? t.manualA + " → " + value + " A"
            : this.$("#toggle").textContent;
      this.text("#question", question + "?");
      this.text(
        "#target",
        this.station.name + (manual && key !== "manual_current" ? " · " + this.manual + " A" : ""),
      );
      this.text("#caution", t.manualWarning);
      this.$("#caution").hidden = !manual;
      this.text("#confirm", t.confirm);
      this.text("#cancel", t.cancel);
      this.$("#error").hidden = true;
      this.request = { key, value, signature: this.signature() };
      this.$("dialog").showModal();
    }
    error(message) {
      this.lastError = this.signature();
      this.text("#error", message);
      this.$("#error").hidden = false;
    }
    async send() {
      if (!this.request || !this.$("dialog").open || this.busy) return;
      const { key, value, signature, stale } = this.request;
      this.request = null;
      this.$("dialog").close();
      const button = this.$(
        key === "mode" ? `[data-mode="${value}"]` : key === "manual_current" ? "#save" : "#toggle",
      );
      const changed =
        stale ||
        this.signature() !== signature ||
        button.disabled ||
        (key === "manual_current" && value !== this.draft) ||
        !this.allowed(key, value);
      this.draft = null;
      if (changed) {
        this.update();
        this.error(this.t.changed);
        return;
      }
      const [domain, service, data] = {
        mode: ["select", "select_option", { option: value }],
        manual_current: ["number", "set_value", { value }],
        charging_allowed: ["switch", value === "on" ? "turn_on" : "turn_off", {}],
      }[key];
      const stationId = this.station.id;
      this.busy = true;
      this.update();
      try {
        await this.hass.callService(domain, service, { entity_id: this.station.ids[key], ...data });
      } catch {
        if (stationId === this.station?.id) this.error(this.t.failed);
      } finally {
        this.busy = false;
        this.update();
      }
    }
  }
  customElements.define(tag, EvseDetail);
})();

// Kresba domu obsahuje pouze mistni SVG.
const C2_ART = {
  meter: `<g class="meter-face" stroke="var(--art-outline)" fill="var(--housing)" stroke-width="2.85">
    <rect x="-17.5" y="-26" width="35" height="52" rx="3.8"/>
    <rect x="-21.3" y="-15.8" width="42.6" height="31.6" rx="4.3"/>
    <rect x="-14" y="-8.1" width="28" height="16.2" rx="2.4" fill="var(--display)" stroke="var(--bezel)" stroke-width="1.85"/>
    <path d="M-7.5 0h15" stroke="var(--signal)" stroke-width="3.8"/>
    </g>`,
  pv: `<g stroke="var(--art-outline)" fill="var(--housing)" stroke-width="2.9">
    <rect x="-20.4" y="-25.4" width="40.8" height="50.8" rx="5.6"/>
    <rect x="-14.6" y="-7.6" width="29.2" height="15.2" rx="1.2" fill="var(--display)" stroke="var(--bezel)" stroke-width="1.75"/>
    <path stroke="var(--signal)" stroke-width="2.8" fill="none" d="M-9 1q2-6 4 0t4 0 4 0 4 0"/>
    </g>`,
  ev: `<g class="wallbox" stroke="var(--art-outline)" fill="var(--housing)" stroke-width="2.85">
    <rect x="7" y="22" width="7" height="11" rx="2" fill="var(--art-outline)" stroke="none"/>
    <rect class="shell" x="-22" y="-26" width="44" height="52" rx="7.5" stroke-width="3"/>
    <path class="status-led" d="M-10 -16.8H10" stroke="var(--signal)" stroke-width="3.35"/>
    <path class="bolt" d="M2.4 -9.5L-8 4.7H-1.6L-3.6 15.8L8.4 0.6H1Z" stroke="none" fill="var(--art-outline)"/>
    </g>`,
  house: `<path d="M18 367H746" stroke="var(--art-sky,#b4c6cf)" stroke-width="1.85"/>
    <path d="M104 377h62m-71 0h-4m487 0h119" stroke="var(--art-trim,#d0dfe6)" stroke-width="1.35"/>
    <path d="M210 366V136L358 46Q361 44 364 46L512 136V366Z" stroke="var(--art-outline,#25475b)" stroke-width="3" fill="var(--art-house,#e7f0f5)"/>`,
  clouds: `<path transform="translate(141 126) scale(.49)" d="M0 0h17a13 13 0 0 1 14 -11a21 21 0 0 1 40 -1Q87 -14 89 0h18m8 0h5" stroke="var(--art-sky,#b4c6cf)" stroke-width="1.65"/>
    <path transform="translate(494 80) scale(.42)" d="M0 0h17a13 13 0 0 1 14 -11a21 21 0 0 1 40 -1Q87 -14 89 0h18m8 0h5" stroke="var(--art-sky,#b4c6cf)" stroke-width="1.65"/>`,
  sun: `<g transform="translate(380 -22)">
    <circle r="22" fill="#fb7c30"/>
    <g class="rays" stroke="#f67b32" stroke-width="3">
    <path transform="rotate(0)" d="M0 -32V-41"/>
    <path transform="rotate(30)" d="M0 -32V-37"/>
    <path transform="rotate(60)" d="M0 -32V-37"/>
    <path transform="rotate(90)" d="M0 -32V-41"/>
    <path transform="rotate(120)" d="M0 -32V-37"/>
    <path transform="rotate(150)" d="M0 -32V-37"/>
    <path transform="rotate(180)" d="M0 -32V-41"/>
    <path transform="rotate(210)" d="M0 -32V-37"/>
    <path transform="rotate(240)" d="M0 -32V-37"/>
    <path transform="rotate(270)" d="M0 -32V-41"/>
    <path transform="rotate(300)" d="M0 -32V-37"/>
    <path transform="rotate(330)" d="M0 -32V-37"/>
    </g>
    </g>`,
  pole: `<g transform="translate(53 360) scale(.89)" stroke="var(--art-outline,#25475b)">
    <path d="M-4 0L-2 -147h4L4 0Z" stroke-width="2.5" fill="var(--art-trim,#d0dfe6)"/>
    <path d="M-34 -135H34M-26 -115H26M-25 -135l22 17m28 -17L3 -118" stroke-width="3.2"/>
    <path transform="translate(-30 -135)" d="M0 0V-8m-3 3h6m-5 -3h4" stroke-width="2.7"/>
    <path transform="translate(30 -135)" d="M0 0V-8m-3 3h6m-5 -3h4" stroke-width="2.7"/>
    <path transform="translate(-21 -115)" d="M0 0V-8m-3 3h6m-5 -3h4" stroke-width="2.7"/>
    <path transform="translate(21 -115)" d="M0 0V-8m-3 3h6m-5 -3h4" stroke-width="2.7"/>
    <rect x="-11" y="-95" width="22" height="32" rx="3" fill="var(--art-window,white)" stroke-width="2.4"/>
    <path d="M1 -90l-7 12h6l-1 9l8 -13H1Z" stroke="none" fill="var(--art-outline,#25475b)"/>
    </g>
    <path d="M42 362h22M44 367h18" stroke="var(--art-outline,#25475b)" stroke-width="1.9"/>`,
  panels: `<g transform="translate(401 37) rotate(31) scale(.96) skewX(-11)">
    <rect width="156" height="60" rx="2" fill="var(--art-window,white)" stroke="var(--art-outline,#25475b)" stroke-width="2.1"/>
    <g class="cells">
    <rect x="3" y="3" width="23" height="16.5" rx="1"/>
    <rect x="3" y="22" width="23" height="16.5" rx="1"/>
    <rect x="3" y="41" width="23" height="16.5" rx="1"/>
    <rect x="28.5" y="3" width="23" height="16.5" rx="1"/>
    <rect x="28.5" y="22" width="23" height="16.5" rx="1"/>
    <rect x="28.5" y="41" width="23" height="16.5" rx="1"/>
    <rect x="54" y="3" width="23" height="16.5" rx="1"/>
    <rect x="54" y="22" width="23" height="16.5" rx="1"/>
    <rect x="54" y="41" width="23" height="16.5" rx="1"/>
    <rect x="79.5" y="3" width="23" height="16.5" rx="1"/>
    <rect x="79.5" y="22" width="23" height="16.5" rx="1"/>
    <rect x="79.5" y="41" width="23" height="16.5" rx="1"/>
    <rect x="105" y="3" width="23" height="16.5" rx="1"/>
    <rect x="105" y="22" width="23" height="16.5" rx="1"/>
    <rect x="105" y="41" width="23" height="16.5" rx="1"/>
    <rect x="130.5" y="3" width="23" height="16.5" rx="1"/>
    <rect x="130.5" y="22" width="23" height="16.5" rx="1"/>
    <rect x="130.5" y="41" width="23" height="16.5" rx="1"/>
    </g>
    </g>`,
  lamp: `<g transform="translate(361 136)" stroke="var(--art-outline)" stroke-width="2.55">
    <path class="bulb" d="M-8 12C-8 6 -15 5 -15 -3.2A15 15 0 0 1 15 -3.2C15 5 8 6 8 12V13H-8Z" fill="var(--art-house)"/>
    <path d="M-7.6 18H7.6M-4.1 22.8H4.1"/>
    <path class="filament" d="M-5 -3 0 2 5 -3 M0 2V8.6" stroke="var(--signal)" stroke-width="3"/>
    <path class="light-rays" d="M0 -26V-32M-21 -3H-27 M21 -3H27 M-14.9 -18L-19.5 -22.5 M14.9 -18L19.5 -22.5"/>
    </g>`,
  boiler: `<g class="solar-equipment" transform="translate(409 262)" stroke="var(--art-outline,#25475b)">
    <g fill="var(--art-trim,#e1e9ed)" stroke-width="1.95">
    <rect x="-19.1" y="46" width="6.6" height="14" rx="1.55"/>
    <rect x="12.5" y="46" width="6.6" height="14" rx="1.55"/>
    </g>
    <path d="M-30.5 -42C-30.5 -51.4 30.5 -51.4 30.5 -42V44C30.5 54.2 -30.5 54.2 -30.5 44Z" stroke-width="2.22" fill="var(--art-window,#fffefa)"/>
    <path d="M18.5 -46.6Q26 -46 29.35 -42V43.5Q27 47.6 18.5 48.5Z" stroke="none" fill="var(--art-trim,#e8eef0)"/>
    <path class="hot-water" d="M-29 -15Q-14 -19 0 -15T29 -15V37C29 46 -29 46 -29 37Z" stroke="none" fill="#ffb479"/>
    <path d="M-30.5 -35.6C-30.5 -44.3 30.5 -44.3 30.5 -35.6M-30.5 38C-30.5 46.7 30.5 46.7 30.5 38" stroke-width="1.75"/>
    <path d="M-3.5 -8V-24A3.5 3.5 0 0 1 3.5 -24V-8A6 6 0 1 1 -3.5 -8Z" stroke-width="1.9" fill="var(--art-window,white)"/>
    <circle cy="-3.1" r="3.25" fill="var(--art-outline,#365f7a)" stroke="none"/>
    <path d="M0 -4V-18" stroke="var(--art-outline,#365f7a)" stroke-width="2.45"/>
    <path d="M8 -23h5.5M8 -18h3.5M8 -13h5.5" stroke-width="1.85"/>
    <path d="M0 12C-1 13.9 -7.5 21.3 -7.5 26.6A7.5 7.5 0 0 0 7.5 26.6C7.5 21.3 1 13.9 0 12Z" stroke-width="1.9" fill="var(--art-window,white)"/>
    <path d="M-4.1 26.2q.4 3.5 3.8 4.1" stroke-width="1.5"/>
    </g>`,
  car: `<g class="car-body" transform="translate(570 363) scale(.9)" fill="var(--art-outline)" stroke="var(--art-outline)">
    <path d="M2 -32L12 -58Q16 -67 31 -68C60 -71 87 -71 105 -68Q117 -66 145 -44L172 -38Q188 -34 192 -24L194 -12Q194 -7 185 -7H11Q1 -7 1 -15Z" stroke-width="3" fill="var(--housing)"/>
    <path d="M17 -46L23 -59Q25 -62 35 -63L57 -64V-45ZM63 -64L91 -64Q104 -64 111 -59L131 -44L63 -45Z" fill="var(--glass)" stroke-width="2.55"/>
    <path d="M8 -38h11l3 5H7M174 -28l-6 -5L183 -30l4 5Z" fill="var(--headlight)" stroke="var(--headlight)" stroke-width="1.7"/>
    <path d="M79 -40h10m27 0h9M57 -12H133" stroke-width="2.05"/>
    ${[39, 154]
      .map(
        (x) => `<circle cx="${x}" cy="-14" r="17" fill="var(--glass)" stroke-width="2.7"/>
    <circle cx="${x}" cy="-14" r="11.8" fill="var(--housing)" stroke="var(--bezel)" stroke-width="1.75"/>
    <circle cx="${x}" cy="-14" r="5.5" stroke="none"/>`,
      )
      .join("")}
    <circle cx="9" cy="-26" r="4" fill="var(--housing)" stroke-width="1.5"/>
    </g>
    <path d="M569 340h9" stroke="var(--art-outline)" stroke-width="5.3"/>`,
};

// Stejne symboly pro vyber zarizeni a zobrazeni v dome.
const DEVICE_ART = {
  pump: `<g stroke="var(--art-outline,#24485d)" stroke-width="2.9" stroke-linejoin="round" stroke-linecap="round">
 <path d="M-39 27v7h13v-7m50 0v7h13v-7" fill="var(--art-trim,#dbe8ed)"/>
 <rect x="-49" y="-30" width="98" height="57" rx="6" fill="var(--art-window,#fffefa)"/>
 <path d="M22-29v55" stroke="var(--art-wire,#688799)" stroke-width="2"/>
 <g transform="translate(-13 -1.5)"><circle r="22.4" fill="var(--art-trim,#e1eef2)"/>
 <g class="rotor" fill="var(--art-device,#355c4b)" stroke="none">${[0, 90, 180, 270].map((a) => `<path transform="rotate(${a})" d="M-1 -2Q-8 -14 -5 -17Q1 -22 9 -15Q11 -12 3 -2Z"/>`).join("")}</g>
 <circle r="4.3" fill="var(--art-window,white)" stroke-width="2.2"/></g>
 <path d="M29 -4h12M29 2h12M29 8h12M29 14h12" stroke="var(--art-wire,#688799)" stroke-width="2.5"/>
 <path d="M30 -17h8" stroke="var(--signal)" stroke-width="4"/></g>`,
  boiler: `<g transform="translate(-409 -266)">${C2_ART.boiler}</g>`,
  meter: `<g transform="scale(1.35)">${C2_ART.meter}</g>`,
  ev: `<g transform="scale(1.24)">${C2_ART.ev}</g>`,
  pv: `<g transform="scale(1.35)">${C2_ART.pv}</g>`,
  main: `<g stroke="var(--art-outline,#25475b)" stroke-width="3.2" fill="var(--art-house,#e7f0f5)">
    <path d="M-33 29V-10L0-32L33-10V29Z"/>
    <g transform="translate(0 6) scale(.8) translate(-361 -136)">${C2_ART.lamp}</g>
  </g>`,
  other: `<g stroke="var(--art-outline,#25475b)" stroke-width="3.2" fill="var(--art-house,#e7f0f5)"><path d="M-15-13v-21m30 21v-21M0 16v18"/><path d="M-25-13h50v10a25 25 0 0 1-50 0Z" fill="var(--art-window,#fff)"/><path fill="var(--art-device,#355c4b)" stroke="none" d="M4 -9-9 5h8l-3 10L10-2H0Z"/></g>`,
};

function deviceIcon(type, size = 44) {
  const shape = Object.hasOwn(DEVICE_ART, type) ? DEVICE_ART[type] : DEVICE_ART.other;
  const px = Number.isFinite(size) && size > 0 ? size : 44;
  const view = type === "boiler" ? "-80 -80 160 160" : "-54 -54 108 108";
  return `<svg aria-hidden="true" width="${px}" height="${px}" viewBox="${view}" stroke-linecap="round"
           stroke-linejoin="round" fill="none">${shape}</svg>`;
}

// Kratke popisky stavu vedle stanice. Podrobny duvod je na zalozce EVSE.
function stationLabel(status, cs) {
  const labels = {
    offline: "Offline",
    fault: cs ? "Porucha" : "Fault",
    off: cs ? "Vypnuto" : "Off",
    waiting: cs ? "Čeká" : "Waiting",
    stopping: cs ? "Končí" : "Stopping",
    paused: cs ? "Pauza" : "Paused",
    charging: cs ? "Nabíjí" : "Charging",
    connected: cs ? "Připojeno" : "Connected",
    ready: cs ? "Připravena" : "Ready",
  };
  return labels[status];
}

function stationTag(status, cs) {
  return `<button type="button" class="energy-tag" data-tab="ev">
    <span>${cs ? "Stanice" : "Station"} <svg aria-hidden="true" width="12" height="14" viewBox="0 0 12 14" stroke="currentColor"
      fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M3.5 2L8.5 7 3.5 12"/></svg></span>
    <strong>${stationLabel(status, cs)}</strong>
  </button>`;
}

const wire = (path, active = false, backward = false, arrows = "", cable = false) =>
  `<path stroke="var(--art-wire)" stroke-width="${cable ? 3.4 : 3.1}" d="${path}"/>` +
  (active
    ? `<path d="${path}" class="pulse${backward ? " back" : ""}"/>` +
      (arrows ? `<path d="${arrows}" stroke="var(--signal)" stroke-width="3"/>` : "")
    : "");

function standaloneStation(status, plugged, charging, session, cs) {
  const art = C2_ART;
  const liveCar = `<g transform="translate(143 173) scale(1.38) translate(-570 -363)">${art.car}</g>`;
  const cable = wire(
    "M86.5 92V136C86.5 171 116 171 119 151Q120 141 131 141H148",
    charging,
    false,
    "M82 116l4.5 5 4.5-5",
    true,
  );
  return `<div class="scene solo-v2" data-station="${status}" data-car="${plugged}">
      <div class="soloart">
      <svg class="drawing" aria-hidden="true" viewBox="0 0 ${plugged ? 412 : 150} 201" stroke-linecap="round" stroke-linejoin="round" fill="none">
       <path d="M11 178H${plugged ? 400 : 139}M31 187h37m9 0h6${plugged ? "m201 0h86" : ""}" stroke="var(--art-sky,#aebfc8)" stroke-width="2"/>
       <g stroke="var(--art-outline)" fill="var(--housing)" stroke-width="2.65">
        <path d="M62 88H78V171H62Z"/><path d="M54 171H86L90 177H50Z"/>
       </g>
       <g transform="translate(70 52) scale(1.5)">${art.ev}</g>
       ${plugged ? cable + liveCar : '<path d="M86 100V129C86 156 112 157 112 135V86q0-12-10-12" stroke="var(--art-wire)" stroke-width="3.6"/><path d="M104 71h5v7h-5z" fill="var(--art-outline)"/>'}
      </svg></div>
      ${stationTag(status, cs)}
      ${session}
    </div>`;
}

function heaterTag(power, lang) {
  const label = lang === "cs" ? "Ohřev vody" : "Water heating";
  const value = Number.isFinite(power) ? powerHtml(power, lang) : "—";
  const readable = Number.isFinite(power)
    ? value.replace("<small>", " ").replace("</small>", "")
    : lang === "cs"
      ? "Nedostupné"
      : "Unavailable";
  const drop = `<svg aria-hidden="true" viewBox="0 0 16 21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.5C6 5 1.7 9.5 1.7 13a6.3 6.3 0 1 0 12.6 0C14.3 9.5 10 5 8 1.5Z"/><path d="M5 13q.15 2.45 2.6 3.1"/></svg>`;

  return `<button type="button" class="heater-watts" data-tab="pv" title="${label}" aria-label="${label} · ${readable}">
      ${drop}<strong>${value}</strong></button>`;
}

// Vykony jsou v kW. Bilanci site meri pouze elektromer.
function drawing(d, tab, lang) {
  const cs = lang === "cs";
  const num = (v, unit) => powerHtml(v, lang, unit);
  const art = C2_ART;
  const panel = d.pv && d.panel;
  const plugged = d.ev && d.online && d.plugged;
  const charging = plugged && d.station === "charging" && d.draw !== 0;
  const heating = d.pv && Number.isFinite(d.water) && d.water > 0;
  const grid = d.meter && Number.isFinite(d.grid) ? d.grid : null;
  const flow = grid === null ? "offline" : grid < 0 ? "export" : grid > 0 ? "import" : "idle";
  const direction = {
    import: cs ? "Odběr ze sítě" : "Grid import",
    export: cs ? "Dodávka do sítě" : "Grid export",
    idle: cs ? "Bez toku" : "No flow",
    offline: cs ? "Síť" : "Grid",
  };
  const load = d.load;
  const slot = !load && d.slot;
  const compact = !!(d.pv && (load || slot));
  const powered = Number.isFinite(load?.power) && load.power > 0;
  const name = String(load?.name || (cs ? "Spotřebič" : "Appliance")).replace(
    /[&<>"']/g,
    (c) => `&#${c.charCodeAt(0)};`,
  );
  const names = { meter: "IoTMeter", pv: "PVRouter", ev: "EVSE", load: name };
  const addLabel = cs ? "Přidat měření v domě" : "Add a meter to this house";
  const add = slot
    ? `<button type="button" class="hit add" data-add="true" aria-label="${addLabel}" title="${addLabel}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`
    : "";
  const target = (type, key = type) =>
    `<button type="button" class="hit ${key}" data-tab="${type}"
       aria-label="${cs ? "Otevřít" : "Open"} ${names[type]}" title="${names[type]}"></button>`;
  const callout = (role, side, title, value, unit = "kW", estimated = false) => {
    const display = Number.isFinite(value)
      ? (estimated ? "≈ " : "") + num(value, unit)
      : cs
        ? "Nedostupné"
        : "Unavailable";
    return `<button type="button" class="callout ${side}" data-tab="${role}">
      <span class="label">${plus}${title}</span>
      <b class="${Number.isFinite(value) ? "" : "missing"}">${display}</b>
    </button>`;
  };
  const left = d.meter
    ? callout("meter", "net", direction[flow], grid === null ? null : Math.abs(grid))
    : d.ev && !d.pv && plugged && Number.isFinite(d.charged)
      ? callout("ev", "net", cs ? "Nabito v relaci" : "This session", d.charged, "kWh", d.estimateEnergy)
      : "";
  const evPower = d.online && Number.isFinite(d.draw) ? d.draw : null;
  let right = "";
  if (d.standalone) return standaloneStation(d.station, plugged, charging, left, cs);
  const together = !!(d.pv && d.ev);
  if (d.ev) right = stationTag(d.station, cs);
  else if (d.pv) right = callout("pv", "aux", cs ? "Ohřev vody" : "Water heating", d.water);
  else if (load) right = callout("load", "aux", `<span class="load-label">${name}</span>`, load.power);
  else if (d.meter && Number.isFinite(d.todayImport))
    right = callout("meter", "aux", cs ? "Odběr dnes" : "Import today", d.todayImport, "kWh");

  const device = (type, x, offline) => {
    const station = type === "ev";
    const w = station ? 58 : 56;
    const h = station ? 65 : 66;
    const outline =
      tab === type
        ? `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${type === "meter" ? 7 : 10}"
          fill="none" stroke="var(--bezel)" stroke-width="1.75"/>`
        : "";
    return `<g transform="translate(${x} 262) scale(${station ? 1.05 : 1})">
      ${outline}<g opacity="${offline && !station ? 0.48 : 1}">${art[type]}</g>
    </g>`;
  };
  const gridMarks =
    flow === "export"
      ? "M135 320.9l-4.7 4.1 4.7 4.1M206 214l4 4.7 4-4.7"
      : "M130 320.9l4.7 4.1-4.7 4.1M206 218l4-4.7 4 4.7";
  const out = flow === "export";
  const meter = d.meter ? art.pole + wire("M57 325H210V187H314", !!grid, out, gridMarks) : "";
  // Strecha je ilustracni. Regulator neudava vyrobu elektrarny.
  const solar = panel ? wire("M452 98V178Q452 187 443 187") + art.panels : "";
  // V dome se dvema okruhy jsou regulator a jeho zasobnik vedle mereneho spotrebice.
  const regulatorX = compact ? 368 : 314;
  const heaterX = compact ? 438 : 409;
  const boiler = d.pv
    ? `<circle cx="${regulatorX}" cy="187" r="4" fill="var(--art-wire,#688296)"/>` +
      wire(`M${regulatorX} 187V244`, heating, false, `M${regulatorX - 4.1} 213l4.1 4.7 4.1 -4.7`) +
      wire(
        `M${regulatorX + 15} 262H${heaterX - 28}`,
        heating,
        false,
        `M${(regulatorX + heaterX) / 2 - 5} 257.9l4.7 4.1 -4.7 4.1`,
      ) +
      device("pv", regulatorX, !Number.isFinite(d.water)) +
      (compact
        ? `<g transform="translate(${heaterX} 262) scale(.87) translate(-409 -262)">${art.boiler}</g>`
        : art.boiler)
    : "";
  let appliance = "";
  if (load) {
    const x = compact ? 286 : 361;
    const role = ["pump", "boiler"].includes(load.role) ? load.role : "other";
    const scale = compact ? 0.79 : 1;
    const top = { pump: 30, boiler: 52, other: 34 }[role];
    const [w, h] = { pump: [112, 78], boiler: [76, 122], other: [66, 83] }[role];
    const outline =
      tab === "load"
        ? `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="10" stroke="var(--bezel)" stroke-width="1.75"/>`
        : "";
    appliance =
      wire(`M${x} 187V${271 - top * scale}`, powered, false, `M${x - 5} 202l5 5 5 -5`) +
      `<circle cx="${x}" cy="187" r="4" fill="var(--art-wire,#688296)"/>
      <g class="sub-load" data-running="${powered}" transform="translate(${x} 271) scale(${scale})">
        ${outline}<g opacity="${Number.isFinite(load.power) ? 1 : 0.48}">${DEVICE_ART[role]}</g>
      </g>`;
  }
  const station = d.ev
    ? wire("M443 187H512V243", charging, false, "M508 207l4 4.7 4-4.7") + device("ev", 512, !d.online)
    : "";
  const car = plugged
    ? wire(
        "M523 296V337C523 355 540 358 547 346C551 339 555 340 578 340",
        charging,
        false,
        "M519 316l4 4.7 4-4.7",
        true,
      ) + art.car
    : "";
  const branch =
    (d.meter || d.pv ? wire("M314 187H361", d.meter ? !!grid : heating, out) : "") +
    (d.ev || panel ? wire("M361 187H443", charging && !out) : compact ? wire("M361 187H368") : "");

  const sun = !panel
    ? ""
    : together
      ? `<g class="sun-position" transform="translate(250 58) scale(.8) translate(-380 22)">${art.sun}</g>`
      : art.sun;
  return `<div class="scene" data-pv-ev="${together}" data-station="${d.station}" data-solar="${!!panel}" data-compact="${compact}" data-flow="${flow}" data-heat="${!!heating}">
    <div class="diagram">
      <svg class="drawing" aria-hidden="true" viewBox="0 -76 760 460" stroke-linecap="round"
           stroke-linejoin="round" fill="none">
        ${art.house}${art.clouds}${sun}${meter}
        ${wire("M361 187V159")}${branch}${solar}${art.lamp}
        ${d.meter ? device("meter", 210, grid === null) : ""}${appliance}${boiler}${station}${car}
      </svg>
      ${!d.meter && d.ev && d.pv ? callout("ev", "net", "EVSE", evPower, "kW", d.estimated) : left}${right}
      ${d.meter ? target("meter") : ""}
      ${load ? target("load", load.role === "boiler" ? "load tank" : "load") : add}
      ${d.pv ? target("pv") + target("pv", "boiler") : ""}
      ${d.ev ? target("ev") : ""}${plugged ? target("ev", "car") : ""}
      ${together ? heaterTag(d.water, lang) : ""}
    </div>
  </div>`;
}

const style = `
:host{display:block;min-width:0;container:vilmio / inline-size;--ha-card-border-width:0;--fg:#23475c;--muted:#547082;--edge:#dce6e9;--accent:#bb480d;--green:#355c4b;--panel:#f2f6f7;--over:#e6eef1;--base:white;font-family:var(--ha-font-family-body,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif);font-variant-numeric:tabular-nums;color-scheme:light;
 --signal:#f67b32;--housing:#e7edf1;--display:#1d3443;--glass:#c0d3de;--bezel:#657785;
 --art-outline:#355064;--art-house:#e6eef2;--art-wire:#6d8491;--headlight:#415a67;
 --tag-bg:#ffeddf;--tag-hover:#ffe2cc;--tag-text:#a34009;--tag-label:var(--fg)}
vilmio-appearance:not(:defined){display:none}
:host([data-theme=dark]){
 color-scheme:dark;--fg:#f3f4f4;--muted:#b9bfc2;--base:#1c1c1c;--scene:#1c1c1c;
 --panel:#2b2c2d;--over:#363839;--selected:#45494b;--grid-line:#414345;
 --input-edge:#626568;--edge:#3b3d3f;--green:#d2dcd7;--green-bg:#20372c;--solid:#284f3d;
 --sage-graph:#65c59c;--blue-graph:#71a9d8;--danger:#ffaca3;--okay:#b7c3ce;
 --art-outline:#b7c3ce;--art-device:var(--art-outline);--art-window:#1b2024;--art-trim:#54626d;
 --art-house:#25292d;--art-wire:#687c8a;--art-sky:#596771;
 --housing:#20282f;--display:#12191f;--glass:var(--display);--bezel:#718391;--headlight:#d9e1e6;
 --water:#70b7d7;--accent:#ff9958;--accent-bg:#443326;
 --tag-bg:#392a22;--tag-hover:#4b3324;--tag-text:var(--signal);--tag-label:#f5ece5
}
vilmio-appearance[data-theme=dark]{background:#313131;color:#f1f1f1}
*{box-sizing:border-box}
[hidden]{display:none!important}
ha-card{display:block;background:var(--base);color:var(--fg);font-size:15px;line-height:1.38;border:1px solid var(--edge);border-radius:18px;overflow:hidden}
button,select{font:inherit;color:inherit;cursor:pointer;background:transparent;padding:0;border:0;touch-action:manipulation}
button:hover:not(:disabled),select:hover{background:var(--over,#edf3f4)}
button:disabled{cursor:default}
button:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
h2,h3,p{margin:0;color:var(--fg);line-height:1.3}
h2{font-size:24px;letter-spacing:-.7px;font-weight:680}
h3{font-size:17px;font-weight:650;letter-spacing:-.03em}
b,strong{font-weight:620}
small{font-weight:500;letter-spacing:0;color:var(--muted);font-size:.77em;margin-left:.24em}
a{color:var(--green)}
svg{display:block}
.between,.apphead,.tools,.btn,.label,.picker{display:flex;align-items:center;gap:8px}
.between,.apphead{justify-content:space-between}
.apphead{padding:14px 28px;border-bottom:1px solid var(--edge)}
.apphead .heading{display:flex;align-items:center;gap:6px;flex:none}
#menu{display:none;place-items:center;width:40px;height:40px;margin-left:-8px;border-radius:10px}
:host([panel-mode]) #menu{display:grid}
#manage,#add-device{flex:none}
.tools,.picker{min-width:0}
.tools{font-size:14px;color:var(--fg);font-weight:560}
#single{max-width:35cqw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.btn,.picker,dialog select,.subdevice{background:var(--panel);border-radius:10px;font-size:14px;font-weight:560}
.picker{position:relative}
.btn,dialog select,.subdevice{padding:11px 14px}
.picker:after{content:"";position:absolute;right:13px;width:6px;height:6px;transform:rotate(45deg);border:solid currentColor;border-width:0 1.6px 1.6px 0;margin-top:-3px;pointer-events:none}
#meter{appearance:none;min-width:0;padding:11px 32px 11px 13px;border-radius:10px;max-width:36cqw;text-overflow:ellipsis}
#manage{display:flex;align-items:center;gap:6px;padding:10px;background:transparent;color:var(--green);border-radius:9px}
#manage:hover{background:var(--panel)}
.plus{display:inline-grid;place-items:center;position:relative;border:1.75px solid currentColor;width:1.12em;height:1.12em;flex:none;border-radius:100%}
.plus:after,.plus:before{content:"";width:55%;height:2px;position:absolute;border-radius:2px;background:currentColor}
.plus:after{transform:rotate(90deg)}
#empty{padding:24px}
.graphic{padding:0 30px;background:var(--scene,#fdfcf9);border-bottom:1px solid var(--edge)}
nav{display:flex;max-width:795px;margin:auto}
nav button{min-width:0;flex:1;padding:10px 3px 16px}
nav button:hover:not(:disabled){background:var(--over,#f6f3ed)}
nav .label{font-size:20px;justify-content:center;letter-spacing:-.01em;font-weight:610}
nav b{display:block;margin-top:6px;font-size:16px;font-weight:550;letter-spacing:-.01em;color:var(--fg)}
nav small{font-size:.91em;color:inherit}
.activity{color:var(--muted);font-weight:460}
nav [aria-selected=true]{box-shadow:inset 0 -3px #f67b32;color:var(--accent)}
#detail{padding:22px 33px}
.subdevice{display:block;margin:0 0 15px auto;max-width:100%}
.metrics{display:grid;grid-template-columns:1fr 1fr;gap:6%}
.metrics section{min-width:0}
.state,.bottom b{display:flex;align-items:center;gap:6px;font-size:14px}
.state{color:var(--muted);font-size:13px}
.state:before,.bottom b:before{content:"";width:7px;height:7px;border-radius:50%;background:#89a1ae}
.on:before,.bottom b.on:before{background:var(--okay,#45735e)}
table{width:100%;margin-top:11px;table-layout:fixed;border-spacing:0;text-align:right;font:inherit;color:var(--fg)}
th,td{font-weight:570;padding:0}
th{font-size:14px}
th:first-child{text-align:left;color:var(--muted);font-weight:480;width:20%}
thead th:not(:first-child):before{content:"";display:inline-block;width:7px;height:7px;background:var(--tone);border-radius:50%;margin-right:6px;vertical-align:2px}
td button{font-weight:570;padding:7px 0;display:block;width:100%;text-align:right;border-radius:4px;white-space:nowrap}
.gauge{width:88%;margin:7px 0 0 auto;background:var(--edge);border-radius:3px;height:4px;display:block}
.gauge i{height:100%;display:block;border-radius:4px}
.energy,.pv section{display:flex;flex-direction:column;justify-content:space-between;gap:16px}
.period{display:flex;background:var(--panel);padding:4px;border-radius:11px}
.period button{font-size:13px;font-weight:590;color:var(--muted);border-radius:8px;min-height:33px;padding:5px 13px}
.period button[aria-pressed=true]{color:var(--fg);background:var(--selected,white);box-shadow:0 1px 5px #0001}
.totals{display:grid;grid-template-columns:1fr 1fr}
.totals button{text-align:left;color:var(--muted);font-size:14px;font-weight:530;min-width:0}
.totals button+button{padding-left:22px;border-left:1px solid var(--edge)}
.totals b,.summary strong{font-size:clamp(21px,2.4cqw,28px);display:block;margin-top:6px;color:var(--fg);letter-spacing:-.035em;overflow-wrap:anywhere}
.totals small,.summary strong small{font-size:.56em}
.bottom,.bottom button,.summary,.summary-rows button{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px}
.bottom{border-top:1px solid var(--edge);padding-top:16px}
.bottom span,.summary-rows span{color:var(--muted)}
.summary button{text-align:left}
.summary strong{font-size:40px}
.summary-rows button{padding-block:8px}
.summary-rows button+button{border-top:1px solid var(--edge)}
.ring{display:grid;place-content:center;text-align:center;border-radius:50%;width:112px;aspect-ratio:1;background:radial-gradient(circle closest-side,var(--base) 86%,transparent 87%),conic-gradient(#406a83 var(--pct),var(--edge) 0)}
.ring b{font-size:23px}
.ring span{font-size:12px;max-width:74px;color:var(--muted);line-height:1.18}
vilmio-power-history,vilmio-energy-history,vilmio-sessions{display:block;margin:0 33px;padding:17px 0 22px;border-top:1px solid var(--edge)}
dialog{color:var(--fg);background:var(--base);border-radius:18px;border:1px solid var(--edge);max-width:min(420px,95vw);padding:20px;box-shadow:0 12px 40px #10283826;max-height:90dvh}
dialog::backdrop{background:#13243190}
dialog p{margin:13px 0 20px;font-size:14px;color:var(--muted)}
dialog .error{color:var(--danger,#a12716)}
dialog label{display:grid;gap:6px;font-weight:570;margin-bottom:16px;overflow-wrap:anywhere}
dialog select{width:100%;min-width:0;color:var(--fg)}
dialog label.roof{display:flex;align-items:center;font-size:14px}
dialog input{accent-color:var(--green)}
dialog .btn.apply{background:var(--solid,#355c4b);color:white}
@media (max-height:780px){
 @container vilmio (min-width:791px){
  .apphead{padding-block:10px}
  nav button{padding-block:6px 10px}
  #detail{padding-block:14px}
  td button{padding-block:6px}
 }
}
@container vilmio (max-width:790px){
 .apphead{padding:11px 16px}
 .graphic{padding:5px 12px 0}
 .metrics{grid-template-columns:1fr;gap:17px}
 .energy{border-top:1px solid var(--edge);padding-top:16px}
 #detail{padding:17px}
 nav .label{font-size:16px}
 nav button{padding-block:10px 13px}
 .activity{display:none}
 nav small{font-size:.74em}
 vilmio-power-history,vilmio-energy-history,vilmio-sessions{margin-inline:17px}
}
@container vilmio (max-width:500px){
 h2{font-size:20px}h3{font-size:16px}
 .apphead{padding:10px 13px}
 .tools{gap:4px;font-size:13px}
 #meter{padding:9px 26px 9px 10px;max-width:38cqw}
 #manage{padding:9px 4px;gap:5px}
 nav .label{font-size:14px;gap:5px}
 nav b{font-size:15px}
 #detail{padding:12px 16px}
 .metrics{gap:12px}
 .energy{padding-top:12px}
 .bottom{padding-top:12px}
 nav button{padding-block:7px 9px}
 table{font-size:14px}
 th:first-child{font-size:13px}
 td button{padding-block:6px}
 .period button{font-size:12px;padding-inline:9px}
 .totals button+button{padding-left:14px}
 .bottom,.bottom button,.bottom b{font-size:13px;gap:5px}
 vilmio-power-history,vilmio-energy-history,vilmio-sessions{margin-inline:16px;padding:13px 0 16px}
}
@container vilmio (max-width:360px){
 .apphead{padding:9px}
 #manage span:last-child{display:none}
 #manage{width:32px;justify-content:center}
 #meter{max-width:46cqw}
 .graphic{padding-inline:7px}
 nav .label{font-size:12px}
 nav b{font-size:14px}
 .period button{padding-inline:5px}
 #detail{padding:12px 10px}
 table,th,th:first-child,.bottom button,.bottom b{font-size:12px}
 thead th:not(:first-child):before{margin-right:3px}
 .summary strong{font-size:31px}
 .totals b{font-size:18px}
 .bottom button{gap:3px}
 .bottom b:before{display:none}
 .totals button+button{padding-left:10px}
}

.scene {
  display:block;
  container:vilmio-scene / inline-size;
  width:100%;
  min-width:0;
  color:var(--fg);
  font-variant-numeric:tabular-nums;
}
.scene .diagram{--diagram-width:min(61cqw,600px);position:relative;width:var(--diagram-width);margin-inline:auto}
/* Bez slunce uvolnime 100 jednotek z viewBoxu 760 x 460. Kresba i tlacitka se posunou spolu. */
#home .scene[data-solar=false]{display:flow-root;overflow:clip}
#home .scene[data-solar=false] .diagram{margin-block-start:calc(var(--diagram-width) * -100 / 760)}
.scene .drawing{display:block;width:100%;height:auto;overflow:visible}
.scene .drawing .cells{fill:#fc8a47}
.scene .sub-load{--art-device:var(--art-outline);--art-window:var(--housing);--art-trim:var(--glass)}
.scene[data-station=charging] .wallbox .bolt{fill:var(--signal)}
.scene[data-station=offline] .wallbox .bolt{fill:var(--bezel)}
.scene[data-station=offline] .wallbox .status-led{stroke:var(--bezel)}
.scene[data-station=fault] .wallbox .status-led{stroke:var(--danger,#a02f1d)}
.scene .drawing .hot-water{opacity:.48}
.scene[data-heat=false] .hot-water{fill:var(--water,#c5e1ed)}
.scene .pulse{stroke:var(--signal);stroke-dasharray:12 36;stroke-width:4;animation:vilmio-wire 1.1s linear infinite}
.scene .pulse.back{animation-direction:reverse}
@keyframes vilmio-wire{to{stroke-dashoffset:-48}}
@media(prefers-reduced-motion:reduce){.scene .pulse{animation:none}}
.scene button{display:block;position:absolute;cursor:pointer;background:transparent;border:0;color:inherit;padding:0;touch-action:manipulation}
.scene button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.scene .hit{transform:translate(-50%,-50%);width:clamp(10%,42px,13%);height:max(43px,16%);border-radius:8px;top:73.48%}
.scene .hit.meter{left:27.63%}
.scene .hit.pv{left:41.32%}
.scene .hit.ev{left:67.37%}
.scene .hit.boiler{left:53.82%;width:11%;height:25%}
.scene .hit.car{left:86.58%;top:88.7%;width:24%;height:18%}
.scene button.hit:active:not(:disabled){transform:translate(-50%,-50%) scale(.99)}
.scene button.hit:hover:not(:disabled){background:transparent;outline:1.4px solid #ee7838}
.scene .callout{top:38%;width:31%;text-align:left;border-radius:9px}
.scene .callout.net{left:-29%}
.scene .callout.aux{left:100%}
.scene .callout .label{display:flex;align-items:center;gap:.45em;font-size:clamp(14px,1.79cqw,19px);font-weight:560;letter-spacing:-.02em}
.scene .callout b{display:block;font-size:clamp(24px,3.55cqw,40px);margin:3px 0 0 .72em;letter-spacing:-.055em;font-weight:660;line-height:1.15;white-space:nowrap}
.scene .callout small{font-size:.46em;margin-left:.23em;font-weight:540;color:inherit;letter-spacing:0}
.scene .callout b.missing{font-size:clamp(14px,1.9cqw,20px);margin-left:1.48em;color:var(--muted);letter-spacing:-.02em}
.scene .callout:hover:not(:disabled){background:transparent;color:var(--accent)}
@container vilmio-scene (max-width:760px){
  .scene .diagram{--diagram-width:min(100cqw,600px)}
  /* V uzkem panelu zustanou hodnoty v hornich rozich nad strechou. */
  #home .scene[data-solar=false] .diagram{margin-block-start:calc(var(--diagram-width) * -52 / 760)}
  #home .scene[data-solar=false] .callout{top:15.5%}
  .scene .callout{top:5%;width:42%}
  .scene .callout.net{left:1%}
  .scene .callout.aux{left:auto;right:1%;text-align:right}
  .scene .callout.aux .label{justify-content:flex-end}
  .scene .callout .label{font-size:clamp(11px,3.25cqw,16px)}
  .scene .callout b{font-size:clamp(18px,5.6cqw,31px);margin-left:0}
  .scene .callout b.missing{font-size:clamp(12px,3.8cqw,17px);margin-left:0}
}
@container vilmio-scene (max-width:310px){
  .scene .callout .label{font-size:clamp(10px,3.5cqw,11px);gap:.33em}
  .scene .callout b{font-size:clamp(16px,6cqw,18px)}
}

.scene .callout.net[data-tab=meter]{top:26%;left:-27%}
.scene .callout.net[data-tab=meter] b{margin-left:0}
.scene .callout.net[data-tab=meter] .plus{border:none}
.scene .callout.net[data-tab=meter] .plus:before{width:95%;height:2.4px;background:var(--signal)}
.scene .callout.net[data-tab=meter] .plus:after{width:46%;height:46%;border:solid var(--signal);right:6%;border-width:2.4px 2.4px 0 0;background:none;transform:rotate(45deg)}
.scene .callout.net[data-tab=meter] .label{color:var(--tag-text);font-weight:680;letter-spacing:.03em;text-transform:uppercase;font-size:clamp(12px,1.39cqw,16px)}
.scene button.energy-tag{display:grid;justify-items:center;gap:4px;position:absolute;top:44%;left:73%;width:32%;min-width:140px;padding:12px 8px 13px;border-radius:17px;background:var(--tag-bg);color:var(--tag-label);transform:translateY(-50%)}
.scene button.energy-tag::before{content:"";position:absolute;left:15%;bottom:-6px;background:inherit;width:15px;height:15px;transform:rotate(45deg)}
.scene .energy-tag span{display:flex;align-items:center;font-size:clamp(14px,1.68cqw,18px);font-weight:620;gap:6px;line-height:1.28}
.scene .energy-tag strong{color:var(--tag-text);font-size:clamp(21px,2.7cqw,31px);letter-spacing:-.03em;line-height:1.12;font-weight:680}
.scene button.energy-tag:hover:not(:disabled){background:var(--tag-hover)}
.scene[data-flow=export] .callout.net .plus{transform:rotate(180deg)}
.scene[data-flow=idle] .callout.net .plus,.scene[data-flow=offline] .callout.net .plus{display:none}
.scene[data-station=fault] .energy-tag strong{color:var(--danger,#a02f1d)}
@container vilmio-scene (max-width:760px){
 .scene .callout.net[data-tab=meter]{top:5%;left:1%}
 .scene .callout.net[data-tab=meter] .label{font-size:clamp(10px,2.72cqw,15px)}
 .scene button.energy-tag{top:15.9%;right:1%;left:auto;min-width:0;width:30%;min-height:44px;padding:6px 3px 7px;gap:1px;transform:none;border-radius:11px}
 .scene .energy-tag span{font-size:clamp(11px,3cqw,16px);gap:3px}
 .scene .energy-tag span svg{width:9px;height:10px}
 .scene .energy-tag strong{font-size:clamp(12px,4.1cqw,23px)}
 .scene button.energy-tag::before{width:10px;height:10px;bottom:-4px;left:16%}
}


/* Stanice a PVRouter v jednom dome */
.graphic nav:has(button:nth-child(4)){max-width:928px}
@container vilmio (min-width:801px) and (max-width:945px){
 nav:has(button:nth-child(4)) .activity{display:none}
 nav:has(button:nth-child(4)) .label{font-size:16px}
}
@container vilmio (max-width:580px){
 nav:has(button:nth-child(4)){column-gap:5px}
}
#home .scene[data-pv-ev=true]{display:flow-root;overflow:clip}
#home .scene[data-pv-ev=true][data-solar=true] .diagram{margin-block-start:calc(var(--diagram-width) * -92 / 760)}
.scene[data-pv-ev=true] .callout.net{top:28%}
.scene[data-pv-ev=true] .callout.net[data-tab=meter]{top:28%}
.scene[data-pv-ev=true] button.energy-tag{top:46%}
.scene[data-pv-ev=true] .drawing .cells{fill:var(--signal)}
.scene button.heater-watts{display:flex;align-items:center;justify-content:center;top:90.7%;left:53.82%;transform:translate(-50%,-50%);min-height:10%;width:21%;font-size:calc(var(--diagram-width) * .029);font-weight:620;border-radius:7px;letter-spacing:-.01em;white-space:nowrap}
.scene[data-compact=true] button.heater-watts{left:55.5%}
.scene button.heater-watts strong{line-height:1.3}
.scene button.heater-watts small{color:inherit;font-size:.8em;margin-left:.18em}
.scene button.heater-watts:hover{background:var(--over)}
.scene button.heater-watts svg{width:.74em;color:var(--tag-text);margin-right:.27em;flex:none}
@container vilmio-scene (max-width:760px){
 #home .scene[data-pv-ev=true][data-solar=true] .diagram{margin-block-start:calc(var(--diagram-width) * -50 / 760)}
 .scene[data-pv-ev=true] .callout.net,.scene[data-pv-ev=true] .callout.net[data-tab=meter],.scene[data-pv-ev=true] button.energy-tag{top:15.5%}
 .scene button.heater-watts,.scene[data-compact=true] button.heater-watts{left:54%;width:24%;font-size:calc(var(--diagram-width) * .035);min-height:12%}
 .scene .sun-position{transform:translate(270px,49px) scale(.71) translate(-380px,22px)}
}
@container vilmio-scene (max-width:330px){
 .scene .sun-position{transform:translate(295px,32px) scale(.645) translate(-380px,22px)}
 .scene[data-pv-ev=true] .callout.net[data-tab=meter] .label{font-size:9.6px}
}

/* Jedina EVSE. Na telefonu jsou udaje v radku nad stojanem. */
.scene.solo-v2{position:relative;display:flex;justify-content:center;align-items:center;margin:auto;max-width:985px;padding-block:12px 5px}
.solo-v2 .soloart{width:min(47cqw,435px)}
.scene.solo-v2 button.energy-tag{top:46%;left:3%;width:21%;max-width:200px;min-width:0}
.solo-v2 button.energy-tag:before{left:auto;right:-5px;bottom:46%}
.solo-v2 .callout.net{left:auto;right:2%;top:46%;transform:translateY(-50%);width:21%;min-width:0}
.solo-v2 .callout.net b{margin-left:0}
.solo-v2 .callout .label{color:var(--tag-text);font-weight:680;letter-spacing:.03em;text-transform:uppercase;font-size:clamp(12px,1.4cqw,16px)}
.solo-v2 .plus{display:none}
.solo-v2[data-car=false] .soloart{width:min(17cqw,158px);transform:translateX(67%)}
.scene.solo-v2[data-car=false] button.energy-tag{left:23%}
@container vilmio (max-width:822px){
 .scene.solo-v2{padding:0 0 7px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center}
 .solo-v2 .soloart{grid-area:2/1/3/3;width:min(86cqw,365px);margin:auto}
 .scene.solo-v2 button.energy-tag,.solo-v2 .callout.net{position:relative;grid-area:1/1;justify-self:start;left:auto;right:auto;top:auto;width:82%;transform:none;max-width:160px;margin:12px 0 2px 7%}
 .solo-v2 button.energy-tag:before{left:22%;bottom:-4px}
 .solo-v2 .callout.net{grid-area:1/2;justify-self:end;text-align:right;width:100%;margin-right:7%}
 .solo-v2 .callout.net .label{font-size:clamp(10px,2.9cqw,14px);justify-content:flex-end}
 .solo-v2[data-car=false] .soloart{grid-area:1/2;width:min(34cqw,153px);transform:none}
 .scene.solo-v2[data-car=false] button.energy-tag{left:12%;width:95%;margin:0}
 .solo-v2[data-car=false] button.energy-tag:before{left:auto;right:-4px;bottom:40%}
}

.scene .hit.load,.scene .hit.add{left:47.5%;top:75.43%;width:15%;height:max(43px,18%)}
.scene .hit.load.tank{height:27%}
.scene .hit.add{display:grid;place-items:center;min-height:32px;width:13%;height:16%;border-radius:11px;border:1.5px dashed var(--accent,#bb480d);background:var(--accent-bg,#fff6e9);color:var(--accent,#bb480d)}
.scene .hit.add svg{width:clamp(16px,4cqw,26px)}
.scene .hit.add:hover:not(:disabled){background:var(--accent-bg,#ffe5cb)}
.scene[data-compact=true] .hit.load,.scene[data-compact=true] .hit.add{left:37.63%;width:11.6%}
.scene[data-compact=true] .hit.meter{left:26.3%;width:10.8%}
.scene[data-compact=true] .hit.pv{left:48.6%;width:10%}
.scene[data-compact=true] .hit.boiler{left:58%;width:8.6%}
.scene[data-compact=true] .hit.ev{left:68%;width:10.8%}
.scene .callout .load-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.scene .sub-load[data-running=true] .hot-water{fill:#ffb479}
.scene .sub-load[data-running=false] .hot-water{fill:var(--water,#c5e1ed)}
@keyframes vilmio-fan{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:no-preference){
 .scene .sub-load[data-running=true] .rotor{transform-box:fill-box;transform-origin:center;animation:vilmio-fan 6s linear infinite}
}


/* Pruvodce a vyber podruzneho merice */
#add-device,.wizard .wprimary{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:42px;padding:10px 15px;border-radius:10px;background:var(--solid,#355c4b);color:white;font-weight:580}
#add-device:hover,.wizard .wprimary:hover{background:#244537}
#manage svg{width:20px;height:20px}
#local-warning{padding:10px 20px;color:var(--accent,#963b18)}
#home .hit.add{opacity:.86}
#tab-load .label{min-width:0;max-width:100%}
#tab-load .label .load-name{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tab-load .plus{flex-shrink:0}
#detail .source-meter{font-size:14px;color:var(--muted);display:flex;justify-content:space-between;align-items:center;margin-bottom:15px;gap:8px;overflow-wrap:anywhere;flex-wrap:wrap}
#detail .source-meter button{color:var(--green);font-weight:600;min-height:34px}
dialog .meter-list{padding-bottom:8px;margin-bottom:16px;border-bottom:1px solid var(--edge)}
dialog .meter-list button{display:flex;flex-direction:column;width:100%;text-align:left;padding:9px 5px;color:var(--green);overflow-wrap:anywhere;font-weight:610}
dialog .meter-list small{margin:0;color:var(--muted);font-size:13px;font-weight:450}
dialog.wizard{width:min(655px,96vw);max-width:96vw;padding:0;color:var(--fg);font-size:15px;max-height:92dvh;overscroll-behavior:contain}
dialog.wizard.wide{width:min(1040px,96vw)}
.wizard .whead,.wizard .wbar,.wizard .wrow,.wizard .steps,.wizard dl div,.wizard .steps>span{display:flex;align-items:center;gap:12px}
.wizard .whead,.wizard .wbar,.wizard dl div{justify-content:space-between}
.wizard .whead{border-bottom:1px solid var(--edge);padding:11px 22px;position:sticky;top:0;background:var(--base);z-index:5}
.wizard h2{font-size:19px;letter-spacing:-.4px}
.wizard h3{font-size:23px;letter-spacing:-.5px;line-height:1.24;overflow-wrap:anywhere}
.wizard .whead .steps{margin-left:auto;color:var(--muted);font-size:13px}
.wizard .steps>span{gap:5px}
.wizard .steps b{display:grid;place-content:center;background:var(--over,#eff4f6);width:24px;height:24px;border-radius:100%}
.wizard .steps .current{color:var(--accent);font-weight:640}
.wizard .steps .current b{background:var(--accent-bg,#ffead8)}
.wizard .steps .done b{background:var(--green-bg,#e2eee7);color:var(--green)}
.wizard button{min-height:42px;border-radius:10px;font-size:14px;padding:9px 14px;font-weight:580}
.wizard .x{font-size:25px;line-height:1;min-width:40px;padding:4px 8px;font-weight:400}
.wizard .wpage,.wizard .wform{display:flex;flex-direction:column;gap:18px;padding:26px 30px}
.wizard .wpage{min-height:190px}
.wizard .finder{display:grid;justify-items:center;gap:10px;text-align:center;padding:0 6px}
.wizard p{margin:0;color:var(--muted);font-size:14px;line-height:1.48;overflow-wrap:anywhere}
.wizard .results:empty{display:none}
.wizard .results{display:grid;gap:8px}
.wizard .wrow{width:100%;text-align:left;padding:7px 8px;justify-content:flex-start;line-height:1.4;gap:12px}
.wizard .wrow svg,.wizard .wchoices svg{flex-shrink:0}
.wizard .wname{min-width:0;font-size:15px;overflow-wrap:anywhere}
.wizard .wname small{font-weight:440;font-size:13px;display:block;margin-left:0}
.wizard .wbadge{margin-left:auto;color:var(--green);font-size:13px;flex-shrink:0}
.wizard button.wrow .wbadge{background:var(--green-bg,#ecf5f0);padding:5px 10px;border-radius:8px}
.wizard .results .wrow{border:1px solid var(--accent,#ffcaa6);background:var(--accent-bg,#fff6ee)}
.wizard .results .wrow:hover{border-color:#ef803d}
.wizard .wrule,.wizard .wbar{border-top:1px solid var(--edge);padding-top:15px}
.wizard .wrule>b{display:block;margin-bottom:6px}
.wizard .wbar{margin-top:auto}
.wizard .wsecondary{color:var(--green);background:var(--green-bg,#edf4f0)}
.wizard label{font-size:14px;font-weight:620;margin-bottom:0}
.wizard input,.wizard select{font:inherit;font-weight:450;min-width:0;width:100%;background:var(--base);color:var(--fg);border:1px solid var(--input-edge,#b9cdd5);border-radius:10px;padding:10px 12px;min-height:44px}
.wizard .wlayout{display:grid;grid-template-columns: minmax(0,1.3fr) minmax(380px,1fr)}
.wizard .wpreview{background:var(--scene,#fdfcf9);border-right:1px solid var(--edge);display:flex;flex-direction:column;justify-content:center;padding:26px}
.wizard .wpreview .diagram{width:100%}
.wizard .wpreview .hit,.wizard .wpreview .callout,.wizard .wpreview .energy-tag,.wizard .wpreview .heater-watts{display:none}
.wizard .wpreview h3{font-size:20px}
.wizard .wpreview p{font-size:13px;margin-top:24px;padding-top:16px;border-top:1px solid var(--edge)}
.wizard .wpowers{display:flex;justify-content:center;margin-top:12px}
.wizard .wpowers>div{text-align:center;flex:1;min-width:0;padding:0 6px;font-size:14px;overflow-wrap:anywhere}
.wizard .wpowers>div+div{border-left:1px solid var(--edge)}
.wizard .wpowers b{display:block;font-size:23px;letter-spacing:-.6px}
.wizard .wpowers small{color:inherit;font-size:.62em}
.wizard .wactive{color:var(--accent)}
.wizard .wform{gap:14px}
.wizard .wform .wrow{padding:0}
.wizard .wchoices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.wizard .wchoices button{position:relative;display:grid;justify-items:center;gap:5px;line-height:1.25;padding:10px 5px 12px;border:1px solid var(--input-edge,#d2e0e4);border-radius:12px}
.wizard .wchoices button:disabled{opacity:.49}
.wizard .wchoices button[aria-pressed=true]{color:var(--accent);background:var(--accent-bg,#fff4ea);border-color:#f47d35}
.wizard .wchoices button[aria-pressed=true]::after{content:"";position:absolute;top:11px;right:11px;width:8px;height:8px;border-radius:50%;background:#ef782f}
.wizard dl{margin:0}
.wizard dl div{border-bottom:1px solid var(--edge);padding:10px 0}
.wizard dt{color:var(--muted)}
.wizard dd{margin:0;text-align:right;font-weight:590;overflow-wrap:anywhere}
.wizard .werror{padding:12px 25px;background:var(--accent-bg,#fff1eb);color:var(--danger,#91350f);position:sticky;bottom:0}
.wizard[aria-busy=true] .wbody{opacity:.65}
.wizard[aria-busy=true] .whead{border-color:#f67b32}
@container vilmio (max-width:800px){
 #manage span:last-child{display:none}
 #manage{width:36px;justify-content:center}
 #meter{max-width:31cqw}
 nav:has(button:nth-child(4)){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container vilmio (max-width:580px){
 .apphead{flex-wrap:wrap;padding:10px 14px;gap:8px}
 .apphead h2{font-size:20px}
 .tools{display:contents}
 .picker,#single{order:4;flex:1 0 100%;max-width:100%}
 #meter{max-width:none;width:100%}
 vilmio-appearance,#manage{margin-left:auto}
 vilmio-appearance:defined+#manage{margin-left:0}
 #add-device{font-size:13px;min-height:38px;padding:8px 11px}
 #tab-load .label{font-size:clamp(11px,3.35cqw,15px)}
 #tab-load .label .load-name{white-space:normal;overflow-wrap:anywhere}
}
@container vilmio (max-width:415px){
 :host([panel-mode]) #add-device span:last-child{display:none}
}
@container vilmio (max-width:375px){
 #add-device span:last-child{display:none}
 #add-device{padding:7px 12px}
}
@media(max-width:780px){
 .wizard .wlayout{grid-template-columns:minmax(0,1fr)}
 .wizard .wpreview{padding:13px 15px;border-right:0;border-bottom:1px solid var(--edge)}
 .wizard .wpreview .diagram{max-width:320px}
 .wizard .wpreview p{padding:0;border:0;margin-top:12px;font-size:12px}
 .wizard .wpreview h3{font-size:16px}
 .wizard .wpowers{margin-top:0}
 .wizard .wpowers>div{font-size:12px}
 .wizard .wpowers b{font-size:18px}
 .wizard .wpage,.wizard .wform{padding:16px;gap:13px}
 .wizard .wchoices button{padding:6px 4px 9px;font-size:13px}
 .wizard .wchoices svg{height:36px}
 .wizard h3{font-size:19px}
 .wizard .whead{padding:8px 13px;gap:4px}
 .wizard .whead .steps{gap:6px}
 .wizard .steps span span{display:none}
 .wizard .whead h2{font-size:16px}
 .wizard button{padding-inline:10px}
 .wizard .wrow{padding-inline:0;gap:7px}
}


@media(max-width:780px){
 .wizard .wpreview .diagram{max-width:300px}
 .wizard .wpreview .drawing{margin-top:-22px}
 .wizard .wform{padding-bottom:0}
 .wizard .wform .wbar{position:sticky;bottom:0;background:var(--base);z-index:2;padding:10px 0}
 .wizard .wchoices button{min-height:68px}
 .wizard .wform input,.wizard .wform select{font-size:16px}
}

dialog:has(.config-modes:not([hidden])){width:min(450px,94vw);max-width:94vw}
.config-modes{display:flex;padding:4px;gap:4px;margin:17px 0;background:var(--panel);border-radius:11px}
.config-modes button{flex:1;padding:9px 5px;border-radius:8px;font-size:14px;font-weight:580;color:var(--muted)}
.config-modes button[aria-pressed=true]{color:var(--green);background:var(--selected,white);box-shadow:0 1px 3px #18394d1a}
.cadence p{line-height:1.5;margin:0 0 10px}
.cadence fieldset{margin:0 0 16px;padding:0;border:0;min-width:0}
.cadence label{display:grid;grid-template-columns:1fr 74px 11px;gap:8px;align-items:center;margin:0;font-size:15px;padding:13px 0;border-bottom:1px solid var(--edge)}
.cadence label small{display:block;font-weight:450;margin:2px 0 0;font-size:13px}
.cadence input{min-width:0;text-align:center;border-radius:9px;border:1px solid var(--input-edge,#afc5ce);padding:9px 0;font:inherit;font-size:16px;background:var(--base);color:var(--fg)}
.cadence input:focus{outline:2px solid var(--green);outline-offset:1px}
.cadence input:invalid{border-color:var(--accent)}
.cadence output{font-size:13px;color:var(--green);overflow-wrap:anywhere}
.cadence button{background:var(--solid,#355c4b);color:white;flex:none}
.cadence button:hover:not(:disabled){background:#234735}
.cadence button:disabled{opacity:.55}
@media(max-width:440px){
  dialog:has(.config-modes:not([hidden])){padding:15px}
  .cadence label{grid-template-columns:1fr 62px 10px;font-size:14px}
}

`;

const plus = '<span class="plus" aria-hidden="true"></span>';
const products = { meter: "IoTMeter", pv: "PVRouter", ev: "EVSE" };
function entityRole(entry, attrs) {
  return (
    attrs?.iotmeter_role ||
    attrs?.pvrouter_role ||
    attrs?.vilmio_role ||
    entry?.translation_key?.replace(/^meter_/, "")
  );
}
function equipment(hass, unresolved) {
  const devices = new Map();
  for (const [id, entry] of Object.entries(hass.entities || {})) {
    if (!entry.device_id || (entry.platform && entry.platform !== "vilmio")) continue;
    const device = hass.devices?.[entry.device_id];
    const attrs = hass.states?.[id]?.attributes || {};
    const type = attrs.iotmeter_role
      ? "meter"
      : attrs.pvrouter_role
        ? "pv"
        : attrs.vilmio_role
          ? "ev"
          : entry.platform === "vilmio"
            ? { IoTMeter: "meter", PVRouter: "pv", "EVSE HLC": "ev" }[device?.model]
            : null;
    const role = entityRole(entry, attrs);
    // Offline entity bez prekladoveho klice muze dostat roli az v dalsim snimku HA.
    if (!role && entry.platform === "vilmio") unresolved?.push(id);
    if (!type) continue;
    if (!devices.has(entry.device_id))
      devices.set(entry.device_id, {
        id: entry.device_id,
        type,
        name: device?.name_by_user || device?.name || products[type],
        ids: Object.create(null),
      });
    const result = devices.get(entry.device_id);
    if (role && result.type === type) result.ids[role] = id;
  }
  return [...devices.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
function meters(hass) {
  return equipment(hass).filter((d) => d.type === "meter");
}
const kw = (w) => (w == null ? null : w / 1000);
const nums = {};
function formatted(v, digits, lang) {
  if (v == null || !Number.isFinite(v)) return "—";
  const fmt = (nums[lang + digits] ??= new Intl.NumberFormat(lang === "cs" ? "cs-CZ" : "en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }));
  return fmt.format(v);
}
function powerHtml(v, lang, unit = "kW") {
  if (v === null) return "—";
  return (
    formatted(v, unit === "kW" && v !== 0 && Math.abs(v) < 0.01 ? 3 : 2, lang) + `<small>${unit}</small>`
  );
}
function assignDevice(d, list, links, hass) {
  if (Object.hasOwn(links, d.id)) return links[d.id];
  const bound = list.filter((m) => hass.states?.[m.ids.power]?.attributes?.paired_evse?.includes(d.id));
  if (bound.length === 1) return bound[0].id;
  return list.length === 1 ? list[0].id : null;
}
function readOptions(id) {
  try {
    const preferences = JSON.parse(localStorage.getItem(id) || "{}");
    if (preferences && typeof preferences.links === "object" && preferences.links) return preferences;
  } catch {}
  return { links: {}, panels: {} };
}

const assignmentEvent = "vilmio-iotmeter-assignment";
function htmlText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
function roleTitle(role, lang) {
  return (
    lang === "cs"
      ? { main: "Celý objekt", pump: "Tepelné čerpadlo", boiler: "Bojler", other: "Jiný spotřebič" }
      : { main: "Whole property", pump: "Heat pump", boiler: "Water heater", other: "Other appliance" }
  )[role];
}
function registryInfo(h, d) {
  const device = h.devices?.[d.id] || {};
  const entry =
    h.entities?.[d.ids.power]?.config_entry_id ||
    device.primary_config_entry ||
    (device.config_entries?.length === 1 ? device.config_entries[0] : null);
  let host = "";
  try {
    host = new URL(device.configuration_url).hostname;
  } catch {}
  return { entry, host };
}
function meterLayout(devices, h, lang, previous) {
  const all = devices
    .filter((d) => d.type === "meter")
    .map((d) => {
      const reading = h.states?.[d.ids.power];
      // Nedostupne senzory v HA nemaji doplnkove atributy. Konfigurace zustava dostupna.
      const attrs = reading?.attributes?.meter_role
        ? reading.attributes
        : h.states?.[d.ids.polling_interval]?.attributes;
      const unresolved =
        !attrs?.meter_role && (!reading || ["unknown", "unavailable"].includes(reading.state));
      if (unresolved) {
        const last = previous?.all.find((m) => m.id === d.id);
        if (last && !last.unresolved) return { ...last, ...d };
      }
      const role = roleTitle(attrs?.meter_role, lang) ? attrs.meter_role : "main";
      const parent = role === "main" ? "" : attrs.parent_meter;
      const label = attrs?.meter_label || "";
      const title = label || (role === "main" ? d.name : roleTitle(role, lang));
      return { ...d, role, parent, label, title, unresolved };
    });
  const roots = all.filter((d) => !d.parent || !all.some((p) => p.id === d.parent && p.role === "main"));
  const children = (id) => all.filter((d) => d.parent === id && d.role !== "main" && !roots.includes(d));
  const uncertainPairing = all.some((m) => h.states?.[m.ids.power]?.attributes?.pairing_uncertain === true);
  return { all, roots, children, uncertainPairing };
}
function stationStatus(device, online, state, offered) {
  if (!device) return "absent";
  if (!online) return "offline";
  const status = state(device, "state");
  const reason = state(device, "reason");
  const disabled = state(device, "charging_allowed") === "off";
  if (status === "fault" || state(device, "fault") === "on") return "fault";
  if (reason === "off") return "off";
  if (status === "authorization" || reason === "ocpp_auth") return "waiting";
  if (status === "stopping" || (disabled && (offered > 0 || status === "charging"))) return "stopping";
  if (disabled) return "paused";
  if (status === "free" || state(device, "vehicle_connected") === "off") return "ready";
  if (status === "charging" && offered !== 0) return "charging";
  if (status === "paused" || status === "charging") return "paused";
  return state(device, "vehicle_connected") === "on" ? "connected" : "ready";
}
function sceneData(h, group, options) {
  const meter = group.meter;
  const row = (device, role) => (h.connected === false ? null : h.states?.[device?.ids[role]]);
  const value = (device, role, unit) => numeric(row(device, role), unit);
  const state = (device, role) => row(device, role)?.state;
  const online =
    !!group.ev &&
    !["offline", "unavailable", "unknown", null, undefined].includes(state(group.ev, "state")) &&
    state(group.ev, "reason") !== "offline";
  const evPower = online ? kw(value(group.ev, "power", "W")) : null;
  return {
    meter: !!meter,
    ev: !!group.ev,
    pv: !!group.pv,
    panel: options.panels?.[group.pv?.id] !== false,
    online,
    station: stationStatus(group.ev, online, state, row(group.ev, "state")?.attributes.offered_current),
    plugged: online && state(group.ev, "vehicle_connected") === "on",
    estimated: row(group.ev, "state")?.attributes.power_measured === false && evPower > 0,
    grid: kw(value(meter, "power", "W")),
    draw: evPower,
    charged: online ? value(group.ev, "session_energy", "kWh") : null,
    estimateEnergy: row(group.ev, "state")?.attributes.session_measured === false,
    water: kw(value(group.pv, "boiler_power", "W")),
    todayImport: value(meter, "energy_import_today", "kWh"),
    load: group.load
      ? { role: group.load.role, name: group.load.title, power: kw(value(group.load, "power", "W")) }
      : null,
  };
}
function linkedMeter(d, layout, options, h) {
  if (d.type === "ev" && layout.uncertainPairing && !Object.hasOwn(options.links, d.id)) return null;
  const mapped = assignDevice(d, layout.all, options.links, h);
  const main = layout.all.find((m) => m.id === mapped);
  if (main?.parent && layout.roots.some((r) => r.id === main.parent)) return main.parent;
  if (!mapped && layout.roots.length === 1) return layout.roots[0].id;
  return mapped;
}

// Panel pouziva nativni konfiguracni formulare HA, nikdy nekomunikuje se zarizenim primo.
class VilmioFlow {
  constructor(hass) {
    this.hass = hass;
    this.active = null;
  }

  async cancel() {
    const current = this.active;
    this.active = null;
    if (current && !current.busy) await this.discard(current);
  }

  async discard(flow) {
    if (!flow.id) return;
    try {
      await this.hass.callApi("DELETE", flow.path + "/" + encodeURIComponent(flow.id));
    } catch {
      // HA mohl mezitim pruvodce uzavrit nebo nechat vyprset.
    }
  }

  async start(entryId) {
    if (!this.hass?.callApi || this.hass.user?.is_admin === false) throw new Error("not_admin");
    const closing = this.cancel();
    const flow = {
      path: entryId ? "config/config_entries/options/flow" : "config/config_entries/flow",
      id: null,
    };
    this.active = flow;
    await closing;
    const init = entryId ? { handler: entryId } : { handler: "vilmio", show_advanced_options: false };
    return this.submit(flow, init, entryId ? "init" : "user");
  }

  async submit(flow, fields, expected) {
    if (flow !== this.active) throw new Error("cancelled");
    if (flow.busy) throw new Error("busy");
    flow.busy = true;
    const path = flow.id ? flow.path + "/" + encodeURIComponent(flow.id) : flow.path;
    let result;
    try {
      result = await this.hass.callApi("POST", path, fields);
    } catch (error) {
      // Neukladat obsah chyby HTTP, muze obsahovat soukrome udaje z formulare.
      if (flow !== this.active) throw new Error("cancelled");
      const status = error?.status_code ?? error?.status;
      if (status === 401 || status === 403) throw new Error("not_admin");
      if (status === 404) {
        this.active = null;
        throw new Error("flow_expired");
      }
      if (status === 400 && fields.parent_meter) throw new Error("invalid_parent");
      throw new Error("cannot_connect");
    } finally {
      flow.busy = false;
      if (flow !== this.active && !result) await this.discard(flow);
    }

    // Odpoved se muze opozdit az po zavreni okna nebo spusteni noveho hledani.
    const form = result?.type === "form";
    flow.id = form ? result.flow_id : null;
    if (flow !== this.active) {
      await this.discard(flow);
      throw new Error("cancelled");
    }
    if (!form) this.active = null;
    if (result?.type === "abort") throw new Error(result.reason || "flow_expired");
    if (!expected && result?.type === "create_entry") return result;
    const code = Object.values(result?.errors || {}).find(Boolean);
    if (code) throw new Error(code);
    if (!form || !flow.id || result.step_id !== expected) {
      await this.cancel();
      throw new Error("unsupported_flow");
    }
    flow.step = result.step_id;
    return result;
  }

  async find() {
    const result = await this.start();
    const device = result.data_schema?.find((field) => field.name === "device");
    const options = device?.selector?.select?.options || [];
    return options
      .filter((option) => typeof option?.value === "string")
      .map((option) => ({
        host: option.value,
        label: String(option.label || option.value).replace(/\s+\([\d.]+\)$/, ""),
      }));
  }

  async identify(host, manual = false) {
    host = String(host || "").trim();
    if (!host) throw new Error("invalid_host");
    if (this.active?.step !== "user") await this.find();
    const flow = this.active;
    if (!flow?.id || flow.step !== "user") throw new Error("cancelled");
    const result = await this.submit(flow, manual ? { host } : { device: host }, "confirm");
    const info = result.description_placeholders || {};
    const name = info.name || result.title_placeholders?.name || "";
    const kind = info.kind || name.split(" ")[0].toLowerCase();
    const type = { iotmeter: "meter", evse: "ev", pvrouter: "pv" }[kind];
    if (!type) {
      await this.cancel();
      throw new Error("unsupported_flow");
    }
    flow.type = type;
    return { host: info.host || host, name, type };
  }

  meterOptions({ meter_role = "main", parent_meter, meter_label = "" }) {
    const payload = { meter_role, meter_label: meter_label.trim() };
    if (meter_role !== "main") {
      if (!parent_meter) throw new Error("invalid_parent");
      payload.parent_meter = parent_meter;
    }
    return payload;
  }

  async add(options = {}) {
    const flow = this.active;
    if (!flow?.type || flow.step !== "confirm") throw new Error("flow_expired");
    let payload = {};
    if (flow.type === "meter") payload = this.meterOptions(options);
    if (flow.type === "ev" && options.api_key) payload.api_key = options.api_key;
    const result = await this.submit(flow, payload);
    return result.result?.entry_id ?? result.entry_id;
  }

  async edit(entryId, options) {
    if (!entryId) throw new Error("flow_expired");
    const payload = this.meterOptions(options);
    const result = await this.start(entryId);
    const flow = this.active;
    if (!flow || flow.id !== result.flow_id) throw new Error("cancelled");
    await this.submit(flow, payload);
    return entryId;
  }
}

// Pruvodce pouziva nativni konfiguraci HA. Pri zmene mereni neprepise rozpracovany formular.
class MeterWizard {
  constructor(card) {
    this.card = card;
    this.dialog = card.$("dialog");
    this.flow = new VilmioFlow(card._hass);
    this.cs = card.lang === "cs";
    this.lang = card.lang;
    this.tx = (a, b) => (this.cs ? a : b);
    this.q = (s) => this.dialog.querySelector(s);
    this.candidates = [];
  }
  get meters() {
    return this.card.layout.all;
  }
  get roots() {
    return this.card.layout.roots.filter((m) => m.role === "main" && m.id !== this.device?.id);
  }
  open(edit = null) {
    this.dialog.className = "wizard";
    this.dialog.setAttribute("aria-label", this.tx("Nastavení zařízení", "Device setup"));
    this.dialog.onclick = (e) => {
      const b = e.target.closest("[data-w]");
      if (!b || b.disabled) return;
      this.action(b.dataset.w, b.dataset.value);
    };
    this.dialog.onkeydown = (e) => {
      if (e.key === "Enter" && e.target.id === "address") {
        e.preventDefault();
        this.action("ip");
      }
    };
    this.dialog.oncancel = (e) => {
      e.preventDefault();
      if (!this.saving) this.close();
    };
    this.dialog.showModal();
    if (edit) this.configure(edit);
    else this.search();
  }
  close() {
    if (!this.card || this.card.wizard !== this) return;
    this.card.wizard = null;
    this.dialog.close();
    this.dialog.onclick = this.dialog.onkeydown = this.dialog.oncancel = null;
    this.dialog.className = "";
    this.dialog.removeAttribute("aria-label");
    this.dialog.replaceChildren();
    void this.flow.cancel();
  }
  button(action, text, style = "", val = "") {
    return `<button type="button" class="${style}" data-w="${action}" data-value="${htmlText(val)}">${text}</button>`;
  }
  frame(step, body, wide = false) {
    const t = this.tx;
    const steps = [t("Najít", "Find"), t("Přiřadit", "Assign"), t("Potvrdit", "Confirm")];
    this.dialog.classList.toggle("wide", wide);
    this.dialog.innerHTML = `<div class="whead"><h2>${this.existing ? t("Upravit měření", "Edit metering") : t("Přidat zařízení", "Add device")}</h2>
   <div class="steps">${steps.map((x, i) => `<span class="${i === step ? "current" : i < step ? "done" : ""}" ${i === step ? 'aria-current="step"' : ""}><b>${i + 1}</b><span>${x}</span></span>`).join("")}</div>
   ${this.button("close", "×", "x")}</div>
   <div class="wbody">${body}</div>
   <div class="werror" hidden role="alert"></div>`;
    this.q(".x").setAttribute("aria-label", t("Zavřít", "Close"));
    this.dialog.scrollTop = 0;
  }
  error(code) {
    const t = this.tx;
    const errors = {
      invalid_host: t("Zadejte místní IPv4 adresu.", "Enter a local IPv4 address."),
      cannot_connect: t(
        "Zařízení neodpovídá. Zkontrolujte adresu a připojení.",
        "No response. Check the address and connection.",
      ),
      invalid_auth: t(
        "Stanice nepřijala klíč. Zadejte ho znovu.",
        "The station rejected the key. Please re-enter it.",
      ),
      already_configured: t(
        "Toto zařízení už je v Home Assistantu.",
        "This device is already in Home Assistant.",
      ),
      already_in_progress: t(
        "Přidávání tohoto zařízení už probíhá v HA.",
        "Setup is already in progress in HA.",
      ),
      different_device: t(
        "Změnila se identita zařízení. Spusťte hledání znovu.",
        "The device identity changed. Search again.",
      ),
      invalid_label: t("Zadejte název o délce nejvýše 40 znaků.", "Enter a name of up to 40 characters."),
      invalid_parent: t("Vyberte hlavní měřič domu.", "Select the main meter for this home."),
      has_children: t(
        "Nejprve přesuňte podružná měření z tohoto měřiče.",
        "Move this meter’s submeters first.",
      ),
      not_admin: t("Přiřazení vyžaduje správce HA.", "An HA administrator is required."),
      flow_expired: t(
        "Průvodce vypršel. Zavřete ho a začněte znovu.",
        "Setup expired. Close this window and start again.",
      ),
    };
    const error = this.q(".werror");
    error.textContent =
      errors[code] ||
      t(
        "Změnu se nepodařilo uložit. Zkontrolujte zařízení v nastavení HA.",
        "Could not save. Check the device in HA settings.",
      );
    error.hidden = false;
    error.scrollIntoView({ block: "nearest" });
  }
  async wait(task, saving = false) {
    if (this.busy || this.card.wizard !== this) return;
    this.busy = true;
    this.saving = saving;
    const body = this.q(".wbody");
    if (body) body.inert = true;
    this.dialog.setAttribute("aria-busy", "true");
    if (this.q(".x")) this.q(".x").disabled = saving;
    try {
      if (this.card._hass.connected === false) throw Error("cannot_connect");
      await task();
    } catch (err) {
      if (this.card.wizard === this) this.error(err.message);
    } finally {
      this.busy = false;
      this.saving = false;
      if (this.card.wizard === this) {
        this.dialog.removeAttribute("aria-busy");
        if (this.q(".x")) this.q(".x").disabled = false;
        if (body) body.inert = false;
      }
    }
  }
  async search() {
    this.existing = false;
    this.device = null;
    this.candidates = [];
    this.finder(true);
    await this.wait(async () => {
      try {
        this.candidates = await this.flow.find();
      } catch (err) {
        if (this.card.wizard === this) this.finder(false, true);
        throw err;
      }
      if (this.card.wizard === this) this.finder();
    });
  }
  row(d, action = "", badge = "", value = "") {
    const extra = d.type === "meter" && d.role && d.role !== "main" ? d.title : "";
    const l = `${deviceIcon(d.type, 40)}<span class="wname"><strong>${htmlText(d.name)}</strong><small>${htmlText([d.host, extra].filter(Boolean).join(" · "))}</small></span>${badge ? `<span class="wbadge">${htmlText(badge)}</span>` : ""}`;
    return action ? this.button(action, l, "wrow", value) : `<div class="wrow">${l}</div>`;
  }
  finder(pending = false, failed = false) {
    const t = this.tx;
    const known = this.card.devices.map((d) => ({
      ...this.meters.find((x) => x.id === d.id),
      ...d,
      ...registryInfo(this.card._hass, d),
    }));
    const names = this.candidates
      .map((c, i) =>
        this.row(
          {
            type: c.label.toLowerCase().startsWith("evse")
              ? "ev"
              : c.label.toLowerCase().startsWith("pvrouter")
                ? "pv"
                : "meter",
            name: c.label,
            host: c.host,
          },
          "found",
          t("Vybrat", "Select"),
          i,
        ),
      )
      .join("");
    const heading = pending
      ? t("Hledám v místní síti…", "Searching your network…")
      : failed
        ? t("Hledání se nezdařilo", "Search failed")
        : names
          ? t("Nově nalezená zařízení", "New devices")
          : t("Žádná nová zařízení", "No new devices");
    this.frame(
      0,
      `<div class="wpage">
   <div class="finder"><svg width="61" height="61" viewBox="0 0 64 64" fill="none" stroke="#355c4b" stroke-linecap="round" stroke-width="2.6" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#eaf3ef" stroke="none"/><path d="M14 26q18-17 36 0M20 32q12-11 24 0M26 38q6-6 12 0"/><circle cx="32" cy="45" r="1.5" fill="#355c4b"/></svg>
   <h3 aria-live="polite">${heading}</h3>
   <p>${t("Vyberte nalezený přístroj nebo upravte účel už přidaného měřiče.", "Select a new device or change what an existing meter measures.")}</p></div>
   <div class="results">${names}</div>
   ${
     known.length
       ? `<div class="wrule"><b>${t("Už v Home Assistantu", "Already in Home Assistant")}</b>
   ${known.map((d) => this.row(d, d.type === "meter" ? "existing" : "", d.type === "meter" ? t("Upravit", "Edit") : t("Přidáno", "Added"), d.id)).join("")}</div>`
       : ""
   }
   <div class="wbar">${this.button("manual", t("Zadat IP adresu", "Enter IP address"), "wsecondary")}${this.button("search", t("Hledat znovu", "Search again"))}</div>
   <p class="whelp">${t("PVRouter můžete přidat ručně podle IP adresy.", "You can add a PVRouter manually by IP address.")}</p></div>`,
    );
  }
  manual() {
    const t = this.tx;
    this.frame(
      0,
      `<div class="wpage"><h3>${t("Přidat pomocí IP adresy", "Add by IP address")}</h3>
  <p>${t("Home Assistant ověří typ a identitu zařízení.", "Home Assistant will verify the device type and identity.")}</p>
  <label>${t("Místní IP adresa", "Local IP address")}<input id="address" placeholder="192.168.1.…" inputmode="decimal" autocomplete="off"></label>
  <div class="wbar">${this.button("back", t("Zpět", "Back"))}${this.button("ip", t("Ověřit adresu", "Verify address"), "wprimary")}</div></div>`,
    );
    this.q("#address").focus();
  }
  configure(d, existing = true) {
    this.existing = existing;
    this.device = d;
    this.role = d.role || "main";
    this.label = d.label || "";
    const here = this.card.group?.meter?.id;
    this.parent = d.parent || this.roots.find((m) => m.id === here)?.id || this.roots[0]?.id || "";
    if (d.type !== "meter") this.parent = "auto";
    this.assign();
  }
  formValues() {
    const input = this.q("#meter-name");
    if (input) this.label = input.value.trim();
    const select = this.q("#parent");
    if (select) this.parent = select.value;
  }
  parents(accessory = false) {
    const t = this.tx;
    return `<label>${t("Patří pod", "Main meter")}<select id="parent">
   ${accessory ? `<option value="auto">${t("Automaticky", "Automatic")}</option>` : ""}
   ${this.roots.map((d) => `<option value="${htmlText(d.id)}" ${d.id === this.parent ? "selected" : ""}>${htmlText(d.title)}</option>`).join("")}</select></label>`;
  }
  preview() {
    const box = this.q(".wpreview");
    if (!box) return;
    const t = this.tx,
      device = this.device;
    const main = this.role === "main",
      root = main ? device : this.roots.find((m) => m.id === this.parent);
    const group = { meter: root };
    if (root?.id) {
      for (const type of ["pv", "ev"]) {
        group[type] = this.card.devices.find(
          (d) =>
            d.type === type &&
            linkedMeter(d, this.card.layout, this.card.options, this.card._hass) === root.id,
        );
      }
    }
    if (!main)
      group.load = { ...device, role: this.role, title: this.label || roleTitle(this.role, this.lang) };
    const d = sceneData(this.card._hass, group, this.card.options);
    const data = [[main ? roleTitle("main", this.lang) : t("Celý dům", "Whole home"), d.grid]];
    if (!main) data.push([group.load.title, d.load.power]);
    if (group.ev) data.push(["EVSE", d.draw]);
    box.innerHTML = `<h3>${htmlText(main ? this.label || device.name : root?.title || t("Náhled domu", "House preview"))}</h3>
   <div inert>${drawing(d, main ? "meter" : "load", this.lang)}</div>
   <div class="wpowers">${data.map(([name, value], i) => `<div class="${!main && i === 1 ? "wactive" : ""}"><span>${htmlText(name)}</span><b>${powerHtml(value, this.lang)}</b></div>`).join("")}</div>
   <p>${main ? t("Hlavní měřič má vlastní přehled.", "A main meter has its own overview.") : t("Příkon spotřebiče je už zahrnutý v odběru domu.", "Appliance power is already included in the house total.")}</p>`;
  }
  assign() {
    const t = this.tx,
      d = this.device;
    const back = this.button("back", t("Zpět", "Back"));
    const next = this.button("review", t("Zkontrolovat", "Review"), "wprimary");
    if (d.type !== "meter") {
      this.frame(
        1,
        `<div class="wpage">${this.row(d)}<h3>${t("Kam zařízení patří?", "Which home?")}</h3>
   ${this.parents(true)}
   <p>${t("Ruční přiřazení stanice nebo regulátoru platí pro tento účet a prohlížeč. Při automatické volbě se využije párování měřiče.", "Manual assignment is saved in this browser for this user. Automatic mode uses meter pairing.")}</p>
   <div class="wbar">${back}${next}</div></div>`,
      );
      return;
    }
    const parents = this.roots.length > 0;
    const attached = d.id && this.card.layout.children(d.id).length > 0;
    const locked = !parents || attached;
    this.frame(
      1,
      `<div class="wlayout"><div class="wpreview"></div><div class="wform">
   ${this.row({ ...d, role: null })}<h3>${t("Co měří tento IoTMeter?", "What does this meter measure?")}</h3>
   <div class="wchoices">${["main", "pump", "boiler", "other"].map((key) => `<button data-w="choose" type="button" data-value="${key}" aria-pressed="${key === this.role}" ${locked && key !== "main" ? "disabled" : ""}>${deviceIcon(key, 44)}${roleTitle(key, this.lang)}</button>`).join("")}</div>
   ${locked ? `<p>${attached ? t("Nejprve přesuňte podružná měření.", "Move the connected submeters first.") : t("Pro podružné měření potřebujete další hlavní měřič.", "Submetering requires another main meter.")}</p>` : ""}
   ${this.role !== "main" && parents ? this.parents() : ""}
   <label>${t("Název v panelu", "Panel name")}<input maxlength="40" id="meter-name" placeholder="${htmlText(this.role === "main" ? d.name : roleTitle(this.role, this.lang))}" value="${htmlText(this.label)}"></label>
   <div class="wbar">${back}${next}</div>
   </div></div>`,
      true,
    );
    this.preview();
    this.q("#meter-name").oninput = (e) => {
      this.label = e.target.value.trim();
      this.preview();
    };
    const parent = this.q("#parent");
    if (parent) {
      this.parent = parent.value;
      parent.onchange = () => {
        this.parent = parent.value;
        this.preview();
      };
    }
  }

  review() {
    const t = this.tx,
      d = this.device;
    const isMeter = d.type === "meter";
    const parent = this.roots.find((m) => m.id === this.parent);
    if (isMeter && this.role !== "main" && !parent) return this.error("invalid_parent");
    const info = [
      [t("Zařízení", "Device"), d.name],
      [t("IP adresa", "IP address"), d.host],
      [t("Měří", "Measures"), isMeter ? roleTitle(this.role, this.lang) : ""],
      [t("Název", "Name"), this.label],
      [
        t("Patří pod", "Assigned to"),
        isMeter && this.role === "main" ? "" : parent?.title || t("Automaticky", "Automatic"),
      ],
    ];
    this.frame(
      2,
      `<div class="wpage"><h3>${this.existing ? t("Potvrdit přiřazení", "Confirm assignment") : t("Potvrdit přidání", "Confirm addition")}</h3>
   <dl>${info
     .filter(([, v]) => v)
     .map(([k, v]) => `<div><dt>${k}</dt><dd>${htmlText(v)}</dd></div>`)
     .join("")}</dl>
   ${d.type === "ev" ? `<label>${t("Klíč stanice, pokud je vyžadován", "Station key, if required")}<input type="password" id="station-key" autocomplete="off" spellcheck="false"></label>` : ""}
   <p>${isMeter ? t("Přiřazení se uloží v Home Assistantu pro všechny uživatele. Měření a historie zůstanou zachované.", "This assignment applies to all HA users. Readings and history are preserved.") : t("Home Assistant ověří připojení. Ovládání přístroje se nezmění.", "Home Assistant will verify the connection. Device controls are unchanged.")}</p>
   <div class="wbar">${this.button("edit", t("Zpět", "Back"))}${this.button("commit", this.existing ? t("Uložit přiřazení", "Save assignment") : t("Přidat zařízení", "Add device"), "wprimary")}</div></div>`,
    );
  }
  async commit() {
    const d = this.device,
      h = this.card._hass;
    const options = { meter_role: this.role, parent_meter: this.parent, meter_label: this.label };
    const key = this.q("#station-key");
    if (key) {
      options.api_key = key.value.trim();
      key.value = "";
    }
    const entry = this.existing
      ? await this.flow.edit(registryInfo(h, d).entry, options)
      : await this.flow.add(options);
    if (this.card.wizard !== this) return;
    const card = this.card,
      t = this.tx;
    if (entry) {
      card.pending = { entry, role: this.role, parent: this.parent, type: d.type };
      card.refresh();
    }
    this.frame(
      2,
      `<div class="wpage"><div class="finder">${deviceIcon(d.type === "meter" ? this.role : d.type, 68)}
   <h3>${this.existing ? t("Přiřazení uloženo", "Assignment saved") : t("Zařízení přidáno", "Device added")}</h3>
   <p>${htmlText(d.name)}${d.type === "meter" ? " · " + htmlText(this.label || roleTitle(this.role, this.lang)) : ""}</p>
   ${this.button("close", t("Zobrazit přehled", "Show overview"), "wprimary")}</div></div>`,
    );
  }
  action(action, value) {
    if (action === "close" && !this.saving) return this.close();
    if (this.busy) return;
    if (action === "search" || action === "back") return this.search();
    if (action === "manual") return this.manual();
    if (action === "existing") {
      const item = this.meters.find((m) => m.id === value);
      if (item) {
        void this.flow.cancel();
        this.configure({ ...item, ...registryInfo(this.card._hass, item) });
      }
    }
    if (action === "found" || action === "ip") {
      const manual = action === "ip";
      const host = manual ? this.q("#address").value.trim() : this.candidates[value]?.host;
      if (!host) return this.error("invalid_host");
      if (manual && this.card.devices.some((d) => registryInfo(this.card._hass, d).host === host))
        return this.error("already_configured");
      return this.wait(async () => {
        const d = await this.flow.identify(host, manual);
        if (this.card.wizard === this) this.configure({ ...d, ids: {} }, false);
      });
    }
    if (action === "choose") {
      const scroll = this.dialog.scrollTop;
      this.formValues();
      this.role = value;
      this.assign();
      this.dialog.scrollTop = scroll;
      this.q('[data-w="choose"][aria-pressed=true]').focus({ preventScroll: true });
    }
    if (action === "review") {
      this.formValues();
      this.review();
    }
    if (action === "edit") this.assign();
    if (action === "commit") return this.wait(() => this.commit(), true);
  }
}

// Kalendarni obdobi se ridi zonou HA, statistiky prepocitava Recorder.
(() => {
  const tag = "vilmio-energy-history";
  if (customElements.get(tag)) return;
  const HOUR = 3600000;
  const periods = { day: "hour", month: "day", year: "month" };
  const labels = {
    cs: {
      ev: "Historie nabíjení",
      meter: "Historie spotřeby",
      day: "Den",
      month: "Měsíc",
      year: "Rok",
      prev: "Předchozí období",
      next: "Další období",
      now: "Přejít na aktuální období",
      period: "Období",
      charged: "Nabito",
      taken: "Odběr",
      sent: "Dodávka",
      loading: "Načítám statistiky…",
      failed: "Statistiky HA nejsou dostupné.",
      again: "Zkusit znovu",
      empty: "Za toto období zatím nejsou statistiky.",
      missing: "Bez záznamu",
      coverage: { day: "Zaznamenané hodiny", month: "Zaznamenané dny", year: "Zaznamenané měsíce" },
      note: "Podle hodinových statistik HA",
      estimate: "Odhad z nabíjecích relací",
    },
    en: {
      ev: "Charging history",
      meter: "Consumption history",
      day: "Day",
      month: "Month",
      year: "Year",
      prev: "Previous period",
      next: "Next period",
      now: "Go to current period",
      period: "Period",
      charged: "Charged",
      taken: "Import",
      sent: "Export",
      loading: "Loading statistics…",
      failed: "Home Assistant statistics unavailable.",
      again: "Retry",
      empty: "No statistics for this period yet.",
      missing: "No record",
      coverage: { day: "Hours recorded", month: "Days recorded", year: "Months recorded" },
      note: "From hourly HA statistics",
      estimate: "Estimated from charging sessions",
    },
  };
  const date = (y, m, d = 1) => new Date(Date.UTC(y, m, d));
  function step(input, period, delta = 0) {
    const y = input.getUTCFullYear(),
      m = input.getUTCMonth();
    if (period === "year") return date(y + delta, 0);
    if (period === "month") return date(y, m + delta);
    return date(y, m, input.getUTCDate() + delta);
  }

  // Datum jako UTC pouzivame jen pro kalendarni aritmetiku, nikdy jako mistni pulnoc.
  function calendar(zone) {
    const format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    function local(ms) {
      const [d, m, y] = format.format(ms).split("/").map(Number);
      return date(y, m - 1, d);
    }
    function midnight(day) {
      // Hledame prvni okamzik daneho dne i pri zmene casu nebo posunu o pul hodiny.
      let lo = +day - 16 * HOUR,
        hi = +day + 16 * HOUR;
      while (hi > lo + 1) {
        const at = Math.floor((lo + hi) / 2);
        if (local(at) < day) lo = at;
        else hi = at;
      }
      return hi;
    }
    return { local, midnight };
  }

  const arrow =
    '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m10 3-5 5 5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  class EnergyHistory extends HTMLElement {
    constructor() {
      super();
      this.period = "day";
      this.cache = new Map();
      this.attachShadow({ mode: "open" }).innerHTML = `
        <style>
          :host{display:block;box-sizing:border-box;min-width:0;container-type:inline-size;font-size:14px;line-height:1.35;
            color:var(--fg,#23475c);font-variant-numeric:tabular-nums;--quiet:var(--muted,#547082);
            --line:var(--edge,#dce6e9);--fill:var(--panel,#f2f6f7);--orange:#ec792f;--sage:var(--sage-graph,#44705e)}
          :host([hidden]),[hidden]{display:none!important}
          *{box-sizing:border-box}
          header,.date,.totals,.period,footer{display:flex;align-items:center}
          header{display:grid;grid-template-columns:1fr auto 1fr;gap:8px}
          button{font:inherit;color:inherit;border:0;background:transparent;padding:0;cursor:pointer;min-height:34px;
            border-radius:8px;font-weight:590;-webkit-tap-highlight-color:transparent;transition:background .12s}
          button:disabled{cursor:default}
          button:focus-visible,.chart:focus-visible{outline:2px solid var(--accent,#ae450c);outline-offset:2px}
          button:enabled:hover{background:var(--fill)}
          h3{margin:0;font-size:17px;font-weight:650;letter-spacing:-.03em}
          .period{justify-self:end;padding:4px;background:var(--fill);border-radius:11px}
          .period button{font-size:13px;color:var(--quiet);padding:4px 13px}
          .period button[aria-pressed=true]{color:inherit;background:var(--selected,white);box-shadow:0 1px 5px #0001}
          .date{justify-content:center;gap:3px}
          .date button{display:grid;place-items:center;min-width:34px}
          .date button:disabled{opacity:.33}
          #next svg{transform:rotate(180deg)}
          #date{min-width:138px;padding-inline:5px}
          #date:disabled{opacity:1}
          .totals{gap:20px;margin-block:9px 16px}
          .totals button{position:relative;text-align:left;display:flex;align-items:baseline;gap:7px;min-height:36px;
            flex-wrap:wrap;font-size:13px;padding:4px 2px;color:var(--quiet)}
          .totals button+button{--tone:var(--sage)}
          .totals button[aria-pressed=true]:enabled:after{content:"";position:absolute;inset:auto 0 0;height:2px;
            background:var(--tone,var(--orange));border-radius:1px}
          strong{font-size:22px;font-weight:630;letter-spacing:-.03em;color:var(--fg,#23475c)}
          small{font-size:13px;font-weight:520;color:var(--quiet);letter-spacing:0;margin-inline-start:3px}
          .shares{margin:18px 0 0;padding-top:16px;border-top:1px solid var(--line);font-size:14px}
          .share-top,.share-strip,.share-row span:first-child{display:flex;align-items:center}
          .share-top{flex-wrap:wrap;gap:6px 12px}
          .share-heading{font-size:15px;letter-spacing:-.02em;font-weight:650}
          .share-reset{padding:3px 8px;min-height:28px;background:var(--fill);font-size:12px;color:var(--sage)}
          .share-total{margin-left:auto;font-weight:600;white-space:nowrap}
          .share-strip{height:10px;overflow:hidden;border-radius:4px;margin:12px 0 9px}
          .share-strip div{height:100%}
          .share-strip div+div{box-shadow:inset 2px 0 var(--base,white)}
          .share-row{display:grid;grid-template-columns:1fr max-content 66px;align-items:center;gap:16px;padding:8px 0;font-size:14px}
          .share-row+.share-row{border-top:1px solid var(--line)}
          .share-row span:first-child{min-width:0;gap:9px;overflow-wrap:anywhere}
          .share-row span:first-child:before{content:"";flex:none;width:10px;height:10px;border-radius:3px;background:var(--color)}
          .share-row b{font-weight:620;white-space:nowrap}
          .share-row span:last-child{text-align:right;font-weight:540;white-space:nowrap;color:var(--quiet)}
          .share-note,.incomplete-note{color:var(--quiet);font-size:12px;margin:4px 0 0;overflow-wrap:anywhere}
          .column i.stacked{display:flex;flex-direction:column-reverse;overflow:hidden;background:transparent}
          .column i.stacked b{display:block;width:100%}
          .column i.incomplete{background:repeating-linear-gradient(135deg,#91a8b5 0 3px,#c3d1d9 3px 6px)}
          @container(max-width:500px){
            .share-row{gap:7px;grid-template-columns:1fr max-content 50px;font-size:13px}
            .share-row span:first-child{gap:6px}
            .share-row span:first-child:before{width:8px;height:8px}
            .share-total{font-size:13px}
            .share-heading{font-size:14px}
          }
          .graph{display:grid;grid-template-columns:auto 1fr;gap:9px;padding-block:6px 25px}
          .scale{display:flex;flex-direction:column;justify-content:space-between;text-align:end;line-height:0;
            font-size:11px;color:var(--quiet)}
          .chart{position:relative;display:flex;align-items:end;isolation:isolate;cursor:crosshair;height:98px;
            border-bottom:1px solid #9db1bd;touch-action:pan-y}
          .chart:before,.chart:after{content:"";position:absolute;inset:0 0 auto;border-top:1px dashed var(--line);z-index:-1}
          .chart:after{top:50%}
          .column{display:flex;align-items:end;justify-content:center;position:relative;flex:1;height:100%}
          .column i{width:64%;max-width:45px;border-radius:4px 4px 0 0;background:var(--tone,var(--orange));min-height:2px}
          .column.active{background-color:#355c4b0d}
          .column.active i{filter:brightness(.83)}
          .column span{position:absolute;font-size:11px;color:var(--quiet);white-space:nowrap;top:calc(100% + 6px)}
          .probe{position:absolute;pointer-events:none;top:-21px;color:white;background:#23475c;border-radius:6px;
            padding:5px 8px;white-space:nowrap;font-size:12px;font-weight:550;transform:translateX(-50%)}
          .message{min-height:129px;font-size:13px;color:var(--quiet);display:grid;place-content:center;
            justify-items:center;gap:5px;text-align:center}
          #retry{padding-inline:10px;color:var(--sage)}
          footer{justify-content:space-between;flex-wrap:wrap;gap:3px 12px;color:var(--quiet);font-size:12px;
            min-height:17px;margin-top:8px}
          @container(max-width:730px){
            header{grid-template-columns:1fr auto}
            .date{grid-row:2;grid-column:1/-1}
            .totals{margin-top:4px}
          }
          @container(max-width:500px){
            h3{font-size:16px}
            .period button{font-size:12px;padding-inline:9px}
            .totals{gap:12px;justify-content:space-between}
            .totals button{flex-wrap:nowrap;flex-direction:column;gap:0;align-items:flex-start;font-size:12px}
            strong{font-size:19px}
            small,footer{font-size:11px}
            .chart{height:84px}
            .column i{border-radius:2px 2px 0 0}
            .column span,.scale{font-size:10px}
            .column span.minor{display:none}
            footer{justify-content:center}
          }
          @container(max-width:320px){
            h3{font-size:14px}
            .period button{padding-inline:6px}
            strong{font-size:16px}
          }
          @media(prefers-reduced-motion:reduce){button{transition:none}}
        </style>
        <header>
          <h3></h3>
          <div class="date">
            <button id="prev">${arrow}</button><button id="date"></button><button id="next">${arrow}</button>
          </div>
          <div class="period" role="group">
            <button data-range="day"></button><button data-range="month"></button><button data-range="year"></button>
          </div>
        </header>
        <div class="totals">
          <button id="taken"><span></span><strong><bdi></bdi><small>kWh</small></strong></button>
          <button id="sent"><span></span><strong><bdi></bdi><small>kWh</small></strong></button>
        </div>
        <div class="message" role="status"><span></span><button hidden id="retry"></button></div>
        <div class="graph" hidden>
          <div class="scale" aria-hidden="true"><span></span><span></span><span>0</span></div>
          <div class="chart" role="slider" tabindex="0" aria-valuemin="0">
            <div class="columns" style="display:contents" aria-hidden="true"></div>
            <div class="probe" hidden></div>
          </div>
        </div>
        <footer><span></span><span></span></footer>
        <p class="incomplete-note" hidden></p>
        <section class="shares" hidden>
          <div class="share-top"><span class="share-heading"></span><button class="share-reset" hidden></button><span class="share-total"></span></div>
          <div class="share-strip" aria-hidden="true"></div>
          <div class="share-list"></div>
          <p class="share-note"></p>
        </section>`;
      this.$ = (selector) => this.shadowRoot.querySelector(selector);
      this.$(".share-reset").onclick = () => this.inspect(null);
      this.$("#prev").onclick = () => this.go(-1);
      this.$("#next").onclick = () => this.go(1);
      this.$("#date").onclick = () => this.go(0);
      this.$("#retry").onclick = () => {
        this.cache.delete(this.key);
        this.update();
      };
      this.$(".period").onclick = (event) => {
        const period = event.target.dataset.range;
        if (period && period !== this.period) {
          this.period = period;
          this.update();
        }
      };
      for (const id of ["taken", "sent"])
        this.$("#" + id).onclick = () => {
          this.sent = id === "sent";
          this.draw(this.entry || { failed: true });
        };
      const chart = this.$(".chart");
      const move = (event) => {
        const box = chart.getBoundingClientRect();
        if (box.width)
          this.inspect(Math.floor((this.values.length * (event.clientX - box.left)) / box.width));
      };
      chart.onpointerdown = chart.onpointermove = move;
      chart.onpointerleave = (event) => {
        if (event.pointerType !== "touch") this.inspect(null);
      };
      chart.onblur = () => this.inspect(null);
      chart.onfocus = () => {
        if (this.$(".probe").hidden) this.inspect(this.last);
      };
      chart.onkeydown = (event) => {
        const keys = {
          ArrowRight: this.selected + 1,
          ArrowLeft: this.selected - 1,
          Home: 0,
          End: this.last,
          Escape: null,
        };
        if (Object.hasOwn(keys, event.key)) {
          event.preventDefault();
          this.inspect(keys[event.key]);
        }
      };
    }

    connectedCallback() {
      this.entry = null;
      this.timer = setInterval(() => this.update(), 60000);
      this.update();
    }
    disconnectedCallback() {
      clearInterval(this.timer);
    }
    set source(input) {
      this.input = input;
      const { id, exportId, fallback, ev, hass, lang } = input;
      const zone = hass?.config?.time_zone || "UTC";
      const identity = JSON.stringify([
        id,
        exportId,
        input.parts,
        !!input.incomplete,
        fallback,
        ev,
        hass?.user?.id,
        zone,
        lang,
        !!hass?.callWS && hass.connected !== false,
      ]);
      if (identity === this.identity) return;
      this.identity = identity;
      this.style.minHeight = "";
      this.sent = false;
      this.entry = null;
      this.cal = calendar(zone);
      this.zone = zone;
      this.t = labels[lang] || labels.en;
      this.locale = lang === "cs" ? "cs-CZ" : "en-GB";
      this.number = new Intl.NumberFormat(this.locale, { maximumFractionDigits: 3 });
      this.update();
    }

    go(delta) {
      const now = this.cal.local(Date.now());
      const target = step(this.anchor || now, this.period, delta);
      this.anchor = delta && target < step(now, this.period) ? target : null;
      this.update();
    }

    update() {
      if (!this.isConnected || !this.input) return;
      const { id, ev, exportId, fallback, hass } = this.input;
      this.hidden = !id && !(ev && fallback);
      if (this.hidden) return;
      const ms = Date.now(),
        period = this.period;
      const today = this.cal.local(ms);
      const day = step(this.anchor || today, period);
      const key = JSON.stringify([this.identity, period, +day]);
      let entry = this.cache.get(key);
      if (this.key !== key || !this.entry) {
        // Pri cekani na statistiky zmizi podily. Bez rezervy prohlizec zkrati posun u paty stranky.
        if (this.entry) this.style.minHeight = `${this.offsetHeight}px`;
        this.key = key;
        this.range = day;
        this.start = this.cal.midnight(day);
        this.end = this.cal.midnight(step(day, period, 1));
        this.header(+day >= +step(today, period));
        this.dispatchEvent(
          new CustomEvent("vilmio-energy-range", {
            detail: {
              id,
              period,
              start: new Date(this.start).toISOString(),
              end: new Date(this.end).toISOString(),
            },
            bubbles: true,
            composed: true,
          }),
        );
      }
      if (!hass?.callWS || hass.connected === false) {
        this.cache.clear();
        this.entry = null;
        this.draw({ failed: true });
        return;
      }
      if (entry && (entry.pending || ms < entry.until)) {
        if (entry !== this.entry) this.draw(entry);
        this.entry = entry;
        return;
      }
      if (this.cache.size >= 16) this.cache.delete(this.cache.keys().next().value);
      const refresh = this.entry === entry ? entry?.data : null;
      entry = { pending: true, data: refresh };
      this.cache.set(key, entry);
      this.entry = entry;
      if (!refresh) this.draw(entry);
      const parts = this.input.incomplete ? [] : this.input.parts || [];
      this.load(entry, {
        type: "recorder/statistics_during_period",
        // K rozkladu prvni hodiny potrebujeme overit i predchozi zaznam.
        start_time: new Date(this.start - (parts.length ? HOUR : 0)).toISOString(),
        // Recorder rozsiruje den i mesic do konce intervalu, ktery obsahuje end_time.
        end_time: new Date(this.end - 1).toISOString(),
        statistic_ids: [
          ...new Set(
            [id, ev ? fallback : exportId, ...parts.flatMap((d) => [d.id, d.fallback])].filter(Boolean),
          ),
        ],
        period: parts.length ? "hour" : periods[period],
        units: { energy: "kWh" },
        types: ["change"],
      });
    }

    async load(entry, payload) {
      try {
        entry.data = await this.input.hass.callWS(payload);
      } catch {
        entry.data = null;
        entry.failed = true;
      }
      entry.pending = false;
      entry.until = Date.now() + (entry.failed ? 60000 : 300000);
      if (this.entry === entry && this.isConnected) this.draw(entry);
    }

    header(current) {
      const {
        t,
        period,
        input: { ev, exportId },
      } = this;
      this.$("h3").textContent = ev ? t.ev : t.meter;
      this.$(".period").setAttribute("aria-label", t.period);
      for (const key of Object.keys(periods)) {
        const button = this.$(`[data-range="${key}"]`);
        button.textContent = t[key];
        button.setAttribute("aria-pressed", period === key);
      }
      for (const key of ["prev", "next", "date"]) {
        const button = this.$("#" + key);
        button.title = t[key] || t.now;
        if (key !== "date") button.setAttribute("aria-label", t[key]);
        else button.setAttribute("aria-live", "polite");
      }
      this.$("#next").disabled = this.$("#date").disabled = current;
      this.$("#prev").disabled = this.range.getUTCFullYear() <= 1970;
      this.$("#date").textContent = this.range.toLocaleDateString(this.locale, {
        year: "numeric",
        month: period !== "year" ? "long" : undefined,
        day: period === "day" ? "numeric" : undefined,
        timeZone: "UTC",
      });
      this.$("#retry").textContent = t.again;
      this.$("#taken span").textContent = ev ? t.charged : t.taken;
      this.$("#sent span").textContent = t.sent;
      this.$("#sent").hidden = this.$("#taken").disabled = ev || !exportId;
    }

    // Porovnavame jen shodne hodiny. Soucty pres cele dny by zamaskovaly mezery.
    bucket(start) {
      if (this.period === "day") return Math.floor((start - this.start) / HOUR);
      if (!this.bucketIds.has(start)) {
        const d = this.cal.local(start);
        this.bucketIds.set(start, this.period === "month" ? d.getUTCDate() - 1 : d.getUTCMonth());
      }
      return this.bucketIds.get(start);
    }

    breakdown(data, size) {
      const { parts, id } = this.input;
      if (this.sent || this.input.incomplete || !parts?.length || !data || !id) return null;
      const cs = this.locale === "cs-CZ";
      const prior = this.start - HOUR;
      const table = (key) => {
        const values = new Map();
        if (key && Array.isArray(data[key]))
          for (const row of data[key]) {
            const { start, change } = row || {};
            if (
              Number.isFinite(start) &&
              start >= prior &&
              start < this.end &&
              Number.isFinite(change) &&
              change >= 0
            )
              values.set(start, change);
          }
        return values;
      };
      // Pomocna hodina nesmi ovlivnit soucty ani volbu mezi MID a relacemi.
      const hasData = (values) => values.size > Number(values.has(prior));
      const main = table(id);
      const palette = ["var(--sage-graph,#437963)", "#d25f24", "#7b6991", "#ac8428", "#378694"];
      let extra = 2;
      const sources = parts.map((part) => {
        const primary = table(part.id);
        const estimate = !hasData(primary) && !!part.fallback;
        const values = estimate ? table(part.fallback) : primary;
        const color = part.color || palette[extra++ % palette.length];
        return { name: part.name, values, color, estimate: estimate && hasData(values) };
      });
      const missing = sources.filter((p) => !hasData(p.values)).map((p) => p.name);
      const labels = [cs ? "Ostatní spotřeba domu" : "Rest of house", ...sources.map((p) => p.name)];
      const colors = ["var(--blue-graph,#386688)", ...sources.map((p) => p.color)];
      const empty = () => ({
        count: 0,
        common: 0,
        total: 0,
        amounts: sources.map(() => 0),
        gap: false,
        excess: false,
      });
      const all = empty(),
        bins = Array.from({ length: size }, empty);
      for (const [stamp, amount] of main) {
        if (stamp < this.start) continue;
        const bin = bins[this.bucket(stamp)];
        if (!bin) continue;
        bin.count++;
        all.count++;
        if (!sources.every((s) => s.values.has(stamp))) continue;
        // Po vypadku muze change zahrnovat i predchozi hodiny.
        if (!main.has(stamp - HOUR) || !sources.every((s) => s.values.has(stamp - HOUR))) {
          bin.gap = all.gap = true;
          continue;
        }
        bin.common++;
        all.common++;
        // Prekryv v jedne hodine nesmi zakryt vetsi odber v jine casti dne nebo roku.
        if (sources.reduce((sum, s) => sum + s.values.get(stamp), 0) > amount + 1e-7)
          bin.excess = all.excess = true;
        bin.total += amount;
        all.total += amount;
        sources.forEach((s, i) => {
          const v = s.values.get(stamp);
          bin.amounts[i] += v;
          all.amounts[i] += v;
        });
      }
      for (const item of [...bins, all]) {
        const diff = item.total - item.amounts.reduce((sum, n) => sum + n, 0);
        item.excess ||= diff < -1e-7;
        item.amounts.unshift(item.excess ? null : Math.max(diff, 0));
      }
      const estimate = sources.some((p) => p.estimate);
      const partial = bins.some((b) => b.excess || b.count > b.common);
      return { labels, colors, bins, all, estimate, missing, partial, cs };
    }

    showShares(index) {
      const split = this.split;
      const section = this.$(".shares");
      section.hidden = !split;
      if (!split || split.index === index) return;
      split.index = index;
      const { labels, colors, cs } = split;
      const item = index === null ? split.all : split.bins[index];
      const { common, count, total, amounts, excess } = item;
      const energyFormat = new Intl.NumberFormat(this.locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 3,
      });
      const format = (n) => energyFormat.format(n) + " kWh";
      const percent = new Intl.NumberFormat(this.locale, { maximumFractionDigits: 1 });
      const heading = this.$(".share-heading");
      heading.textContent = index === null ? (cs ? "Podíl na odběru" : "Share of import") : this.names[index];
      const reset = this.$(".share-reset");
      reset.hidden = index === null;
      reset.textContent = cs ? "Celé období" : "Whole period";
      this.$(".share-total").textContent = common ? (cs ? "Celkem " : "Total ") + format(total) : "—";
      const rows = this.$(".share-list");
      const strip = this.$(".share-strip");
      strip.hidden = !common || excess || !total;
      strip.replaceChildren();
      rows.replaceChildren();
      labels.forEach((label, i) => {
        const value = common ? amounts[i] : null;
        const ratio = total > 0 && !excess ? (value / total) * 100 : null;
        const row = document.createElement("div");
        row.className = "share-row";
        row.style.setProperty("--color", colors[i]);
        const name = document.createElement("span");
        name.textContent = label;
        const energy = document.createElement("b");
        energy.textContent = value === null ? "—" : format(value);
        const share = document.createElement("span");
        share.textContent = ratio === null ? "—" : percent.format(ratio) + " %";
        row.append(name, energy, share);
        rows.append(row);
        if (ratio > 0) {
          const segment = document.createElement("div");
          segment.style.width = ratio + "%";
          segment.style.background = colors[i];
          strip.append(segment);
        }
      });
      const notes = [];
      if (!common) {
        if (!count) notes.push(cs ? "Chybí měření za tento úsek." : "No readings for this time.");
        else if (split.missing.length)
          notes.push((cs ? "Chybí údaje pro " : "Missing data for ") + split.missing.join(", ") + ".");
        else
          notes.push(
            cs ? "Žádná hodina nemá údaje ze všech zařízení." : "No hours with data from all devices.",
          );
      } else {
        if (common < count)
          notes.push(
            cs
              ? `Pouze společné hodiny měření (${common} z ${count}).`
              : `Only hours with readings from every device (${common} of ${count}).`,
          );
        if (excess)
          notes.push(
            cs
              ? "V některé hodině spotřebiče vykazují víc energie než odběr ze sítě. Zkontrolujte vlastní výrobu a překryv měření."
              : "Appliances exceed grid import in at least one hour. Check local generation and overlapping meters.",
          );
        else {
          notes.push(
            cs
              ? "Zbytek domu je rozdíl mezi odběrem ze sítě a uvedenými spotřebiči."
              : "Rest of house is grid import minus the listed appliances.",
          );
          if (split.exported)
            notes.push(
              cs ? "Vlastní výroba může výsledek zkreslit." : "Local generation can affect this calculation.",
            );
        }
        if (split.estimate)
          notes.push(cs ? "Energie EVSE je odhad z relací." : "EVSE energy is estimated from sessions.");
      }
      if (item.gap)
        notes.push(
          cs
            ? "Po mezeře v měření nelze první přírůstek přiřadit jedné hodině. Do podílů se nezapočítá."
            : "The first reading after a gap may span multiple hours and is excluded from shares.",
        );
      if (index === null && split.partial && common)
        notes.push(
          cs ? "Šrafované sloupce ukazují pouze celkový odběr." : "Striped bars show only total import.",
        );
      this.$(".share-note").textContent = notes.join(" ");
    }

    series(rows) {
      const day = this.period === "day",
        month = this.period === "month";
      const size = day
        ? Math.ceil((this.end - this.start) / HOUR)
        : month
          ? new Date(+step(this.range, "month", 1) - 1).getUTCDate()
          : 12;
      const values = Array(size).fill(null);
      if (Array.isArray(rows))
        for (const row of rows) {
          const { start, change } = row || {};
          if (!Number.isFinite(change) || change < 0 || !Number.isFinite(start)) continue;
          if (start < this.start || start >= this.end) continue;
          const i = this.bucket(start);
          values[i] = (values[i] ?? 0) + change;
        }
      const filled = values.filter(Number.isFinite);
      return { values, count: filled.length, total: filled.length ? filled.reduce((a, b) => a + b) : null };
    }

    draw(entry) {
      const { id, exportId, fallback, ev } = this.input;
      const { t } = this;
      this.bucketIds = new Map();
      const primary = this.series(entry.data?.[id]);
      const alternate = this.series(entry.data?.[ev ? fallback : exportId]);
      // Nepocitame najednou z fakturacniho a relacniho citace.
      const estimate = ev && !primary.count && alternate.count > 0;
      const taken = estimate ? alternate : primary;
      const { values, count } = this.sent ? alternate : taken;
      this.values = values;
      for (const [key, { total }] of [
        ["taken", taken],
        ["sent", alternate],
      ]) {
        const button = this.$("#" + key);
        button.querySelector("bdi").textContent = total === null ? "—" : this.number.format(total);
        button.setAttribute("aria-pressed", (key === "sent") === this.sent);
      }
      const message =
        entry.pending && !entry.data ? t.loading : entry.failed ? t.failed : !count ? t.empty : "";
      this.split = message ? null : this.breakdown(entry.data, values.length);
      if (this.split) this.split.exported = alternate.total > 0;
      this.showShares(null);
      const note = this.$(".incomplete-note");
      note.hidden = !!message || this.sent || !this.input.incomplete;
      if (!note.hidden)
        note.textContent =
          this.locale === "cs-CZ"
            ? "Přiřazení měřičů není úplné. Zobrazuje se pouze celkový odběr."
            : "Meter assignments are incomplete. Only total import is shown.";
      this.$(".message span").textContent = message;
      this.$(".message").hidden = !message;
      this.$("#retry").hidden =
        !entry.failed || !this.input.hass?.callWS || this.input.hass.connected === false;
      this.$(".graph").hidden = !!message;
      this.$("footer span").textContent = count ? (estimate ? t.estimate : t.note) : "";
      this.$("footer span:last-child").textContent = count
        ? `${t.coverage[this.period]} · ${count}/${values.length}`
        : "";
      if (message) {
        this.$(".columns").replaceChildren();
        this.$(".probe").hidden = true;
        this.$(".probe").textContent = "";
        return;
      }

      this.last = values.findLastIndex(Number.isFinite);
      this.$(".chart").setAttribute(
        "aria-label",
        this.$("h3").textContent + " · " + this.$(this.sent ? "#sent span" : "#taken span").textContent,
      );
      this.$(".chart").setAttribute("aria-valuemax", values.length - 1);
      this.$(".chart").style.setProperty("--tone", this.sent ? "var(--sage)" : "var(--orange)");
      const max = Math.max(...values, 0) || 1;
      const unit = 10 ** Math.floor(Math.log10(max));
      const cap = (Math.ceil((max / unit) * 2) * unit) / 2;
      this.$(".scale span").textContent = this.number.format(cap);
      this.$(".scale span:nth-child(2)").textContent = this.number.format(cap / 2);
      const clock = new Intl.DateTimeFormat(this.locale, {
        timeZone: this.zone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
      const month = new Intl.DateTimeFormat(this.locale, { month: "short", timeZone: "UTC" });
      this.names = [];
      const columns = values.map((value, i) => {
        const col = document.createElement("div");
        col.className = "column";
        if (value !== null) {
          const bar = document.createElement("i");
          bar.style.height = Math.max(0, (100 * value) / cap) + "%";
          const part = this.split?.bins[i];
          if (part && value > 0) {
            if (part.common !== part.count || part.excess) bar.className = "incomplete";
            else {
              bar.className = "stacked";
              part.amounts.forEach((v, n) => {
                if (v <= 0) return;
                const band = document.createElement("b");
                band.style.height = (100 * v) / value + "%";
                band.style.background = this.split.colors[n];
                bar.append(band);
              });
            }
          }
          col.append(bar);
        }
        let name, label, tick, major;
        if (this.period === "day") {
          const time = this.start + i * HOUR;
          name = clock.format(time) + " – " + clock.format(time + HOUR);
          if (clock.format(time) === clock.format(time + HOUR)) {
            const offset = new Intl.DateTimeFormat(this.locale, {
              timeZone: this.zone,
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
              timeZoneName: "shortOffset",
            });
            name = offset.format(time);
          }
          label = clock.format(time).slice(0, 2);
          tick = i % 2 === 0;
          major = i % 4 === 0;
        } else if (this.period === "month") {
          name = step(this.range, "day", i).toLocaleDateString(this.locale, {
            timeZone: "UTC",
            month: "long",
            day: "numeric",
          });
          label = String(i + 1);
          tick = i === 0 || (i + 1) % 5 === 0;
          major = true;
        } else {
          const date = step(this.range, "month", i);
          name = date.toLocaleDateString(this.locale, { timeZone: "UTC", year: "numeric", month: "long" });
          label = month.format(date).replace(".", "");
          tick = true;
          major = i % 2 === 0;
        }
        this.names.push(name);
        if (tick) {
          const text = document.createElement("span");
          text.textContent = label;
          if (!major) text.className = "minor";
          col.append(text);
        }
        return col;
      });
      this.$(".columns").replaceChildren(...columns);
      this.inspect(this.shadowRoot.activeElement === this.$(".chart") ? this.last : null);
    }

    inspect(index) {
      const probe = this.$(".probe");
      if (!this.$(".columns").children.length) return;
      this.$(".column.active")?.classList.remove("active");
      const i = Math.max(0, Math.min(this.values.length - 1, index ?? this.last));
      this.selected = i;
      const value = this.values[i];
      const text =
        this.names[i] + " · " + (value == null ? this.t.missing : this.number.format(value) + " kWh");
      const chart = this.$(".chart");
      chart.setAttribute("aria-valuenow", i);
      chart.setAttribute("aria-valuetext", text);
      this.showShares(index === null ? null : i);
      probe.hidden = index === null;
      if (probe.hidden) return;
      this.$(".columns").children[i].classList.add("active");
      probe.textContent = text;
      const x = (chart.clientWidth * (i + 0.5)) / this.values.length;
      const half = probe.offsetWidth / 2;
      probe.style.left = Math.max(half, Math.min(chart.clientWidth - half, x)) + "px";
    }
  }
  customElements.define(tag, EnergyHistory);
})();

// Relace jsou z pameti stanice. Nesoucitame je se statistikami Recorderu.
class VilmioSessions extends HTMLElement {
  constructor() {
    super();
    this.inner = this.attachShadow({ mode: "open" });
    this.inner.innerHTML = `<style>
      :host{display:block;color:var(--fg)}:host([hidden]),[hidden]{display:none!important}
      summary,button{cursor:pointer;touch-action:manipulation;outline-offset:3px}
      summary{font-weight:640;font-size:16px;list-style:none;display:flex;align-items:center;justify-content:space-between;padding:5px 0}
      summary::-webkit-details-marker{display:none}
      summary:after{content:"";width:8px;height:8px;border:solid var(--green);border-width:0 2px 2px 0;transform:rotate(45deg);margin:0 6px 4px 12px}
      details[open] summary:after{transform:rotate(225deg);margin-top:7px}
      .info{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:6px 0 12px;font-size:13px;color:var(--muted)}
      button{border:0;border-radius:8px;background:var(--panel);color:var(--green);font:inherit;font-weight:600;min-height:36px;padding:7px 12px}
      button:hover{background:var(--over)}button:disabled{opacity:.55}
      table{border-collapse:collapse;font-size:14px;width:100%;font-variant-numeric:tabular-nums}
      th,td{font-weight:500;text-align:right;padding:10px 0 10px 10px;border-bottom:1px solid var(--edge)}
      th{font-weight:500;color:var(--muted);font-size:13px}
      th:first-child,td:first-child{text-align:left;padding-left:0}td:last-child{font-weight:650;white-space:nowrap}
      small{display:block;font-size:12px;color:var(--muted);font-weight:450}
      .more{margin-top:14px} @media(max-width:500px){table{font-size:13px}th{font-size:12px}th,td{padding:9px 0 9px 6px}}
    </style>
    <details><summary></summary><div class="info"><span role="status"></span><button class="reload"></button></div>
      <table hidden><thead><tr><th></th><th></th><th></th></tr></thead><tbody></tbody></table>
      <button class="more" hidden></button></details>`;
    this.q = (s) => this.inner.querySelector(s);
    this.q("details").ontoggle = () => {
      if (this.q("details").open && (!this.record || Date.now() - this.record.time >= 60000)) this.request();
    };
    this.q(".reload").onclick = () => this.request();
    this.q(".more").onclick = () => {
      this.all = !this.all;
      this.render();
    };
  }
  set source(v) {
    this.input = v;
    const { hass: h, id, lang } = v;
    const key = JSON.stringify([h.user?.id, id, h.connected, h.config?.time_zone, lang, !!h.callWS]);
    if (key === this.key) return;
    this.key = key;
    this.record = null;
    this.all = false;
    this.hidden = !id || !h.callWS;
    this.q("tbody").replaceChildren();
    this.q("table").hidden = this.q(".more").hidden = true;
    this.q('[role="status"]').textContent = "";
    this.q("summary").textContent =
      lang === "cs" ? "Dokončená nabíjení na stanici" : "Completed charging sessions";
    this.q(".reload").textContent = lang === "cs" ? "Obnovit" : "Refresh";
    if (this.hidden) this.q("details").open = false;
    else if (this.q("details").open) this.request();
  }
  async request() {
    if (this.hidden || this.record?.loading) return;
    const { hass, id, lang } = this.input;
    const record = (this.record = { loading: true });
    this.q(".reload").disabled = true;
    this.q('[role="status"]').textContent = lang === "cs" ? "Načítám záznamy…" : "Loading sessions…";
    try {
      if (hass.connected === false) throw Error();
      const response = await hass.callWS({ type: "vilmio/evse_sessions", entity_id: id });
      if (!Array.isArray(response?.sessions)) throw Error();
      record.rows = response.sessions.slice(0, 20);
      record.older = response.older;
    } catch {
      record.error = true;
    }
    if (this.record !== record) return;
    record.time = Date.now();
    record.loading = false;
    this.q(".reload").disabled = false;
    this.render();
  }
  render() {
    const { rows = [], error, older } = this.record;
    const { hass, lang } = this.input;
    const cz = lang === "cs",
      loc = cz ? "cs-CZ" : "en-GB";
    const note = error
      ? cz
        ? "Stanice neposkytla historii."
        : "Station history unavailable."
      : !rows.length
        ? cz
          ? "Zatím žádné dokončené nabíjení."
          : "No completed sessions yet."
        : older
          ? cz
            ? "Posledních 20 záznamů ze stanice."
            : "Last 20 records from the station."
          : cz
            ? "Záznamy ze stanice včetně přestávek v nabíjení."
            : "Station records include charging pauses.";
    this.q('[role="status"]').textContent = note;
    this.q("table").hidden = !rows.length;
    this.q(".more").hidden = rows.length <= 5;
    this.q(".more").textContent = this.all
      ? cz
        ? "Zobrazit méně"
        : "Show less"
      : (cz ? "Zobrazit vše" : "Show all") + " (" + rows.length + ")";
    const heads = cz ? ["Začátek", "Délka relace", "Energie"] : ["Started", "Elapsed", "Energy"];
    this.inner.querySelectorAll("th").forEach((el, i) => (el.textContent = heads[i]));
    const tz = hass.config?.time_zone;
    const date = new Intl.DateTimeFormat(loc, { dateStyle: "medium", timeZone: tz });
    const clock = new Intl.DateTimeFormat(loc, { timeStyle: "short", timeZone: tz });
    const kwh = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    const body = this.q("tbody");
    body.replaceChildren();
    for (const s of rows.slice(0, this.all ? 20 : 5)) {
      const row = body.insertRow();
      const cell = (label, extra) => {
        const el = row.insertCell();
        el.textContent = label;
        if (extra) el.appendChild(document.createElement("small")).textContent = extra;
      };
      const start = s.start * 1000;
      cell(start ? date.format(start) : "—", start ? clock.format(start) : "");
      const time = [Math.floor(s.duration / 3600), Math.floor(s.duration / 60) % 60, s.duration % 60];
      cell(time.map((n) => String(n).padStart(2, "0")).join(":"));
      cell(kwh.format(s.wh / 1000) + " kWh", s.measured ? "MID" : cz ? "Odhad" : "Estimate");
    }
  }
}
if (!customElements.get("vilmio-sessions")) customElements.define("vilmio-sessions", VilmioSessions);

class IotmeterCard extends HTMLElement {
  static getStubConfig() {
    return {};
  }
  static getConfigElement() {
    return document.createElement(EDITOR);
  }
  getCardSize() {
    return 17;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 9, rows: "auto" };
  }
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>${style}</style>
    <ha-card>
     <header class="apphead">
       <div class="heading">
         <button id="menu" type="button" aria-label="Menu">
           <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
         </button>
         <h2>IoTMeter</h2>
       </div>
       <div class="tools">
         <strong hidden id="single"></strong>
         <label class="picker"><select id="meter"></select></label>
         <vilmio-appearance></vilmio-appearance>
         <button id="manage"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg><span></span></button>
         <button id="add-device" hidden>${plus}<span></span></button>
       </div>
     </header>
     <p id="local-warning" hidden role="alert"></p><section id="empty" hidden><span></span> <a href="/config/integrations/dashboard/add?domain=vilmio"></a></section>
     <div id="body">
       <div class="graphic"><div id="home"></div><nav role="tablist"></nav></div>
       <section id="detail" role="tabpanel"></section>
       <vilmio-power-history></vilmio-power-history>
       <vilmio-energy-history hidden></vilmio-energy-history>
       <vilmio-sessions hidden></vilmio-sessions>
     </div>
     <dialog></dialog>
    </ha-card>`;
    this.$ = (s) => this.shadowRoot.querySelector(s);
    this.cfg = {};
    this.period = "today";
    this.tab = "meter";
    this.selected = null;
    this.sub = {};
    this.onAssignment = (event) => {
      if (!this.key || event?.detail?.source === this) return;
      const key = event?.type === "storage" ? event.key : event?.detail?.key;
      if (key != null && key !== this.key) return;
      this.options = readOptions(this.key);
      const dialog = this.$("dialog");
      if (dialog.open && !dialog.querySelector(".assignments").hidden) dialog.close();
      this.refresh();
    };
    this.$("#meter").onchange = (e) => {
      const item = this.layout.all.find((d) => d.id === e.target.value);
      const child = this.layout.roots.some((d) => d.id === item?.parent);
      this.selected = child ? item.parent : e.target.value;
      this.tab = child ? "load" : "meter";
      if (child) this.sub.load = item.id;
      this.refresh();
    };
    this.$("#menu").onclick = () =>
      this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
    this.$("#manage").onclick = () => this.settings();
    this.$("#add-device").onclick = () => this.startSetup();
    this.shadowRoot.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button || button.disabled) return;
      if (button.closest("dialog")) return;
      if (button.dataset.add) return this.startSetup();
      if (button.dataset.editMeter) return this.startSetup(this.group?.load);
      const { role, tab, period } = button.dataset;
      if (tab) {
        if (button.closest(".solo-v2")) {
          const detail = this.$("#detail");
          if (!e.detail) detail.focus({ preventScroll: true });
          detail.scrollIntoView({
            block: "start",
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
          });
          return;
        }
        this.tab = tab;
        this.refresh();
        if (!e.detail) this.$("#tab-" + tab)?.focus({ preventScroll: true });
      } else if (period) {
        this.period = period;
        this.refresh();
        if (!e.detail) this.$(`[data-period="${period}"]`)?.focus({ preventScroll: true });
      } else if (role) {
        const entityId = this.group?.[this.tab]?.ids[role];
        if (entityId && this._hass?.states?.[entityId])
          this.dispatchEvent(
            new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }),
          );
      }
    });
    this.$("nav").onkeydown = (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const arr = Object.keys(this.group);
      const i =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? arr.length - 1
            : (arr.indexOf(this.tab) + (e.key === "ArrowLeft" ? -1 : 1) + arr.length) % arr.length;
      this.$("#tab-" + arr[i])?.click();
    };
  }
  setConfig(config) {
    this.cfg = config || {};
    this.refresh();
  }
  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    this.$("vilmio-appearance").hass = hass;
    if (this.wizard && !hass.user?.is_admin) this.wizard.close();
    const key = "vilmio.iotmeter.v1." + (hass.user?.id || "local");
    if (key !== this.key) {
      this.wizard?.close();
      this.pending = null;
      this.layout = null;
      this.key = key;
      this.options = readOptions(key);
      this.selected = null;
      this.fixedChild = null;
      this.sub = {};
      this.$("dialog").close();
    }
    if (
      !this.devices?.length ||
      prev?.entities !== hass.entities ||
      prev.devices !== hass.devices ||
      this.unresolved.some((id) => entityRole(hass.entities?.[id], hass.states?.[id]?.attributes)) ||
      this.devices.some((d) => Object.values(d.ids).some((id) => !!prev.states[id] !== !!hass.states[id]))
    ) {
      this.unresolved = [];
      this.devices = equipment(hass, this.unresolved);
    } else if (
      prev.language === hass.language &&
      prev.connected === hass.connected &&
      prev.user === hass.user &&
      this.devices.every((d) => Object.values(d.ids).every((id) => prev.states[id] === hass.states[id]))
    )
      return;
    this.refresh();
  }
  // Aktualizujeme texty a atributy na miste. Zachovame tim posun, fokus i animace.
  paint(el, html) {
    if (el._paint === html) return;
    if (!el.firstChild || !html) {
      el.innerHTML = html;
    } else {
      const template = document.createElement("template");
      template.innerHTML = html;
      this.syncChildren(el, template.content);
    }
    el._paint = html;
  }
  syncChildren(parent, source) {
    const nodes = Array.from(source.childNodes);
    nodes.forEach((next, index) => {
      const current = parent.childNodes[index];
      if (!current) return parent.append(next);
      if (current.isEqualNode(next)) return;
      if (current.nodeName !== next.nodeName || current.namespaceURI !== next.namespaceURI)
        return current.replaceWith(next);
      if (current.nodeType === Node.TEXT_NODE) {
        current.data = next.data;
        return;
      }
      // Vyber zarizeni spravuje refresh() zvlast, vcetne hodnoty a popisku.
      if (current.matches("select.subdevice")) return;
      for (const attr of Array.from(current.attributes))
        if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
      for (const attr of next.attributes)
        if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
      this.syncChildren(current, next);
    });
    while (parent.childNodes.length > nodes.length) parent.lastChild.remove();
  }
  refresh() {
    const h = this._hass;
    if (!h || !this.devices) return;
    const t = labels(h.language),
      cz = t === cs,
      lang = cz ? "cs" : "en";
    this.lang = lang;
    setLabel(
      this.$("#local-warning"),
      cz
        ? "Tento prohlížeč nepovolil uložení místního přiřazení."
        : "This browser did not allow saving a local assignment.",
    );
    this.showAdded(h);
    this.canAssign = !!h.user?.is_admin && !this.cfg.read_only && typeof h.callApi === "function";
    this.$("#add-device").hidden = !this.canAssign;
    setLabel(this.$("#add-device span:last-child"), cz ? "Přidat zařízení" : "Add device");
    this.$("#add-device").setAttribute("aria-label", cz ? "Přidat zařízení" : "Add device");
    const layout = meterLayout(this.devices, h, lang, this.layout);
    const list = layout.all;
    this.layout = layout;
    const others = this.devices.filter((d) => d.type !== "meter");
    const forMeter = (d) => linkedMeter(d, layout, this.options, h);
    const preferred = layout.roots.find((m) => others.some((d) => d.type === "ev" && forMeter(d) === m.id));
    const fixed = this.cfg.device_id;
    const chosen = fixed && list.find((m) => m.id === fixed);
    const parent = chosen?.parent && layout.roots.find((m) => m.id === chosen.parent);
    const meter = fixed
      ? parent || chosen
      : layout.roots.find((m) => m.id === this.selected) || preferred || layout.roots[0];
    if (!fixed && meter) this.selected = meter.id;
    if (parent && this.fixedChild !== fixed) {
      this.tab = "load";
      this.sub.load = fixed;
    }
    this.fixedChild = parent ? fixed : null;
    const group = {};
    if (meter) group.meter = meter;
    const loads = layout.children(meter?.id);
    const groups = { load: parent ? [chosen] : loads };
    if (meter && groups.load.length) {
      group.load = groups.load.find((d) => d.id === this.sub.load) || groups.load[0];
      this.sub.load = group.load.id;
    }
    for (const type of ["pv", "ev"]) {
      groups[type] = others.filter((d) => d.type === type && (!list.length || forMeter(d) === meter?.id));
      if (groups[type].length) {
        group[type] = groups[type].find((d) => d.id === this.sub[type]) || groups[type][0];
        this.sub[type] = group[type].id;
      }
    }
    if (fixed && !meter) {
      delete group.ev;
      delete group.pv;
    }
    const pick = this.$("#meter");
    pick.setAttribute("aria-label", t.choose);
    const entries = layout.roots.flatMap((m) => [
      [m.id, m.title],
      ...layout.children(m.id).map((s) => [s.id, "↳ " + s.title + " · " + s.name]),
    ]);
    const token = JSON.stringify(entries);
    if (token !== pick._key) {
      pick.replaceChildren(...entries.map(([id, n]) => new Option(n, id)));
      pick._key = token;
    }
    pick.parentElement.hidden = !!fixed || list.length < 2;
    this.$("#single").hidden = !pick.parentElement.hidden || !meter;
    setLabel(this.$("#single"), parent && this.tab === "load" ? chosen.title : meter?.title || "");
    const displayed = this.tab === "load" && group.load ? group.load.id : meter?.id;
    if (displayed && pick.value !== displayed) pick.value = displayed;
    const manageName = cz ? "Zařízení" : "Devices";
    setLabel(this.$("#manage span:last-child"), manageName);
    this.$("#menu").setAttribute("aria-label", cz ? "Nabídka Home Assistantu" : "Home Assistant menu");
    this.$("#manage").setAttribute("aria-label", manageName);

    this.group = group;
    const tabs = Object.keys(group);
    const solo = tabs.length === 1 && !!group.ev;
    setLabel(this.$(".apphead h2"), solo ? "EVSE" : "IoTMeter");
    const singleStation = solo && groups.ev.length === 1;
    this.$("nav").hidden = singleStation;
    if (singleStation) {
      this.$("#single").hidden = false;
      setLabel(this.$("#single"), group.ev.name);
    }
    this.$("#empty").hidden = !!tabs.length;
    this.$("#body").hidden = !tabs.length;
    if (!tabs.length) {
      this.$("#empty span").textContent = t.empty;
      this.$("#empty a").textContent = t.add;
      this.$("vilmio-power-history").source = { hass: h, id: null, lang, title: "" };
      this.$("vilmio-energy-history").source = { hass: h, id: null, lang };
      this.$("vilmio-sessions").source = { hass: h, id: null, lang };
      this.paint(this.$("#detail"), "");
      this.paint(this.$("#home"), "");
      return;
    }
    if (!group[this.tab]) this.tab = tabs[0];
    const tab = this.tab,
      active = group[tab];
    const row = (device, role) => (h.connected === false ? null : h.states?.[device?.ids[role]]);
    const d = sceneData(h, group, this.options);
    d.standalone = singleStation;
    d.slot = !!meter && this.canAssign && !fixed && meter.role === "main";
    this.paint(this.$("#home"), drawing(d, tab, lang));
    const watts = {
      meter: d.grid == null ? null : Math.abs(d.grid),
      pv: d.water,
      ev: d.draw,
      load: d.load?.power,
    };
    const activity = {
      meter: d.grid < 0 ? t.sent : t.received,
      load: cz ? "Příkon" : "Power",
      pv: cz ? "Ohřev vody" : "Water heating",
      ev: stationLabel(d.station, cz),
    };
    this.paint(
      this.$("nav"),
      tabs
        .map(
          (
            type,
          ) => `<button role="tab" id="tab-${type}" data-tab="${type}" aria-controls="detail" aria-selected="${tab === type}" tabindex="${tab === type ? 0 : -1}">
    <span class="label">${plus}${type === "load" ? `<span class="load-name">${htmlText(group.load.title)}</span>` : products[type]}</span><b>${watts[type] == null ? t.offline : `<span class="activity">${activity[type]} · </span>${type === "ev" && d.estimated ? "≈ " : ""}${powerHtml(watts[type], lang)}`}</b>
  </button>`,
        )
        .join(""),
    );
    const detail = this.$("#detail");
    detail.setAttribute("role", singleStation ? "region" : "tabpanel");
    detail.setAttribute("aria-labelledby", singleStation ? "single" : "tab-" + tab);
    if (singleStation) detail.tabIndex = -1;
    else detail.removeAttribute("tabindex");
    const title = {
      meter: cz ? "Výkon sítě" : "Grid power",
      load: (cz ? "Příkon · " : "Power · ") + (group.load?.title || ""),
      ev: cz ? "Příkon EVSE" : "EVSE power",
      pv: cz ? "Příkon bojleru" : "Water heater power",
    }[tab];
    this.$("vilmio-power-history").source = {
      hass: h,
      id: active.ids[tab === "pv" ? "boiler_power" : "power"],
      title,
      lang,
    };
    const ev = tab === "ev";
    this.$("vilmio-energy-history").source = {
      hass: h,
      lang,
      ev,
      id: ev ? active.ids.total_energy : tab === "pv" ? null : active.ids.energy_import,
      fallback: ev ? active.ids.session_energy : null,
      exportId: tab === "meter" ? active.ids.energy_export : null,
      incomplete:
        tab === "meter" &&
        (list.some((m) => m.unresolved) ||
          (layout.uncertainPairing &&
            others.some((d) => d.type === "ev" && !Object.hasOwn(this.options.links, d.id)))),
      parts:
        tab === "meter" && active.role === "main"
          ? [
              ...loads.map((m, i) => ({
                name: loads.some((other) => other.id !== m.id && other.title === m.title)
                  ? m.title + " · " + m.name
                  : m.title,
                id: m.ids.energy_import,
                color: i === 0 ? "var(--sage-graph,#437963)" : null,
              })),
              ...groups.ev.map((d, i) => ({
                name: groups.ev.length > 1 ? d.name : "EVSE",
                id: d.ids.total_energy,
                fallback: d.ids.session_energy,
                color: i === 0 ? "#e6782c" : null,
              })),
            ]
          : [],
    };
    this.$("vilmio-sessions").source = { hass: h, id: ev ? active.ids.state : null, lang };
    const many = groups[tab]?.length > 1;
    const selector = many ? '<select class="subdevice"></select>' : "";
    if (tab === "ev") {
      if (detail._evId !== active.id) {
        this.paint(detail, "");
        detail._evId = active.id;
      }
      this.paint(detail, selector + "<vilmio-evse-detail></vilmio-evse-detail>");
      this.$("vilmio-evse-detail").source = { hass: h, device: active, lang, readOnly: !!this.cfg.read_only };
    } else {
      detail._evId = null;
      const origin =
        tab === "load"
          ? `<div class="source-meter"><span>${htmlText(active.name)} · ${cz ? "Zahrnuto v odběru domu" : "Included in house power"}</span>${this.canAssign ? `<button data-edit-meter="yes">${cz ? "Upravit měření" : "Edit meter"}</button>` : ""}</div>`
          : "";
      this.paint(detail, selector + origin + this.readings(t, (key) => row(active, key), tab));
    }
    if (many) {
      const select = this.$(".subdevice");
      select.setAttribute("aria-label", tab === "load" ? (cz ? "Spotřebič" : "Appliance") : products[tab]);
      const key = JSON.stringify(groups[tab].map((f) => [f.id, f.name]));
      if (select._key !== key) {
        select.replaceChildren(...groups[tab].map((f) => new Option(f.name, f.id)));
        select._key = key;
      }
      if (select.value !== active.id) select.value = active.id;
      select.onchange = () => {
        this.sub[tab] = select.value;
        this.refresh();
      };
    }
  }

  readings(t, row, tab) {
    const lang = this.lang,
      cz = lang === "cs",
      get = (key, unit) => {
        const state = row(key);
        const value = numeric(state, unit);
        // Ucinik muze HA vykazovat v procentech nebo jako bezrozmerny pomer.
        if (value !== null && key.startsWith("power_factor_") && !state.attributes.unit_of_measurement)
          return value * 100;
        return value;
      };
    const number = (key, unit, precision) =>
      formatted(get(key, unit), precision, lang) + `<small>${unit}</small>`;
    const btn = (key, html) => `<button data-role="${key}" ${row(key) ? "" : "disabled"}>${html}</button>`;
    const switches = `<div class="bottom">${["ac_in", "relay"]
      .map((key) => {
        const bit = row(key)?.state;
        return btn(
          key,
          `<span>${t[key]}</span><b class="${bit === "on" ? "on" : ""}">${bit === "on" ? t.on : bit === "off" ? t.off : "—"}</b>`,
        );
      })
      .join("")}</div>`;
    if (tab === "pv") {
      const pct = get("inverter_soc", "%");
      const lines = [
        ["boiler_current", cz ? "Proud bojleru" : "Heater current", "A", 2],
        ["regulation_power", cz ? "Výkon pro regulaci" : "Regulation power", "W", 0],
        ["boiler_energy_today", cz ? "Spotřeba bojleru dnes" : "Heater energy today", "kWh", 2],
        ["boiler_energy", cz ? "Spotřeba bojleru celkem" : "Lifetime heater energy", "kWh", 2],
      ];
      return `<div class="metrics pv">
      <section><div class="summary">
       ${btn("boiler_power", `<h3>${cz ? "Ohřev vody" : "Water heating"}</h3><strong>${powerHtml(kw(get("boiler_power", "W")), lang)}</strong>`)}
       ${btn("inverter_soc", `<span class="ring" style="--pct:${pct ?? 0}%"><b>${number("inverter_soc", "%", 0)}</b><span>${cz ? "Baterie střídače" : "Inverter battery"}</span></span>`)}
      </div>${switches}</section>
      <section class="summary-rows">${lines.map(([role, label, unit, digits]) => btn(role, `<span>${label}</span><b>${number(role, unit, digits)}</b>`)).join("")}</section></div>`;
    }
    const sides = tab === "load" ? ["import"] : ["import", "export"];
    const received = tab === "load" ? (cz ? "Spotřeba" : "Consumption") : t.received;
    const colors = ["var(--sage-graph,#355c4b)", "var(--blue-graph,#65879d)", "#ee7838"];
    const max = Math.max(1000, ...phases.map((i) => Math.abs(get("power_l" + i, "W") ?? 0)));
    const ok = get("power", "W") != null;
    return `<div class="metrics"><section>
    <div class="between"><h3>${t.phases}</h3><span class="state ${ok ? "on" : ""}">${ok ? (cz ? "Připojeno" : "Connected") : t.offline}</span></div>
    <table aria-label="${t.phases}"><thead><tr><th></th>${phases.map((i) => `<th scope="col" style="--tone:${colors[i - 1]}">L${i}</th>`).join("")}</tr></thead>
    <tbody>${Object.entries(rows)
      .map(
        ([field, [unit, digits]]) =>
          `<tr><th scope="row">${t[field]}</th>${phases
            .map((i) => {
              const key = field + "_l" + i;
              const val = get(key, unit);
              const bar =
                field === "power"
                  ? `<span class="gauge"><i style="background:${colors[i - 1]};width:${(Math.abs(val ?? 0) / max) * 100}%"></i></span>`
                  : "";
              return `<td>${btn(key, number(key, unit, digits) + bar)}</td>`;
            })
            .join("")}</tr>`,
      )
      .join("")}</tbody></table>
   </section>
   <section class="energy">
   <div class="between"><h3>${t.energy}</h3><div class="period">${Object.keys(periods)
     .map((p) => `<button data-period="${p}" aria-pressed="${p === this.period}">${t[p]}</button>`)
     .join("")}</div></div>
   <div class="totals">${sides
     .map((side) => {
       const key = "energy_" + side + periods[this.period];
       return btn(
         key,
         `<span>${side === "import" ? received : t.sent}</span><b>${number(key, "kWh", 2)}</b>`,
       );
     })
     .join("")}</div>${switches}</section></div>`;
  }
  saveOptions(options) {
    localStorage.setItem(this.key, JSON.stringify(options));
    this.options = options;
    window.dispatchEvent(new CustomEvent(assignmentEvent, { detail: { key: this.key, source: this } }));
  }
  connectedCallback() {
    window.addEventListener("storage", this.onAssignment);
    window.addEventListener(assignmentEvent, this.onAssignment);
    this.onAssignment();
  }
  disconnectedCallback() {
    window.removeEventListener("storage", this.onAssignment);
    window.removeEventListener(assignmentEvent, this.onAssignment);
    this.wizard?.close();
  }
  startSetup(meter) {
    if (!this.canAssign || this.wizard) return;
    this.$("dialog").close();
    this.wizard = new MeterWizard(this);
    this.wizard.open(meter ? { ...meter, ...registryInfo(this._hass, meter) } : null);
  }
  showAdded(h) {
    const req = this.pending;
    if (!req) return;
    const d = this.devices.find((x) => x.type === req.type && registryInfo(h, x).entry === req.entry);
    if (!d) return;
    if (d.type === "meter") {
      const role =
        h.states?.[d.ids.power]?.attributes?.meter_role ||
        h.states?.[d.ids.polling_interval]?.attributes?.meter_role;
      if (role !== req.role) return;
      this.selected = req.role === "main" ? d.id : req.parent;
      this.tab = req.role === "main" ? "meter" : "load";
      this.sub.load = d.id;
    } else {
      if (req.parent !== "auto") {
        this.options.links[d.id] = req.parent;
        try {
          this.saveOptions(this.options);
        } catch {
          this.$("#local-warning").hidden = false;
        }
      }
      const root = linkedMeter(d, meterLayout(this.devices, h, this.lang), this.options, h);
      if (root) this.selected = root;
      this.tab = d.type;
      this.sub[d.type] = d.id;
    }
    this.pending = null;
  }

  intervalSettings(dialog) {
    if (!this.canAssign || typeof this._hass.callService !== "function") return;
    const cz = this.lang === "cs";
    const devices = [...this.layout.all].sort(
      (a, b) => Number(b.role === "main") - Number(a.role === "main"),
    );
    devices.push(...this.devices.filter((d) => d.type !== "meter"));
    const fields = devices
      .map((d) => ({ d, id: d.ids.polling_interval }))
      .filter(({ id }) => id?.startsWith("number.") && this._hass.states[id]);
    if (!fields.length) return;
    const choices = dialog.querySelector(".config-modes");
    const assignments = dialog.querySelector(".assignments");
    const form = dialog.querySelector(".cadence");
    const feedback = form.querySelector("output");
    const save = form.querySelector("button");
    choices.hidden = false;
    const [pairing, intervals] = choices.querySelectorAll("button");
    const show = (timing) => {
      assignments.hidden = timing;
      form.hidden = !timing;
      intervals.setAttribute("aria-pressed", String(timing));
      pairing.setAttribute("aria-pressed", String(!timing));
    };
    pairing.onclick = () => show(false);
    intervals.onclick = () => show(true);
    function message(text, error = false) {
      feedback.textContent = text;
      feedback.classList.toggle("error", error);
    }
    for (const field of fields) {
      const { d, id } = field;
      const label = document.createElement("label");
      const title = document.createElement("span");
      title.textContent = d.name;
      const meaning = document.createElement("small");
      meaning.textContent =
        d.type === "meter" ? (d.role === "main" ? roleTitle("main", this.lang) : d.title) : products[d.type];
      title.append(meaning);
      const input = document.createElement("input");
      const initial = numeric(this._hass.states[id], "s");
      input.type = "number";
      input.min = "2";
      input.max = "60";
      input.step = "1";
      input.inputMode = "numeric";
      input.required = true;
      input.disabled = initial === null;
      input.value = initial === null ? "" : String(initial);
      input.placeholder = "—";
      input.oninput = () => message("");
      field.input = input;
      field.initial = initial;
      label.append(title, input, "s");
      form.querySelector("fieldset").append(label);
    }
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (save.disabled || !this.canAssign || !form.reportValidity()) return;
      const changed = fields.filter((f) => !f.input.disabled && f.initial !== f.input.valueAsNumber);
      if (!changed.length) return message(cz ? "Beze změny." : "No changes.");
      const failures = [];
      const key = this.key;
      const close = dialog.querySelector(".close");
      const preventClose = (event) => event.preventDefault();
      dialog.addEventListener("cancel", preventClose);
      save.disabled = close.disabled = pairing.disabled = true;
      form.querySelector("fieldset").disabled = true;
      message(cz ? "Ukládám…" : "Saving…");
      try {
        for (const f of changed) {
          if (
            !this.canAssign ||
            this.key !== key ||
            !form.isConnected ||
            !dialog.open ||
            this._hass.connected === false
          ) {
            failures.push(f.d.name);
            continue;
          }
          const value = f.input.valueAsNumber;
          const current = this._hass.states[f.id];
          const attrs = current?.attributes;
          if (
            !attrs ||
            (attrs.iotmeter_role || attrs.vilmio_role || attrs.pvrouter_role) !== "polling_interval" ||
            this._hass.entities[f.id]?.device_id !== f.d.id ||
            numeric(current, "s") === null
          ) {
            failures.push(f.d.name);
            continue;
          }
          try {
            await this._hass.callService("number", "set_value", { entity_id: f.id, value });
            f.initial = value;
          } catch {
            failures.push(f.d.name);
          }
        }
        if (failures.length)
          message((cz ? "Neuloženo pro " : "Could not save for ") + failures.join(", "), true);
        else message(cz ? "Intervaly byly uloženy." : "Intervals saved.");
      } finally {
        dialog.removeEventListener("cancel", preventClose);
        save.disabled = close.disabled = pairing.disabled = false;
        form.querySelector("fieldset").disabled = false;
      }
    };
    const standalone = !this.layout.all.length && fields.every((f) => f.d.type === "ev");
    show(standalone);
    if (standalone) {
      choices.hidden = true;
      dialog.querySelector("h3").textContent = cz ? "Intervaly čtení" : "Polling intervals";
    }
  }

  settings() {
    const dialog = this.$("dialog"),
      cz = this.lang === "cs",
      list = this.layout.roots;
    const others = this.devices.filter((d) => d.type !== "meter");
    dialog.innerHTML = `<div class="between"><h3>${cz ? "Zařízení" : "Devices"}</h3><button class="btn close">${cz ? "Zavřít" : "Close"}</button></div>
    <div class="config-modes" hidden><button>${cz ? "Přiřazení" : "Assignments"}</button><button>${cz ? "Intervaly čtení" : "Polling intervals"}</button></div>
    <div class="assignments">
    <div class="meter-list" hidden></div>
    <p ${others.length ? "" : "hidden"}>${cz ? "Automatická volba používá Wi-Fi párování měřiče. Ruční výběr se uloží jen pro tento prohlížeč a účet." : "Auto uses the meter’s Wi-Fi pairing. Overrides are saved for this browser and account."}</p>
    <div class="fields"></div>
    <p class="error" hidden>${cz ? "Prohlížeč nepovolil uložení nastavení." : "Browser storage is not available."}</p>
    <div class="between"><a href="/config/integrations/dashboard/add?domain=vilmio">${cz ? "Přidat zařízení" : "Add device"}</a>
    <button class="btn apply">${cz ? "Uložit" : "Save"}</button></div></div>
    <form class="cadence" hidden>
      <p>${cz ? "Cílový interval je 2 až 60 sekund. Při pomalé odezvě může další odečet přijít později. Kratší interval zatěžuje síť i databázi HA." : "Set a target of 2–60 seconds. Slow responses can delay readings. Shorter intervals increase network and recorder activity."}</p>
      <fieldset></fieldset>
      <div class="between"><output aria-live="polite"></output><button type="submit" class="btn">${cz ? "Uložit intervaly" : "Save intervals"}</button></div>
    </form>`;
    dialog.querySelector(".close").onclick = () => dialog.close();
    if (this.canAssign) {
      const meters = dialog.querySelector(".meter-list");
      meters.hidden = false;
      for (const m of this.layout.all) {
        const b = document.createElement("button");
        const note = document.createElement("small");
        b.textContent = m.name;
        note.textContent =
          (m.role === "main" ? roleTitle(m.role, this.lang) : m.title) +
          " · " +
          (cz ? "Upravit měření" : "Edit meter");
        b.append(note);
        b.onclick = () => this.startSetup(m);
        meters.append(b);
      }
      dialog.querySelector("a").onclick = (e) => {
        e.preventDefault();
        this.startSetup();
      };
    }
    const fields = others.map((dev) => {
      const label = document.createElement("label");
      label.textContent = dev.name;
      const link = document.createElement("select");
      const autoId = linkedMeter(dev, this.layout, { links: {} }, this._hass);
      const none = cz ? "Nepřiřazeno" : "Unassigned";
      const auto = list.find((m) => m.id === autoId)?.name || none;
      link.replaceChildren(
        new Option((cz ? "Automaticky" : "Auto") + " · " + auto, "auto"),
        ...list.map((m) => new Option(m.name, m.id)),
        new Option(none, "none"),
      );
      link.value = this.options.links[dev.id] || "auto";
      if (!link.value)
        link.value = list.some((m) => m.id === linkedMeter(dev, this.layout, this.options, this._hass))
          ? linkedMeter(dev, this.layout, this.options, this._hass)
          : "none";
      label.appendChild(link);
      const fields = dialog.querySelector(".fields");
      fields.appendChild(label);
      let roof;
      if (dev.type === "pv") {
        const line = document.createElement("label");
        line.className = "roof";
        roof = document.createElement("input");
        roof.type = "checkbox";
        roof.checked = this.options.panels?.[dev.id] !== false;
        line.append(roof, cz ? "Zobrazit panely na střeše" : "Show solar panels");
        fields.appendChild(line);
      }
      return { dev, link, roof };
    });
    dialog.querySelector(".apply").hidden = !others.length;
    dialog.querySelector(".apply").onclick = () => {
      const links = {},
        panels = {};
      for (const { dev, link, roof } of fields) {
        if (link.value !== "auto") links[dev.id] = link.value;
        if (roof) panels[dev.id] = roof.checked;
      }
      try {
        this.saveOptions({ links, panels });
      } catch {
        dialog.querySelector(".error").hidden = false;
        return;
      }
      dialog.close();
      this.refresh();
    };
    this.intervalSettings(dialog);
    dialog.showModal();
  }
}

class IotmeterEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      `<style>label{display:block;margin:14px 0;font:inherit}select{font:inherit;width:100%;padding:12px;
      border-radius:8px;background:var(--card-background-color);color:inherit;border:1px solid var(--divider-color)}</style>
      <label><span></span><select></select></label>`;
    this.select = this.shadowRoot.querySelector("select");
    this.select.onchange = () => {
      const config = { ...this.config };
      if (this.select.value) config.device_id = this.select.value;
      else delete config.device_id;
      this.config = config;
      this.dispatchEvent(
        new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }),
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
    if (!this.config || !this._hass) return;
    const t = labels(this._hass.language);
    this.shadowRoot.querySelector("span").textContent = t.choose;
    this.select.replaceChildren(
      new Option(t.all, ""),
      ...meters(this._hass).map((d) => new Option(d.name, d.id)),
    );
    this.select.value = this.config.device_id || "";
  }
}
class IotmeterPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `
      <style>
        :host{display:block;height:100%;color:var(--primary-text-color);background:var(--primary-background-color);overflow:auto}
        :host([data-theme=dark]){background:#1c1c1c;color:#f3f4f4;color-scheme:dark}
        :host([data-theme=light]){background:#edf2f4;color:#23475c;color-scheme:light}
        main{width:min(1140px,calc(100% - 32px));margin:clamp(12px,2vh,28px) auto;padding-bottom:30px}
        @media(max-width:785px){main{width:min(680px,calc(100% - 18px));margin:12px auto}}
      </style>
      <main><vilmio-iotmeter-card panel-mode></vilmio-iotmeter-card></main>`;
    this.card = this.shadowRoot.querySelector(CARD);
  }
  set hass(hass) {
    this.card.hass = hass;
  }
}

for (const [name, component] of [
  [CARD, IotmeterCard],
  [EDITOR, IotmeterEditor],
  ["vilmio-iotmeter-panel", IotmeterPanel],
]) {
  if (!customElements.get(name)) customElements.define(name, component);
}
window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD)) {
  window.customCards.push({
    type: CARD,
    name: "IoTMeter",
    preview: true,
    description: labels(navigator.language).description,
  });
}
