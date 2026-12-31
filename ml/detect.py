#!/usr/bin/env python3
"""Detector de buraco com o modelo ONNX treinado (models/buraco.onnx).

Uso:
  .venv/bin/python ml/detect.py foto.jpg [outra.jpg ...]
  .venv/bin/python ml/detect.py --conf 0.4 --save-dir exemplos foto.jpg

Sem o modelo, cai para o modo simulado do painel (src/detector.js) — este
script é o caminho real: foto -> ONNX -> caixinhas [{classe, confidence, bbox}].
"""
import argparse, json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "models/buraco.onnx"

def letterbox(img, size):
    w, h = img.size
    scale = min(size / w, size / h)
    nw, nh = round(w * scale), round(h * scale)
    resized = img.resize((nw, nh), Image.BILINEAR)
    canvas = Image.new("RGB", (size, size), (114, 114, 114))
    pad_x, pad_y = (size - nw) // 2, (size - nh) // 2
    canvas.paste(resized, (pad_x, pad_y))
    return canvas, scale, pad_x, pad_y

def nms(boxes, scores, iou_thr=0.45):
    order = scores.argsort()[::-1]
    keep = []
    while len(order):
        i = order[0]; keep.append(i)
        if len(order) == 1: break
        rest = order[1:]
        xx1 = np.maximum(boxes[i, 0], boxes[rest, 0]); yy1 = np.maximum(boxes[i, 1], boxes[rest, 1])
        xx2 = np.minimum(boxes[i, 2], boxes[rest, 2]); yy2 = np.minimum(boxes[i, 3], boxes[rest, 3])
        inter = np.maximum(0, xx2 - xx1) * np.maximum(0, yy2 - yy1)
        area_i = (boxes[i, 2] - boxes[i, 0]) * (boxes[i, 3] - boxes[i, 1])
        area_r = (boxes[rest, 2] - boxes[rest, 0]) * (boxes[rest, 3] - boxes[rest, 1])
        iou = inter / (area_i + area_r - inter + 1e-9)
        order = rest[iou < iou_thr]
    return keep

class BuracoDetector:
    """Mesmo contrato do src/detector.js: detect(frame, meta) -> detecções."""
    def __init__(self, model_path=MODEL, conf=0.35):
        import onnxruntime as ort
        if not Path(model_path).exists():
            raise FileNotFoundError(
                f"Modelo não encontrado: {model_path}. Treine com ml/train.py "
                "ou use o modo simulado (DETECTOR=simulado).")
        self.session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        shape = self.session.get_inputs()[0].shape  # [1, 3, H, W]
        self.imgsz = shape[2] if isinstance(shape[2], int) else 640
        self.conf = conf

    def detect_image(self, path):
        img = Image.open(path).convert("RGB")
        w, h = img.size
        canvas, scale, pad_x, pad_y = letterbox(img, self.imgsz)
        x = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
        out = self.session.run(None, {self.input_name: x})[0][0]  # (5, N) classe única
        if out.shape[0] > out.shape[1]:
            out = out.T
        scores = out[4]
        mask = scores >= self.conf
        if not mask.any():
            return []
        cx, cy, bw, bh = out[0][mask], out[1][mask], out[2][mask], out[3][mask]
        boxes = np.stack([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2], axis=1)
        scores = scores[mask]
        keep = nms(boxes, scores)
        detections = []
        for i in keep:
            x1, y1, x2, y2 = boxes[i]
            detections.append({
                "classe": "buraco",
                "confidence": round(float(scores[i]), 3),
                "bbox": [round(float((x1 - pad_x) / scale)), round(float((y1 - pad_y) / scale)),
                         round(float((x2 - pad_x) / scale)), round(float((y2 - pad_y) / scale))],
                "image_size": [w, h],
            })
        return detections

    def detect(self, frame, meta=None):
        meta = meta or {}
        return [{**d, "latitude": meta.get("latitude"), "longitude": meta.get("longitude"),
                 "vehicle": meta.get("vehicle", "veiculo"),
                 "capturedAt": meta.get("capturedAt")} for d in self.detect_image(frame)]

def draw(path, detections, dest):
    img = Image.open(path).convert("RGB")
    d = ImageDraw.Draw(img)
    for det in detections:
        x1, y1, x2, y2 = det["bbox"]
        d.rectangle([x1, y1, x2, y2], outline=(255, 60, 60), width=max(3, img.width // 200))
        d.text((x1 + 4, max(0, y1 - 18)), f"buraco {det['confidence']:.0%}", fill=(255, 60, 60))
    img.save(dest, quality=90)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("images", nargs="+")
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--save-dir", default=None)
    args = ap.parse_args()
    detector = BuracoDetector(conf=args.conf)
    for path in args.images:
        detections = detector.detect_image(path)
        print(json.dumps({"image": path, "detections": detections}, ensure_ascii=False))
        if args.save_dir:
            out_dir = Path(args.save_dir); out_dir.mkdir(parents=True, exist_ok=True)
            draw(path, detections, out_dir / (Path(path).stem + "-detectado.jpg"))

if __name__ == "__main__":
    main()
