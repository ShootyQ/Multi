const numberPinball = (() => {
  const section = get('pinball');
  const canvas = get('pinball-table');
  const ctx = canvas.getContext('2d');
  const prompts = get('pinball-prompts');
  const countdown = get('pinball-countdown');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const width = 360;
  const height = 560;
  const radius = 7;
  const step = 1 / 240;
  const speedLimit = 1180;
  const colors = ['#5ee7f8', '#d193ff', '#ffca70'];
  const layout = [
    [8, 442], [8, 107], [23, 63], [54, 32], [109, 13],
    [253, 13], [304, 29], [332, 52], [352, 96], [352, 548],
  ];
  const rails = layout.slice(1).map(([bx, by], index) => [...layout[index], bx, by]);
  rails.push(
    [320, 150, 320, 548], [320, 548, 352, 548],
    [8, 442, 61, 525], [61, 525, 144, 548],
    [320, 443, 278, 525], [278, 525, 216, 548],
  );
  const bumpers = [
    { x: 103, y: 181, r: 28, color: colors[0] },
    { x: 231, y: 210, r: 27, color: colors[1] },
    { x: 171, y: 294, r: 25, color: colors[2] },
  ];
  const slings = [
    { edges: [[39, 368, 95, 425], [95, 425, 50, 437], [50, 437, 39, 368]] },
    { edges: [[278, 365, 222, 424], [222, 424, 268, 437], [268, 437, 278, 365]] },
  ];
  const targets = [133, 172, 211].map(x => ({ x, y: 107, lit: false }));
  const flippers = [
    { x: 92, y: 488, home: .29, raised: -.63, button: get('pinball-left') },
    { x: 251, y: 488, home: Math.PI - .29, raised: Math.PI + .63, button: get('pinball-right') },
  ].map(flip => ({ ...flip, angle: flip.home, held: new Set() }));
  const length = 64;
  const ball = { x: 336, y: 527, vx: 0, vy: 0 };
  const touches = new Set();
  const lights = new Map();
  const trail = [];
  let frame;
  let previous;
  let accumulator = 0;
  let state = 'ready';
  let score = 0;
  let balls = 3;
  let stalled = 0;
  let clock = 0;
  let bankResetAt = 0;
  let hasLaunched = false;
  let questions = [];
  let selectedForGame;
  let previousFact;
  let digits = '';
  let saveRemaining = 0;
  let deadline;
  let savedFlipper;

  function emit(type, detail = {}) {
    section.dispatchEvent(new CustomEvent('pinball:playfield', { bubbles: true, detail: { type, ...detail } }));
  }

  function updateHud() {
    get('pinball-score').textContent = score;
    get('pinball-ball-count').textContent = balls ? `${4 - balls}/3` : '0 left';
    const math = state === 'ready' || state === 'save';
    get('pinball-math').hidden = !math;
    section.querySelector('.pinball-buttons').hidden = state !== 'live';
    prompts.hidden = !math;
    get('pinball-tables').disabled = hasLaunched && state !== 'over';
    for (const { button } of flippers) button.disabled = state !== 'live';
  }

  function press(index, source) {
    const flip = flippers[index];
    if (state !== 'live' || flip.held.has(source)) return;
    if (!flip.held.size) emit('flip', { side: index });
    flip.held.add(source);
    flip.button.setAttribute('aria-pressed', 'true');
  }

  function release(index, source) {
    const flip = flippers[index];
    flip.held.delete(source);
    flip.button.setAttribute('aria-pressed', String(flip.held.size > 0));
  }

  function releaseAll() {
    for (const flip of flippers) {
      flip.held.clear();
      flip.button.setAttribute('aria-pressed', 'false');
    }
  }

  function park() {
    Object.assign(ball, { x: 336, y: 527, vx: 0, vy: 0 });
    touches.clear();
    trail.length = 0;
    releaseAll();
  }

  function launch() {
    if (state !== 'ready' && state !== 'save') return;
    const savedBall = state === 'save';
    deadline = undefined;
    hasLaunched = true;
    park();
    state = 'live';
    ball.vy = -1040;
    stalled = 0;
    get('pinball-status').textContent = 'Flip to keep the ball in play.';
    get('pinball-stats').focus();
    updateHud();
    emit('launch', { savedBall });
  }

  function setDigits(value = '') {
    digits = value;
    get('pinball-answer').textContent = value || '—';
  }

  function factProduct(fact) {
    return String(fact.a * fact.b);
  }

  function pickFact(excluded) {
    const options = allFacts.filter(fact => {
      if (!selectedForGame.has(fact.a)) return false;
      if (!excluded) return true;
      const a = factProduct(fact);
      const b = factProduct(excluded);
      return !a.startsWith(b) && !b.startsWith(a);
    });
    const fresh = options.filter(fact => fact !== previousFact);
    const pool = fresh.length ? fresh : options;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function setQuestions(isSave) {
    const first = pickFact();
    questions = isSave ? [first, pickFact(first)] : [first];
    previousFact = first;
    const format = ({ a, b }) => `${a} × ${b} = ?`;
    get('pinball-prompt-left').textContent = format(first);
    const right = get('pinball-prompt-right');
    right.hidden = !isSave;
    if (isSave) right.textContent = format(questions[1]);
    prompts.toggleAttribute('data-pair', isSave);
    countdown.hidden = !isSave;
    setDigits();
  }

  function setOpeningQuestion(message = 'Solve the fact to launch.') {
    state = 'ready';
    setQuestions(false);
    get('pinball-status').textContent = message;
    updateHud();
  }

  function drain() {
    emit('drain');
    park();
    state = 'save';
    saveRemaining = 5000;
    deadline = performance.now() + saveRemaining;
    setQuestions(true);
    countdown.textContent = '5.0s';
    get('pinball-status').textContent = 'Ball save! Solve either fact.';
    updateHud();
    get('pinball-stats').focus();
  }

  function spendBall() {
    deadline = undefined;
    balls--;
    if (balls) {
      setOpeningQuestion('Save time ran out. Solve to launch the next ball.');
    } else {
      state = 'over';
      get('pinball-final').textContent = `Final score · ${score.toLocaleString()}`;
      get('pinball-result').hidden = false;
      get('pinball-replay').focus();
      get('pinball-status').textContent = 'Game over.';
      updateHud();
      emit('gameover', { score });
    }
  }

  function checkDeadline() {
    if (state !== 'save' || deadline === undefined) return false;
    const remaining = deadline - performance.now();
    if (remaining <= 0) {
      spendBall();
      return true;
    }
    countdown.textContent = `${(Math.ceil(remaining / 100) / 10).toFixed(1)}s`;
    return false;
  }

  function enterDigit(digit) {
    if ((state !== 'ready' && state !== 'save') || tablesPanel.open || document.hidden || checkDeadline()) return;
    const answer = digits + digit;
    const matched = questions.findIndex(fact => factProduct(fact) === answer);
    if (matched >= 0) {
      if (state === 'save') savedFlipper = { index: matched, end: clock + .55 };
      launch();
    } else if (questions.some(fact => factProduct(fact).startsWith(answer))) {
      setDigits(answer);
    } else {
      setDigits();
      get('pinball-status').textContent = state === 'save' ? 'Try either fact before time runs out.' : 'Try that fact again.';
    }
  }

  function reset() {
    score = 0;
    balls = 3;
    hasLaunched = false;
    deadline = savedFlipper = previousFact = undefined;
    selectedForGame = new Set(selectedTables);
    bankResetAt = 0;
    for (const target of targets) target.lit = false;
    lights.clear();
    park();
    get('pinball-result').hidden = true;
    setOpeningQuestion();
    get('pinball-stats').focus();
  }

  function hit(type, id, points) {
    if (touches.has(id)) return;
    lights.set(id, clock + .35);
    score += points;
    updateHud();
    emit(type, { id, points, score });
  }

  // Capsules cover both the faces and the rounded ends of rails and flippers.
  function contact(ax, ay, bx, by, thickness, restitution, kick = 0, surfaceVelocity) {
    const dx = bx - ax;
    const dy = by - ay;
    const position = Math.max(0, Math.min(1, ((ball.x - ax) * dx + (ball.y - ay) * dy) / (dx * dx + dy * dy)));
    const x = ax + position * dx;
    const y = ay + position * dy;
    const distance = Math.hypot(ball.x - x, ball.y - y);
    if (distance >= radius + thickness) return false;
    const normal = distance > .0001 ? [(ball.x - x) / distance, (ball.y - y) / distance]
      : dy ? [Math.sign(dy), 0] : [0, -1];
    rebound(normal[0], normal[1], radius + thickness - distance, restitution, kick, surfaceVelocity?.(x, y));
    return true;
  }

  function rebound(nx, ny, overlap, restitution, kick, surface = [0, 0]) {
    ball.x += nx * (overlap + .02);
    ball.y += ny * (overlap + .02);
    const incoming = (ball.vx - surface[0]) * nx + (ball.vy - surface[1]) * ny;
    if (incoming < 0) {
      const impulse = Math.max(kick, -(1 + restitution) * incoming);
      ball.vx += impulse * nx;
      ball.vy += impulse * ny;
    }
  }

  function circle(bumper) {
    const dx = ball.x - bumper.x;
    const dy = ball.y - bumper.y;
    const distance = Math.hypot(dx, dy);
    if (distance >= radius + bumper.r) return false;
    rebound(distance ? dx / distance : 0, distance ? dy / distance : -1, radius + bumper.r - distance, .86, 360);
    return true;
  }

  function simulate() {
    clock += step;
    if (bankResetAt && clock >= bankResetAt) {
      for (const target of targets) target.lit = false;
      bankResetAt = 0;
    }
    const movement = flippers.map(flip => {
      const goal = flip.held.size ? flip.raised : flip.home;
      const change = Math.sign(goal - flip.angle) * Math.min(Math.abs(goal - flip.angle), step * 22);
      flip.angle += change;
      return change / step;
    });
    if (state !== 'live') return;
    ball.vy += 735 * step;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > speedLimit) {
      ball.vx *= speedLimit / speed;
      ball.vy *= speedLimit / speed;
    }
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;

    for (const rail of rails) contact(...rail, 3, .82);
    const touching = new Set();
    bumpers.forEach((bumper, index) => {
      if (!circle(bumper)) return;
      const id = `bumper-${index}`;
      touching.add(id);
      hit('bumper', id, 100);
    });
    slings.forEach(({ edges }, index) => {
      const contacts = edges.map(edge => contact(...edge, 4, .9, 285));
      if (!contacts.some(Boolean)) return;
      const id = `slingshot-${index}`;
      touching.add(id);
      hit('slingshot', id, 50);
    });
    targets.forEach((target, index) => {
      if (!contact(target.x - 11, target.y, target.x + 11, target.y, 4, .85)) return;
      const id = `target-${index}`;
      touching.add(id);
      if (target.lit || touches.has(id)) return;
      target.lit = true;
      hit('target', id, 250);
      if (targets.every(item => item.lit)) bankResetAt = clock + .45;
    });
    for (const [index, flip] of flippers.entries()) {
      const angular = movement[index];
      contact(flip.x, flip.y, flip.x + Math.cos(flip.angle) * length, flip.y + Math.sin(flip.angle) * length,
        7, .74, 0, (x, y) => [-angular * (y - flip.y), angular * (x - flip.x)]);
    }
    touches.clear();
    for (const id of touching) touches.add(id);

    if (ball.y > height + radius || ball.x < -radius || ball.x > width + radius) {
      drain();
      return;
    }
    stalled = Math.hypot(ball.vx, ball.vy) < 42 ? stalled + step : 0;
    if (stalled > .8) {
      // A plunger return or a resting ball must keep moving toward play/the drain.
      if (ball.x > 320) ball.vy = -1020;
      else {
        ball.vx = (ball.x < 180 ? 1 : -1) * 155;
        ball.vy = ball.y < 460 ? -135 : -105;
      }
      stalled = 0;
    }
  }

  function line(points, stroke, thickness) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }

  function disk(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function text(value, x, y, font, color) {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function lit(id) {
    return clock < (lights.get(id) ?? 0);
  }

  function draw() {
    if (!canvas.width || !canvas.height) return;
    const scale = Math.min(canvas.width / (width + 12), canvas.height / (height + 12));
    if (!scale) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, (canvas.width - width * scale) / 2, (canvas.height - height * scale) / 2);
    const background = ctx.createLinearGradient(0, 0, 360, 560);
    background.addColorStop(0, '#10234e');
    background.addColorStop(.58, '#171c46');
    background.addColorStop(1, '#0a142d');
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(4, 8, 352, 546, 23);
    ctx.fill();
    for (let index = 0; index < 43; index++) {
      disk(19 + (index * 71 % 306), 29 + (index * 97 % 457), index % 7 ? .9 : 1.5, '#c5ddff70');
    }
    for (const [x, y, r] of [[172, 210, 132], [172, 210, 146], [172, 370, 53]]) {
      ctx.strokeStyle = '#759bca2d';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.stroke();
    }
    for (const [ax, ay, bx, by] of rails) {
      line([[ax, ay], [bx, by]], '#253862', 11);
      line([[ax, ay], [bx, by]], '#5bc9e7', 3);
    }
    text('SPACE STATION', 172, 62, '800 23px system-ui', '#eff8ff');
    text('PINBALL', 172, 83, '750 11px system-ui', '#6de3ff');
    text('▼', 180, 547, 'bold 19px system-ui', '#f69cb3');
    for (let y = 172; y < 500; y += 26) line([[330, y], [336, y - 5], [342, y]], '#6c93cb70', 2);

    targets.forEach(({ x, y, lit: enabled }, index) => {
      const on = lit(`target-${index}`);
      line([[x - 11, y], [x + 11, y]], '#020a1c', 12);
      line([[x - 11, y], [x + 11, y]], on || enabled ? colors[2] : '#7a596e', 7);
      disk(x, y + 17, 2.5, enabled ? '#fff2ab' : '#526181');
    });
    bumpers.forEach(({ x, y, r, color }, index) => {
      const on = lit(`bumper-${index}`);
      ctx.shadowColor = color;
      ctx.shadowBlur = on && !motion.matches ? 16 : 0;
      disk(x, y, r + 5, on ? '#e5f7ff' : '#263455');
      disk(x, y, r, color);
      disk(x + 3, y + 3, r - 5, on ? '#f2f6ff' : '#6179a496');
      disk(x - 9, y - 10, r / 3, '#f6f4ff85');
      ctx.shadowBlur = 0;
      text('100', x, y + 5, '800 12px system-ui', '#101a34');
    });
    slings.forEach(({ edges }, index) => {
      const polygon = edges.map(([x, y]) => [x, y]);
      line([...polygon, polygon[0]], lit(`slingshot-${index}`) ? '#fff4cc' : '#ba78ed', 7);
    });
    for (const [index, flip] of flippers.entries()) {
      const tip = [flip.x + Math.cos(flip.angle) * length, flip.y + Math.sin(flip.angle) * length];
      line([[flip.x, flip.y], tip], '#23335d', 21);
      const saveLight = savedFlipper?.index === index && clock < savedFlipper.end;
      line([[flip.x, flip.y], tip], saveLight ? '#ffdd82' : flip.held.size ? '#b4f7ff' : '#5ecde4', 13);
      disk(flip.x, flip.y, 4, '#effcff');
    }
    if (state === 'live' || state === 'ready') {
      if (state === 'live' && !motion.matches) {
        trail.forEach(({ x, y }, index) => disk(x, y, (index + 2) * .8, `rgba(152,217,255,${(index + 1) * .04})`));
      }
      const chrome = ctx.createRadialGradient(ball.x - 2, ball.y - 3, 0, ball.x, ball.y, radius);
      chrome.addColorStop(0, '#fff');
      chrome.addColorStop(.45, '#d9edff');
      chrome.addColorStop(1, '#52739f');
      disk(ball.x, ball.y, radius, chrome);
    }
  }

  function tick(now) {
    accumulator += Math.min(.06, (now - (previous ?? now)) / 1000);
    previous = now;
    while (accumulator >= step) {
      simulate();
      accumulator -= step;
    }
    if (state === 'live' && !motion.matches) {
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 5) trail.shift();
    }
    checkDeadline();
    draw();
    frame = requestAnimationFrame(tick);
  }

  function pause() {
    if (state === 'save' && deadline !== undefined) {
      saveRemaining = Math.max(0, deadline - performance.now());
      deadline = undefined;
    }
    cancelAnimationFrame(frame);
    frame = previous = undefined;
    accumulator = 0;
    releaseAll();
  }

  function resume() {
    if (frame !== undefined || section.hidden || document.hidden || tablesPanel.open) return;
    if (state === 'save') deadline = performance.now() + saveRemaining;
    frame = requestAnimationFrame(tick);
  }

  function show() {
    const tablesChanged = selectedForGame && (
      selectedTables.size !== selectedForGame.size || [...selectedTables].some(table => !selectedForGame.has(table))
    );
    if (!selectedForGame || (!hasLaunched && tablesChanged)) reset();
    updateHud();
    draw();
    get(state === 'over' ? 'pinball-replay' : 'pinball-stats').focus();
    resume();
  }

  flippers.forEach(({ button }, index) => {
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      press(index, event.pointerId);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(name, event => release(index, event.pointerId));
    }
    button.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      press(index, 'button-key');
    });
    button.addEventListener('keyup', event => {
      if (event.key === 'Enter' || event.key === ' ') release(index, 'button-key');
    });
  });
  document.addEventListener('keydown', event => {
    if (section.hidden || tablesPanel.open || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if ((state === 'ready' || state === 'save') && /^[0-9]$/.test(event.key)) {
      event.preventDefault();
      if (!event.repeat) enterDigit(event.key);
    } else if ((state === 'ready' || state === 'save') && event.key === 'Backspace') {
      event.preventDefault();
      setDigits(digits.slice(0, -1));
    } else if (state === 'live' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      press(event.key === 'ArrowLeft' ? 0 : 1, 'arrow');

    }
  });
  document.addEventListener('keyup', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') release(event.key === 'ArrowLeft' ? 0 : 1, 'arrow');
  });
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
  window.addEventListener('blur', releaseAll);
  populateKeypad(get('pinball-keypad'), enterDigit);
  get('pinball-clear').addEventListener('click', () => setDigits());
  get('pinball-replay').addEventListener('click', reset);
  new ResizeObserver(([{ contentRect }]) => {
    const density = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(contentRect.width * density);
    canvas.height = Math.round(contentRect.height * density);
    const scale = Math.min(contentRect.width / (width + 12), contentRect.height / (height + 12));
    const offsetX = (contentRect.width - width * scale) / 2;
    const offsetY = (contentRect.height - height * scale) / 2;
    prompts.style.setProperty('--pinball-prompt-top', `${offsetY + 454 * scale}px`);
    const middle = contentRect.width / 2;
    prompts.style.setProperty('--pinball-prompt-left', `${Math.min(offsetX + 86 * scale, middle - 58)}px`);
    prompts.style.setProperty('--pinball-prompt-right', `${Math.max(offsetX + 258 * scale, middle + 58)}px`);
    draw();
  }).observe(canvas);

  return { show, pause, resume, reset };
})();
