#!/usr/bin/env python3
"""Treina o YOLO nano para buraco e exporta ONNX para models/buraco.onnx.

Uso (ambiente isolado do projeto):
  .venv/bin/python ml/train.py                 # treino padrão CPU
  .venv/bin/python ml/train.py --epochs 50 --imgsz 640   # treino completo (GPU)
"""
import argparse, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=15)
    ap.add_argument("--imgsz", type=int, default=416)
    ap.add_argument("--batch", type=int, default=8)
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--model", default="yolo11n.pt", help="pesos iniciais (nano pré-treinado)")
    args = ap.parse_args()

    from ultralytics import YOLO
    model = YOLO(args.model)
    model.train(
        data=str(ROOT / "data/pothole/data.yaml"),
        epochs=args.epochs, imgsz=args.imgsz, batch=args.batch,
        device=args.device, workers=2, seed=42, patience=0,
        project=str(ROOT / "runs"), name="buraco", exist_ok=True,
        plots=False, verbose=True,
    )
    best = ROOT / "runs/buraco/weights/best.pt"
    metrics = YOLO(str(best)).val(
        data=str(ROOT / "data/pothole/data.yaml"), imgsz=args.imgsz,
        device=args.device, split="test", plots=False, verbose=True)
    print(f"TESTE: mAP50={metrics.box.map50:.3f} mAP50-95={metrics.box.map:.3f} "
          f"precisao={metrics.box.mp:.3f} recall={metrics.box.mr:.3f}")
    onnx = YOLO(str(best)).export(format="onnx", imgsz=args.imgsz, simplify=True)
    dest = ROOT / "models/buraco.onnx"
    dest.parent.mkdir(exist_ok=True)
    shutil.copy2(onnx, dest)
    shutil.copy2(best, ROOT / "models/buraco.pt")
    print(f"Modelo exportado: {dest}")

if __name__ == "__main__":
    main()
