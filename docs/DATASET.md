# De onde vieram as fotos de buraco

## Fonte usada

- **Pothole Detection Dataset** — https://github.com/jaygala24/pothole-detection
- Download direto (sem conta): https://github.com/jaygala24/pothole-detection/releases/download/v1.0.0/Pothole.Dataset.IVCNZ.zip
- **1.243 imagens** de buraco já rotuladas no formato YOLO (cada foto tem um
  `.txt` com a caixinha do buraco).
- **Licença: MIT** (arquivo `LICENSE` do repositório). Pode usar, inclusive
  comercialmente, mantendo o aviso de copyright/licença.
- Arquivo baixado em `data/raw/Pothole.Dataset.IVCNZ.zip` (166 MB),
  SHA-256 `4c9661d858459d3d181c3e86b8c47c3a8941bcf8dada40bc9f6bc68dbcc766eb`.

### Atribuição (citação pedida pelos autores)

> Chitale, P. A.; Kekre, K. Y.; Shenai, H. R.; Karani, R.; Gala, J. P.
> "Pothole Detection and Dimension Estimation System using Deep Learning
> (YOLO) and Image Processing." IVCNZ 2020. DOI: 10.1109/IVCNZ51579.2020.9290547

### Aviso honesto sobre a origem

Os autores dizem que as imagens foram **coletadas da web**, de regiões diversas.
A licença MIT cobre o conjunto como publicado, mas a procedência foto a foto
não é rastreável. Para protótipo e treino inicial está ótimo. Antes de vender
o produto, o caminho seguro é **substituir/complementar com fotos próprias**
das ruas de Cascavel (que também deixam o modelo melhor no asfalto daqui).

## Outras fontes verificadas (para depois)

| Fonte | Tamanho | Licença | Observação |
|---|---|---|---|
| Roboflow Universe (vários projetos "pothole") | 600–7.400 imagens | CC BY 4.0 | Download pede conta gratuita/API key |
| RDD2022 (danos em vias, vários países) | ~47 mil imagens | CC BY-SA 4.0 | Grande; classes são trincas/buracos genéricos |
| Kaggle "pothole-detection" (andrewmvd) | ~665 imagens | verificar na página | Download pede conta |

## Como o dataset foi preparado

```bash
python3 ml/prepare_dataset.py
```

Gera `data/pothole/` com divisão determinística (seed 42):
**994 treino / 124 validação / 125 teste**, classe única `0: buraco`,
e o `data/pothole/data.yaml` que o YOLO lê. Nenhuma imagem foi descartada:
todas as 1.243 tinham rótulo válido.

## Como adicionar fotos das ruas de Cascavel

1. Fotografe buracos (e também asfalto bom, sombra, remendo, mancha de óleo —
   exemplos negativos ensinam o que **não** é buraco).
2. Marque a caixinha em cada foto: Roboflow (grátis) ou CVAT/LabelImg local.
   Exporte no formato **YOLO**.
3. Copie foto+`.txt` para `data/pothole/images/train` e `labels/train`
   (guarde umas 15% para `val`). Foto sem buraco entra com `.txt` vazio.
4. Rode o treino de novo (ver `docs/TREINO.md`). O modelo novo substitui o
   anterior em `models/buraco.onnx`.

## Como corrigir os erros do modelo

- **Ele marcou sombra/remendo como buraco** (falso positivo): adicione fotos
  parecidas sem rótulo (ou com o buraco real marcado) e retreine.
- **Ele não viu um buraco** (falso negativo): adicione fotos daquele tipo de
  buraco com a caixinha marcada e retreine.
- Guarde sempre as fotos de validação separadas do treino — é nelas que a
  gente mede se melhorou de verdade.
