'use strict';
/**
 * Simulador de veículo: percorre uma rota em Cascavel/PR e "detecta"
 * problemas pelo caminho, enviando foto + GPS para a API — o mesmo fluxo
 * que a câmera real com YOLO vai fazer.
 * Uso:  node src/simulator.js [baseUrl] [intervaloMs]
 */
const { SimulatedDetector } = require('./detector');
const { demoPhoto } = require('./photos');

// Rota plausível pelo centro de Cascavel (Av. Brasil / região central).
const ROUTE = [
  { latitude: -24.9555, longitude: -53.4552, address: 'Av. Brasil, Centro' },
  { latitude: -24.9538, longitude: -53.4510, address: 'Av. Brasil, Centro' },
  { latitude: -24.9519, longitude: -53.4465, address: 'Rua Paraná, Centro' },
  { latitude: -24.9495, longitude: -53.4420, address: 'Rua Sete de Setembro' },
  { latitude: -24.9470, longitude: -53.4385, address: 'Av. Tancredo Neves' },
  { latitude: -24.9448, longitude: -53.4340, address: 'Bairro Coqueiral' },
  { latitude: -24.9590, longitude: -53.4600, address: 'Rua Rio Grande do Sul' },
  { latitude: -24.9620, longitude: -53.4655, address: 'Bairro Maria Luiza' },
  { latitude: -24.9655, longitude: -53.4490, address: 'Av. Carlos Gomes' },
  { latitude: -24.9680, longitude: -53.4410, address: 'Bairro Canadá' },
];

const FIXED_FINDINGS = [
  { classe: 'buraco', confidence: 0.94, ...ROUTE[0] },
  { classe: 'entulho', confidence: 0.88, ...ROUTE[2] },
  { classe: 'mato_alto', confidence: 0.81, ...ROUTE[5] },
  { classe: 'sinalizacao', confidence: 0.86, ...ROUTE[3] },
  { classe: 'buraco', confidence: 0.91, ...ROUTE[7] },
  { classe: 'pessoa_restrita', confidence: 0.93, latitude: -24.9580, longitude: -53.4520, address: 'Pátio municipal (área restrita)' },
  { classe: 'entulho', confidence: 0.79, ...ROUTE[8] },
  { classe: 'mato_alto', confidence: 0.84, ...ROUTE[9] },
];

async function postDetection(baseUrl, det, deviceKey) {
  const res = await fetch(`${baseUrl}/api/v1/detections`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(deviceKey ? { 'x-device-key': deviceKey } : {}) },
    body: JSON.stringify(det),
  });
  if (!res.ok) throw new Error(`API respondeu ${res.status}: ${await res.text()}`);
  return res.json();
}

async function runSimulation(baseUrl, { intervalMs = 900, vehicle = 'Viatura 01', deviceKey = process.env.DEVICE_KEY } = {}) {
  const started = Date.now();
  const results = [];
  for (const f of FIXED_FINDINGS) {
    const det = { ...f, vehicle, photo: demoPhoto(f.classe, f.confidence), capturedAt: new Date().toISOString() };
    const r = await postDetection(baseUrl, det, deviceKey);
    results.push(r);
    if (intervalMs) await new Promise((res) => setTimeout(res, intervalMs));
  }
  return { results, elapsedMs: Date.now() - started };
}

if (require.main === module) {
  const baseUrl = process.argv[2] || 'http://localhost:3100';
  const intervalMs = Number(process.argv[3] || 900);
  runSimulation(baseUrl, { intervalMs })
    .then(({ results, elapsedMs }) => {
      for (const r of results) {
        console.log(`${r.deduplicated ? '↻ fundida' : '＋ nova  '} ${r.occurrence.label} — ${r.occurrence.address || ''} (prioridade ${r.occurrence.priority})`);
      }
      console.log(`\n${results.length} detecções enviadas em ${(elapsedMs / 1000).toFixed(1)}s. Painel: ${baseUrl}`);
    })
    .catch((e) => { console.error('Erro no simulador:', e.message); process.exit(1); });
}

module.exports = { runSimulation, ROUTE, FIXED_FINDINGS };
