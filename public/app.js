'use strict';
const CLASSES = {
  buraco: { label: 'Buraco', color: '#e5484d', icon: '🕳️' },
  entulho: { label: 'Entulho', color: '#f76b15', icon: '🧱' },
  mato_alto: { label: 'Mato alto', color: '#46a758', icon: '🌿' },
  sinalizacao: { label: 'Sinalização apagada', color: '#ffb224', icon: '🚸' },
  pessoa_restrita: { label: 'Pessoa em área restrita', color: '#8e4ec6', icon: '🚨' },
};
const STATUS = { novo: 'Novo', em_atendimento: 'Em atendimento', resolvido: 'Resolvido', voltou: 'Voltou' };
const CASCAVEL = [-24.9555, -53.4552];

let map = null, markers = [], occurrences = [], tilesOk = false;

function initMap() {
  document.getElementById('legend').innerHTML =
    Object.values(CLASSES).map(c => `<span><i style="background:${c.color}"></i>${c.icon} ${c.label}</span>`).join('');
  if (typeof L === 'undefined') return showFallback('Leaflet não carregou — grade de coordenadas.');
  map = L.map('map').setView(CASCAVEL, 13);
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  tiles.on('tileload', () => { tilesOk = true; });
  tiles.on('tileerror', () => { if (!tilesOk) showFallback('Tiles do OpenStreetMap indisponíveis agora — grade de coordenadas.'); });
  tiles.addTo(map);
  setTimeout(() => { if (!tilesOk && !occurrences.length) { /* mantém Leaflet; fallback só em erro */ } }, 4000);
}

function showFallback(note) {
  document.getElementById('map').hidden = true;
  const fb = document.getElementById('mapFallback');
  fb.hidden = false;
  document.getElementById('mapNote').textContent = note;
  renderFallbackPins();
}

function renderFallbackPins() {
  const fb = document.getElementById('mapFallback');
  if (fb.hidden) return;
  const pts = occurrences.length ? occurrences : [{ latitude: CASCAVEL[0], longitude: CASCAVEL[1] }];
  const lats = pts.map(p => p.latitude), lngs = pts.map(p => p.longitude);
  const pad = 0.006;
  const minLat = Math.min(...lats) - pad, maxLat = Math.max(...lats) + pad;
  const minLng = Math.min(...lngs) - pad, maxLng = Math.max(...lngs) + pad;
  fb.innerHTML = occurrences.map(o => {
    const x = ((o.longitude - minLng) / (maxLng - minLng)) * 100;
    const y = (1 - (o.latitude - minLat) / (maxLat - minLat)) * 100;
    return `<div class="fallback-pin" style="left:${x}%;top:${y}%" title="${CLASSES[o.classe].label} — ${o.address || ''}">${CLASSES[o.classe].icon}</div>`;
  }).join('') + '<div class="fallback-label">Cascavel/PR · grade de coordenadas (fallback sem tiles)</div>';
}

function renderMarkers() {
  if (map && !document.getElementById('map').hidden) {
    markers.forEach(m => m.remove());
    markers = occurrences.map(o => {
      const icon = L.divIcon({
        className: '', iconSize: [22, 22], iconAnchor: [11, 11],
        html: `<div class="pin-dot" style="width:22px;height:22px;background:${CLASSES[o.classe].color};display:grid;place-items:center;font-size:11px">${CLASSES[o.classe].icon}</div>`,
      });
      return L.marker([o.latitude, o.longitude], { icon }).addTo(map)
        .bindPopup(`<b>${CLASSES[o.classe].icon} ${o.label}</b><br>${o.address || ''}<br>Prioridade ${o.priority}/10 · ${STATUS[o.status]}<br>Confiança ${Math.round(o.confidence * 100)}% · ${o.vehicle}`);
    });
    if (occurrences.length) {
      map.fitBounds(L.latLngBounds(occurrences.map(o => [o.latitude, o.longitude])).pad(0.18));
    }
  }
  renderFallbackPins();
}

function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `há ${Math.round(s)}s`;
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} dia(s)`;
}

function renderList() {
  const el = document.getElementById('list');
  if (!occurrences.length) {
    el.innerHTML = '<div class="empty">Nenhuma ocorrência ainda.<br>Clique em <b>▶ Simular veículo</b> para ver o fluxo foto → IA → painel.</div>';
    return;
  }
  el.innerHTML = occurrences.map(o => {
    const c = CLASSES[o.classe];
    const prioClass = o.priority >= 7 ? 'alta' : o.priority >= 4.5 ? 'media' : 'baixa';
    const next = { novo: [['em_atendimento', 'Atender'], ['resolvido', 'Resolver']],
                   em_atendimento: [['resolvido', 'Resolver']],
                   resolvido: [['voltou', 'Voltou']],
                   voltou: [['em_atendimento', 'Atender'], ['resolvido', 'Resolver']] }[o.status];
    return `<article class="occ" style="border-left-color:${c.color}">
      ${o.photo ? `<img src="${o.photo}" alt="Foto: ${o.label}">` : ''}
      <div class="body">
        <div class="top"><h3>${c.icon} ${o.label}</h3><span class="prio ${prioClass}">prioridade ${o.priority}</span></div>
        <div class="meta">${o.address || `${o.latitude.toFixed(5)}, ${o.longitude.toFixed(5)}`}<br>
        ${o.vehicle} · confiança ${Math.round(o.confidence * 100)}% · detectado ${timeAgo(o.firstSeenAt)}${o.detections > 1 ? ` · visto ${o.detections}×` : ''}</div>
        <span class="badge ${o.status}">${STATUS[o.status]}</span>
        ${o.feedback ? `<span class="badge fb-${o.feedback}">${o.feedback === 'confirmado' ? '✓ confirmado p/ treino' : '✗ falso positivo'}</span>` : ''}
        <div class="actions">${next.map(([s, label]) => `<button data-id="${o.id}" data-status="${s}">${label}</button>`).join('')}</div>
        <div class="actions feedback">
          <span class="fb-label">É ${o.label.toLowerCase()} mesmo?</span>
          <button data-id="${o.id}" data-feedback="confirmado" class="${o.feedback === 'confirmado' ? 'fb-on' : ''}">✓ É</button>
          <button data-id="${o.id}" data-feedback="falso_positivo" class="${o.feedback === 'falso_positivo' ? 'fb-on' : ''}">✗ Não é</button>
          ${o.feedback ? `<button data-id="${o.id}" data-feedback="">Desmarcar</button>` : ''}
        </div>
      </div></article>`;
  }).join('');
  el.querySelectorAll('button[data-feedback]').forEach(b => b.addEventListener('click', async () => {
    await fetch(`/api/v1/occurrences/${b.dataset.id}/feedback`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ feedback: b.dataset.feedback || null }),
    });
    refresh();
  }));
  el.querySelectorAll('button[data-status]').forEach(b => b.addEventListener('click', async () => {
    await fetch(`/api/v1/occurrences/${b.dataset.id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: b.dataset.status }),
    });
    refresh();
  }));
}

function renderStats(stats) {
  const cards = [
    [stats.open, 'ocorrências abertas'],
    [stats.total, 'total no painel'],
    [stats.resolved, 'resolvidas'],
    [stats.returned, 'voltaram'],
    [stats.totalDetections, 'detecções do veículo'],
    [stats.avgPriorityOpen, 'prioridade média'],
    [`${(stats.confirmados || 0) + (stats.falsosPositivos || 0)}`, `marcados p/ treino (${stats.confirmados || 0} ✓ · ${stats.falsosPositivos || 0} ✗)`],
  ];
  document.getElementById('stats').innerHTML =
    cards.map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
}

async function refresh() {
  const classe = document.getElementById('filterClass').value;
  const status = document.getElementById('filterStatus').value;
  const feedback = document.getElementById('filterFeedback').value;
  const qs = new URLSearchParams({ ...(classe && { classe }), ...(status && { status }), ...(feedback && { feedback }) });
  const [occRes, statsRes] = await Promise.all([
    fetch(`/api/v1/occurrences?${qs}`).then(r => r.json()),
    fetch('/api/v1/stats').then(r => r.json()),
  ]);
  occurrences = occRes.occurrences;
  renderStats(statsRes.stats);
  renderList();
  renderMarkers();
}

document.getElementById('filterClass').addEventListener('change', refresh);
document.getElementById('filterStatus').addEventListener('change', refresh);
document.getElementById('filterFeedback').addEventListener('change', refresh);

document.getElementById('simulateBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const timer = document.getElementById('timer');
  const value = document.getElementById('timerValue');
  btn.disabled = true; btn.textContent = '🚐 Veículo circulando…';
  timer.hidden = false;
  const t0 = performance.now();
  const tick = setInterval(() => { value.textContent = ((performance.now() - t0) / 1000).toFixed(1).replace('.', ',') + 's'; }, 50);
  try {
    await fetch('/api/v1/simulate', { method: 'POST' });
    await refresh();
    value.textContent = ((performance.now() - t0) / 1000).toFixed(1).replace('.', ',') + 's ✓ no painel';
  } finally {
    clearInterval(tick);
    btn.disabled = false; btn.textContent = '▶ Simular veículo';
  }
});

initMap();
refresh();
setInterval(refresh, 15000);
