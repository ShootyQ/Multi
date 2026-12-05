const multiplicationFarm = (() => {
  const section = get('farm');
  const report = get('farm-progress');
  const reportTable = get('farm-table-report');
  const keypad = get('farm-keypad');
  const feedback = get('farm-feedback');
  const autoCheckButton = get('farm-auto-check');
  const autoCheckKey = 'multiply-arcade-farm-auto-check';
  let autoCheck = false;
  try {
    autoCheck = localStorage.getItem(autoCheckKey) === 'on';
  } catch {
    // Keep manual checking if the preference is unavailable.
  }
  autoCheckButton.setAttribute('aria-pressed', String(autoCheck));
  const goal = 5;
  const decorations = new Map([[3, 'Sunflowers'], [6, 'Blue pond'], [9, 'Barn bunting'], [12, 'Golden weather vane']]);
  const speedTarget = 5000;
  const storage = 'multiply-arcade-farm-v1';
  const trialRulesVersion = 2;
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
    if (!saved.animals) {
      saved.animals = { seed: Math.floor(Math.random() * 576), trackedSince: Date.now(), birth: {} };
    }
    if (!saved.herd) {
      const legacyOverflow = Math.max(0, saved.rewards - farmScene.penCapacity * farmScene.speciesCount);
      const pens = Array.from({ length: farmScene.speciesCount }, () => []);
      const pastures = [];
      for (let id = 0; id < saved.rewards; id++) {
        if (id < legacyOverflow) {
          const page = Math.floor(id / 20);
          (pastures[page] ??= []).push(id);
        } else {
          pens[id % pens.length].push(id);
        }
      }
      saved.herd = { nextId: saved.rewards, pens, pastures };
      moveFullPens();
      saveFarm();
    }
  }

  function moveFullPens() {
    const { pens, pastures } = saved.herd;
    if (pens.some((pen) => pen.length < farmScene.penCapacity)) return [];
    const moved = pens.flatMap((pen) => pen.splice(0));
    pastures.push(moved);
    return moved;
  }

  function addAnimal() {
    const herd = saved.herd;
    while (herd.pens[herd.nextId % herd.pens.length].length >= farmScene.penCapacity) herd.nextId++;
    const id = herd.nextId++;
    herd.pens[id % herd.pens.length].push(id);
    saved.rewards++;
    saved.animals.birth[id] = Date.now();
    return id;
  }

  function removeAnimals(ids) {
    for (const id of ids) {
      const pen = saved.herd.pens[id % saved.herd.pens.length];
      pen.splice(pen.indexOf(id), 1);
      delete saved.animals.birth[id];
    }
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
  const raidDuration = 12000;
  let raid;
  let untilRaid = nextRaidDelay();
  let lastTick = performance.now();

  function nextRaidDelay() {
    return 300000 + Math.random() * 300000;
  }

  function sample(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function startRaid() {
    const facts = allFacts.filter((fact) => fastCount(fact) >= goal);
    const occupied = saved.herd.pens.map((pen, index) => pen.length ? index : -1).filter((index) => index >= 0);
    if (facts.length < 3 || !occupied.length) return;
    const pen = sample(occupied);
    const prompts = Array.from({ length: 3 }, () => facts.splice(Math.floor(Math.random() * facts.length), 1)[0]);
    raid = { pen, prompts, index: 0, remaining: raidDuration, question, digits, assisted };
    setMode('raid');
    farmScene.showPens();
    farmScene.setRaid(pen);
    get('farm-raid').hidden = false;
    get('farm-raid-target').textContent = `UFO over the ${farmScene.speciesName(pen)} pen!`;
    feedback.textContent = 'Solve three mastered facts to save the pen.';
    showRaidQuestion();
    updateRaidTimer();
    get('farm-title').focus();
  }

  function showRaidQuestion() {
    const { a, b } = raid.prompts[raid.index];
    get('farm-question').textContent = `${a} × ${b} =`;
    setDigits();
  }

  function updateRaidTimer() {
    get('farm-raid-timer').textContent = `${raid.index}/3 · ${Math.ceil(raid.remaining / 1000)}s`;
  }

  function finishRaid(rescued) {
    const interrupted = raid;
    raid = undefined;
    untilRaid = nextRaidDelay();
    get('farm-raid').hidden = true;
    const stolen = rescued ? [] : [...saved.herd.pens[interrupted.pen]];
    if (stolen.length) {
      removeAnimals(stolen);
      renderFarm({ abduction: stolen });
    }
    farmScene.setRaid(undefined);
    question = interrupted.question;
    assisted = interrupted.assisted;
    get('farm-question').textContent = `${question.a} × ${question.b} =`;
    setMode('question');
    setDigits(interrupted.digits);
    feedback.textContent = rescued
      ? 'You saved the pen! The UFO flew away.'
      : `The UFO beamed up ${stolen.length} ${stolen.length === 1 ? 'animal' : 'animals'} from the pen.`;
    get('farm-title').focus();
  }

  function tick(allowRaid = true) {
    const now = performance.now();
    const step = now - lastTick;
    lastTick = now;
    if (section.hidden || report.open || trials.isOpen() || document.hidden) return;
    if (raid) {
      raid.remaining = Math.max(0, raid.remaining - step);
      if (!raid.remaining) finishRaid(false);
      else updateRaidTimer();
    } else if (mode === 'question') {
      untilRaid = Math.max(0, untilRaid - step);
      if (!untilRaid && allowRaid) startRaid();
    }
  }

  function answerRaid() {
    tick();
    if (!raid) return;
    const { a, b } = raid.prompts[raid.index];
    if (Number(digits) !== a * b) {
      feedback.textContent = 'Try again before the beam locks on!';
      setDigits();
      return;
    }
    raid.index++;
    if (raid.index === raid.prompts.length) {
      finishRaid(true);
    } else {
      feedback.textContent = 'Nice! Keep going.';
      showRaidQuestion();
      updateRaidTimer();
    }
  }

  function activeQuestion() {
    return mode === 'question' || mode === 'raid';
  }

  setInterval(tick, 100);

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

  function renderFarm(effects) {
    farmScene.update(saved.herd, effects);
  }

  function syncTimer() {
    const running = mode === 'question' && !section.hidden && !report.open && !trials.isOpen() && !document.hidden;
    const now = performance.now();
    lastTick = now;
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
    get('farm-check').disabled = !activeQuestion() || !digits;
  }

  function setMode(nextMode) {
    mode = nextMode;
    for (const button of [...keypad.children, get('farm-clear')]) {
      button.disabled = !activeQuestion();
    }
    get('farm-hint').disabled = mode !== 'question';
    autoCheckButton.hidden = mode !== 'question';
    get('farm-progress-button').disabled = mode === 'raid';
    get('farm-area').disabled = mode === 'raid';
    get('farm-continue').hidden = mode !== 'correction';
    get('farm-check').disabled = !activeQuestion() || !digits;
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

  function syncDecorations(celebrated) {
    farmScene.setDecorations([...decorations.keys()].filter(number => masteredCount(number) === numbers.length), celebrated);
  }

  let milestoneTrial;
  const trials = createFarmTrials({
    isMastered: number => masteredCount(number) === numbers.length,
    getBest: trial => saved.trials?.[trial],
    saveBest(trial, result) {
      saved.trialRulesVersion = trialRulesVersion;
      (saved.trials ??= {})[trial] = result;
      saveFarm();
    },
    onOpen() {
      farmScene.pause();
      syncTimer();
    },
    onClose() {
      if (!section.hidden) {
        farmScene.resume();
        get(mode === 'milestone' ? 'farm-milestone-trial' : 'farm-progress-button').focus();
      }
      syncTimer();
    },
  });

  function showMilestone(clearedTable, earnedDecoration) {
    setMode('milestone');
    get('farm-milestone-title').textContent = clearedTable
      ? `${clearedTable}s mastered!` : 'All 12 tables mastered!';
    get('farm-milestone-text').textContent = clearedTable
      ? `You unlocked the ${clearedTable + 1}s.` : 'All 144 facts reached the fast-answer goal.';
    const unlock = get('farm-decoration-unlock');
    unlock.hidden = !earnedDecoration;
    unlock.textContent = earnedDecoration ? `Decoration unlocked · ${decorations.get(earnedDecoration)}` : '';
    if (earnedDecoration) {
      farmScene.showPens();
      syncDecorations(earnedDecoration);
    }
    milestoneTrial = clearedTable || (earnedDecoration === 12 ? 12 : 'mixed');
    get('farm-milestone-trial').textContent = milestoneTrial === 'mixed' ? 'Try the Full Test' : `Try the ${milestoneTrial}s trial`;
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
      if (saved.trials && saved.trialRulesVersion !== trialRulesVersion) {
        delete saved.trials;
        saved.trialRulesVersion = trialRulesVersion;
        saveFarm();
      }
      initAnimalRecords();
      syncDecorations();
      renderFarm();
      startTable();
    }
    farmScene.resume();
    syncTimer();
    if (mode !== 'milestone') get('farm-title').focus();
  }

  function enterDigit(digit) {
    if (activeQuestion() && !report.open && !trials.isOpen() && digits.length < 3) {
      setDigits(digits + digit);
      checkIfComplete();
    }
  }

  function checkIfComplete() {
    if (autoCheck && mode === 'question' && digits === String(question.a * question.b)) {
      checkAnswer();
    }
  }

  function checkAnswer() {
    if (!activeQuestion() || !digits || report.open || trials.isOpen()) return;
    if (raid) {
      answerRaid();
      return;
    }
    tick(false);
    const responseTime = elapsed + (startedAt === undefined ? 0 : performance.now() - startedAt);
    const { a, b, key } = question;
    const product = a * b;
    if (Number(digits) !== product) {
      repeatAfter.set(key, turns + 2);
      const victim = sample(saved.herd.pens.flat());
      if (victim !== undefined) {
        farmScene.showPens();
        removeAnimals([victim]);
        renderFarm({ wolf: victim });
      }
      const outcome = victim === undefined
        ? "We'll try this fact again soon."
        : `A wolf ran off with a ${farmScene.speciesName(victim)}!`;
      feedback.textContent = `${a} × ${b} = ${product}. ${outcome}`;
      setMode('correction');
      get('farm-continue').focus();
      return;
    }

    const fast = !assisted && responseTime < speedTarget;
    const equation = `${a} × ${b} = ${product}.`;
    if (fast) {
      const earned = addAnimal();
      const moved = moveFullPens();
      saved.fast[key] = Math.min(goal, fastCount(question) + 1);
      saveFarm();
      renderFarm({ earned, moved });
      updateProgress();
      const mastery = fastCount(question) < goal ? ` · ${fastCount(question)}/5 fast` : '';
      const relocation = moved.length ? ` · All pens moved to Pasture ${saved.herd.pastures.length}` : '';
      feedback.textContent = `${equation} +1 ${farmScene.speciesName(earned)}${mastery}${relocation}`;
    } else {
      if (fastCount(question) < goal) repeatAfter.set(key, turns + 2);
      feedback.textContent = `${equation} Correct! Earn an animal with a fast answer without a hint.`;
    }
    if (table && masteredCount(table) === numbers.length) {
      showMilestone(table < numbers.length ? table : 0, decorations.has(table) ? table : undefined);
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
  autoCheckButton.addEventListener('click', () => {
    autoCheck = !autoCheck;
    autoCheckButton.setAttribute('aria-pressed', String(autoCheck));
    try {
      localStorage.setItem(autoCheckKey, autoCheck ? 'on' : 'off');
    } catch {
      // The toggle still works for this session.
    }
    checkIfComplete();
  });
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
  get('farm-milestone-trial').addEventListener('click', () => trials.open(milestoneTrial));
  get('farm-trials-open').addEventListener('click', () => {
    report.close();
    trials.open(Number(reportTable.value));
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
    untilRaid = nextRaidDelay();
    farmScene.showPens();
    lastSeen.clear();
    repeatAfter.clear();
    syncDecorations();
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
    if (section.hidden || report.open || trials.isOpen() || !activeQuestion() || event.ctrlKey || event.metaKey || event.altKey) return;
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
      trials.close();
      syncTimer();
    },
  };
})();

showRoute();
