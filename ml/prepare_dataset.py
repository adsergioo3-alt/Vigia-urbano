#!/usr/bin/env python3
"""Prepara o dataset de buracos no formato YOLO (treino/validação/teste).

Uso: python3 ml/prepare_dataset.py
Lê data/raw/Pothole.Dataset.IVCNZ.zip e gera data/pothole/{images,labels}/{train,val,test}
+ data/pothole/data.yaml. Divisão determinística 80/10/10 (seed 42).
"""
import random, shutil, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZIP = ROOT / "data/raw/Pothole.Dataset.IVCNZ.zip"
OUT = ROOT / "data/pothole"
EXTRACT = ROOT / "data/raw/extracted"

def main():
    if not ZIP.exists():
        raise SystemExit(f"Dataset não encontrado: {ZIP}\nBaixe conforme docs/DATASET.md")
    if not EXTRACT.exists():
        with zipfile.ZipFile(ZIP) as z:
            z.extractall(EXTRACT)
    imgs = sorted(EXTRACT.rglob("*.jpg"))
    pairs, skipped = [], 0
    for img in imgs:
        label = img.with_suffix(".txt")
        if not label.exists():
            skipped += 1; continue
        lines = [l.split() for l in label.read_text().strip().splitlines() if l.strip()]
        ok = bool(lines) and all(len(p) == 5 and p[0] == "0" and
                 all(0.0 <= float(v) <= 1.0 for v in p[1:]) for p in lines)
        if not ok:
            skipped += 1; continue
        pairs.append((img, label))
    random.Random(42).shuffle(pairs)
    n = len(pairs); n_train, n_val = int(n * 0.8), int(n * 0.1)
    splits = {"train": pairs[:n_train], "val": pairs[n_train:n_train+n_val],
              "test": pairs[n_train+n_val:]}
    if OUT.exists():
        shutil.rmtree(OUT)
    for split, items in splits.items():
        (OUT / "images" / split).mkdir(parents=True)
        (OUT / "labels" / split).mkdir(parents=True)
        for img, label in items:
            shutil.copy2(img, OUT / "images" / split / img.name)
            shutil.copy2(label, OUT / "labels" / split / label.name)
    (OUT / "data.yaml").write_text(
        f"path: {OUT}\ntrain: images/train\nval: images/val\ntest: images/test\n"
        "names:\n  0: buraco\n")
    print(f"total válido: {n} | treino {len(splits['train'])} | "
          f"validação {len(splits['val'])} | teste {len(splits['test'])} | descartadas {skipped}")

if __name__ == "__main__":
    main()
