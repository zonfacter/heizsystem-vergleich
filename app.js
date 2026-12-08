'use strict';
const M = ['Jan', 'Feb', 'Mrz', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const T = {
  gas: ['Erdgas', 'kWh', 1, 0.9, 0.201],
  oil: ['Heizöl', 'Liter', 10, 0.85, 0.266],
  lpg: ['Flüssiggas', 'Liter', 6.6, 0.9, 0.23],
  pellet: ['Pellets', 'kg', 4.8, 0.85, 0],
  wood: ['Scheitholz', 'kg', 4, 0.75, 0],
  district: ['Fernwärme', 'kWh', 1, 1, 0],
  electric: ['Direktstrom', 'kWh', 1, 1, 0],
  hp: ['Wärmepumpe', 'kWh', 1, 3.5, 0],
};
const P = {
  winter: [16, 14, 12, 9, 5, 2, 1.5, 1.5, 4, 8, 12, 15],
  mild: [13, 12, 11, 9, 7, 4, 3, 3, 6, 9, 11, 12],
  water: [13, 12, 10, 8, 6, 4, 4, 4, 6, 9, 11, 13],
  equal: Array(12).fill(1),
};
const sum = (a) => a.reduce((p, x) => p + Number(x || 0), 0),
  norm = (a) => {
    let v = a.map((x) => Math.max(0, Number(x) || 0)),
      t = sum(v);
    return v.map((x) => (t ? x / t : 1 / v.length));
  },
  dist = (n, a) => norm(a).map((x) => x * n),
  fmt = (x, d = 0) => formatters[d].format(x),
  eur = (x) => euroFormatter.format(x);
const formatters = [0, 1, 2].map((d) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d }));
const euroFormatter = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
const offer = () => ({
  id: Math.random().toString(36).slice(2),
  name: 'Wärmepumpe',
  type: 'hp',
  investment: 27000,
  subsidy: 7000,
  equity: 3000,
  interest: 3.5,
  years: 12,
  co2Included: true,
  efficiency: 3.5,
  energyPrice: 30,
  base: 100,
  maintenance: 150,
  extra: 0,
  residual: 0,
  annualKWh: 0,
});
const fresh = () => ({
  version: 4,
  year: 2026,
  horizon: 20,
  discount: 2,
  gasGrowth: 2,
  electricGrowth: 2,
  feedGrowth: 0,
  pvUsable: 70,
  pvEnabled: true,
  pvFeed: 8,
  gas: {
    type: 'gas',
    annual: 18000,
    price: 10.5,
    base: 140,
    maintenance: 200,
    chimney: 80,
    other: 0,
    efficiency: 0.9,
    co2Included: true,
    months: dist(18000, P.winter),
  },
  pv: [20, 80, 240, 480, 640, 760, 800, 680, 440, 220, 70, 20],
  wpShare: P.winter.slice(),
  co2: [
    { year: 2025, price: 55 },
    { year: 2026, price: 65 },
    { year: 2027, price: 65 },
    { year: 2028, price: 80 },
    { year: 2029, price: 95 },
    { year: 2030, price: 110 },
  ],
  offers: [offer()],
});
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fuel = (value) => typeof value === 'string' && Object.hasOwn(T, value);
const fuelWithCarbon = (type) => T[type][4] > 0;
const storageKey = 'heat-v4';
function validate(state) {
  function number(value, label, min = 0, max = 1e12, integer = false) {
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new Error(label + ': ungültiger Zahlenwert' + (integer ? ' (ganze Zahl erforderlich)' : ''));
    }
  }
  function monthValues(values, label, max = 1e12) {
    if (!Array.isArray(values) || values.length !== 12)
      throw new Error(label + ': genau 12 Monatswerte erforderlich');
    values.forEach((value, i) => number(value, label + ' ' + M[i], 0, max));
  }
  function numericFields(group, names, label, min) {
    names.forEach((key) => number(group[key], label + ' / ' + key, min));
  }
  number(state.year, 'Startjahr', 1900, 9999, true);
  number(state.horizon, 'Betrachtungszeitraum', 1, 50, true);
  number(state.discount, 'Diskontsatz', -99, 1000);
  ['gasGrowth', 'electricGrowth', 'feedGrowth'].forEach((key) => number(state[key], key, -100, 1000));
  number(state.pvUsable, 'PV-Nutzbarkeit', 0, 100);
  number(state.pvFeed, 'Einspeisevergütung', -1000);
  if (typeof state.pvEnabled !== 'boolean') throw new Error('PV-Verrechnung: ungültiger Schalter');
  monthValues(state.pv, 'PV-Überschuss');
  monthValues(state.wpShare, 'Wärmepumpenprofil');
  const g = state.gas;
  if (!fuel(g.type)) throw new Error('Bestand: unbekanntes Heizsystem');
  if (typeof g.co2Included !== 'boolean') throw new Error('Bestand: ungültige CO₂-Angabe');
  numericFields(g, ['annual', 'price', 'base', 'maintenance', 'chimney', 'other'], 'Bestand');
  number(g.efficiency, 'Bestand / Wirkungsgrad', 0.01, 50);
  monthValues(g.months, 'Bestandsverbrauch');
  const ids = new Set();
  for (const [i, o] of state.offers.entries()) {
    const label = 'Angebot ' + (i + 1);
    if (!fuel(o.type)) throw new Error(label + ': unbekanntes Heizsystem');
    if (typeof o.id !== 'string' || !o.id || ids.has(o.id) || typeof o.name !== 'string')
      throw new Error(label + ': ungültiger Name oder Angebots-ID');
    ids.add(o.id);
    if (typeof o.co2Included !== 'boolean') throw new Error(label + ': ungültige CO₂-Angabe');
    numericFields(
      o,
      ['investment', 'subsidy', 'equity', 'energyPrice', 'base', 'maintenance', 'residual', 'annualKWh'],
      label,
    );
    number(o.extra, label + ' / weitere Kosten', -1e12);
    number(o.efficiency, label + ' / Wirkungsgrad', 0.01, 50);
    number(o.interest, label + ' / Kreditzins', 0, 1000);
    number(o.years, label + ' / Kreditlaufzeit', o.investment - o.subsidy > o.equity ? 1 : 0, 100, true);
  }
  if (!Array.isArray(state.co2)) throw new Error('CO₂-Szenario: Jahresliste erwartet');
  const years = new Set();
  for (const entry of state.co2) {
    if (!isObject(entry)) throw new Error('CO₂-Szenario: ungültiger Jahreseintrag');
    number(entry.year, 'CO₂-Szenario / Jahr', 1900, 9999, true);
    number(entry.price, 'CO₂-Szenario / Preis');
    if (years.has(entry.year)) throw new Error('CO₂-Szenario: doppeltes Jahr');
    years.add(entry.year);
  }
  return state;
}
function migrate(raw) {
  if (!isObject(raw) || !isObject(raw.gas) || !Array.isArray(raw.offers) || !raw.offers.every(isObject)) {
    throw new Error('Keine gültige Konfiguration');
  }
  const defaults = fresh();
  const gas = { ...defaults.gas, ...raw.gas };
  // Legacy files did not have this switch; their offer price was all-inclusive.
  const offers = raw.offers.map((value) => ({ ...offer(), ...value }));
  return validate({ ...defaults, ...raw, gas, offers });
}
function notice(id, message) {
  document.getElementById(id).textContent = message;
}
let s = fresh();
let protectPreviousStorage = false;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved !== null) s = migrate(JSON.parse(saved));
} catch {
  protectPreviousStorage = true;
  notice(
    'storageNotice',
    'Das gespeicherte Profil konnte nicht geladen werden. Die Beispieldaten werden nicht automatisch gespeichert. Lade eine gültige JSON-Sicherung, um das gespeicherte Profil zu ersetzen.',
  );
}
function persist(state) {
  localStorage.setItem(storageKey, JSON.stringify(state));
}
function save() {
  if (protectPreviousStorage) return;
  try {
    persist(s);
    notice('storageNotice', '');
  } catch {
    notice('storageNotice', 'Automatisches Speichern ist nicht verfügbar. Sichere deine Eingaben als JSON.');
  }
}
function switchFuel(item, type, priceKey, consumptionKey, hasMonths = false) {
  const ratio = T[item.type][2] / T[type][2];
  item[consumptionKey] *= ratio;
  item[priceKey] /= ratio;
  if (hasMonths) item.months = item.months.map((value) => value * ratio);
  item.type = type;
  item.efficiency = T[type][3];
  return 'Verbrauch und Preis wurden anhand des Modell-Heizwerts auf die neue Einheit umgerechnet. Bitte mit deiner Abrechnung oder dem Angebot abgleichen.';
}
function sustainedBreakEven(costs, baseline) {
  let first = null;
  for (let i = costs.length - 1; i >= 0; i--) {
    if (costs[i] > baseline[i] + 1e-8) break;
    first = i + 1;
  }
  return first;
}
function edit(apply) {
  const previous = JSON.stringify(s);
  let message;
  try {
    message = apply();
    validate(s);
    render();
  } catch (error) {
    s = JSON.parse(previous);
    render();
    notice('formNotice', error.message);
    return;
  }
  notice('formNotice', typeof message === 'string' ? message : '');
  save();
}
function node(tag, cls, txt) {
  let e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt !== undefined) e.textContent = txt;
  return e;
}
function field(parent, label, value, cb, choices) {
  let wrap = node('label'),
    inp = node(choices ? 'select' : 'input');
  wrap.append(node('span', '', label));
  if (choices) {
    for (let [k, v] of choices) {
      let op = node('option', '', v);
      op.value = k;
      inp.append(op);
    }
  } else {
    inp.type = 'number';
    inp.step = 'any';
    inp.inputMode = 'decimal';
  }
  inp.value = value;
  inp.addEventListener('change', () => {
    edit(() => cb(choices ? inp.value : inp.validity.badInput || inp.value === '' ? NaN : inp.valueAsNumber));
  });
  wrap.append(inp);
  parent.append(wrap);
}
function group(id, defs) {
  let p = document.getElementById(id);
  p.replaceChildren();
  defs.forEach((x) => field(p, ...x));
}
function months(id, arr, cb, unit) {
  let p = document.getElementById(id);
  p.replaceChildren();
  M.forEach((m, i) => field(p, `${m} (${unit})`, arr[i], (v) => cb(i, v)));
}
function carbonPrices(state) {
  const entries = state.co2.slice().sort((a, b) => a.year - b.year);
  let index = 0;
  return Array.from({ length: state.horizon }, (_, y) => {
    while (entries[index + 1]?.year <= state.year + y) index++;
    return entries[index]?.price ?? 0;
  });
}
function annuity(principal, interest, years) {
  if (principal <= 0) return 0;
  const rate = interest / 100;
  return rate ? (principal * rate) / -Math.expm1(-years * Math.log1p(rate)) : principal / years;
}
function accumulate(values, initial = 0) {
  let total = initial;
  return values.map((value) => (total += value));
}
function compute(state = s) {
  const g = state.gas;
  const f = T[g.type];
  const heat = g.annual * f[2] * g.efficiency;
  const carbon = carbonPrices(state);
  const energyRate = (type, year) =>
    (1 + (['electric', 'hp'].includes(type) ? state.electricGrowth : state.gasGrowth) / 100) ** year;
  const carbonTons = (type, units, included) => (included ? 0 : (units * T[type][2] * T[type][4]) / 1000);
  const baseCarbonTons = carbonTons(g.type, g.annual, g.co2Included);
  const baseFixed = g.base + g.maintenance + g.chimney + g.other;
  const gas = carbon.map(
    (price, year) =>
      ((g.annual * g.price) / 100) * energyRate(g.type, year) + baseCarbonTons * price + baseFixed,
  );
  const gasCumulative = accumulate(gas);
  const discount = carbon.map((_, year) => (1 + state.discount / 100) ** (year + 1));
  const offers = state.offers.map((o) => {
    const conversion = T[o.type][2];
    // annualKWh is the legacy JSON key; the input is in the selected fuel unit.
    const input = o.annualKWh > 0 ? o.annualKWh : heat / o.efficiency / conversion;
    const wp = dist(input * conversion, state.wpShare);
    const pv = wp.map((value, i) =>
      state.pvEnabled && o.type === 'hp' ? Math.min(value, (state.pv[i] * state.pvUsable) / 100) : 0,
    );
    const pvUnits = sum(pv) / conversion;
    const grid = wp.map((value, i) => value - pv[i]);
    const netInvestment = Math.max(0, o.investment - o.subsidy);
    const principal = Math.max(0, netInvestment - o.equity);
    const equity = netInvestment - principal;
    const pay = annuity(principal, o.interest, o.years);
    const offerCarbonTons = carbonTons(o.type, input, o.co2Included);
    const fixed = o.base + o.maintenance + o.extra;
    const annual = carbon.map((carbonPrice, y) => {
      const price = (o.energyPrice / 100) * energyRate(o.type, y);
      const feed = (state.pvFeed / 100) * (1 + state.feedGrowth / 100) ** y;
      const operating = input * price - pvUnits * (price - feed) + offerCarbonTons * carbonPrice + fixed;
      return { operating, total: operating + (y < o.years ? pay : 0) };
    });
    const npv =
      netInvestment + sum(annual.map((row, i) => row.operating / discount[i])) - o.residual / discount.at(-1);
    const cumulative = accumulate(
      annual.map((row) => row.total),
      equity,
    );
    return {
      ...o,
      input,
      wp,
      pv,
      grid,
      annual,
      npv,
      cash: cumulative.at(-1),
      pay,
      equity,
      principal,
      netInvestment,
      cumulative,
      breakEven: sustainedBreakEven(cumulative, gasCumulative),
    };
  });
  return { gas, gasCumulative, offers, heat };
}
function renderOffers() {
  let root = document.getElementById('offers');
  root.replaceChildren();
  s.offers.forEach((o, i) => {
    let card = node('div', 'offer'),
      head = node('div', 'offer-head'),
      del = node('button', 'remove', 'Entfernen');
    del.onclick = () => edit(() => s.offers.splice(i, 1));
    head.append(node('h3', '', o.name), del);
    card.append(head);
    let p = node('div', 'fields');
    card.append(p);
    let defs = [
      [
        'Heizsystem',
        o.type,
        (v) => switchFuel(o, v, 'energyPrice', 'annualKWh'),
        Object.entries(T).map(([k, t]) => [k, t[0]]),
      ],
      ['Investition (€)', o.investment, (v) => (o.investment = v)],
      ['Förderung (€)', o.subsidy, (v) => (o.subsidy = v)],
      ['Eigenkapital (€)', o.equity, (v) => (o.equity = v)],
      ['Kreditzins (%)', o.interest, (v) => (o.interest = v)],
      ['Laufzeit (ganze Jahre)', o.years, (v) => (o.years = v)],
      ['JAZ / Wirkungsgrad', o.efficiency, (v) => (o.efficiency = v)],
      ['Preis (ct/' + T[o.type][1] + ')', o.energyPrice, (v) => (o.energyPrice = v)],
      ['Grundpreis (€/Jahr)', o.base, (v) => (o.base = v)],
      ['Wartung (€/Jahr)', o.maintenance, (v) => (o.maintenance = v)],
      ['Weitere Kosten (€/Jahr)', o.extra, (v) => (o.extra = v)],
      ['Restwert (€)', o.residual, (v) => (o.residual = v)],
      [`Jahresverbrauch (${T[o.type][1]}; 0 = berechnen)`, o.annualKWh, (v) => (o.annualKWh = v)],
    ];
    if (fuelWithCarbon(o.type))
      defs.push([
        'CO₂ im Preis enthalten?',
        o.co2Included ? 'yes' : 'no',
        (v) => (o.co2Included = v === 'yes'),
        [
          ['yes', 'Ja'],
          ['no', 'Nein'],
        ],
      ]);
    defs.forEach((d) => field(p, ...d));
    let label = node('label');
    label.append(node('span', '', 'Angebotsname'));
    let inp = node('input');
    inp.value = o.name;
    inp.onchange = () => edit(() => (o.name = inp.value));
    label.append(inp);
    p.prepend(label);
    root.append(card);
  });
}
function draw(id, series) {
  let root = document.getElementById(id);
  root.replaceChildren();
  let w = 900,
    h = 300,
    l = 70,
    r = 15,
    t = 20,
    b = 45,
    ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    max = Math.max(1, ...series.flatMap((x) => x.values)) * 1.1;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  function elem(tag, attrs, text) {
    let x = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => x.setAttribute(k, v));
    if (text !== undefined) x.textContent = text;
    svg.append(x);
  }
  for (let j = 0; j <= 4; j++) {
    let y = t + ((h - t - b) * j) / 4;
    elem('line', { x1: l, y1: y, x2: w - r, y2: y, stroke: '#d9e4ed' });
    elem('text', { x: 4, y: y + 4, fill: '#64748b', 'font-size': 12 }, fmt(max * (1 - j / 4)));
  }
  series.forEach((z) => {
    let p = z.values
      .map(
        (v, i) =>
          `${l + (i * (w - l - r)) / Math.max(1, z.values.length - 1)},${h - b - (v / max) * (h - t - b)}`,
      )
      .join(' ');
    elem('polyline', { points: p, fill: 'none', stroke: z.color, 'stroke-width': 3 });
  });
  let count = series[0]?.values.length || 0;
  for (let i = 0; i < count; i++) {
    if (count > 15 && i % Math.ceil(count / 12)) continue;
    elem(
      'text',
      {
        x: l + (i * (w - l - r)) / Math.max(1, count - 1),
        y: h - 17,
        'text-anchor': 'middle',
        fill: '#64748b',
        'font-size': 11,
      },
      count === 12 ? M[i] : String(s.year + i),
    );
  }
  root.append(svg);
  let legend = node('div', 'chart-legend');
  series.forEach((z) => {
    let x = node('span');
    let d = node('i', 'dot');
    d.style.background = z.color;
    x.append(d, document.createTextNode(z.name));
    legend.append(x);
  });
  root.append(legend);
}
function table(id, headers, rows) {
  let root = document.getElementById(id);
  root.replaceChildren();
  let t = node('table'),
    thead = node('thead'),
    tr = node('tr');
  headers.forEach((x) => tr.append(node('th', '', x)));
  thead.append(tr);
  t.append(thead);
  let tb = node('tbody');
  rows.forEach((row) => {
    let r = node('tr');
    row.forEach((v) => r.append(node('td', '', String(v))));
    tb.append(r);
  });
  t.append(tb);
  root.append(t);
}
function results() {
  let c = compute(),
    gasPV = sum(c.gas.map((v, i) => v / (1 + s.discount / 100) ** (i + 1))),
    selected = document.getElementById('selected'),
    old = selected.value;
  selected.replaceChildren();
  c.offers.forEach((o) => {
    let opt = node('option', '', o.name);
    opt.value = o.id;
    selected.append(opt);
  });
  if (c.offers.some((o) => o.id === old)) selected.value = old;
  let o = c.offers.find((x) => x.id === selected.value) || c.offers[0],
    warnings = document.getElementById('warnings');
  warnings.replaceChildren();
  let msgs = [];
  if (Math.abs(sum(s.gas.months) - s.gas.annual) > 0.5)
    msgs.push(
      'Monatlicher Bestandsverbrauch weicht vom Jahresverbrauch ab; die Kostenrechnung verwendet den Jahreswert.',
    );
  if (s.offers.some((x) => x.subsidy > x.investment))
    msgs.push('Förderung übersteigt bei mindestens einem Angebot die Investition.');
  if (s.offers.some((x) => x.equity > x.investment - x.subsidy))
    msgs.push('Eigenkapital übersteigt den Finanzierungsbedarf.');
  if (s.offers.some((x) => x.efficiency <= 0)) msgs.push('JAZ/Wirkungsgrad muss positiv sein.');
  msgs.forEach((x) => warnings.append(node('div', 'warn', x)));
  let k = document.getElementById('kpis');
  k.replaceChildren();
  let cards = [
    ['Nutzwärmebedarf', fmt(c.heat) + ' kWh/Jahr'],
    ['Bestandskosten Jahr 1', eur(c.gas[0])],
    ['Bestand Barwert', eur(gasPV)],
    ['Angebote', String(c.offers.length)],
  ];
  if (o)
    cards.push(
      ['PV für ' + o.name, fmt(sum(o.pv)) + ' kWh/Jahr'],
      ['Break-even', o.breakEven ? o.breakEven + '. Jahr' : 'Nicht erreicht'],
    );
  cards.forEach(([a, b]) => {
    let e = node('div', 'kpi');
    e.append(node('span', '', a), node('strong', '', b));
    k.append(e);
  });
  let yearly = [{ name: 'Bestand', color: '#d24b4b', values: c.gas }],
    cumulative = [{ name: 'Bestand', color: '#d24b4b', values: c.gasCumulative }];
  c.offers.forEach((x, i) => {
    let color = ['#2380c4', '#289c72', '#9c6bc4', '#e3a63b'][i % 4];
    yearly.push({ name: x.name, color, values: x.annual.map((y) => y.total) });
    cumulative.push({ name: x.name, color, values: x.cumulative });
  });
  draw('annualChart', yearly);
  draw('cumulativeChart', cumulative);
  if (o) {
    draw('monthlyChart', [
      {
        name: 'Bestand Brennstoff-kWh',
        color: '#d24b4b',
        values: dist(s.gas.annual * T[s.gas.type][2], s.gas.months),
      },
      { name: 'Angebot Netz-kWh', color: '#2380c4', values: o.grid },
      { name: 'PV-Nutzung kWh', color: '#289c72', values: o.pv },
    ]);
    table(
      'monthlyTable',
      ['Monat', 'Bedarf kWh', 'PV kWh', 'Netz kWh', 'PV-Überschuss kWh'],
      M.map((m, i) => [m, fmt(o.wp[i], 1), fmt(o.pv[i], 1), fmt(o.grid[i], 1), fmt(s.pv[i], 1)]),
    );
  } else {
    document.getElementById('monthlyChart').replaceChildren();
    document.getElementById('monthlyTable').replaceChildren();
  }
  table(
    'resultTable',
    [
      'System',
      'Invest. nach Förderung',
      'Eigenkapital',
      'Kredit',
      'Rate/Jahr',
      'Barwert Kosten',
      'Liquidität gesamt',
      'Break-even',
    ],
    [
      ['Bestand', '–', '–', '–', '–', eur(gasPV), eur(sum(c.gas)), '–'],
      ...c.offers.map((x) => [
        x.name,
        eur(x.netInvestment),
        eur(x.equity),
        eur(x.principal),
        eur(x.pay),
        eur(x.npv),
        eur(x.cash),
        x.breakEven ? x.breakEven + '. Jahr' : '–',
      ]),
    ],
  );
}
function render() {
  let g = s.gas;
  group('existing', [
    [
      'Heizsystem',
      g.type,
      (v) => switchFuel(g, v, 'price', 'annual', true),
      Object.entries(T).map(([k, t]) => [k, t[0]]),
    ],
    [
      'Jahresverbrauch (' + T[g.type][1] + ')',
      g.annual,
      (v) => {
        g.annual = v;
        g.months = dist(v, P.winter);
      },
    ],
    ['Preis (ct/' + T[g.type][1] + ')', g.price, (v) => (g.price = v)],
    ['Wirkungsgrad / JAZ', g.efficiency, (v) => (g.efficiency = v)],
    ['Grundpreis (€/Jahr)', g.base, (v) => (g.base = v)],
    ['Wartung (€/Jahr)', g.maintenance, (v) => (g.maintenance = v)],
    ['Schornsteinfeger (€/Jahr)', g.chimney, (v) => (g.chimney = v)],
    ['Weitere Kosten (€/Jahr)', g.other, (v) => (g.other = v)],
    [
      'CO₂ im Preis enthalten?',
      g.co2Included ? 'yes' : 'no',
      (v) => (g.co2Included = v === 'yes'),
      [
        ['yes', 'Ja'],
        ['no', 'Nein'],
      ],
    ],
  ]);
  group('energy', [
    ['Einspeisevergütung (ct/kWh)', s.pvFeed, (v) => (s.pvFeed = v)],
    ['PV zeitlich nutzbar (%)', s.pvUsable, (v) => (s.pvUsable = Math.min(100, Math.max(0, v)))],
    [
      'PV verrechnen?',
      s.pvEnabled ? 'yes' : 'no',
      (v) => (s.pvEnabled = v === 'yes'),
      [
        ['yes', 'Ja'],
        ['no', 'Nein'],
      ],
    ],
    ['Preissteigerung übrige Energieträger (%/Jahr)', s.gasGrowth, (v) => (s.gasGrowth = v)],
    ['Strompreissteigerung (%/Jahr)', s.electricGrowth, (v) => (s.electricGrowth = v)],
    ['Einspeisevergütung Steigerung (%)', s.feedGrowth, (v) => (s.feedGrowth = v)],
  ]);
  group('general', [
    ['Startjahr', s.year, (v) => (s.year = Math.round(v))],
    ['Betrachtung (Jahre)', s.horizon, (v) => (s.horizon = Math.max(1, Math.min(50, Math.round(v))))],
    ['Diskontsatz (%)', s.discount, (v) => (s.discount = v)],
  ]);
  months('gasMonths', g.months, (i, v) => (g.months[i] = v), T[g.type][1]);
  months('pvMonths', s.pv, (i, v) => (s.pv[i] = v), 'kWh');
  months('wpMonths', s.wpShare, (i, v) => (s.wpShare[i] = v), '%');
  document.getElementById('gasSum').textContent = 'Summe: ' + fmt(sum(g.months), 1) + ' ' + T[g.type][1];
  document.getElementById('pvSum').textContent = 'Summe: ' + fmt(sum(s.pv), 1) + ' kWh';
  document.getElementById('wpSum').textContent =
    'Summe: ' + fmt(sum(s.wpShare), 2) + ' % (Berechnung normiert auf 100 %)';
  renderOffers();
  let co = document.getElementById('co2Rows');
  co.replaceChildren();
  s.co2.forEach((c) => field(co, String(c.year) + ' (€/t)', c.price, (v) => (c.price = v)));
  results();
}
function download(name, body, type) {
  let url = URL.createObjectURL(new Blob([body], { type })),
    a = node('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
document.getElementById('save').onclick = () =>
  download('heizsystem-vergleich.json', JSON.stringify(s, null, 2), 'application/json');
document.getElementById('loadButton').onclick = () => document.getElementById('load').click();
document.getElementById('load').onchange = async (event) => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('Datei ist größer als 2 MB');
    const candidate = migrate(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
    const previous = s;
    try {
      s = candidate;
      render();
      persist(candidate);
    } catch (error) {
      s = previous;
      render();
      throw error;
    }
    protectPreviousStorage = false;
    notice('storageNotice', '');
    notice('formNotice', 'JSON-Profil geladen und gespeichert.');
  } catch (error) {
    notice('formNotice', 'Import fehlgeschlagen. Dein bisheriges Profil ist unverändert. ' + error.message);
  } finally {
    input.value = '';
  }
};
document.getElementById('csv').onclick = () => {
  let c = compute(),
    rows = [['Jahr', 'Bestand', ...c.offers.map((x) => x.name)]];
  c.gas.forEach((v, i) =>
    rows.push([s.year + i, v.toFixed(2), ...c.offers.map((o) => o.annual[i].total.toFixed(2))]),
  );
  download(
    'heizsystem-vergleich.csv',
    '\ufeff' + rows.map((r) => r.join(';')).join('\r\n'),
    'text/csv;charset=utf-8',
  );
};
document.getElementById('print').onclick = () => window.print();
document.getElementById('addOffer').onclick = () => {
  let o = offer();
  o.name = 'Angebot ' + (s.offers.length + 1);
  s.offers.push(o);
  save();
  render();
};
document.getElementById('gasWinter').onclick = () => {
  s.gas.months = dist(s.gas.annual, P.winter);
  save();
  render();
};
document.getElementById('gasEqual').onclick = () => {
  s.gas.months = dist(s.gas.annual, P.equal);
  save();
  render();
};
document.querySelectorAll('[data-preset]').forEach(
  (b) =>
    (b.onclick = () => {
      s.wpShare = norm(P[b.dataset.preset]).map((x) => x * 100);
      save();
      render();
    }),
);
document.getElementById('normalize').onclick = () => {
  s.wpShare = norm(s.wpShare).map((x) => x * 100);
  save();
  render();
};
document.getElementById('selected').onchange = results;
document.getElementById('tests').onclick = () => {
  let checks = [
    ['Monatsnormierung', Math.abs(sum(norm(P.winter)) - 1) < 1e-9],
    ['PV-Überschuss', Math.abs(sum(fresh().pv) - 4450) < 0.001],
    ['Annuität', Math.abs(annuity(10000, 5, 5) - 2309.74798) < 0.01],
    ['Migration', migrate({ gas: { type: 'oil' }, offers: [] }).gas.type === 'oil'],
    ['Berechnung', compute().gas.length === s.horizon],
    [
      'Eigenkapital nicht als Rabatt',
      compute().offers.every(
        (x) =>
          Math.abs(
            x.npv -
              (x.netInvestment +
                sum(x.annual.map((a, i) => a.operating / (1 + s.discount / 100) ** (i + 1))) -
                x.residual / (1 + s.discount / 100) ** s.horizon),
          ) < 0.01,
      ),
    ],
  ];
  document.getElementById('testOutput').textContent = checks
    .map(([name, ok]) => (ok ? '✓ ' : '✗ ') + name)
    .join('\n');
};
try {
  render();
} catch (err) {
  let e = node('div', 'warn', 'Initialisierungsfehler: ' + err.message);
  document.querySelector('main').prepend(e);
  console.error(err);
}
