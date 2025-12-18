// Configuración
const WORDS_INPUT = [
  'Freddy Fazbear',
  'Bonnie',
  'Chica',
  'foxy',
  'golden freddy',
  'toy animatronics',
  'withered',
  'nightmare',
];

const GRID_SIZE = 15; // Debe coincidir con --grid-size

// Utilidades
const normalize = (w) => w.replace(/\s+/g, '').toUpperCase();
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const DIRECTIONS = [
  { dx: 1, dy: 0 },   // derecha
  { dx: -1, dy: 0 },  // izquierda
  { dx: 0, dy: 1 },   // abajo
  { dx: 0, dy: -1 },  // arriba
  { dx: 1, dy: 1 },   // diag abajo-derecha
  { dx: -1, dy: 1 },  // diag abajo-izquierda
  { dx: 1, dy: -1 },  // diag arriba-derecha
  { dx: -1, dy: -1 }, // diag arriba-izquierda
];

// Estado
let grid = [];
let placements = []; // lista de { wordNorm, cells: [{r,c}], found: bool }
let foundWords = new Set();

// DOM refs
const gridEl = document.getElementById('grid');
const wordListEl = document.getElementById('wordList');
const progressEl = document.getElementById('progress');
const totalEl = document.getElementById('total');
const doneBadgeEl = document.getElementById('doneBadge');
const resetBtn = document.getElementById('resetBtn');
const shuffleBtn = document.getElementById('shuffleBtn');
const revealBtn = document.getElementById('revealBtn');

const WORDS = WORDS_INPUT.map(w => ({ display: w, norm: normalize(w) }));

// Inicialización
function init() {
  document.documentElement.style.setProperty('--grid-size', GRID_SIZE);
  buildGridStructure();
  createBoard();
  renderWordList();
  updateProgress();
  attachInteractions();
}

function buildGridStructure(){
  gridEl.innerHTML = '';
  for (let r=0; r<GRID_SIZE; r++){
    for (let c=0; c<GRID_SIZE; c++){
      const div = document.createElement('div');
      div.className = 'cell';
      div.dataset.r = r;
      div.dataset.c = c;
      div.setAttribute('role', 'button');
      div.setAttribute('aria-label', `Celda ${r+1},${c+1}`);
      gridEl.appendChild(div);
    }
  }
}

function emptyGrid(){
  grid = Array.from({length: GRID_SIZE}, () => Array(GRID_SIZE).fill(''));
  placements = [];
  foundWords = new Set();
}

function createBoard(){
  emptyGrid();
  // Colocar palabras
  const wordsSorted = [...WORDS].sort((a,b)=>b.norm.length - a.norm.length); // primero largas
  for (const w of wordsSorted){
    placeWord(w.norm);
  }
  // Rellenar vacíos con letras aleatorias
  for (let r=0; r<GRID_SIZE; r++){
    for (let c=0; c<GRID_SIZE; c++){
      if (!grid[r][c]) grid[r][c] = ABC[Math.floor(Math.random()*ABC.length)];
    }
  }
  // Pintar
  syncGridLetters();
}

function placeWord(wordNorm){
  const maxAttempts = 500;
  for (let attempt=0; attempt<maxAttempts; attempt++){
    const dir = DIRECTIONS[Math.floor(Math.random()*DIRECTIONS.length)];
    const len = wordNorm.length;
    const startR = Math.floor(Math.random()*GRID_SIZE);
    const startC = Math.floor(Math.random()*GRID_SIZE);
    const endR = startR + dir.dy*(len-1);
    const endC = startC + dir.dx*(len-1);
    if (endR < 0 || endR >= GRID_SIZE || endC < 0 || endC >= GRID_SIZE) continue;

    // comprobar que encaja (permite cruzar misma letra)
    let ok = true;
    let cells = [];
    for (let i=0; i<len; i++){
      const r = startR + dir.dy*i;
      const c = startC + dir.dx*i;
      const ch = wordNorm[i];
      const existing = grid[r][c];
      if (existing && existing !== ch){ ok = false; break; }
      cells.push({r,c});
    }
    if (!ok) continue;
    // escribir
    cells.forEach((pos, i)=>{ grid[pos.r][pos.c] = wordNorm[i]; });
    placements.push({ wordNorm, cells, found: false });
    return true;
  }
  // Si falla, intentar de nuevo reduciendo conflictos (estrategia simple: reiniciar tablero)
  // En casos extremos, se reconstruye todo el tablero.
  console.warn('No se pudo colocar la palabra a tiempo, regenerando el tablero...');
  createBoard();
  return false;
}

function syncGridLetters(){
  const nodes = gridEl.children;
  let idx = 0;
  for (let r=0; r<GRID_SIZE; r++){
    for (let c=0; c<GRID_SIZE; c++){
      nodes[idx++].textContent = grid[r][c];
    }
  }
  // reset estilos
  Array.from(nodes).forEach(n=>{
    n.classList.remove('active','path-preview','found');
  });
  // marcar encontrados
  placements.forEach(p=>{
    if (p.found){
      p.cells.forEach(({r,c})=> cellAt(r,c).classList.add('found'));
    }
  });
}

function renderWordList(){
  wordListEl.innerHTML = '';
  WORDS.forEach(w=>{
    const li = document.createElement('li');
    li.dataset.word = w.norm;
    li.innerHTML = `<span>${w.display}</span><span class="pill">${w.norm.length} letras</span>`;
    wordListEl.appendChild(li);
  });
  totalEl.textContent = WORDS.length;
}

function updateProgress(){
  const count = placements.filter(p=>p.found).map(p=>p.wordNorm).filter((v,i,a)=>a.indexOf(v)===i).length;
  progressEl.textContent = count;
  // marcar lista
  Array.from(wordListEl.children).forEach(li =>{
    const wn = li.dataset.word;
    const isFound = placements.some(p=>p.wordNorm===wn && p.found);
    li.classList.toggle('found', !!isFound);
  });
  doneBadgeEl.style.display = (count === WORDS.length) ? 'inline-block' : 'none';
}

// Interacción selección una a una (mouse y táctil)
let selecting = false;
let startCell = null; // {r,c}

function cellAt(r,c){
  return gridEl.children[r*GRID_SIZE + c];
}

function getCellFromEvent(e){
  const target = e.target.closest('.cell');
  if (!target) return null;
  return { r: parseInt(target.dataset.r,10), c: parseInt(target.dataset.c,10), el: target };
}

function alignedPath(start, end){
  const dr = Math.sign(end.r - start.r);
  const dc = Math.sign(end.c - start.c);
  // requerir línea recta (H/V/Diagonales perfectas)
  if (!((dr===0 && dc!==0) || (dr!==0 && dc===0) || (Math.abs(end.r-start.r)===Math.abs(end.c-start.c) && dr!==0 && dc!==0))) return null;

  const path = [];
  let r = start.r, c = start.c;
  path.push({r,c});
  while (r !== end.r || c !== end.c){
    r += dr; c += dc; path.push({r,c});
  }
  return { path, dr, dc };
}

function getWordFromPath(path){
  return path.map(({r,c})=>grid[r][c]).join('');
}

function clearPreview(){
  Array.from(gridEl.children).forEach(n=> n.classList.remove('path-preview','active'));
}

function previewPath(path){
  clearPreview();
  path.forEach(({r,c})=>{
    const el = cellAt(r,c);
    el.classList.add('path-preview');
  });
  const sEl = cellAt(path[0].r, path[0].c);
  sEl.classList.add('active');
}

function confirmPath(path){
  const candidate = getWordFromPath(path);
  const reversed = candidate.split('').reverse().join('');

  // ¿coincide con alguna palabra no encontrada aún (permite duplicados si se cruzan)?
  const idx = placements.findIndex(p=> !p.found && (getWordFromPath(p.cells)===candidate || getWordFromPath(p.cells)===reversed));
  if (idx !== -1){
    placements[idx].found = true;
    // marcar celdas
    placements[idx].cells.forEach(({r,c})=> cellAt(r,c).classList.add('found'));
    updateProgress();
    return true;
  }
  return false;
}

function attachInteractions(){
  // Mouse
  gridEl.addEventListener('mousedown', (e)=>{
    const cell = getCellFromEvent(e);
    if (!cell) return;
    selecting = true;
    startCell = { r: cell.r, c: cell.c };
    cell.el.classList.add('active');
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e)=>{
    if (!selecting || !startCell) return;
    const cell = getCellFromEvent(e);
    if (!cell) return;
    if (cell.r === startCell.r && cell.c === startCell.c){ clearPreview(); cell.el.classList.add('active'); return; }
    const ap = alignedPath(startCell, cell);
    if (!ap) { clearPreview(); return; }
    previewPath(ap.path);
  });

  window.addEventListener('mouseup', (e)=>{
    if (!selecting) return;
    const cell = getCellFromEvent(e);
    selecting = false;
    if (!cell || !startCell){ clearPreview(); startCell=null; return; }
    const ap = alignedPath(startCell, cell);
    clearPreview();
    if (ap){ confirmPath(ap.path); }
    startCell = null;
  });

  // Táctil
  gridEl.addEventListener('touchstart', (e)=>{
    const t = e.touches[0];
    const target = document.elementFromPoint(t.clientX, t.clientY);
    const cellEl = target && target.closest('.cell');
    if (!cellEl) return;
    startCell = { r: parseInt(cellEl.dataset.r,10), c: parseInt(cellEl.dataset.c,10) };
    selecting = true;
    cellEl.classList.add('active');
    e.preventDefault();
  }, {passive:false});

  gridEl.addEventListener('touchmove', (e)=>{
    if (!selecting || !startCell) return;
    const t = e.touches[0];
    const target = document.elementFromPoint(t.clientX, t.clientY);
    const cellEl = target && target.closest('.cell');
    if (!cellEl) return;
    if (parseInt(cellEl.dataset.r,10) === startCell.r && parseInt(cellEl.dataset.c,10) === startCell.c){ clearPreview(); cellEl.classList.add('active'); return; }
    const ap = alignedPath(startCell, { r: parseInt(cellEl.dataset.r,10), c: parseInt(cellEl.dataset.c,10) });
    if (!ap) { clearPreview(); return; }
    previewPath(ap.path);
    e.preventDefault();
  }, {passive:false});

  window.addEventListener('touchend', (e)=>{
    if (!selecting) return;
    selecting = false;
    const t = e.changedTouches[0];
    const target = document.elementFromPoint(t.clientX, t.clientY);
    const cellEl = target && target.closest('.cell');
    if (!cellEl){ clearPreview(); startCell=null; return; }
    const ap = alignedPath(startCell, { r: parseInt(cellEl.dataset.r,10), c: parseInt(cellEl.dataset.c,10) });
    clearPreview();
    if (ap){ confirmPath(ap.path); }
    startCell = null;
  });

  // Botones
  resetBtn.addEventListener('click', ()=>{ createBoard(); renderWordList(); updateProgress(); });
  shuffleBtn.addEventListener('click', ()=>{ createBoard(); updateProgress(); });
  revealBtn.addEventListener('click', ()=>{
    // Marcar todas como encontradas y resaltar celdas
    placements.forEach(p=>{
      if (!p.found) p.found = true;
      p.cells.forEach(({r,c})=> cellAt(r,c).classList.add('found'));
    });
    updateProgress();
  });
}

// Inicializar
init();
