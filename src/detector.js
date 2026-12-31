'use strict';
/**
 * Interface de detecção — é aqui que o modelo entra.
 *
 * Contrato: um detector recebe um frame (Buffer JPEG ou caminho) + metadados
 * do veículo (latitude, longitude, vehicle, capturedAt) e devolve uma lista
 * de detecções: [{ classe, confidence, latitude, longitude, vehicle, photo }].
 * Quem chama (src/vehicle-agent.js no futuro, ou o simulador hoje) envia cada
 * detecção para POST /api/v1/detections. O servidor não sabe nem precisa saber
 * se quem detectou foi o YOLO, um humano ou o simulador.
 *
 * Modos:
 *  - SimulatedDetector: funciona agora, sem modelo. Gera detecções plausíveis
 *    para demonstrar o fluxo foto → IA → painel.
 *  - OnnxDetector: YOLO de buraco treinado e exportado para ONNX
 *    (models/buraco.onnx, ver docs/TREINO.md). Roda via ml/detect.py no
 *    ambiente isolado .venv (onnxruntime CPU). Ativar: DETECTOR=onnx.
 *
 * Câmera real no veículo (próximo passo, ver README):
 *  - Câmera IP/veicular via RTSP: ler frames com ffmpeg
 *    (ffmpeg -i rtsp://... -vf fps=2 frame.jpg) ou biblioteca RTSP;
 *  - GPS do veículo (módulo NEO-6M / OBD / celular) carimba lat/lng no frame;
 *  - só envia quando detecta algo acima do limiar, para economizar dados móveis.
 */

const CLASSES = ['buraco', 'entulho', 'mato_alto', 'sinalizacao', 'pessoa_restrita'];

class SimulatedDetector {
  constructor({ seed = Date.now() } = {}) {
    this.rand = mulberry32(seed);
  }
  async detect(frame, meta = {}) {
    // "IA" simulada: 70% dos frames têm um achado.
    if (this.rand() > 0.7) return [];
    const classe = CLASSES[Math.floor(this.rand() * CLASSES.length)];
    return [{
      classe,
      confidence: Math.round((0.72 + this.rand() * 0.27) * 100) / 100,
      latitude: meta.latitude,
      longitude: meta.longitude,
      vehicle: meta.vehicle || 'simulador',
      address: meta.address || null,
      photo: meta.photo || null,
      capturedAt: meta.capturedAt || new Date().toISOString(),
    }];
  }
}

class OnnxDetector {
  constructor(modelPath = 'models/buraco.onnx') {
    this.modelPath = modelPath;
  }
  async detect(frame, meta = {}) {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { execFile } = require('child_process');
    const root = path.join(__dirname, '..');
    const model = path.isAbsolute(this.modelPath) ? this.modelPath : path.join(root, this.modelPath);
    if (!fs.existsSync(model)) {
      throw new Error(`Modelo ONNX não encontrado: ${model}. Treine com ml/train.py (docs/TREINO.md) ou use DETECTOR=simulado.`);
    }
    let framePath = frame, tempPath = null;
    if (Buffer.isBuffer(frame)) {
      tempPath = path.join(os.tmpdir(), `vigia-frame-${Date.now()}.jpg`);
      fs.writeFileSync(tempPath, frame);
      framePath = tempPath;
    }
    const python = fs.existsSync(path.join(root, '.venv/bin/python'))
      ? path.join(root, '.venv/bin/python') : 'python3';
    try {
      const stdout = await new Promise((resolve, reject) => {
        execFile(python, [path.join(root, 'ml/detect.py'), framePath],
          { cwd: root, timeout: 60000 },
          (err, out, stderr) => err ? reject(new Error(stderr || err.message)) : resolve(out));
      });
      const { detections } = JSON.parse(stdout.trim().split('\n').pop());
      return detections.map(d => ({
        classe: d.classe, confidence: d.confidence, bbox: d.bbox,
        latitude: meta.latitude, longitude: meta.longitude,
        vehicle: meta.vehicle || 'veiculo', address: meta.address || null,
        photo: meta.photo || null,
        capturedAt: meta.capturedAt || new Date().toISOString(),
      }));
    } finally {
      if (tempPath) fs.unlink(tempPath, () => {});
    }
  }
}

function getDetector() {
  if (process.env.DETECTOR === 'onnx') return new OnnxDetector(process.env.MODEL_PATH || 'models/buraco.onnx');
  return new SimulatedDetector();
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = { SimulatedDetector, OnnxDetector, getDetector, CLASSES };
