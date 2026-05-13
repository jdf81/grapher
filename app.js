// app.js — main app: state, UI rendering, persistence.
import { compile } from './formula.js';
import { Plot } from './plot.js';

const STORAGE_KEY = 'surface.state.v1';

const COLORS = [
  '#ffb84c', '#ff5c57', '#6cc7ff', '#a8e063',
  '#c792ea', '#f48fb1', '#ffd166', '#5eead4',
];

// Curated examples to seed first-run + Examples menu
const EXAMPLES = [
  { label: 'Saddle',         formula: 'x^2 - y^2',                xMin: -3, xMax: 3, yMin: -3, yMax: 3 },
  { label: 'Ripples',        formula: 'sin(sqrt(x^2 + y^2) * 2)', xMin: -4, xMax: 4, yMin: -4, yMax: 4 },
  { label: 'Egg crate',      formula: 'sin(x) * cos(y)',          xMin: -6, xMax: 6, yMin: -6, yMax: 6 },
  { label: 'Gaussian',       formula: 'exp(-(x^2 + y^2) / 2)',    xMin: -3, xMax: 3, yMin: -3, yMax: 3 },
  { label: 'Monkey saddle',  formula: 'x^3 - 3*x*y^2',            xMin: -2, xMax: 2, yMin: -2, yMax: 2 },
  { label: 'Sombrero',       formula: 'sin(sqrt(x^2 + y^2)) / sqrt(x^2 + y^2 + 0.01)', xMin: -8, xMax: 8, yMin: -8, yMax: 8 },
  { label: 'Hyperboloid',    formula: 'sqrt(1 + x^2 + y^2)',      xMin: -3, xMax: 3, yMin: -3, yMax: 3 },
  { label: 'Pringle',        formula: '(x^2 - y^2) / 4',          xMin: -3, xMax: 3, yMin: -3, yMax: 3 },
  { label: 'Bessel ripple',  formula: 'cos(x^2 + y^2) / (1 + x^2 + y^2) * 3', xMin: -4, xMax: 4, yMin: -4, yMax: 4 },
];

const DEFAULT_STATE = {
  surfaces: [
    {
      id: uid(),
      name: 'Ripples',
      formula: 'sin(sqrt(x^2 + y^2) * 2)',
      xMin: -4, xMax: 4, yMin: -4, yMax: 4,
      color: '#ffb84c',
      opacity: 1,
      visible: true,
      resolution: 100,
    },
  ],
  options: { showAxes: true, showGrid: true, wireframe: false, axisSize: 5 },
};

function uid() { return 's_' + Math.random().toString(36).slice(2, 9); }

let state = loadState();
let plot;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.surfaces)) return structuredClone(DEFAULT_STATE);
    return s;
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

// ---- Init ----
window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('scene');
  plot = new Plot(canvas);

  // Apply options to plot
  for (const k of Object.keys(state.options)) plot.setOption(k, state.options[k]);

  // Render UI for current state
  renderSurfaceList();
  redrawAll();
  bindGlobalControls();
  registerSW();
});

// ---- Surface CRUD ----
function addSurface(seed) {
  const used = new Set(state.surfaces.map((s) => s.color));
  const color = COLORS.find((c) => !used.has(c)) || COLORS[state.surfaces.length % COLORS.length];
  const def = {
    id: uid(),
    name: seed?.label || 'Surface',
    formula: seed?.formula || 'sin(x) * cos(y)',
    xMin: seed?.xMin ?? -4, xMax: seed?.xMax ?? 4,
    yMin: seed?.yMin ?? -4, yMax: seed?.yMax ?? 4,
    color,
    opacity: 1,
    visible: true,
    resolution: 100,
  };
  state.surfaces.push(def);
  saveState();
  renderSurfaceList();
  redrawSurface(def.id);
}

function deleteSurface(id) {
  state.surfaces = state.surfaces.filter((s) => s.id !== id);
  plot.removeSurface(id);
  saveState();
  renderSurfaceList();
}

function updateSurface(id, patch) {
  const s = state.surfaces.find((x) => x.id === id);
  if (!s) return;
  Object.assign(s, patch);
  saveState();
  redrawSurface(id);
}

// ---- Drawing ----
function redrawSurface(id) {
  const s = state.surfaces.find((x) => x.id === id);
  if (!s) return;
  const { fn, error } = compile(s.formula);
  setSurfaceError(id, error);
  plot.upsertSurface({
    id: s.id,
    fn,
    xMin: Number(s.xMin), xMax: Number(s.xMax),
    yMin: Number(s.yMin), yMax: Number(s.yMax),
    res: Number(s.resolution) || 80,
    color: s.color,
    opacity: Number(s.opacity),
    visible: !!s.visible && !error,
  });
}

function redrawAll() {
  for (const s of state.surfaces) redrawSurface(s.id);
}

function setSurfaceError(id, error) {
  const el = document.querySelector(`[data-surface="${id}"] .error`);
  if (!el) return;
  if (error) {
    el.textContent = error;
    el.hidden = false;
  } else {
    el.hidden = true;
    el.textContent = '';
  }
}

// ---- UI rendering ----
function renderSurfaceList() {
  const list = document.getElementById('surface-list');
  list.innerHTML = '';
  for (const s of state.surfaces) list.appendChild(renderSurfaceCard(s));
  document.getElementById('surface-count').textContent = `${state.surfaces.length} surface${state.surfaces.length === 1 ? '' : 's'}`;
}

function renderSurfaceCard(s) {
  const tpl = document.getElementById('surface-template');
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.dataset.surface = s.id;
  node.style.setProperty('--accent', s.color);

  const $ = (sel) => node.querySelector(sel);

  $('.name').value = s.name;
  $('.formula').value = s.formula;
  $('.xmin').value = s.xMin;
  $('.xmax').value = s.xMax;
  $('.ymin').value = s.yMin;
  $('.ymax').value = s.yMax;
  $('.color').value = s.color;
  $('.swatch').style.background = s.color;
  $('.opacity').value = s.opacity;
  $('.opacity-val').textContent = `${Math.round(s.opacity * 100)}%`;
  $('.resolution').value = s.resolution;
  $('.res-val').textContent = `${s.resolution}`;
  $('.toggle-visible').checked = s.visible;

  // Color palette presets
  const palette = $('.palette');
  for (const c of COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-swatch';
    btn.style.background = c;
    btn.setAttribute('aria-label', `Color ${c}`);
    btn.addEventListener('click', () => {
      $('.color').value = c;
      $('.swatch').style.background = c;
      node.style.setProperty('--accent', c);
      updateSurface(s.id, { color: c });
    });
    palette.appendChild(btn);
  }

  // Bind events
  $('.name').addEventListener('input', (e) => updateSurface(s.id, { name: e.target.value }));
  $('.formula').addEventListener('input', debounce((e) => updateSurface(s.id, { formula: e.target.value }), 200));
  $('.xmin').addEventListener('change', (e) => updateSurface(s.id, { xMin: clampNum(e.target.value) }));
  $('.xmax').addEventListener('change', (e) => updateSurface(s.id, { xMax: clampNum(e.target.value) }));
  $('.ymin').addEventListener('change', (e) => updateSurface(s.id, { yMin: clampNum(e.target.value) }));
  $('.ymax').addEventListener('change', (e) => updateSurface(s.id, { yMax: clampNum(e.target.value) }));
  $('.color').addEventListener('input', (e) => {
    $('.swatch').style.background = e.target.value;
    node.style.setProperty('--accent', e.target.value);
    updateSurface(s.id, { color: e.target.value });
  });
  $('.opacity').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    $('.opacity-val').textContent = `${Math.round(v * 100)}%`;
    updateSurface(s.id, { opacity: v });
  });
  $('.resolution').addEventListener('input', (e) => {
    const v = parseInt(e.target.value, 10);
    $('.res-val').textContent = `${v}`;
  });
  $('.resolution').addEventListener('change', (e) => {
    updateSurface(s.id, { resolution: parseInt(e.target.value, 10) });
  });
  $('.toggle-visible').addEventListener('change', (e) => updateSurface(s.id, { visible: e.target.checked }));
  $('.delete').addEventListener('click', () => {
    if (state.surfaces.length === 1) {
      // Don't leave the user with zero surfaces; reset to a fresh default.
      const fresh = { ...structuredClone(DEFAULT_STATE.surfaces[0]), id: uid(), color: s.color };
      state.surfaces = [fresh];
      plot.removeSurface(s.id);
      saveState();
      renderSurfaceList();
      redrawAll();
    } else {
      deleteSurface(s.id);
    }
  });

  // Collapse/expand
  const header = $('.card-header');
  header.addEventListener('click', (e) => {
    if (e.target.closest('input, button')) return;
    node.classList.toggle('collapsed');
  });

  return node;
}

function clampNum(v) {
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1000, Math.min(1000, n));
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ---- Global controls (top bar + panel header) ----
function bindGlobalControls() {
  document.getElementById('add-surface').addEventListener('click', () => addSurface());

  // Examples menu
  const examplesMenu = document.getElementById('examples-menu');
  for (const ex of EXAMPLES) {
    const li = document.createElement('button');
    li.type = 'button';
    li.className = 'example-item';
    li.innerHTML = `<span class="example-name">${ex.label}</span><span class="example-formula">${ex.formula}</span>`;
    li.addEventListener('click', () => {
      addSurface(ex);
      document.body.classList.remove('examples-open');
    });
    examplesMenu.appendChild(li);
  }
  document.getElementById('examples-toggle').addEventListener('click', () => {
    document.body.classList.toggle('examples-open');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#examples-toggle') && !e.target.closest('#examples-menu')) {
      document.body.classList.remove('examples-open');
    }
  });

  // View options
  const bindOpt = (id, key) => {
    const el = document.getElementById(id);
    el.checked = !!state.options[key];
    el.addEventListener('change', () => {
      state.options[key] = el.checked;
      plot.setOption(key, el.checked);
      saveState();
    });
  };
  bindOpt('opt-axes', 'showAxes');
  bindOpt('opt-grid', 'showGrid');
  bindOpt('opt-wire', 'wireframe');

  document.getElementById('reset-view').addEventListener('click', () => plot.resetView());

  // Panel toggle on mobile
  document.getElementById('panel-toggle').addEventListener('click', () => {
    document.body.classList.toggle('panel-open');
  });
  document.getElementById('panel-backdrop').addEventListener('click', () => {
    document.body.classList.remove('panel-open');
  });
}

// ---- Service worker ----
function registerSW() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW failed:', err));
    });
  }
}
