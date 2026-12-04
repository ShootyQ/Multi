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

let fact;
let cleared = 0;
let hadHelp = false;
let recent = [];
let review = new Map();

for (const number of numbers) {
  tableSelect.add(new Option(`${number} times table`, number));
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

  if (route === 'progress') renderProgress();
  if (route === 'play' && !fact) startMission();
}

function pickFact() {
  const table = Number(tableSelect.value);
  const pool = allFacts.filter(({ a, key }) => (!table || a === table) && !recent.includes(key));
  const due = pool.find(({ key }) => review.has(key) && review.get(key) <= cleared);
  if (due) {
    review.delete(due.key);
    return due;
  }

  const ranked = pool.map((candidate) => ({
    candidate,
    priority: Math.min(progress[candidate.key]?.independent ?? 0, 2) + Math.random() * 2,
  }));
  ranked.sort((first, second) => first.priority - second.priority);
  return ranked[0].candidate;
}

function nextFact() {
  fact = pickFact();
  recent = [...recent.slice(-1), fact.key];
  hadHelp = false;
  get('problem').textContent = `${fact.a} × ${fact.b} =`;
  answer.value = '';
  get('hint').hidden = true;
  get('hint-button').setAttribute('aria-expanded', 'false');
}

function renderArena() {
  const remaining = cleared === missionSize ? 0 : waveSize - cleared % waveSize;
  const wave = Math.min(Math.floor(cleared / waveSize) + 1, waveCount);
  get('wave').textContent = cleared === missionSize
    ? 'Mission complete'
    : `Wave ${wave} / ${waveCount} · ${remaining} left`;
  const rocks = Array.from({ length: remaining }, (_, index) => {
    const rock = document.createElement('span');
    rock.className = 'asteroid';
    rock.style.animationDelay = `${index * 120}ms`;
    rock.textContent = '☄️';
    return rock;
  });
  get('asteroids').replaceChildren(...rocks);
}

function startMission() {
  cleared = 0;
  recent = [];
  // Carry late-wave review facts into the next mission.
  for (const key of review.keys()) review.set(key, 2);
  get('challenge').hidden = false;
  get('result').hidden = true;
  get('feedback').textContent = '';
  renderArena();
  nextFact();
}

function showHint() {
  hadHelp = true;
  const explanation = document.createElement('div');
  explanation.textContent = `Count ${fact.a} rows of ${fact.b}. Try adding ${fact.b} for each row.`;

  const array = document.createElement('div');
  array.className = 'array';
  array.style.gridTemplateColumns = `repeat(${fact.b}, 9px)`;
  array.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < fact.a * fact.b; index++) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    array.append(dot);
  }

  const hint = get('hint');
  hint.replaceChildren(explanation, array);
  hint.hidden = false;
  get('hint-button').setAttribute('aria-expanded', 'true');
}

function recordAnswer() {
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

function submitAnswer(event) {
  event.preventDefault();
  const product = fact.a * fact.b;
  const feedback = get('feedback');

  if (Number(answer.value) !== product) {
    feedback.textContent = 'Try again. The hint can help you count the groups.';
    showHint();
    answer.select();
    return;
  }

  recordAnswer();
  cleared++;
  feedback.textContent = `${fact.a} × ${fact.b} = ${product}. Asteroid cleared!`;
  const ship = get('ship');
  ship.classList.remove('launching');
  requestAnimationFrame(() => ship.classList.add('launching'));
  renderArena();

  if (cleared === missionSize) {
    get('challenge').hidden = true;
    get('result').hidden = false;
    get('replay').focus();
    return;
  }
  nextFact();
  answer.focus();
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

get('hint-button').setAttribute('aria-controls', 'hint');
get('hint-button').addEventListener('click', showHint);
get('answer-form').addEventListener('submit', submitAnswer);
get('replay').addEventListener('click', () => {
  startMission();
  answer.focus();
});
tableSelect.addEventListener('change', startMission);
window.addEventListener('hashchange', showRoute);
showRoute();
