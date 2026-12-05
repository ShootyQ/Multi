const multiplicationFarm = (() => {
  const section = get('farm');
  const report = get('farm-progress');
  const reportTable = get('farm-table-report');
  const keypad = get('farm-keypad');
  const feedback = get('farm-feedback');
  const goal = 5;
  const speedTarget = 5000;
  const storage = 'multiply-arcade-farm-v1';
  let saved = { fast: {}, rewards: 0 };
  try {
    const previous = JSON.parse(localStorage.getItem(storage));
    if (previous?.fast && Number.isInteger(previous.rewards)) saved = previous;
  } catch {
    // Practice still works when local storage is unavailable.
  }

  const firstNames = ['Poppy', 'Button', 'Peaches', 'Pickles', 'Biscuit', 'Clover', 'Pepper', 'Noodle', 'Mochi', 'Daisy', 'Pip', 'Sprout', 'Tilly', 'Maple', 'Plum', 'Waffles', 'Sunny', 'Juniper', 'Berry', 'Pudding', 'Dottie', 'Scout', 'Bean', 'Cocoa'];
  const lastNames = ['Puddle', 'Bluebell', 'Snuggle', 'Acorn', 'Fluff', 'Tumble', 'Petal', 'Dewdrop', 'Thimble', 'Pebble', 'Marshmallow', 'Fern', 'Pumpkin', 'Doodle', 'Meadow', 'Sprinkle', 'Twinkle', 'Nibbles', 'Hopper', 'Bumble', 'Muffin', 'Toes', 'Honey', 'Whiskers'];

  function saveFarm() {
    try {
      localStorage.setItem(storage, JSON.stringify(saved));
    } catch {
      // Keep the farm and mastery for the current session.
    }
  }

  function initAnimalRecords() {
    if (saved.animals) return;
    saved.animals = { seed: Math.floor(Math.random() * 576), trackedSince: Date.now(), birth: {} };
    saveFarm();
  }

  function showAnimal(id) {
    const card = get('farm-animal-card');
    card.hidden = id === undefined;
    if (id === undefined) return;
    const { seed, trackedSince, birth } = saved.animals;
    const index = (131 * id + seed) % (firstNames.length * lastNames.length);
    const name = `${firstNames[index % firstNames.length]} ${lastNames[Math.floor(index / firstNames.length)]}`;
    const minutes = Math.max(0, Math.floor((Date.now() - (birth[id] ?? trackedSince)) / 60000));
    const duration = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
    get('farm-animal-name').textContent = `${name} · ${farmScene.speciesName(id)}`;
    get('farm-animal-age').textContent = birth[id] === undefined ? `Age tracked for ${duration}` : `${duration} old`;
  }

  farmScene.onAnimalSelect(showAnimal);
  get('farm-animal-close').addEventListener('click', () => farmScene.clearSelection());

  let table;
  let question;
  let digits = '';
  let mode;
  let assisted;
  let elapsed = 0;
  let startedAt;
  let turns = 0;
  const lastSeen = new Map();
  const repeatAfter = new Map();

  function fastCount(fact) {
    return saved.fast[fact.key] ?? 0;
  }

  function masteredCount(number) {
    return allFacts.filter((fact) => fact.a === number && fastCount(fact) >= goal).length;
  }

  function updateProgress() {
    get('farm-table-progress').textContent = table
      ? `${table}s · ${masteredCount(table)}/12 mastered`
      : `Review · ${Object.values(saved.fast).filter(count => count >= goal).length}/144 mastered`;
  }

  function renderFarm(earned = -1) {
    farmScene.update(saved.rewards, earned);
  }

  function syncTimer() {
    const running = mode === 'question' && !section.hidden && !report.open && !document.hidden;
    const now = performance.now();
    if (running && startedAt === undefined) {
      startedAt = now;
    } else if (!running && startedAt !== undefined) {
      elapsed += now - startedAt;
      startedAt = undefined;
    }
  }

  function setDigits(value = '') {
    digits = value;
    get('farm-answer').textContent = value || '—';
    get('farm-check').disabled = mode !== 'question' || !digits;
  }

  function setMode(nextMode) {
    mode = nextMode;
    for (const button of [...keypad.children, get('farm-clear'), get('farm-hint')]) {
      button.disabled = mode !== 'question';
    }
    get('farm-continue').hidden = mode !== 'correction';
    get('farm-check').disabled = mode !== 'question' || !digits;
    syncTimer();
  }

  function nextQuestion() {
    const available = allFacts.filter((fact) => (!table || fact.a === table)
      && (lastSeen.get(fact.key) ?? -3) <= turns - 3);
    const needsPractice = available.filter((fact) => fastCount(fact) < goal);
    const pool = needsPractice.length ? needsPractice : available;
    const due = needsPractice.find((fact) => repeatAfter.has(fact.key) && repeatAfter.get(fact.key) <= turns);
    question = due ?? pool.sort((first, second) => {
      return (lastSeen.get(first.key) ?? -1) - (lastSeen.get(second.key) ?? -1);
    })[0];
    repeatAfter.delete(question.key);
    lastSeen.set(question.key, turns++);
    elapsed = 0;
    startedAt = undefined;
    assisted = false;
    get('farm-question').textContent = `${question.a} × ${question.b} =`;
    setDigits();
    setMode('question');
  }

  function showMilestone(clearedTable) {
    setMode('milestone');
    get('farm-milestone-title').textContent = clearedTable
      ? `${clearedTable}s mastered!` : 'All 12 tables mastered!';
    get('farm-milestone-text').textContent = clearedTable
      ? `You unlocked the ${clearedTable + 1}s.` : 'All 144 facts reached the fast-answer goal.';
    get('farm-next-table').hidden = !clearedTable;
    get('farm-review').hidden = Boolean(clearedTable);
    get('farm-milestone').hidden = false;
    get(clearedTable ? 'farm-next-table' : 'farm-review').focus();
  }

  function startTable() {
    table = numbers.find((number) => masteredCount(number) < numbers.length) ?? 0;
    updateProgress();
    if (!table) {
      showMilestone(0);
      return;
    }
    get('farm-milestone').hidden = true;
    feedback.textContent = 'Answer correctly in under 5 seconds without a hint to earn an animal.';
    nextQuestion();
  }

  function show() {
    if (mode === undefined) {
      initAnimalRecords();
      renderFarm();
      startTable();
    }
    farmScene.resume();
    syncTimer();
    if (mode !== 'milestone') get('farm-title').focus();
  }

  function enterDigit(digit) {
    if (mode === 'question' && !report.open && digits.length < 3) {
      setDigits(digits + digit);
    }
  }

  function checkAnswer() {
    if (mode !== 'question' || !digits || report.open) return;
    const responseTime = elapsed + (startedAt === undefined ? 0 : performance.now() - startedAt);
    const { a, b, key } = question;
    const product = a * b;
    if (Number(digits) !== product) {
      repeatAfter.set(key, turns + 2);
      feedback.textContent = `${a} × ${b} = ${product}. We'll try this fact again soon.`;
      setMode('correction');
      get('farm-continue').focus();
      return;
    }

    const fast = !assisted && responseTime < speedTarget;
    const equation = `${a} × ${b} = ${product}.`;
    if (fast) {
      const earned = saved.rewards++;
      saved.animals.birth[earned] = Date.now();
      saved.fast[key] = Math.min(goal, fastCount(question) + 1);
      saveFarm();
      renderFarm(earned);
      updateProgress();
      const mastery = fastCount(question) < goal ? ` · ${fastCount(question)}/5 fast` : '';
      const pasture = farmScene.pastureFor(earned);
      const relocation = pasture ? ` · Herd member moved to Pasture ${pasture}` : '';
      feedback.textContent = `${equation} +1 ${farmScene.speciesName(earned)}${mastery}${relocation}`;
    } else {
      if (fastCount(question) < goal) repeatAfter.set(key, turns + 2);
      feedback.textContent = `${equation} Correct! Earn an animal with a fast answer without a hint.`;
    }
    if (table && masteredCount(table) === numbers.length) {
      showMilestone(table < numbers.length ? table : 0);
    } else {
      nextQuestion();
    }
  }

  function renderReport() {
    const number = Number(reportTable.value);
    const rows = allFacts.filter((fact) => fact.a === number).map((fact) => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = `${fact.a} × ${fact.b}`;
      const result = document.createElement('strong');
      const count = fastCount(fact);
      result.textContent = count >= goal ? '✓ 5/5' : `${count}/5`;
      if (count >= goal) row.className = 'mastered';
      row.append(label, result);
      return row;
    });
    get('farm-facts').replaceChildren(...rows);
  }

  for (const number of numbers) reportTable.add(new Option(`${number}s`, number));
  populateKeypad(keypad, enterDigit);
  get('farm-clear').addEventListener('click', () => setDigits());
  get('farm-check').addEventListener('click', checkAnswer);
  get('farm-hint').addEventListener('click', () => {
    assisted = true;
    const { a, b } = question;
    feedback.textContent = `Count in ${b}s ${a} ${a === 1 ? 'time' : 'times'}: ${Array.from({ length: a }, (_, index) => (index + 1) * b).join(', ')}.`;
  });
  get('farm-continue').addEventListener('click', () => {
    nextQuestion();
    get('farm-title').focus();
  });
  get('farm-next-table').addEventListener('click', () => {
    startTable();
    get('farm-title').focus();
  });
  get('farm-review').addEventListener('click', () => {
    table = 0;
    get('farm-milestone').hidden = true;
    nextQuestion();
    updateProgress();
    feedback.textContent = 'Answer correctly in under 5 seconds without a hint to grow your farm.';
    get('farm-title').focus();
  });
  get('farm-progress-button').addEventListener('click', () => {
    reportTable.value = table || numbers.at(-1);
    renderReport();
    report.showModal();
    syncTimer();
  });
  reportTable.addEventListener('change', renderReport);
  get('farm-progress-close').addEventListener('click', () => report.close());
  function showResetConfirmation(show) {
    get('farm-reset-confirm').hidden = !show;
    get('farm-reset').setAttribute('aria-expanded', String(show));
  }

  get('farm-reset').addEventListener('click', () => {
    showResetConfirmation(true);
    get('farm-reset-cancel').focus();
  });
  get('farm-reset-cancel').addEventListener('click', () => {
    showResetConfirmation(false);
    get('farm-reset').focus();
  });
  get('farm-reset-apply').addEventListener('click', () => {
    saved = { fast: {}, rewards: 0 };
    initAnimalRecords();
    turns = 0;
    lastSeen.clear();
    repeatAfter.clear();
    renderFarm();
    startTable();
    report.close();
    get('farm-title').focus();
  });
  report.addEventListener('close', () => {
    showResetConfirmation(false);
    syncTimer();
  });
  document.addEventListener('visibilitychange', syncTimer);
  document.addEventListener('keydown', (event) => {
    if (section.hidden || report.open || mode !== 'question' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      if (!event.repeat) enterDigit(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      setDigits(digits.slice(0, -1));
    } else if (event.key === 'Enter' && !event.repeat
      && (!event.target.closest('button, a') || event.target.id === 'farm-check')) {
      event.preventDefault();
      checkAnswer();
    }
  });

  return {
    show,
    pause() {
      farmScene.pause();
      if (report.open) report.close();
      syncTimer();
    },
  };
})();

showRoute();
