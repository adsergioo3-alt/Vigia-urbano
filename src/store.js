'use strict';
const { CLASSES, haversineMeters, priorityScore } = require('./domain');

const DEDUP_RADIUS_M = Number(process.env.DEDUP_RADIUS_M || 30);

class Store {
  constructor() {
    this.occurrences = new Map();
    this.seq = 0;
  }

  /**
   * Registra uma detecção. Se já existe ocorrência aberta da mesma classe
   * a até DEDUP_RADIUS_M metros, funde nela (deduplicação): o veículo passa
   * todo dia pelo mesmo buraco e o painel não enche de duplicatas.
   * Se a ocorrência fundida estava "resolvido", ela volta como "voltou".
   */
  addDetection(det, now = new Date()) {
    for (const occ of this.occurrences.values()) {
      if (occ.classe !== det.classe) continue;
      const d = haversineMeters(occ.latitude, occ.longitude, det.latitude, det.longitude);
      if (d <= DEDUP_RADIUS_M) {
        occ.detections += 1;
        occ.lastSeenAt = now.toISOString();
        occ.confidence = Math.max(occ.confidence, det.confidence);
        if (det.photo) occ.photo = det.photo;
        occ.vehicle = det.vehicle || occ.vehicle;
        if (occ.status === 'resolvido') {
          occ.status = 'voltou';
          occ.history.push({ at: now.toISOString(), event: 'voltou', by: det.vehicle || 'dispositivo' });
        } else {
          occ.history.push({ at: now.toISOString(), event: 'detectado_novamente', by: det.vehicle || 'dispositivo' });
        }
        return { occurrence: this.present(occ), deduplicated: true };
      }
    }
    this.seq += 1;
    const occ = {
      id: `occ_${String(this.seq).padStart(4, '0')}`,
      classe: det.classe,
      label: CLASSES[det.classe].label,
      latitude: det.latitude,
      longitude: det.longitude,
      confidence: det.confidence,
      photo: det.photo || null,
      vehicle: det.vehicle || 'desconhecido',
      address: det.address || null,
      status: 'novo',
      feedback: null,
      detections: 1,
      firstSeenAt: det.capturedAt || now.toISOString(),
      lastSeenAt: now.toISOString(),
      history: [{ at: now.toISOString(), event: 'detectado', by: det.vehicle || 'dispositivo' }],
    };
    this.occurrences.set(occ.id, occ);
    return { occurrence: this.present(occ), deduplicated: false };
  }

  present(occ) {
    return { ...occ, priority: priorityScore(occ) };
  }

  list({ classe, status, feedback } = {}) {
    let items = [...this.occurrences.values()];
    if (classe) items = items.filter((o) => o.classe === classe);
    if (status) items = items.filter((o) => o.status === status);
    if (feedback === 'sem_feedback') items = items.filter((o) => !o.feedback);
    else if (feedback) items = items.filter((o) => o.feedback === feedback);
    return items
      .map((o) => this.present(o))
      .sort((a, b) => b.priority - a.priority || new Date(b.lastSeenAt) - new Date(a.lastSeenAt));
  }

  get(id) {
    const occ = this.occurrences.get(id);
    return occ ? this.present(occ) : null;
  }

  setStatus(id, status, by = 'painel') {
    const occ = this.occurrences.get(id);
    if (!occ) return null;
    occ.status = status;
    occ.history.push({ at: new Date().toISOString(), event: `status:${status}`, by });
    return this.present(occ);
  }

  setFeedback(id, feedback, by = 'painel') {
    const occ = this.occurrences.get(id);
    if (!occ) return null;
    occ.feedback = feedback;
    occ.history.push({ at: new Date().toISOString(), event: `feedback:${feedback || 'limpo'}`, by });
    return this.present(occ);
  }

  /** Ocorrências marcadas para retreino (com foto), para exportação. */
  feedbackExport() {
    return [...this.occurrences.values()]
      .filter((o) => o.feedback)
      .map((o) => this.present(o));
  }

  stats() {
    const all = [...this.occurrences.values()];
    const byClass = {}, byStatus = {};
    for (const o of all) {
      byClass[o.classe] = (byClass[o.classe] || 0) + 1;
      byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    }
    const open = all.filter((o) => o.status !== 'resolvido' && o.feedback !== 'falso_positivo');
    return {
      total: all.length,
      open: open.length,
      resolved: byStatus.resolvido || 0,
      returned: byStatus.voltou || 0,
      totalDetections: all.reduce((s, o) => s + o.detections, 0),
      byClass, byStatus,
      confirmados: all.filter((o) => o.feedback === 'confirmado').length,
      falsosPositivos: all.filter((o) => o.feedback === 'falso_positivo').length,
      semFeedback: all.filter((o) => !o.feedback).length,
      avgPriorityOpen: open.length
        ? Math.round((open.reduce((s, o) => s + priorityScore(o), 0) / open.length) * 10) / 10
        : 0,
    };
  }
}

module.exports = { Store, DEDUP_RADIUS_M };
