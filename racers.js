const factRacers = (() => {
  const section = get('race');
  const canvas = get('race-track');
  const context = canvas.getContext('2d');
  const backdrop = document.createElement('canvas');
  const background = backdrop.getContext('2d');
  const pad = get('race-keypad');
  const lapCount = 2;
  const topSpeed = .115;
  const rivals = [
    { color: '#ff607c', lane: -.33, pace: .028, phase: 0 },
    { color: '#59def6', lane: -.16, pace: .031, phase: 2 },
    { color: '#c799ff', lane: .17, pace: .026, phase: 4 },
    { color: '#79efa0', lane: .34, pace: .029, phase: 6 },
  ];
  const player = { color: '#ffcc52', lane: 0 };
  let circuit = [];
  let courseLength = 0;
  let width = 0;
  let height = 0;
  let roadWidth = 0;
  let density = 1;
  let frame;
  let previousFrame;
  let elapsed;
  let speed;
  let round = 1;
  let rivalPaceMultiplier = 1;
  let finishers;
  let correct;
  let question;
  let questionTime;
  let hadMistake;
  let recent;
  let review;
  let digits;
  let moving;
  let started;
  let finished;
  let boostUntil;

  function curvePoint(before, start, end, after, t) {
    return .5 * (2 * start + (end - before) * t
      + (2 * before - 5 * start + 4 * end - after) * t * t
      + (3 * start - before - 3 * end + after) * t * t * t);
  }

  function buildCircuit() {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const nextDensity = Math.min(devicePixelRatio || 1, 2);
    if (width === bounds.width && height === bounds.height && density === nextDensity) return;
    width = bounds.width;
    height = bounds.height;
    density = nextDensity;
    canvas.width = backdrop.width = Math.round(width * density);
    canvas.height = backdrop.height = Math.round(height * density);
    const landscape = width > height * 1.22;
    const fieldWidth = Math.min(width, height * 1.95);
    const fieldHeight = Math.min(height, width * 1.38);
    roadWidth = Math.min(fieldWidth, fieldHeight) * .143;
    const anchors = landscape
      ? [[.19,.76],[.105,.48],[.18,.24],[.39,.20],[.54,.41],[.67,.23],[.86,.23],[.91,.54],[.77,.78],[.49,.82]]
      : [[.31,.80],[.17,.65],[.17,.37],[.29,.21],[.67,.17],[.83,.34],[.67,.51],[.83,.68],[.71,.83],[.51,.85]];
    const points = anchors.map(([x, y]) => [
      (width - fieldWidth) / 2 + x * fieldWidth,
      (height - fieldHeight) / 2 + y * fieldHeight,
    ]);
    const pointAt = (index) => points[(index + points.length) % points.length];
    circuit = [];
    courseLength = 0;
    for (let index = 0; index < points.length; index++) {
      const [before, start, end, after] = [-1, 0, 1, 2].map((offset) => pointAt(index + offset));
      for (let sample = 0; sample < 18; sample++) {
        const t = sample / 18;
        const x = curvePoint(before[0], start[0], end[0], after[0], t);
        const y = curvePoint(before[1], start[1], end[1], after[1], t);
        const last = circuit.at(-1);
        if (last) courseLength += Math.hypot(x - last.x, y - last.y);
        circuit.push({ x, y, distance: courseLength });
      }
    }
    const last = circuit.at(-1);
    const first = circuit[0];
    courseLength += Math.hypot(first.x - last.x, first.y - last.y);
    circuit.push({ ...first, distance: courseLength });
    drawBackdrop();
  }

  function sampleCircuit(position) {
    const distance = ((position % 1 + 1) % 1) * courseLength;
    let low = 0;
    let high = circuit.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (circuit[middle].distance <= distance) low = middle;
      else high = middle;
    }
    const a = circuit[low];
    const b = circuit[high];
    const ratio = (distance - a.distance) / (b.distance - a.distance);
    return {
      x: a.x + (b.x - a.x) * ratio,
      y: a.y + (b.y - a.y) * ratio,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  function drawBackdrop() {
    background.setTransform(density, 0, 0, density, 0, 0);
    background.fillStyle = '#254d40';
    background.fillRect(0, 0, width, height);
    const tile = roadWidth * .75;
    background.fillStyle = '#2c5747';
    for (let row = 0; row * tile < height; row++) {
      for (let column = row % 2; column * tile < width; column += 2) {
        background.fillRect(column * tile, row * tile, tile, tile);
      }
    }

    background.lineJoin = 'round';
    background.beginPath();
    for (const { x, y } of circuit) background.lineTo(x, y);
    background.closePath();
    const bands = [
      ['#17342c', 1.35], ['#eee0c4', 1.16], ['#e46b58', 1.16, [.34, .34]],
      ['#2f3845', 1], ['#aeb8bc', .029, [.29, .32]],
    ];
    for (const [color, scale, dash = []] of bands) {
      background.lineWidth = roadWidth * scale;
      background.strokeStyle = color;
      background.setLineDash(dash.map((length) => roadWidth * length));
      background.stroke();
    }
    background.setLineDash([]);
    const start = sampleCircuit(0);
    background.save();
    background.translate(start.x, start.y);
    background.rotate(start.angle);
    const square = roadWidth / 8;
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 2; column++) {
        background.fillStyle = (row + column) % 2 ? '#151823' : '#fff8e8';
        background.fillRect((column - 1) * square, (row - 4) * square, square, square);
      }
    }
    background.restore();
  }

  function drawCar(car) {
    const { x, y, angle } = sampleCircuit(car.position);
    const size = roadWidth * .22;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.translate(0, roadWidth * car.lane);
    if (car === player && elapsed < boostUntil && !finished) {
      context.fillStyle = '#ffab43';
      context.beginPath();
      context.moveTo(-size * .77, -size * .19);
      context.lineTo(-size * (1.35 + .22 * Math.sin(elapsed * 35)), 0);
      context.lineTo(-size * .77, size * .19);
      context.fill();
    }
    context.fillStyle = '#141a25';
    for (const axle of [-.65, .47]) {
      for (const side of [-1, 1]) {
        context.fillRect(size * axle, size * (side * .36 - .13), size * .34, size * .26);
      }
    }
    context.beginPath();
    context.moveTo(-size * .83, -size * .41);
    context.lineTo(size * .52, -size * .39);
    context.quadraticCurveTo(size * .94, -size * .32, size * .94, 0);
    context.quadraticCurveTo(size * .94, size * .32, size * .52, size * .39);
    context.lineTo(-size * .83, size * .41);
    context.closePath();
    context.fillStyle = car.color;
    context.fill();
    if (car === player) {
      context.strokeStyle = '#fff6c8';
      context.lineWidth = 1.5;
      context.stroke();
    }
    context.fillStyle = '#1b2a3b';
    context.fillRect(-size * .12, -size * .29, size * .43, size * .58);
    context.restore();
  }

  function draw() {
    if (!courseLength) return;
    context.setTransform(density, 0, 0, density, 0, 0);
    context.drawImage(backdrop, 0, 0, width, height);
    for (const rival of rivals) drawCar(rival);
    drawCar(player);
  }

  function showStats() {
    const place = finished
      ? finishers.indexOf(player) + 1
      : 1 + rivals.filter((rival) => rival.position > player.position || finishers.includes(rival)).length;
    get('race-lap').textContent = `Lap ${Math.min(lapCount, Math.floor(player.position) + 1)} / ${lapCount}`;
    get('race-place').textContent = `${['1st', '2nd', '3rd', '4th', '5th'][place - 1]} / 5`;
    get('race-speed').value = speed / topSpeed;
  }

  function tick(now) {
    const delta = Math.min(now - (previousFrame ?? now), 50) / 1000;
    previousFrame = now;
    elapsed += delta;
    if (moving) {
      const crossed = [];
      for (const car of [player, ...rivals]) {
        if (finishers.includes(car)) continue;
        const pace = car === player ? speed : car.pace * rivalPaceMultiplier * (1 + .14 * Math.sin(elapsed * .75 + car.phase));
        const start = car.position;
        car.position = Math.min(lapCount, start + pace * delta);
        if (car.position === lapCount) crossed.push({ car, fraction: (lapCount - start) / pace });
      }
      crossed.sort((first, second) => first.fraction - second.fraction);
      finishers.push(...crossed.map(({ car }) => car));
      speed = Math.max(0, speed - delta * .019);
      if (finishers.includes(player)) finish();
      showStats();
    }
    draw();
    frame = finished ? undefined : requestAnimationFrame(tick);
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = undefined;
    previousFrame = undefined;
  }

  function resume() {
    if (frame === undefined && !section.hidden && !tablesPanel.open && !finished) {
      frame = requestAnimationFrame(tick);
    }
  }

  function show() {
    if (!started) reset();
    buildCircuit();
    draw();
    get(finished ? 'race-replay' : 'race-stats').focus();
    resume();
  }

  function setDigits(value = '') {
    digits = value;
    get('race-answer').textContent = value || '—';
  }

  function setControls(enabled) {
    for (const button of [...pad.children, get('race-clear')]) button.disabled = !enabled;
  }

  function nextQuestion() {
    const choices = allFacts.filter(({ a, key }) => selectedTables.has(a) && !recent.includes(key));
    question = choices.find(({ key }) => review.has(key) && review.get(key) <= correct);
    if (question) {
      review.delete(question.key);
    } else {
      question = choices.map((fact) => ({
        fact, priority: Math.min(progress[fact.key]?.independent ?? 0, 2) + Math.random() * 2,
      })).sort((first, second) => first.priority - second.priority)[0].fact;
    }
    recent = [...recent.slice(-2), question.key];
    questionTime = elapsed;
    hadMistake = false;
    get('race-question').textContent = `${question.a} × ${question.b} =`;
    setDigits();
  }

  function reset() {
    pause();
    elapsed = 0;
    speed = 0;
    boostUntil = 0;
    finishers = [];
    correct = 0;
    recent = [];
    review = new Map();
    moving = false;
    started = true;
    finished = false;
    player.position = 0;
    rivals.forEach((rival, index) => { rival.position = -.018 - index * .009; });
    get('race-result').hidden = true;
    get('race-round').textContent = `Round ${round}`;
    get('race-feedback').textContent = 'Your first correct answer starts the race.';
    setControls(true);
    nextQuestion();
    showStats();
    buildCircuit();
    draw();
    resume();
  }

  function finish() {
    finished = true;
    speed = 0;
    setControls(false);
    const place = finishers.indexOf(player) + 1;
    const ordinal = ['1st', '2nd', '3rd', '4th', '5th'][place - 1];
    get('race-summary').textContent = `${ordinal} place · ${correct} correct`;
    get('race-result').hidden = false;
    get('race-replay').focus();
  }

  function enterDigit(digit) {
    if (finished || tablesPanel.open) return;
    const goal = String(question.a * question.b);
    const value = digits + digit;
    if (value === goal) {
      const response = elapsed - questionTime;
      const bonus = Math.max(0, 1 - response / 7);
      speed = Math.min(topSpeed, Math.max(speed, .055) + .060 * bonus);
      boostUntil = elapsed + .7;
      moving = true;
      correct++;
      if (hadMistake) review.set(question.key, correct + 3);
      recordPractice(question, hadMistake);
      get('race-feedback').textContent = bonus >= .55
        ? `${question.a} × ${question.b} = ${goal}. Turbo boost!`
        : `${question.a} × ${question.b} = ${goal}. Nice boost!`;
      showStats();
      nextQuestion();
    } else if (goal.startsWith(value)) {
      setDigits(value);
    } else {
      hadMistake = true;
      setDigits();
      get('race-feedback').textContent = 'Try that fact again.';
    }
  }

  populateKeypad(pad, enterDigit);
  get('race-clear').addEventListener('click', () => setDigits());
  get('race-replay').addEventListener('click', () => {
    round++;
    // Keep later rivals within reach of the player's maximum boost.
    rivalPaceMultiplier = 1 + .75 * (1 - .84 ** (round - 1));
    reset();
    get('race-stats').focus();
  });
  document.addEventListener('keydown', (event) => {
    if (section.hidden || finished || tablesPanel.open || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      if (!event.repeat) enterDigit(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      setDigits(digits.slice(0, -1));
    }
  });
  new ResizeObserver(() => {
    if (!section.hidden) {
      buildCircuit();
      draw();
    }
  }).observe(canvas);

  return { show, pause, resume, reset };
})();

showRoute();
