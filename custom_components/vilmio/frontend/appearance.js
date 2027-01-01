// Spolecna volba vzhledu v panelu i samostatnych kartach Vilmio.
const tag = "vilmio-appearance";
const modeKey = "vilmio.appearance.v1.";
const buttons = {
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none"/>',
  light:
    '<circle cx="12" cy="12" r="4.3"/><path d="M12 1.5V4m0 16v2.5M1.5 12H4m16 0h2.5M4.6 4.6l1.8 1.8m11.2 11.2 1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/>',
  dark: '<path d="M20.7 14.2A9 9 0 0 1 9.8 3.3a9 9 0 1 0 10.9 10.9Z"/><path d="M16.7 2.8v5m-2.5-2.5h5"/>',
};
const captions = {
  cs: ["Vzhled panelu", "Automaticky", "Světlý", "Tmavý"],
  en: ["Panel appearance", "Automatic", "Light", "Dark"],
};
const transient = new Map();

function currentChoice(key) {
  if (transient.has(key)) return transient.get(key);
  try {
    const saved = localStorage.getItem(key);
    if (Object.hasOwn(buttons, saved)) return saved;
  } catch {
    /* Bez uloziste zustane volba v pameti. */
  }
  return "auto";
}

class VilmioAppearance extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `
    <style>
      :host{display:inline-flex;flex:0 0 38px;align-items:center;justify-content:center;position:relative;
        width:38px;height:38px;color:#355c4b;background:#f0f5f6;border-radius:10px;color-scheme:light}
      :host([data-theme=dark]){color:#c7e5f1;background:#2c414f;color-scheme:dark}
      :host(:hover){box-shadow:inset 0 0 0 1px currentColor}
      :host(:focus-within){outline:2px solid currentColor;outline-offset:2px}
      select{position:absolute;inset:0;cursor:pointer;width:100%;height:100%;font-size:16px;opacity:0}
      svg{display:block;pointer-events:none}
    </style>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></svg>
    <select></select>`;
    this.picker = this.shadowRoot.querySelector("select");
    this.icon = this.shadowRoot.querySelector("svg");
    this.scheme = window.matchMedia("(prefers-color-scheme: dark)");
    this.apply = () => this.update();
    this.changed = (event) => {
      if (event.detail?.key === this.key) this.update();
    };
    this.storage = (event) => {
      if (event.key === null || event.key === this.key) {
        transient.delete(this.key);
        this.update();
      }
    };
    this.picker.onchange = () => {
      if (!this.key) return;
      const choice = this.picker.value;
      try {
        localStorage.setItem(this.key, choice);
        transient.delete(this.key);
      } catch {
        transient.set(this.key, choice);
      }
      this.update();
      window.dispatchEvent(new CustomEvent("vilmio-appearance-change", { detail: { key: this.key } }));
    };
  }
  connectedCallback() {
    this.scheme.addEventListener("change", this.apply);
    window.addEventListener("storage", this.storage);
    window.addEventListener("vilmio-appearance-change", this.changed);
    // HA muze nacist modul az po prideleni hass na dosud neregistrovany prvek.
    if (Object.hasOwn(this, "hass")) {
      const h = this.hass;
      delete this.hass;
      this.hass = h;
    }
    this.update();
  }
  disconnectedCallback() {
    this.scheme.removeEventListener("change", this.apply);
    window.removeEventListener("storage", this.storage);
    window.removeEventListener("vilmio-appearance-change", this.changed);
  }
  set hass(value) {
    const key = modeKey + (value?.user?.id || "local");
    const lang = value?.language?.startsWith("cs") ? "cs" : "en";
    const dark = value?.themes?.darkMode;
    if (this.key === key && this.dark === dark && this.lang === lang) return;
    this.key = key;
    this.dark = dark;
    if (this.lang !== lang) {
      this.lang = lang;
      const labels = captions[lang];
      this.picker.setAttribute("aria-label", labels[0]);
      this.picker.replaceChildren(...Object.keys(buttons).map((id, i) => new Option(labels[i + 1], id)));
    }
    this.update();
  }
  update() {
    if (!this.key) return;
    const mode = currentChoice(this.key);
    const auto = typeof this.dark === "boolean" ? this.dark : this.scheme.matches;
    const theme = mode === "auto" ? (auto ? "dark" : "light") : mode;
    this.picker.value = mode;
    this.picker.title = captions[this.lang][0] + " · " + this.picker.selectedOptions[0].textContent;
    if (this.displayed !== mode) {
      this.displayed = mode;
      this.icon.innerHTML = buttons[mode];
    }
    this.dataset.theme = theme;
    const card = this.getRootNode().host;
    if (!card) return;
    card.dataset.theme = theme;
    const panel = card.getRootNode().host;
    if (panel?.matches("vilmio-iotmeter-panel, vilmio-evse-panel")) panel.dataset.theme = theme;
  }
}
if (!customElements.get(tag)) customElements.define(tag, VilmioAppearance);
