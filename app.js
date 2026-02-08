const STORAGE_KEY = 'staysplit.v1';

function clamp(n, min, max){ return Math.max(min, Math.min(max, n)); }
function moneyRound(x, step){
  step = Number(step);
  if (!isFinite(step) || step <= 0) step = 0.01;
  return Math.round(x / step) * step;
}
function fmtMoney(cur, x, step){
  const v = moneyRound(x, step);
  // keep decimals based on step
  const decimals = step >= 1 ? 0 : (step >= 0.1 ? 1 : 2);
  return `${cur}${v.toFixed(decimals)}`;
}
function dateToISO(d){
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}
function parseDate(s){
  if (!s) return null;
  const d = new Date(s + 'T00:00:00');
  return isNaN(d) ? null : d;
}
function nightsBetween(checkIn, checkOut){
  const a = parseDate(checkIn);
  const b = parseDate(checkOut);
  if (!a || !b) return [];
  if (b <= a) return [];
  const out = [];
  let cur = new Date(a);
  while (cur < b){
    out.push(dateToISO(cur));
    cur.setDate(cur.getDate()+1);
  }
  return out;
}

function encodeState(state){
  const json = JSON.stringify(state);
  return btoa(unescape(encodeURIComponent(json)));
}
function decodeState(s){
  try{
    const json = decodeURIComponent(escape(atob(s)));
    return JSON.parse(json);
  } catch { return null; }
}

const el = (id)=>document.getElementById(id);

const ui = {
  checkIn: el('checkIn'),
  checkOut: el('checkOut'),
  nightsCount: el('nightsCount'),
  currency: el('currency'),
  nightlyTotal: el('nightlyTotal'),
  fixedFee: el('fixedFee'),
  rounding: el('rounding'),
  fixedSplit: el('fixedSplit'),
  newPersonName: el('newPersonName'),
  btnAddPerson: el('btnAddPerson'),
  people: el('people'),
  matrix: el('matrix'),
  btnAllAll: el('btnAllAll'),
  btnClearAll: el('btnClearAll'),
  btnCalc: el('btnCalc'),
  errors: el('errors'),
  results: el('results'),
  btnCopy: el('btnCopy'),
  btnShare: el('btnShare'),
  btnReset: el('btnReset'),
  ver: el('ver'),
};

let state = {
  checkIn: '',
  checkOut: '',
  currency: '$',
  nightlyTotal: '',
  fixedFee: '',
  rounding: '0.01',
  fixedSplit: 'person',
  people: [
    { id: crypto.randomUUID(), name: 'Alex', weight: 1.0 },
    { id: crypto.randomUUID(), name: 'Bo', weight: 1.0 },
  ],
  stays: {}, // personId -> {nightISO: true}
};

function save(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function load(){
  // hash has priority
  if (location.hash && location.hash.startsWith('#s=')){
    const payload = location.hash.slice(3);
    const decoded = decodeState(payload);
    if (decoded && decoded.people) return decoded;
  }
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function syncFromUI(){
  state.checkIn = ui.checkIn.value;
  state.checkOut = ui.checkOut.value;
  state.currency = ui.currency.value || '$';
  state.nightlyTotal = ui.nightlyTotal.value;
  state.fixedFee = ui.fixedFee.value;
  state.rounding = ui.rounding.value;
  state.fixedSplit = ui.fixedSplit.value;
}

function renderPeople(){
  ui.people.innerHTML = '';
  for (const p of state.people){
    const row = document.createElement('div');
    row.className = 'person';

    const name = document.createElement('label');
    name.className = 'field grow';
    name.innerHTML = `<span>Name</span><input class="name" type="text" value="${escapeHtml(p.name)}"/>`;

    const weight = document.createElement('label');
    weight.className = 'field mini';
    weight.innerHTML = `<span>Room weight</span><input class="weight" type="number" min="0.1" step="0.1" value="${p.weight}"/>`;

    const remove = document.createElement('button');
    remove.className = 'btn ghost remove';
    remove.type = 'button';
    remove.textContent = 'Remove';

    name.querySelector('input').addEventListener('input', (e)=>{
      p.name = e.target.value;
      save();
      renderMatrix();
    });
    weight.querySelector('input').addEventListener('input', (e)=>{
      const w = Number(e.target.value);
      p.weight = isFinite(w) && w>0 ? w : 1.0;
      save();
    });
    remove.addEventListener('click', ()=>{
      state.people = state.people.filter(x=>x.id!==p.id);
      delete state.stays[p.id];
      save();
      renderAll();
    });

    row.appendChild(name);
    row.appendChild(weight);
    row.appendChild(remove);
    ui.people.appendChild(row);
  }
}

function renderMatrix(){
  const nights = nightsBetween(state.checkIn, state.checkOut);
  ui.nightsCount.textContent = String(nights.length);

  const table = ui.matrix;
  table.innerHTML = '';

  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  const th0 = document.createElement('th');
  th0.textContent = 'Person';
  trh.appendChild(th0);
  for (const n of nights){
    const th = document.createElement('th');
    th.textContent = n.slice(5); // MM-DD
    trh.appendChild(th);
  }
  thead.appendChild(trh);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const p of state.people){
    const tr = document.createElement('tr');
    const td0 = document.createElement('td');
    td0.textContent = p.name || '—';
    tr.appendChild(td0);

    if (!state.stays[p.id]) state.stays[p.id] = {};

    for (const n of nights){
      const td = document.createElement('td');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!state.stays[p.id][n];
      cb.addEventListener('change', ()=>{
        if (cb.checked) state.stays[p.id][n] = true;
        else delete state.stays[p.id][n];
        save();
      });
      td.appendChild(cb);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
}

function calc(){
  syncFromUI();
  save();

  const nights = nightsBetween(state.checkIn, state.checkOut);
  const errs = [];
  if (nights.length === 0) errs.push('Please set valid check-in/check-out dates.');
  if (state.people.length === 0) errs.push('Add at least one person.');

  const nightlyTotal = Number(state.nightlyTotal);
  const fixedFee = Number(state.fixedFee || 0);
  if (!isFinite(nightlyTotal) || nightlyTotal < 0) errs.push('Nightly total must be a number ≥ 0.');
  if (!isFinite(fixedFee) || fixedFee < 0) errs.push('Fixed fee must be a number ≥ 0.');

  // Validate nights: each night should have at least one guest
  for (const n of nights){
    let any = false;
    for (const p of state.people){
      if (state.stays[p.id] && state.stays[p.id][n]) { any = true; break; }
    }
    if (!any) errs.push(`No one is selected for night ${n}.`);
  }

  ui.errors.innerHTML = errs.map(e=>`<div>• ${escapeHtml(e)}</div>`).join('');
  if (errs.length) {
    ui.results.classList.add('empty');
    ui.results.textContent = 'Fix errors above, then calculate again.';
    ui.btnCopy.disabled = true;
    return;
  }

  // Split nightlyTotal evenly across nights (simple MVP)
  const perNightBase = nightlyTotal / nights.length;

  // per person accumulator
  const due = new Map(state.people.map(p=>[p.id, 0]));

  // nightly split: by weights of guests in that night
  for (const n of nights){
    let wsum = 0;
    const guests = [];
    for (const p of state.people){
      if (state.stays[p.id] && state.stays[p.id][n]){
        const w = isFinite(p.weight) && p.weight>0 ? p.weight : 1;
        guests.push([p.id, w]);
        wsum += w;
      }
    }
    for (const [pid, w] of guests){
      due.set(pid, due.get(pid) + perNightBase * (w / wsum));
    }
  }

  // fixed fee
  const stayedPeople = state.people.filter(p => {
    const s = state.stays[p.id] || {};
    return Object.keys(s).length > 0;
  });

  if (fixedFee > 0 && stayedPeople.length > 0){
    if (state.fixedSplit === 'person'){
      const each = fixedFee / stayedPeople.length;
      for (const p of stayedPeople){
        due.set(p.id, due.get(p.id) + each);
      }
    } else {
      // by guest-nights (weight not used for fixed fee in MVP)
      let totalNights = 0;
      const pn = new Map();
      for (const p of stayedPeople){
        const count = Object.keys(state.stays[p.id] || {}).length;
        pn.set(p.id, count);
        totalNights += count;
      }
      for (const p of stayedPeople){
        due.set(p.id, due.get(p.id) + fixedFee * (pn.get(p.id) / totalNights));
      }
    }
  }

  // rounding and delta fix
  const step = Number(state.rounding);
  const rounded = new Map();
  let sumRounded = 0;
  for (const p of state.people){
    const v = moneyRound(due.get(p.id), step);
    rounded.set(p.id, v);
    sumRounded += v;
  }
  const total = nightlyTotal + fixedFee;
  const delta = moneyRound(total - sumRounded, step);
  if (Math.abs(delta) >= step/2){
    // add delta to the person with largest amount
    let maxId = state.people[0].id;
    for (const p of state.people){
      if (rounded.get(p.id) > rounded.get(maxId)) maxId = p.id;
    }
    rounded.set(maxId, rounded.get(maxId) + delta);
    sumRounded += delta;
  }

  // render
  const cur = state.currency || '$';
  const lines = [];
  lines.push(`<div class="kpi"><div>Total</div><div class="big">${fmtMoney(cur, total, step)}</div></div>`);
  lines.push(`<div class="subkpi">Nightly total: <b>${fmtMoney(cur, nightlyTotal, step)}</b> · Fixed fee: <b>${fmtMoney(cur, fixedFee, step)}</b></div>`);
  lines.push('<hr class="hr"/>');

  const list = document.createElement('div');
  list.className = 'list';

  const items = state.people.map(p=>({
    name: p.name || '—',
    amount: rounded.get(p.id),
    nights: Object.keys(state.stays[p.id]||{}).length,
  })).sort((a,b)=>b.amount-a.amount);

  let html = '';
  for (const it of items){
    html += `<div class="item"><div><b>${escapeHtml(it.name)}</b><div class="muted">${it.nights} night(s)</div></div><div class="amt">${fmtMoney(cur, it.amount, step)}</div></div>`;
  }
  html += `<div class="muted small">Rounding delta absorbed so totals match. Sum: ${fmtMoney(cur, sumRounded, step)}</div>`;

  ui.results.classList.remove('empty');
  ui.results.innerHTML = lines.join('') + `<div class="list">${html}</div>`;

  // copy summary
  const textLines = [];
  textLines.push(`StaySplit — total ${fmtMoney(cur, total, step)}`);
  for (const it of items){
    textLines.push(`- ${it.name}: ${fmtMoney(cur, it.amount, step)} (${it.nights} night(s))`);
  }
  textLines.push(`(Nightly ${fmtMoney(cur, nightlyTotal, step)} + Fixed ${fmtMoney(cur, fixedFee, step)})`);

  ui.btnCopy.disabled = false;
  ui.btnCopy.onclick = async () => {
    await navigator.clipboard.writeText(textLines.join('\n'));
    ui.btnCopy.textContent = 'Copied';
    setTimeout(()=>ui.btnCopy.textContent='Copy summary', 1000);
  };
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, (c)=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

function renderAll(){
  // sync UI
  ui.checkIn.value = state.checkIn || '';
  ui.checkOut.value = state.checkOut || '';
  ui.currency.value = state.currency || '$';
  ui.nightlyTotal.value = state.nightlyTotal;
  ui.fixedFee.value = state.fixedFee;
  ui.rounding.value = state.rounding || '0.01';
  ui.fixedSplit.value = state.fixedSplit || 'person';

  renderPeople();
  renderMatrix();
  save();
}

// Events
ui.btnAddPerson.addEventListener('click', ()=>{
  const name = ui.newPersonName.value.trim();
  if (!name) return;
  state.people.push({ id: crypto.randomUUID(), name, weight: 1.0 });
  ui.newPersonName.value = '';
  save();
  renderAll();
});
ui.newPersonName.addEventListener('keydown', (e)=>{
  if (e.key === 'Enter') ui.btnAddPerson.click();
});

ui.checkIn.addEventListener('change', ()=>{ syncFromUI(); save(); renderMatrix(); });
ui.checkOut.addEventListener('change', ()=>{ syncFromUI(); save(); renderMatrix(); });
ui.currency.addEventListener('input', ()=>{ syncFromUI(); save(); });
ui.nightlyTotal.addEventListener('input', ()=>{ syncFromUI(); save(); });
ui.fixedFee.addEventListener('input', ()=>{ syncFromUI(); save(); });
ui.rounding.addEventListener('change', ()=>{ syncFromUI(); save(); });
ui.fixedSplit.addEventListener('change', ()=>{ syncFromUI(); save(); });

ui.btnAllAll.addEventListener('click', ()=>{
  const nights = nightsBetween(state.checkIn, state.checkOut);
  for (const p of state.people){
    state.stays[p.id] = {};
    for (const n of nights) state.stays[p.id][n] = true;
  }
  save();
  renderMatrix();
});
ui.btnClearAll.addEventListener('click', ()=>{
  state.stays = {};
  save();
  renderMatrix();
});

ui.btnCalc.addEventListener('click', calc);

ui.btnShare.addEventListener('click', async ()=>{
  syncFromUI();
  const payload = encodeState(state);
  const url = `${location.origin}${location.pathname}#s=${payload}`;
  await navigator.clipboard.writeText(url);
  ui.btnShare.textContent = 'Link copied';
  setTimeout(()=>ui.btnShare.textContent='Share link', 1200);
});

ui.btnReset.addEventListener('click', ()=>{
  if (!confirm('Reset all data in this app?')) return;
  localStorage.removeItem(STORAGE_KEY);
  location.hash = '';
  location.reload();
});

// Init
const loaded = load();
if (loaded) state = loaded;
ui.ver.textContent = `v1 · ${new Date().toISOString().slice(0,10)}`;
renderAll();
