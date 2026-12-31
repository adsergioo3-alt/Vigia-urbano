'use strict';
/** Fotos ilustrativas geradas localmente (SVG) para a demonstração.
 *  Na operação real, `photo` é o recorte JPEG da câmera do veículo. */
const { CLASSES } = require('./domain');

const SCENES = {
  buraco: '<ellipse cx="200" cy="185" rx="95" ry="34" fill="#1c1c22"/><ellipse cx="200" cy="178" rx="78" ry="26" fill="#000"/><path d="M105 185 L60 205 M295 185 L345 200 M200 150 L200 128" stroke="#3a3a44" stroke-width="5"/>',
  entulho: '<path d="M90 210 L150 130 L215 210 Z" fill="#8a7a68"/><path d="M175 210 L240 120 L315 210 Z" fill="#6f6152"/><rect x="150" y="168" width="52" height="18" fill="#a33" transform="rotate(-14 176 177)"/><rect x="225" y="150" width="44" height="16" fill="#c8c2b8" transform="rotate(11 247 158)"/>',
  mato_alto: '<path d="M60 220 C70 150 55 120 45 95 M110 220 C115 140 130 115 125 80 M165 220 C160 150 180 120 175 85 M225 220 C230 145 215 115 235 78 M285 220 C280 155 300 125 295 92 M340 220 C345 160 330 130 350 100" stroke="#2f7d3b" stroke-width="9" fill="none" stroke-linecap="round"/>',
  sinalizacao: '<rect x="70" y="205" width="260" height="14" fill="#d8d8d8" opacity=".45"/><rect x="70" y="205" width="60" height="14" fill="#f2f2f2" opacity=".8"/><rect x="175" y="205" width="45" height="14" fill="#eee" opacity=".55"/><rect x="262" y="205" width="68" height="14" fill="#ddd" opacity=".3"/><path d="M120 160 h90 M165 130 v60" stroke="#ffb224" stroke-width="8" opacity=".5"/>',
  pessoa_restrita: '<circle cx="200" cy="105" r="26" fill="#222"/><path d="M200 132 v62 M200 152 l-42 30 M200 152 l42 30 M200 194 l-36 48 M200 194 l36 48" stroke="#222" stroke-width="13" stroke-linecap="round"/><rect x="40" y="60" width="320" height="200" fill="none" stroke="#8e4ec6" stroke-width="4" stroke-dasharray="10 7"/>',
};

function demoPhoto(classe, confidence) {
  const meta = CLASSES[classe];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9db8c8"/><stop offset=".55" stop-color="#c9cfc4"/><stop offset=".56" stop-color="#55565e"/><stop offset="1" stop-color="#3c3d45"/></linearGradient></defs>` +
    `<rect width="400" height="260" fill="url(#g)"/>` +
    `<path d="M0 145 L400 145 M0 260 L150 145 M400 260 L255 145" stroke="#e8e8e8" stroke-width="3" opacity=".5"/>` +
    (SCENES[classe] || '') +
    `<rect x="12" y="12" width="205" height="34" rx="6" fill="${meta.color}"/>` +
    `<text x="24" y="35" font-family="sans-serif" font-size="17" font-weight="bold" fill="#fff">${meta.label} ${Math.round(confidence * 100)}%</text>` +
    `<text x="388" y="248" font-family="sans-serif" font-size="12" fill="#fff" text-anchor="end" opacity=".85">foto ilustrativa</text></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

module.exports = { demoPhoto };
