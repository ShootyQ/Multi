const get = (id) => document.getElementById(id);
const numbers = Array.from({ length: 12 }, (_, index) => index + 1);
const allFacts = numbers.flatMap((a) => numbers.map((b) => ({ a, b, key: `${a}x${b}` })));
const storageKey = 'multiply-arcade-progress-v1';
const waveSize = 4;
const waveCount = 3;
const missionSize = waveSize * waveCount;
const tableSelect = get('table');
const answer = get('answer');

let progress = {};
try {
  progress = JSON.parse(localStorage.getItem(storageKey)) || {};
} catch {
  // The game still works if storage is unavailable.
}

const lanes = 3;
const monsters = get('monsters');
const review = new Map();
const targets = new Map();
const keypad = get('keypad');
const hintPanel = get('hint-panel');
let cleared = 0;
let spawned = 0;
let recent = [];
let digits = '';
let frame;
let lastFrame;
let battleTime = 0;

for (const number of numbers) {
  tableSelect.add(new Option(`${number} times table`, number));
}

for (const digit of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = digit;
  button.addEventListener('click', () => enterDigit(digit));
  keypad.append(button);
}

function showRoute() {
  const route = ['play', 'progress'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'hub';

  for (const page of ['hub', 'play', 'progress']) {
    get(page).hidden = page !== route;
  }
  for (const page of ['hub', 'progress']) {
    const link = get(`nav-${page}`);
    if (page === route || (page === 'hub' && route === 'play')) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }

  document.body.classList.toggle('in-battle', route === 'play');
  document.querySelector('.bar').inert = route === 'play';
  if (route === 'progress') renderProgress();
  if (route === 'play') {
    if (!spawned) startMission();
    if (hintPanel.hidden) {
      get('wave').focus();
    } else {
      get('resume').focus();
    }
    startMotion();
  } else {
    stopMotion();
    get(route).querySelector('h1').focus();
  }
}

function pickFact() {
  const table = Number(tableSelect.value);
  const active = [...targets.values()].map(({ product }) => product);
  // Keep products distinct and prevent 12 from firing while typing 120.
  const pool = allFacts.filter(({ a, b }) => {
    const product = String(a * b);
    return (!table || a === table)
      && active.every((other) => !other.startsWith(product) && !product.startsWith(other));
  });
  const fresh = pool.filter(({ key }) => !recent.includes(key));
  const choices = fresh.length ? fresh : pool;
  const due = choices.find(({ key }) => review.has(key) && review.get(key) <= cleared);
  if (due) {
    review.delete(due.key);
    return due;
  }

  const ranked = choices.map((candidate) => ({
    candidate,
    priority: Math.min(progress[candidate.key]?.independent ?? 0, 2) + Math.random() * 2,
  }));
  ranked.sort((first, second) => first.priority - second.priority);
  return ranked[0].candidate;
}

function spawnMonster(lane) {
  const fact = pickFact();
  const element = document.createElement('div');
  element.className = 'monster';
  const face = document.createElement('span');
  face.className = 'monster-face';
  face.setAttribute('aria-hidden', 'true');
  face.textContent = ['👾', '👽', '🛸'][lane];
  const label = document.createElement('span');
  label.className = 'fact-label';
  label.textContent = `${fact.a} × ${fact.b}`;
  element.append(face, label);
  monsters.append(element);
  targets.set(lane, {
    fact, element, product: String(fact.a * fact.b), hadHelp: false,
    born: battleTime,
  });
  recent = [...recent.slice(-2), fact.key];
  spawned++;
}

function positionMonsters() {
  const height = monsters.clientHeight;
  const width = monsters.clientWidth;
  for (const [lane, target] of targets) {
    const elapsed = battleTime - target.born;
    const drift = Math.sin(battleTime / 950) * width * .033;
    const x = width * (lane + .5) / lanes + drift - target.element.offsetWidth / 2;
    const limit = Math.max(4, height * .85 - target.element.offsetHeight - 5);
    const y = Math.min(limit, 5 + lane * 8 + elapsed / 14000 * height);
    target.element.style.transform = `translate(${x}px, ${y}px)`;
  }
}

function tick(now) {
  battleTime += Math.min(now - (lastFrame ?? now), 50);
  lastFrame = now;
  positionMonsters();
  frame = requestAnimationFrame(tick);
}

function startMotion() {
  if (frame === undefined && hintPanel.hidden && targets.size && !get('play').hidden) {
    frame = requestAnimationFrame(tick);
  }
}

function stopMotion() {
  cancelAnimationFrame(frame);
  frame = undefined;
  lastFrame = undefined;
}

function renderWave() {
  const wave = Math.min(Math.floor(cleared / waveSize) + 1, waveCount);
  const remaining = waveSize - cleared % waveSize;
  get('wave').textContent = cleared === missionSize
    ? 'Mission complete'
    : `Wave ${wave}/${waveCount} · ${remaining} left`;
}

function startWave() {
  for (let lane = 0; lane < lanes; lane++) spawnMonster(lane);
  positionMonsters();
}

function setDigits(value = '') {
  digits = value;
  answer.textContent = value || '—';
}

function setControls(enabled) {
  for (const button of [...keypad.children, get('clear'), get('hint-button')]) {
    button.disabled = !enabled;
  }
}

function startMission() {
  stopMotion();
  targets.clear();
  monsters.replaceChildren();
  cleared = 0;
  spawned = 0;
  battleTime = 0;
  recent = [];
  for (const key of review.keys()) review.set(key, 2);
  hintPanel.hidden = true;
  get('result').hidden = true;
  setDigits();
  setControls(true);
  get('feedback').textContent = 'Type the answer on any monster.';
  renderWave();
  startWave();
  startMotion();
}

function showHint() {
  const target = [...targets.values()].sort((first, second) => first.born - second.born)[0];
  if (!target) return;

  target.hadHelp = true;
  const { a, b } = target.fact;
  const explanation = document.createElement('p');
  explanation.textContent = `${a} × ${b}: Count ${a} rows of ${b}.`;

  const array = document.createElement('div');
  array.className = 'array';
  array.style.gridTemplateColumns = `repeat(${b}, auto)`;
  array.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < a * b; index++) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    array.append(dot);
  }

  stopMotion();
  get('hint').replaceChildren(explanation, array);
  hintPanel.hidden = false;
  setDigits();
  setControls(false);
  get('resume').focus();
}

function recordAnswer({ fact, hadHelp }) {
  const record = progress[fact.key] ?? { independent: 0, practiced: 0 };
  record.practiced++;
  if (hadHelp) {
    review.set(fact.key, cleared + 3);
  } else {
    record.independent++;
  }
  progress[fact.key] = record;
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    // Keep progress in memory for this session.
  }
}

function fireLaser(target) {
  const arena = monsters.getBoundingClientRect();
  const ship = get('ship').getBoundingClientRect();
  const enemy = target.element.getBoundingClientRect();
  const x = ship.left + ship.width / 2 - arena.left;
  const y = ship.top + ship.height / 3 - arena.top;
  const dx = enemy.left + enemy.width / 2 - arena.left - x;
  const dy = enemy.top + enemy.height / 2 - arena.top - y;
  const laser = document.createElement('span');
  laser.className = 'laser';
  laser.setAttribute('aria-hidden', 'true');
  laser.style.left = `${x}px`;
  laser.style.bottom = `${arena.height - y}px`;
  laser.style.height = `${Math.hypot(dx, dy)}px`;
  laser.style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`;
  monsters.append(laser);
  laser.addEventListener('animationend', () => laser.remove(), { once: true });
}

function hitMonster(lane, target) {
  fireLaser(target);
  target.element.remove();
  targets.delete(lane);
  recordAnswer(target);
  cleared++;
  setDigits();
  renderWave();
  const { a, b } = target.fact;
  get('feedback').textContent = `${a} × ${b} = ${target.product}. Direct hit!`;

  if (cleared === missionSize) {
    stopMotion();
    setControls(false);
    get('result').hidden = false;
    get('replay').focus();
  } else if (!targets.size) {
    startWave();
  } else if (spawned % waveSize) {
    spawnMonster(lane);
    positionMonsters();
  }
}

function enterDigit(digit) {
  if (!targets.size || !hintPanel.hidden) return;
  const value = digits + digit;
  const match = [...targets].find(([, target]) => target.product === value);
  if (match) {
    hitMonster(...match);
  } else if ([...targets.values()].some(({ product }) => product.startsWith(value))) {
    setDigits(value);
  } else {
    setDigits();
    get('feedback').textContent = `No monster matches ${value}. Try again!`;
  }
}

function renderProgress() {
  const grid = get('facts');
  let mastered = 0;
  const header = ['×', ...numbers].map((number) => `<th scope="col">${number}</th>`).join('');
  const rows = numbers.map((a) => {
    const cells = numbers.map((b) => {
      const record = progress[`${a}x${b}`];
      const state = record?.independent >= 2 ? 'mastered' : record?.practiced ? 'practiced' : '';
      if (state === 'mastered') mastered++;
      return `<td class="${state}" aria-label="${a} times ${b}: ${state || 'unpracticed'}">${state ? a * b : '·'}</td>`;
    }).join('');
    return `<tr><th scope="row">${a}</th>${cells}</tr>`;
  }).join('');
  grid.innerHTML = `<thead><tr>${header}</tr></thead><tbody>${rows}</tbody>`;
  get('mastery').textContent = `${mastered} of 144 squares lit up`;
}

get('wave').tabIndex = -1;
for (const heading of document.querySelectorAll('main h1')) heading.tabIndex = -1;
get('hint-button').addEventListener('click', showHint);
get('resume').addEventListener('click', () => {
  hintPanel.hidden = true;
  setControls(true);
  get('hint-button').focus();
  startMotion();
});
get('clear').addEventListener('click', () => setDigits());
get('replay').addEventListener('click', () => {
  startMission();
  get('wave').focus();
});
tableSelect.addEventListener('change', () => {
  startMission();
  get('wave').focus();
});
document.addEventListener('keydown', (event) => {
  if (get('play').hidden || event.target === tableSelect || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^[0-9]$/.test(event.key)) {
    event.preventDefault();
    if (!event.repeat) enterDigit(event.key);
  } else if (event.key === 'Backspace' && hintPanel.hidden) {
    event.preventDefault();
    setDigits(digits.slice(0, -1));
  }
});
window.addEventListener('hashchange', showRoute);
showRoute();
