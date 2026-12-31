'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { createServer } = require('../src/server');
const { Store } = require('../src/store');
const { priorityScore, haversineMeters } = require('../src/domain');
const { SimulatedDetector, OnnxDetector } = require('../src/detector');

let server, base;
before(async () => {
  server = createServer({ store: new Store(), deviceKey: 'chave-teste' });
  await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, body, headers = {}) => fetch(base + path, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const det = (over = {}) => ({
  classe: 'buraco', latitude: -24.9555, longitude: -53.4552,
  confidence: 0.94, vehicle: 'Viatura 01', address: 'Av. Brasil, Centro', ...over,
});

test('health responde com classes e status', async () => {
  const r = await fetch(base + '/api/v1/health').then(x => x.json());
  assert.equal(r.ok, true);
  assert.ok(r.classes.includes('pessoa_restrita'));
  assert.equal(r.deviceKeyRequired, true);
});

test('ingestão sem chave é recusada; com chave cria ocorrência', async () => {
  const sem = await post('/api/v1/detections', det());
  assert.equal(sem.status, 401);
  const com = await post('/api/v1/detections', det(), { 'x-device-key': 'chave-teste' });
  assert.equal(com.status, 201);
  const body = await com.json();
  assert.equal(body.deduplicated, false);
  assert.equal(body.occurrence.status, 'novo');
  assert.ok(body.occurrence.priority > 7);
});

test('deduplicação: mesmo buraco a poucos metros funde, não duplica', async () => {
  const r = await post('/api/v1/detections', det({ latitude: -24.95545, longitude: -53.45515 }), { 'x-device-key': 'chave-teste' });
  const body = await r.json();
  assert.equal(body.deduplicated, true);
  assert.equal(body.occurrence.detections, 2);
  const list = await fetch(base + '/api/v1/occurrences').then(x => x.json());
  assert.equal(list.occurrences.filter(o => o.classe === 'buraco').length, 1);
});

test('classe diferente no mesmo lugar NÃO funde', async () => {
  const r = await post('/api/v1/detections', det({ classe: 'entulho' }), { 'x-device-key': 'chave-teste' });
  assert.equal((await r.json()).deduplicated, false);
});

test('validação recusa classe/coordenada/confiança inválidas', async () => {
  for (const bad of [det({ classe: 'ovni' }), det({ latitude: 999 }), det({ confidence: 2 })]) {
    const r = await post('/api/v1/detections', bad, { 'x-device-key': 'chave-teste' });
    assert.equal(r.status, 400);
  }
});

test('fluxo de status e "voltou" ao detectar de novo após resolver', async () => {
  const list = await fetch(base + '/api/v1/occurrences?classe=buraco').then(x => x.json());
  const id = list.occurrences[0].id;
  const patch = (status) => fetch(`${base}/api/v1/occurrences/${id}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }),
  }).then(x => x.json());
  assert.equal((await patch('em_atendimento')).occurrence.status, 'em_atendimento');
  assert.equal((await patch('resolvido')).occurrence.status, 'resolvido');
  const again = await post('/api/v1/detections', det(), { 'x-device-key': 'chave-teste' }).then(x => x.json());
  assert.equal(again.occurrence.status, 'voltou');
  const bad = await fetch(`${base}/api/v1/occurrences/${id}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'sumiu' }),
  });
  assert.equal(bad.status, 400);
});

test('detalhe, filtro e estatísticas', async () => {
  const list = await fetch(base + '/api/v1/occurrences?status=voltou').then(x => x.json());
  assert.equal(list.occurrences.length, 1);
  const one = await fetch(`${base}/api/v1/occurrences/${list.occurrences[0].id}`).then(x => x.json());
  assert.equal(one.occurrence.classe, 'buraco');
  assert.ok(one.occurrence.history.length >= 4);
  const stats = await fetch(base + '/api/v1/stats').then(x => x.json());
  assert.equal(stats.stats.total, 2);
  assert.equal(stats.stats.returned, 1);
  assert.ok(stats.stats.totalDetections >= 4);
  const missing = await fetch(base + '/api/v1/occurrences/occ_9999');
  assert.equal(missing.status, 404);
});

test('prioridade: pessoa em área restrita > mato alto; espera aumenta', () => {
  const now = Date.now();
  const baseOcc = { confidence: 0.9, detections: 1, firstSeenAt: new Date(now).toISOString() };
  const pessoa = priorityScore({ ...baseOcc, classe: 'pessoa_restrita' }, now);
  const mato = priorityScore({ ...baseOcc, classe: 'mato_alto' }, now);
  assert.ok(pessoa > mato && pessoa <= 10);
  const velho = priorityScore({ ...baseOcc, classe: 'mato_alto', firstSeenAt: new Date(now - 72 * 3600000).toISOString() }, now);
  assert.ok(velho > mato);
});

test('haversine: distância conhecida em Cascavel', () => {
  const d = haversineMeters(-24.9555, -53.4552, -24.9538, -53.4510);
  assert.ok(d > 400 && d < 520, `esperado ~460m, veio ${d}`);
});

test('detector simulado devolve detecção no contrato; ONNX sem modelo avisa claro', async () => {
  const sim = new SimulatedDetector({ seed: 42 });
  let found = [];
  for (let i = 0; i < 20 && !found.length; i++) {
    found = await sim.detect(null, { latitude: -24.95, longitude: -53.45, vehicle: 'Viatura 01' });
  }
  assert.equal(found.length, 1);
  assert.ok(found[0].classe && found[0].confidence >= 0.72);
  await assert.rejects(() => new OnnxDetector('models/inexistente.onnx').detect('x.jpg', {}), /não encontrado/);
});

test('simulador enche o painel via API', async () => {
  const r = await post('/api/v1/simulate', {});
  const body = await r.json();
  assert.equal(body.simulated, 8);
  assert.ok(body.stats.total >= 8);
});

test('feedback de treino: marcar, filtrar, stats, exportar e desmarcar', async () => {
  const list = await fetch(base + '/api/v1/occurrences?classe=buraco').then(x => x.json());
  const id = list.occurrences[0].id;
  const fb = (feedback) => fetch(`${base}/api/v1/occurrences/${id}/feedback`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ feedback }),
  });

  // inválido e inexistente
  assert.equal((await fb('talvez')).status, 400);
  const missing = await fetch(`${base}/api/v1/occurrences/occ_9999/feedback`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ feedback: 'confirmado' }),
  });
  assert.equal(missing.status, 404);

  // marca falso positivo: sai da fila aberta, continua visível com filtro
  const marked = await fb('falso_positivo').then(x => x.json());
  assert.equal(marked.occurrence.feedback, 'falso_positivo');
  assert.ok(marked.occurrence.history.some(h => h.event === 'feedback:falso_positivo'));
  const stats1 = await fetch(base + '/api/v1/stats').then(x => x.json());
  assert.equal(stats1.stats.falsosPositivos, 1);
  assert.ok(stats1.stats.semFeedback >= 1);
  const filtered = await fetch(base + '/api/v1/occurrences?feedback=falso_positivo').then(x => x.json());
  assert.equal(filtered.occurrences.length, 1);
  const sem = await fetch(base + '/api/v1/occurrences?feedback=sem_feedback').then(x => x.json());
  assert.ok(sem.occurrences.every(o => !o.feedback));

  // export traz só as marcadas
  const exp = await fetch(base + '/api/v1/feedback/export').then(x => x.json());
  assert.equal(exp.total, 1);
  assert.equal(exp.occurrences[0].id, id);

  // troca para confirmado e depois desmarca
  assert.equal((await fb('confirmado').then(x => x.json())).occurrence.feedback, 'confirmado');
  const stats2 = await fetch(base + '/api/v1/stats').then(x => x.json());
  assert.equal(stats2.stats.confirmados, 1);
  assert.equal(stats2.stats.falsosPositivos, 0);
  assert.equal((await fb(null).then(x => x.json())).occurrence.feedback, null);
});
