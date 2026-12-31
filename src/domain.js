'use strict';

const CLASSES = {
  buraco:            { label: 'Buraco',                  severity: 8, color: '#e5484d', icon: '🕳️' },
  entulho:           { label: 'Entulho',                 severity: 6, color: '#f76b15', icon: '🧱' },
  mato_alto:         { label: 'Mato alto',               severity: 4, color: '#46a758', icon: '🌿' },
  sinalizacao:       { label: 'Sinalização apagada',     severity: 7, color: '#ffb224', icon: '🚸' },
  pessoa_restrita:   { label: 'Pessoa em área restrita', severity: 10, color: '#8e4ec6', icon: '🚨' },
};
const STATUSES = ['novo', 'em_atendimento', 'resolvido', 'voltou'];
const STATUS_LABELS = { novo: 'Novo', em_atendimento: 'Em atendimento', resolvido: 'Resolvido', voltou: 'Voltou' };
/** Feedback de treinamento: humano confirma se a detecção era real. */
const FEEDBACKS = ['confirmado', 'falso_positivo'];

function haversineMeters(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Prioridade 0–10: gravidade da classe (peso maior) + confiança + tempo esperando. */
function priorityScore(occ, now = Date.now()) {
  const meta = CLASSES[occ.classe] || { severity: 5 };
  const ageHours = Math.max(0, (now - new Date(occ.firstSeenAt).getTime()) / 3600000);
  const ageBonus = Math.min(2, ageHours / 24); // até +2 após 48h esperando
  const repeatBonus = Math.min(1, (occ.detections - 1) * 0.25); // visto de novo = continua lá
  const raw = meta.severity * 0.7 + occ.confidence * 2 + ageBonus + repeatBonus;
  return Math.round(Math.min(10, raw) * 10) / 10;
}

function validateDetection(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['corpo inválido'];
  if (!CLASSES[body.classe]) errors.push(`classe inválida: ${body.classe}`);
  const lat = Number(body.latitude), lng = Number(body.longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.push('latitude inválida');
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) errors.push('longitude inválida');
  const conf = Number(body.confidence);
  if (!Number.isFinite(conf) || conf < 0 || conf > 1) errors.push('confidence deve estar entre 0 e 1');
  if (body.photo != null && typeof body.photo !== 'string') errors.push('photo deve ser URL ou data URI');
  if (body.photo && body.photo.length > 3_000_000) errors.push('photo muito grande (máx ~2 MB)');
  return errors;
}

module.exports = { CLASSES, STATUSES, STATUS_LABELS, FEEDBACKS, haversineMeters, priorityScore, validateDetection };
