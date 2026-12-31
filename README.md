# Vigia Urbana v0.1.2

Sistema original de zeladoria inteligente: uma câmera com IA vai num veículo que
**já circula todo dia** (viatura de ronda, caminhão de coleta, frota). Enquanto o
veículo trabalha, ela detecta problema na rua, fotografa, marca no mapa e a
ocorrência aparece no painel em segundos — sem ninguém precisar ligar pra reclamar.

Classes detectadas: **buraco, entulho, mato alto, sinalização apagada e pessoa em
área restrita**.

## Como rodar

```bash
cd vigia-urbana
npm start            # painel + API em http://localhost:3100
npm run simulate     # em outro terminal: veículo simulado percorre Cascavel e detecta
npm test             # testes automatizados
```

Ou abra o painel e clique em **▶ Simular veículo** — o cronômetro mostra o tempo
do fluxo foto → IA → painel.

Variáveis de ambiente:

| Variável | Efeito |
|---|---|
| `PORT` | porta do servidor (padrão 3100) |
| `DEVICE_KEY` | se definida, a ingestão exige o cabeçalho `x-device-key` |
| `DEDUP_RADIUS_M` | raio de deduplicação em metros (padrão 30) |
| `DETECTOR` | `simulado` (padrão) ou `onnx` |
| `MODEL_PATH` | caminho do modelo YOLO `.onnx` |

## Arquitetura

```
veículo (câmera + GPS + YOLO) ──POST /api/v1/detections──▶ backend ──▶ painel web
        src/detector.js              src/server.js        public/ (Leaflet + OpenStreetMap)
        (simulado hoje,              src/store.js
         ONNX depois)                deduplicação + prioridade + status
```

- **Backend Node.js sem dependências**, API-first: qualquer cliente (app, painel,
  outro sistema) consome a mesma API.
- **Deduplicação**: mesma classe a até 30 m funde na ocorrência existente. O
  veículo passa todo dia pelo mesmo buraco e o painel não enche de duplicatas.
  Se estava resolvido e detecta de novo, vira **"voltou"** automaticamente.
- **Prioridade 0–10**: gravidade da classe + confiança da IA + tempo esperando +
  vezes detectado. Pessoa em área restrita fura a fila; mato alto espera.
- **Status**: `novo → em_atendimento → resolvido` (+ `voltou`), com histórico.
- **Mapa**: Leaflet + tiles OpenStreetMap (open source, sem chave paga, com
  atribuição). Se os tiles não carregarem, o painel cai para uma grade de
  coordenadas com os marcadores — nunca fica em branco.
- **Fotos da demonstração** são ilustrações SVG geradas localmente
  (`src/photos.js`), marcadas como "foto ilustrativa".

### API

| Rota | Descrição |
|---|---|
| `POST /api/v1/detections` | ingestão: `{ classe, latitude, longitude, confidence, photo, vehicle, address, capturedAt }` |
| `GET /api/v1/occurrences?classe=&status=` | lista ordenada por prioridade |
| `GET /api/v1/occurrences/:id` | detalhe com histórico |
| `PATCH /api/v1/occurrences/:id` | muda status `{ status }` |
| `GET /api/v1/stats` | estatísticas |
| `POST /api/v1/simulate` | roda o simulador de veículo |
| `GET /api/v1/health` | saúde + classes/status |

## YOLO de buraco já treinado

Dataset público rotulado (1.243 fotos, MIT — ver `docs/DATASET.md`), YOLO11
nano treinado em CPU e exportado para `models/buraco.onnx`. Teste em 125
fotos nunca vistas: **mAP50 0,597, precisão 0,677, recall 0,521**.
Passo a passo, como retreinar e limitações: `docs/TREINO.md`.
Print: `print-deteccoes-buraco.png`. Ativar no painel: `DETECTOR=onnx npm start`
(o simulado continua como padrão/fallback).

## Ligar a câmera real + YOLO (próximos passos)

1. **Modelo**: coletar imagens de buraco/entulho/mato/sinalização/pessoa, rotular
   (Roboflow/CVAT), treinar YOLO e exportar: `yolo export model=best.pt format=onnx`.
2. **Detector**: `npm i onnxruntime-node sharp`, implementar pré/pós-processamento
   em `OnnxDetector.detect()` (`src/detector.js`) e rodar com `DETECTOR=onnx`.
   O contrato já está definido — o resto do sistema não muda.
3. **Câmera do veículo**: câmera veicular/IP via RTSP; ler frames a ~2 fps
   (`ffmpeg -i rtsp://... -vf fps=2`), carimbar GPS (módulo NEO-6M, OBD ou o
   próprio celular) e só enviar quando detectar acima do limiar — economiza
   dados móveis e bateria.
4. **Hardware embarcado**: mini-PC/Raspberry Pi 5 no veículo rodando o agente;
   fila offline para enviar quando houver sinal.
5. **Persistência**: hoje em memória (reiniciar zera). Próximo passo: SQLite ou
   Postgres + fotos em disco/objeto.
6. **Endereço automático**: geocodificação reversa open source (Nominatim/OSM)
   para transformar lat/lng em "Rua X, nº Y" sem chave paga.

## Integração futura com o Sentinela XP

- Ocorrência nova de **pessoa em área restrita** (ou prioridade ≥ 8) dispara
  aviso no Sentinela XP: mensagem para o grupo Portaria/Técnica ou chamada para
  a central, com foto e localização.
- A central despacha a equipe pelo rádio que já usa; o status volta para o
  painel quando a equipe confirma no local.
- Webhook de saída `occurrence.created` / `occurrence.returned` é o ponto de
  ligação — o backend já concentra os eventos em `src/store.js`.

## Limitações honestas do MVP

- Buraco já tem modelo YOLO treinado (protótipo, ver `docs/TREINO.md`); as
  outras classes seguem simuladas e ainda não há câmera real ligada.
- Dados em memória; sem banco, sem login de operador no painel.
- Fotos de demonstração são ilustrações, não fotos reais de rua.
- Endereços do simulador são aproximados (rota plausível pelo centro de Cascavel).

## Teste no Render

O `render.yaml` prepara um Web Service gratuito chamado `vigia-urbana`, com
Auto-Deploy na branch `main` e health check em `/api/v1/health`. A porta vem
de `PORT`, como o Render exige. `DEVICE_KEY` é opcional para o teste e deve
ser definida apenas nas variáveis do Render, nunca no código.

Limitações do teste: o plano free pode dormir sem uso e a primeira abertura
demora; as ocorrências ficam em memória e somem quando o serviço reinicia.
