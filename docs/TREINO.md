# Treinar o YOLO para buraco — passo a passo simples

O YOLO pronto conhece pessoa, carro, placa. **Buraco ele não conhece** — então
a gente ensina mostrando fotos de buraco com a caixinha marcada. É isso que
este projeto já faz, do começo ao fim.

## O que já foi feito aqui

1. **Fotos baixadas** de um banco público rotulado (ver `docs/DATASET.md`):
   1.243 fotos de buraco com caixinha, licença MIT.
2. **Separadas** em treino (994), validação (124) e teste (125) com
   `python3 ml/prepare_dataset.py`.
3. **Treino** de um YOLO nano (o menor, feito para rodar em aparelho fraco)
   em CPU, partindo dos pesos pré-treinados `yolo11n.pt`.
4. **Exportação** para `models/buraco.onnx`, ligado no detector do painel
   (`src/detector.js`, modo `DETECTOR=onnx`) e no script `ml/detect.py`.

## Comandos (do zero, numa máquina nova)

```bash
cd vigia-urbana
python3 -m venv .venv
.venv/bin/pip install -r ml/requirements.txt   # torch CPU + ultralytics
# baixar o dataset (link em docs/DATASET.md) para data/raw/
python3 ml/prepare_dataset.py
.venv/bin/python ml/train.py                   # treino CPU, exporta ONNX
```

Testar o modelo numa foto:

```bash
.venv/bin/python ml/detect.py --save-dir exemplos foto-da-rua.jpg
```

Ligar no painel (o simulado continua sendo o padrão/fallback):

```bash
DETECTOR=onnx npm start
```

## Treino completo (quando tiver GPU)

O treino feito aqui foi curto e em CPU, para provar o caminho. Para o modelo
de verdade, numa máquina com placa de vídeo (ou nuvem gratuita de treino):

```bash
.venv/bin/python ml/train.py --epochs 80 --imgsz 640 --batch 32 --device 0
```

Mais épocas + imagem maior + fotos de Cascavel = modelo bem melhor.

## Como ler as métricas (sem enrolação)

- **Precisão**: de cada 10 alertas, quantos eram buraco de verdade.
  Precisão baixa = muito alarme falso (sombra, remendo).
- **Recall**: de cada 10 buracos reais, quantos ele viu.
  Recall baixo = buraco passando despercebido.
- **mAP50**: nota geral de 0 a 1 juntando os dois. Acima de 0,7 já é
  utilizável; acima de 0,85 é bom para esse tipo de tarefa.

## Limitações honestas

- As fotos de treino são da web, de vários países — **não são as ruas de
  Cascavel**. Asfalto, luz e tipo de buraco daqui podem derrubar a precisão
  até retreinar com fotos locais.
- O dataset só tem fotos **com** buraco. Sem exemplos negativos (sombra,
  remendo, mancha de óleo), o modelo tende a alarme falso nesses casos.
  Adicionar negativos é a melhoria nº 1.
- Treino curto em CPU (poucas épocas, imagem 320) fica abaixo do que o mesmo
  modelo alcança com treino completo em GPU a 640.
- Buraco pequeno/longe, chuva forte e noite sem iluminação continuam difíceis
  para qualquer modelo desse tamanho.
- Só a classe **buraco** está treinada. Entulho, mato alto e sinalização
  seguem no simulador até coletar fotos rotuladas deles.

## Resultado do primeiro treino (2026-12-30)

- YOLO11 nano, 12 épocas, imagem 320, CPU, 994 fotos de treino.
- Validação (124 fotos): mAP50 **0,530**, precisão 0,541, recall 0,541.
- **Teste (125 fotos nunca vistas): mAP50 0,597, mAP50-95 0,294,
  precisão 0,677, recall 0,521.**
- Em português: de cada 10 alertas, ~7 são buraco de verdade; de cada 10
  buracos reais, ele vê ~5. É um começo honesto de protótipo — ainda não é
  precisão de produto. Treino completo em GPU a 640 + fotos de Cascavel +
  exemplos negativos é o caminho para passar de 0,8.
- Modelo: `models/buraco.onnx` (11 MB) e `models/buraco.pt`.
- Exemplos visuais: `print-deteccoes-buraco.png` e pasta `exemplos/`.
