const get = (id) => document.getElementById(id);
const numbers = Array.from({ length: 12 }, (_, index) => index + 1);
const allFacts = numbers.flatMap((a) => numbers.map((b) => ({ a, b, key: `${a}x${b}` })));
const storageKey = 'multiply-arcade-progress-v1';
const startingLives = 6;
const pointsPerHit = 100;
const tablesPanel = get('tables-panel');
const answer = get('answer');
const fullscreenButtons = document.querySelectorAll('[data-fullscreen]');
const fullscreenRoot = document.documentElement;
const enterFullscreen = document.fullscreenEnabled && fullscreenRoot.requestFullscreen
  || document.webkitFullscreenEnabled && fullscreenRoot.webkitRequestFullscreen;
const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;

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
let selectedTables = new Set(numbers);
let lives = startingLives;
let score = 0;
let resolved = 0;
let roundStarted = false;
let nextLane = 0;
let nextSpawn = 0;
let recent = [];
let digits = '';
let frame;
let lastFrame;
let battleTime = 0;

try {
  const savedTables = JSON.parse(localStorage.getItem('multiply-arcade-tables')) ?? [];
  const validTables = numbers.filter((number) => savedTables.includes(number));
  if (validTables.length) selectedTables = new Set(validTables);
} catch {
  // Use all tables when preferences are unavailable.
}

const tableOptions = numbers.map((number) => {
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.value = number;
  label.append(checkbox, `${number}s`);
  get('table-picker').append(label);
  return checkbox;
});

function setTableOptions() {
  for (const checkbox of tableOptions) {
    checkbox.checked = selectedTables.has(Number(checkbox.value));
  }
  updateTablePicker();
}

function updateTablePicker() {
  const checked = tableOptions.filter((checkbox) => checkbox.checked).length;
  get('all-tables').textContent = checked === numbers.length ? 'Clear all' : 'Select all';
  get('table-message').textContent = checked ? '' : 'Choose at least one table.';
  get('tables-form').querySelector('[type=submit]').disabled = !checked;
}

function openTables() {
  setTableOptions();
  stopMotion();
  factRacers.pause();
  numberPinball.pause();
  tablesPanel.showModal();
}

function startWithSelectedTables(event) {
  event.preventDefault();
  const chosen = tableOptions.filter((checkbox) => checkbox.checked).map(({ value }) => Number(value));
  if (!chosen.length) return;
  selectedTables = new Set(chosen);
  try {
    localStorage.setItem('multiply-arcade-tables', JSON.stringify(chosen));
  } catch {
    // The selection still works for this session.
  }
  tablesPanel.close();
  if (!get('pinball').hidden) {
    numberPinball.reset();
  } else {
    startMission();
    factRacers.reset();
    get(get('race').hidden ? 'battle-stats' : 'race-stats').focus();
  }
}

function populateKeypad(container, onDigit) {
  for (const digit of '1234567890') {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = digit;
    button.addEventListener('click', () => onDigit(digit));
    container.append(button);
  }
}

populateKeypad(keypad, enterDigit);

function isFullscreen() {
  return (document.fullscreenElement || document.webkitFullscreenElement) === fullscreenRoot;
}

async function leaveFullscreen() {
  if (!isFullscreen() || !exitFullscreen) return;
  try {
    await exitFullscreen.call(document);
  } catch {
    // The browser may have already exited fullscreen.
  }
}

async function requestGameFullscreen() {
  if (!enterFullscreen || isFullscreen()) return;
  try {
    await enterFullscreen.call(fullscreenRoot);
  } catch {
    // Keep the game playable in its viewport layout if the browser denies fullscreen.
  }
}

function updateFullscreenButton() {
  const label = isFullscreen() ? 'Exit fullscreen' : 'Enter fullscreen';
  for (const button of fullscreenButtons) {
    button.setAttribute('aria-label', label);
    button.title = label;
  }
  if (isFullscreen() && !['#play', '#race', '#farm', '#pinball'].includes(location.hash)) leaveFullscreen();
}

function showRoute() {
  const route = ['play', 'race', 'farm', 'pinball', 'progress'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'hub';

  const isGame = ['play', 'race', 'farm', 'pinball'].includes(route);
  for (const page of ['hub', 'play', 'race', 'farm', 'pinball', 'progress']) {
    get(page).hidden = page !== route;
  }
  for (const page of ['hub', 'progress']) {
    const link = get(`nav-${page}`);
    if (page === route || (page === 'hub' && isGame)) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }

  document.body.classList.toggle('in-battle', isGame);
  document.querySelector('.bar').inert = isGame;
  if (tablesPanel.open) tablesPanel.close();
  if (route !== 'play') stopMotion();
  if (route !== 'race') factRacers.pause();
  if (route !== 'farm') multiplicationFarm.pause();
  if (route !== 'pinball') numberPinball.pause();
  if (route === 'progress') renderProgress();
  if (route === 'play') {
    if (!roundStarted) startMission();
    const focusTarget = !hintPanel.hidden ? 'resume' : lives ? 'battle-stats' : 'replay';
    get(focusTarget).focus();
    startMotion();
  } else if (route === 'race') {
    factRacers.show();
  } else if (route === 'farm') {
    multiplicationFarm.show();
  } else if (route === 'pinball') {
    numberPinball.show();
  } else {
    leaveFullscreen();
    get(route).querySelector('h1').focus();
  }
}

function pickFact() {
  const active = [...targets.values()].map(({ product }) => product);
  // Keep products distinct and prevent 12 from firing while typing 120.
  const pool = allFacts.filter(({ a, b }) => {
    const product = String(a * b);
    return selectedTables.has(a)
      && active.every((other) => !other.startsWith(product) && !product.startsWith(other));
  });
  const fresh = pool.filter(({ key }) => !recent.includes(key));
  const choices = fresh.length ? fresh : pool;
  const due = choices.find(({ key }) => review.has(key) && review.get(key) <= resolved);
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
    distance: 0,
  });
  recent = [...recent.slice(-2), fact.key];
}

function spawnNext() {
  for (let offset = 0; offset < lanes; offset++) {
    const lane = (nextLane + offset) % lanes;
    if (!targets.has(lane)) {
      spawnMonster(lane);
      nextLane = (lane + 1) % lanes;
      const difficulty = Math.min(battleTime / 90000, 1);
      nextSpawn = battleTime + 3700 - difficulty * 2050;
      return;
    }
  }
}

function positionMonsters(step = 0) {
  const height = monsters.clientHeight;
  const width = monsters.clientWidth;
  const difficulty = Math.min(battleTime / 90000, 1);
  const descentTime = 12500 - difficulty * 7900;
  for (const [lane, target] of targets) {
    target.distance += step / descentTime;
    const drift = Math.sin(battleTime / 950) * width * .033;
    const x = width * (lane + .5) / lanes + drift - target.element.offsetWidth / 2;
    const limit = Math.max(4, height * .85 - target.element.offsetHeight);
    const y = Math.min(target.distance, 1) * limit;
    target.element.style.transform = `translate(${x}px, ${y}px)`;
    if (target.distance >= 1) {
      takeDamage(lane, target);
      if (!lives) break;
    }
  }
}

function tick(now) {
  const step = Math.min(now - (lastFrame ?? now), 50);
  battleTime += step;
  lastFrame = now;
  positionMonsters(step);
  if (!lives) return;
  if (battleTime >= nextSpawn && targets.size < lanes) {
    spawnNext();
    positionMonsters();
  }
  frame = requestAnimationFrame(tick);
}

function startMotion() {
  if (frame === undefined && hintPanel.hidden && !tablesPanel.open && lives && !get('play').hidden) {
    frame = requestAnimationFrame(tick);
  }
}

function stopMotion() {
  cancelAnimationFrame(frame);
  frame = undefined;
  lastFrame = undefined;
}

function renderStats() {
  get('score').textContent = score;
  get('lives').textContent = lives;
  get('lives').setAttribute('aria-label', `${lives} lives remaining`);
}

function takeDamage(lane, target) {
  target.element.remove();
  targets.delete(lane);
  resolved++;
  lives--;
  review.set(target.fact.key, resolved + 3);
  if (![...targets.values()].some(({ product }) => product.startsWith(digits))) setDigits();
  renderStats();
  const shield = get('shield');
  shield.getAnimations().forEach((animation) => animation.cancel());
  shield.animate([{ background: '#ff818c', boxShadow: '0 0 20px 4px #f24563' }, {}], 300);
  const { a, b } = target.fact;
  get('feedback').textContent = `${a} × ${b} = ${target.product}. Earth took a hit!`;

  if (!lives) {
    stopMotion();
    setControls(false);
    get('final-score').textContent = `Final score: ${score}`;
    get('result').hidden = false;
    get('replay').focus();
  }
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
  roundStarted = true;
  lives = startingLives;
  score = 0;
  resolved = 0;
  nextLane = 0;
  nextSpawn = 0;
  battleTime = 0;
  recent = [];
  for (const key of review.keys()) review.set(key, 2);
  hintPanel.hidden = true;
  get('result').hidden = true;
  setDigits();
  setControls(true);
  get('feedback').textContent = 'Type the answer on any monster.';
  renderStats();
  spawnNext();
  positionMonsters();
  startMotion();
}

function showHint() {
  const target = [...targets.values()].sort((first, second) => second.distance - first.distance)[0];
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

function recordPractice(fact, hadHelp) {
  const record = progress[fact.key] ?? { independent: 0, practiced: 0 };
  record.practiced++;
  if (!hadHelp) record.independent++;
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
  recordPractice(target.fact, target.hadHelp);
  if (target.hadHelp) review.set(target.fact.key, resolved + 3);
  resolved++;
  score += pointsPerHit;
  setDigits();
  renderStats();
  const { a, b } = target.fact;
  get('feedback').textContent = `${a} × ${b} = ${target.product}. Direct hit!`;
}

function enterDigit(digit) {
  if (!lives || !targets.size || !hintPanel.hidden || tablesPanel.open) return;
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
  get('battle-stats').focus();
});
get('tables-button').addEventListener('click', openTables);
get('race-tables').addEventListener('click', openTables);
get('pinball-tables').addEventListener('click', openTables);
get('close-tables').addEventListener('click', () => tablesPanel.close());
tablesPanel.addEventListener('close', () => {
  startMotion();
  factRacers.resume();
  numberPinball.resume();
});
get('table-picker').addEventListener('change', updateTablePicker);
get('all-tables').addEventListener('click', () => {
  const selectAll = tableOptions.some((checkbox) => !checkbox.checked);
  for (const checkbox of tableOptions) checkbox.checked = selectAll;
  updateTablePicker();
});
get('tables-form').addEventListener('submit', startWithSelectedTables);
document.addEventListener('keydown', (event) => {
  if (get('play').hidden || tablesPanel.open || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^[0-9]$/.test(event.key)) {
    event.preventDefault();
    if (!event.repeat) enterDigit(event.key);
  } else if (event.key === 'Backspace' && hintPanel.hidden) {
    event.preventDefault();
    setDigits(digits.slice(0, -1));
  }
});
for (const button of fullscreenButtons) {
  button.hidden = !enterFullscreen;
  button.addEventListener('click', () => {
    if (isFullscreen()) {
      leaveFullscreen();
    } else {
      requestGameFullscreen();
    }
  });
}
document.addEventListener('fullscreenchange', updateFullscreenButton);
document.addEventListener('webkitfullscreenchange', updateFullscreenButton);
for (const link of document.querySelectorAll('a[href="#play"], a[href="#race"], a[href="#farm"], a[href="#pinball"]')) {
  link.addEventListener('click', (event) => {
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      requestGameFullscreen();
    }
  });
}
window.addEventListener('hashchange', showRoute);
