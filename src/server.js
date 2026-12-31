'use strict';
/**
 * Vigia Urbana — backend API-first, sem dependências (só Node).
 *
 *   POST /api/v1/detections          ingestão (dispositivo/veículo)
 *   GET  /api/v1/occurrences         lista (?classe=&status=)
 *   GET  /api/v1/occurrences/:id     detalhe
 *   PATCH /api/v1/occurrences/:id    muda status { status }
 *   PATCH /api/v1/occurrences/:id/feedback  feedback de treino { feedback: 'confirmado'|'falso_positivo'|null }
 *   GET  /api/v1/feedback/export     ocorrências marcadas (material de retreino)
 *   GET  /api/v1/stats               estatísticas
 *   POST /api/v1/simulate            roda o simulador de veículo (demonstração)
 *   GET  /api/v1/health
 *
 * Autenticação: se DEVICE_KEY estiver definida, a ingestão exige o cabeçalho
 * x-device-key. Sem a variável, aceita qualquer dispositivo (modo demonstração).
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('./store');
const { CLASSES, STATUSES, FEEDBACKS, validateDetection } = require('./domain');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 4_000_000) reject(new Error('corpo muito grande')); else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

function createServer({ store = new Store(), deviceKey = process.env.DEVICE_KEY || null } = {}) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-device-key', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS' });
        return res.end();
      }

      if (p === '/api/v1/health') {
        return sendJson(res, 200, { ok: true, app: 'vigia-urbana', version: '0.1.2', classes: Object.keys(CLASSES), statuses: STATUSES, feedbacks: FEEDBACKS, deviceKeyRequired: !!deviceKey });
      }

      if (p === '/api/v1/config' && req.method === 'GET') {
        return sendJson(res, 200, { app: 'vigia-urbana', version: '0.1.2', classes: CLASSES, statuses: STATUSES, feedbacks: FEEDBACKS, deviceKeyRequired: !!deviceKey, storage: 'memory-test' });
      }

      if (p === '/api/v1/detections' && req.method === 'POST') {
        if (deviceKey && req.headers['x-device-key'] !== deviceKey) {
          return sendJson(res, 401, { error: { code: 'invalid_device_key', message: 'Chave de dispositivo inválida.' } });
        }
        const body = await readBody(req);
        const errors = validateDetection(body);
        if (errors.length) return sendJson(res, 400, { error: { code: 'invalid_detection', message: errors.join('; ') } });
        const det = {
          classe: body.classe,
          latitude: Number(body.latitude), longitude: Number(body.longitude),
          confidence: Number(body.confidence),
          photo: body.photo || null,
          vehicle: body.vehicle || 'desconhecido',
          address: body.address || null,
          capturedAt: body.capturedAt || null,
        };
        const t0 = Date.now();
        const { occurrence, deduplicated } = store.addDetection(det);
        return sendJson(res, deduplicated ? 200 : 201, { occurrence, deduplicated, processedMs: Date.now() - t0 });
      }

      if (p === '/api/v1/occurrences' && req.method === 'GET') {
        return sendJson(res, 200, { occurrences: store.list({ classe: url.searchParams.get('classe') || undefined, status: url.searchParams.get('status') || undefined, feedback: url.searchParams.get('feedback') || undefined }) });
      }

      const fbMatch = p.match(/^\/api\/v1\/occurrences\/([\w-]+)\/feedback$/);
      if (fbMatch && req.method === 'PATCH') {
        const body = await readBody(req);
        if (body.feedback !== null && !FEEDBACKS.includes(body.feedback)) {
          return sendJson(res, 400, { error: { code: 'invalid_feedback', message: `feedback deve ser um de: ${FEEDBACKS.join(', ')} ou null` } });
        }
        const occ = store.setFeedback(fbMatch[1], body.feedback, body.by || 'painel');
        return occ ? sendJson(res, 200, { occurrence: occ })
                   : sendJson(res, 404, { error: { code: 'not_found', message: 'Ocorrência não encontrada.' } });
      }

      if (p === '/api/v1/feedback/export' && req.method === 'GET') {
        const items = store.feedbackExport();
        return sendJson(res, 200, { exportedAt: new Date().toISOString(), total: items.length, occurrences: items });
      }

      const occMatch = p.match(/^\/api\/v1\/occurrences\/([\w-]+)$/);
      if (occMatch && req.method === 'GET') {
        const occ = store.get(occMatch[1]);
        return occ ? sendJson(res, 200, { occurrence: occ })
                   : sendJson(res, 404, { error: { code: 'not_found', message: 'Ocorrência não encontrada.' } });
      }
      if (occMatch && req.method === 'PATCH') {
        const body = await readBody(req);
        if (!STATUSES.includes(body.status)) {
          return sendJson(res, 400, { error: { code: 'invalid_status', message: `status deve ser um de: ${STATUSES.join(', ')}` } });
        }
        const occ = store.setStatus(occMatch[1], body.status, body.by || 'painel');
        return occ ? sendJson(res, 200, { occurrence: occ })
                   : sendJson(res, 404, { error: { code: 'not_found', message: 'Ocorrência não encontrada.' } });
      }

      if (p === '/api/v1/stats' && req.method === 'GET') {
        return sendJson(res, 200, { stats: store.stats() });
      }

      if (p === '/api/v1/simulate' && req.method === 'POST') {
        const { runSimulation } = require('./simulator');
        const port = server.address() && server.address().port;
        const t0 = Date.now();
        const { results } = await runSimulation(`http://127.0.0.1:${port}`, { intervalMs: 250, deviceKey });
        return sendJson(res, 200, { simulated: results.length, elapsedMs: Date.now() - t0, stats: store.stats() });
      }

      // Arquivos estáticos do painel
      const file = p === '/' ? 'index.html' : p.slice(1);
      const full = path.normalize(path.join(PUBLIC_DIR, file));
      if (full.startsWith(PUBLIC_DIR) && fs.existsSync(full) && fs.statSync(full).isFile()) {
        res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
        return res.end(fs.readFileSync(full));
      }
      return sendJson(res, 404, { error: { code: 'not_found', message: 'Rota não encontrada.' } });
    } catch (e) {
      return sendJson(res, 500, { error: { code: 'internal', message: e.message } });
    }
  });
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3100);
  createServer().listen(port, () => {
    console.log(`Vigia Urbana rodando em http://localhost:${port}`);
    console.log(process.env.DEVICE_KEY ? 'Ingestão protegida por DEVICE_KEY.' : 'Modo demonstração: ingestão sem chave (defina DEVICE_KEY para proteger).');
  });
}

module.exports = { createServer };
