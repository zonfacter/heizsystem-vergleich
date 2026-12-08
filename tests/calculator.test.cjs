const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(resolve(__dirname, '../app.js'), 'utf8');
function app(initial, rejectWrite = false) {
  function node() {
    return {
      style: {},
      children: [],
      append(...items) {
        this.children.push(...items);
      },
      prepend(...items) {
        this.children.unshift(...items);
      },
      replaceChildren() {
        this.children = [];
      },
      addEventListener() {},
      setAttribute() {},
    };
  }
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, node());
    return elements.get(id);
  };
  let saved = initial;
  const context = vm.createContext({
    document: {
      getElementById: byId,
      createElement: node,
      createElementNS: node,
      createTextNode: node,
      querySelectorAll: () => [],
    },
    localStorage: {
      getItem: () => saved ?? null,
      setItem(_, value) {
        if (rejectWrite) throw new Error('Speicher voll');
        saved = value;
      },
    },
    alert: (message) => {
      throw new Error(message);
    },
  });
  const run = (script) => vm.runInContext(script, context);
  run(source);
  return {
    run,
    byId,
    saved: () => saved,
    load: (contents) =>
      byId('load').onchange({
        target: { files: [{ size: contents.length, text: async () => contents }] },
      }),
  };
}

test('Beispiel startet und alle eingebauten Selbsttests bestehen', () => {
  const { byId } = app();
  assert.equal(byId('pvMonths').children.length, 12);
  byId('tests').onclick();
  const lines = byId('testOutput').textContent.split('\n');
  assert.equal(lines.length, 6);
  assert.ok(lines.every((line) => line.startsWith('✓')));
});

test('gültiges altes Profil lädt und überlebt Neuladen unverändert', async () => {
  const a = app();
  const pv = Array.from({ length: 12 }, (_, i) => 11.5 * (i + 1));
  await a.load(
    JSON.stringify({ version: 4, gas: { type: 'oil' }, pv, offers: [{ type: 'oil', annualKWh: 1000 }] }),
  );
  const saved = JSON.parse(a.saved());
  assert.deepEqual(saved.pv, pv);
  assert.equal(saved.offers[0].co2Included, true);
  assert.equal(app(a.saved()).run('compute().offers[0].input'), 1000);
  assert.deepEqual(JSON.parse(app(a.saved()).run('JSON.stringify(s.pv)')), pv);
});

test('fehlerhafter Import und Schreibfehler lassen Speicher und Eingabemaske unverändert', async () => {
  const good = JSON.stringify({ gas: { type: 'oil' }, offers: [], pv: Array(12).fill(112.5) });
  const a = app();
  await a.load(good);
  const prior = a.saved();
  for (const bad of [
    '{',
    JSON.stringify({ gas: { type: 'unsupported' }, offers: [] }),
    JSON.stringify({ gas: { type: 'constructor' }, offers: [] }),
    JSON.stringify({ gas: { base: '100' }, offers: [] }),
    JSON.stringify({ gas: {}, pv: Array(11).fill(20), offers: [] }),
    JSON.stringify({ gas: {}, offers: [{ years: 2.4 }] }),
    JSON.stringify({ gas: {}, offers: [{ years: 0 }] }),
    JSON.stringify({ gas: {}, offers: [], co2: null }),
  ]) {
    await a.load(bad);
    assert.match(a.byId('formNotice').textContent, /unverändert/);
    assert.equal(a.saved(), prior);
    assert.equal(a.run('s.pv[0]'), 112.5);
    assert.equal(a.byId('pvMonths').children.length, 12);
  }
  const blocked = app(prior, true);
  await blocked.load(JSON.stringify({ gas: { type: 'gas' }, offers: [] }));
  assert.match(blocked.byId('formNotice').textContent, /Speicher voll/);
  assert.equal(blocked.saved(), prior);
  assert.equal(blocked.run('s.gas.type'), 'oil');
});

test('ungültiger alter Speicher wird nicht beim Start überschrieben', () => {
  const broken = '{"gas":{"type":"invalid"},"offers":[]}';
  const restored = app(broken);
  assert.equal(restored.saved(), broken);
  assert.equal(restored.byId('pvMonths').children.length, 12);
  assert.match(restored.byId('storageNotice').textContent, /nicht geladen/);
});

test('CO₂ gleich für Bestand und gleichwertiges Gas- oder Öl-Angebot; Altpreis bleibt inklusive', () => {
  const a = app();
  for (const [fuel, units, expected] of [
    ['gas', 10000, 1130.65],
    ['oil', 1000, 1172.9],
  ]) {
    const get = (included) =>
      JSON.parse(
        a.run(`(() => {
      const t = fresh(); t.horizon = 1; t.gas = {...t.gas, type: '${fuel}', annual: ${units}, efficiency: .9,
        price: 100000/${units}, base: 0, maintenance: 0, chimney: 0, other: 0, co2Included: false};
      t.offers = [{...offer(), type: '${fuel}', efficiency: .9, energyPrice: t.gas.price, co2Included: ${included},
        investment: 0, subsidy: 0, equity: 0, base: 0, maintenance: 0, extra: 0}];
      const result = compute(t); return JSON.stringify([result.gas[0], result.offers[0].annual[0].operating]);
    })()`),
      );
    assert.deepEqual(get(false), [expected, expected]);
    assert.deepEqual(get(true), [expected, 1000]);
  }
});

test('Annuity und Liquidität nutzen dieselbe Laufzeit; Vorteil muss bestehen bleiben', () => {
  const { run } = app();
  assert.equal(
    run(`(() => {
    let t = fresh(); t.horizon = 4;
    Object.assign(t.offers[0], {investment: 12000, subsidy: 0, equity: 0, interest: 0, years: 2,
      annualKWh: 100, energyPrice: 0, base: 0, maintenance: 0, extra: 0});
    t.pvEnabled = false;
    return compute(t).offers[0].cash;
  })()`),
    12000,
  );
  assert.equal(run('sustainedBreakEven([99, 207.76], [100, 200])'), null);
  assert.equal(run('sustainedBreakEven([110, 190, 280], [100, 200, 300])'), 2);
});

test('Brennstoffwechsel behält Energie und variablen Preis statt alter nackter Zahlen', () => {
  const a = app();
  const values = JSON.parse(
    a.run(`(() => {
    switchFuel(s.gas, 'oil', 'price', 'annual', true);
    return JSON.stringify([s.gas.annual, s.gas.price, sum(s.gas.months)]);
  })()`),
  );
  assert.equal(values[0], 1800);
  assert.equal(values[1], 105);
  assert.ok(Math.abs(values[2] - 1800) < 0.001);
});
