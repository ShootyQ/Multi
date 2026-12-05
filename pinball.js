const numberPinball = (() => {
  const section = get('pinball');
  const canvas = get('pinball-table');
  const ctx = canvas.getContext('2d');
  const prompts = get('pinball-prompts');
  const countdown = get('pinball-countdown');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const width = 440;
  const height = 560;
  const radius = 6.4;
  const step = 1 / 240;
  const speedLimit = 1180;
  const slingshotKick = 314;
  const launcher = { left: width - 40, right: width - 8, gateY: 150, exitY: 112 };
  const launchX = (launcher.left + launcher.right) / 2;
  const drainX = 204;
  const drainY = 544;
  const launchProfiles = [
    { speed: 906, left: 205 },
    { speed: 1012, left: 395 },
    { speed: 1095, left: 307 },
    { speed: 956, left: 490 },
    { speed: 1130, left: 345 },
  ];
  const colors = ['#5ee7f8', '#ed82fa', '#ffca70'];
  const scriptUrl = document.currentScript.src;
  const revision = scriptUrl.match(/pinball-([a-f0-9]{40})\.js$/)?.[1];
  const art = Object.fromEntries(['playfield', 'star-blue', 'star-pink', 'sling-blue', 'sling-pink', 'sling-flash-blue', 'sling-flash-pink', 'flipper', 'ball', 'orbit', 'portal-blue', 'portal-pink', 'satellite'].map(name => {
    const asset = new Image();
    const url = new URL(`pinball-art/${name}.webp`, scriptUrl);
    if (revision) url.searchParams.set('v', revision);
    asset.src = url.href;
    return [name, asset];
  }));
  const layout = [
    [8, 442], [8, 107], [27, 62], [67, 31], [128, 13],
    [312, 13], [371, 29], [409, 53], [launcher.right, 96], [launcher.right, 548],
  ];
  const rails = layout.slice(1).map(([bx, by], index) => [...layout[index], bx, by]);
  rails.push(
    [launcher.left, launcher.gateY, launcher.left, 548], [launcher.left, 548, launcher.right, 548],
    [8, 442, 65, 521], [65, 521, drainX - 34, 548],
    [launcher.left, 443, 347, 521], [347, 521, drainX + 34, 548],
    // Short inlane guides leave a gap beside each flipper while turning side shots inward.
    [14, 450, 99, 475], [395, 450, 309, 475],
  );
  const bumpers = [
    { x: 108, y: 183, r: 23, color: colors[0] },
    { x: 304, y: 216, r: 22, color: colors[1] },
    { x: 204, y: 297, r: 21, color: colors[2] },
  ];
  const singularity = { x: 218, y: 155 };
  const portals = [
    { x: 57, y: 93, sprite: 'portal-blue', color: '#67eeff', dx: 1, dy: .38 },
    { x: 344, y: 324, sprite: 'portal-pink', color: '#f89fff', dx: -.9, dy: -.46 },
  ];
  const satellite = { x: 96, y: 313 };
  const rocketConstellation = [
    [204, 225], [177, 265], [177, 325], [148, 365], [186, 355],
    [204, 390], [222, 355], [257, 365], [231, 325], [231, 265],
  ];
  const slings = [
    { edges: [[54, 385, 101, 427], [101, 427, 63, 440], [63, 440, 54, 385]], tone: 'blue', color: '#78eaff' },
    { edges: [[354, 383, 307, 427], [307, 427, 345, 440], [345, 440, 354, 383]], tone: 'pink', color: '#fdb1ff' },
  ];
  const targets = [166, 204, 242].map(x => ({ x, y: 107, lit: false }));
  const targetHalfLength = 9;
  const flippers = [
    { x: 123, y: 489, home: .29, raised: -.63, button: get('pinball-left') },
    { x: 285, y: 489, home: Math.PI - .29, raised: Math.PI + .63, button: get('pinball-right') },
  ].map(flip => ({ ...flip, angle: flip.home, held: new Set() }));
  const length = 60;
  const ball = { x: launchX, y: 527, vx: 0, vy: 0 };
  const touches = new Set();
  const lights = new Map();
  const trail = [];
  const sparks = [];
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
  let gateOpenUntil = 0;
  let nextLaunch = Math.floor(Math.random() * launchProfiles.length);
  let launchGuide;
  let orbitReadyAt = 0;
  let portalsReadyAt = 0;
  let constellation = 0;
  let constellationEnds = 0;
  let spinAngle = 0;
  let spinSpeed = 0;
  let satelliteReadyAt = 0;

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
    Object.assign(ball, { x: launchX, y: 527, vx: 0, vy: 0 });
    launchGuide = undefined;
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
    launchGuide = launchProfiles[nextLaunch];
    nextLaunch = (nextLaunch + 1) % launchProfiles.length;
    ball.vy = -launchGuide.speed;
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
    gateOpenUntil = orbitReadyAt = portalsReadyAt = constellationEnds = satelliteReadyAt = 0;
    constellation = spinAngle = spinSpeed = 0;
    sparks.length = 0;
    park();
    get('pinball-result').hidden = true;
    setOpeningQuestion();
    get('pinball-stats').focus();
  }

  function award(type, id, points) {
    score += points;
    updateHud();
    emit(type, { id, points, score });
  }

  function sparkle(point, color) {
    if (!motion.matches) sparks.push({ x: point.x, y: point.y, color, start: clock });
  }

  function lightConstellation(index) {
    if (clock < constellationEnds) return;
    constellation |= 1 << index;
    if (constellation !== 7) return;
    constellationEnds = clock + 2;
    award('constellation', 'star-map', 500);
    bumpers.forEach((point, starIndex) => sparkle(point, colors[starIndex]));
    get('pinball-status').textContent = 'Constellation complete! +500';
  }

  function hit(type, id, points) {
    if (touches.has(id)) return;
    lights.set(id, clock + .35);
    const index = Number(id.split('-').at(-1));
    const point = type === 'bumper' ? bumpers[index] : type === 'target' ? targets[index] : ball;
    sparkle(point, type === 'bumper' ? colors[index] : type === 'slingshot' ? slings[index].color : colors[2]);
    award(type, id, points);
    if (type === 'bumper') lightConstellation(index);
  }

  function pullTowardBlackHole() {
    if (clock < orbitReadyAt) return;
    const dx = ball.x - singularity.x;
    const dy = ball.y - singularity.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 74) return;
    const nx = distance ? dx / distance : 1;
    const ny = distance ? dy / distance : 0;
    if (distance > 34) {
      const pull = (1 - distance / 74) * 1120 * step;
      ball.vx -= nx * pull;
      ball.vy -= ny * pull;
      return;
    }
    const tangent = Math.sign(ball.vy * nx - ball.vx * ny) || 1;
    ball.vx = nx * 245 - ny * tangent * 445 + ball.vx * .22;
    ball.vy = ny * 245 + nx * tangent * 445 + ball.vy * .22;
    orbitReadyAt = clock + 1.3;
    lights.set('orbit', clock + .7);
    sparkle(singularity, '#ffcb79');
    award('slingshot', 'black-hole', 175);
    get('pinball-status').textContent = 'Black-hole slingshot! +175';
  }

  function crossWormhole() {
    if (clock < portalsReadyAt) return;
    const entry = portals.findIndex(({ x, y }) => Math.hypot(ball.x - x, ball.y - y) <= 12);
    if (entry < 0) return;
    const source = portals[entry];
    const exit = portals[1 - entry];
    const speed = Math.max(435, Math.min(800, Math.hypot(ball.vx, ball.vy)));
    Object.assign(ball, { x: exit.x + exit.dx * 24, y: exit.y + exit.dy * 24, vx: exit.dx * speed, vy: exit.dy * speed });
    trail.length = 0;
    portalsReadyAt = clock + 1.05;
    lights.set('wormholes', clock + .5);
    sparkle(source, source.color);
    sparkle(exit, exit.color);
    award('wormhole', `portal-${entry}`, 200);
    get('pinball-status').textContent = 'Wormhole jump! +200';
  }

  function updateSpinner() {
    if (state !== 'live' || !spinSpeed) return;
    const before = Math.floor(spinAngle / (2 * Math.PI));
    spinAngle += spinSpeed * step;
    spinSpeed = Math.max(0, spinSpeed - 13 * step);
    if (Math.floor(spinAngle / (2 * Math.PI)) > before) {
      lights.set('satellite', clock + .24);
      award('spinner', 'satellite', 25);
    }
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

  function guardLaunchLane(previousY) {
    if (ball.x < launcher.left || ball.x > launcher.right) return;
    const crossing = launcher.gateY - radius - 2;
    if (ball.vy < 0 && previousY >= crossing && ball.y <= crossing) {
      gateOpenUntil = clock + .14;
    } else if (ball.vy > 0 && previousY <= launcher.gateY && ball.y >= crossing) {
      // Deflect a returning ball up and left, toward the open playfield.
      ball.y = crossing - .02;
      ball.vy = -Math.max(145, ball.vy * .65);
      ball.vx = -Math.max(225, Math.abs(ball.vx));
      gateOpenUntil = 0;
      lights.set('launch-gate', clock + .25);
    }
  }

  function simulate() {
    clock += step;
    if (constellationEnds && clock >= constellationEnds) {
      constellationEnds = 0;
      constellation = 0;
    }
    updateSpinner();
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
    pullTowardBlackHole();
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > speedLimit) {
      ball.vx *= speedLimit / speed;
      ball.vy *= speedLimit / speed;
    }
    const previousY = ball.y;
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;
    guardLaunchLane(previousY);
    if (launchGuide && ball.vy < 0 && previousY >= launcher.exitY && ball.y <= launcher.exitY) {
      // Model the angled exit ramp without making the ball hit the same rail shot every time.
      ball.vx = -launchGuide.left;
      launchGuide = undefined;
    }

    for (const rail of rails) contact(...rail, 3, .82);
    crossWormhole();
    const touching = new Set();
    const { x: satelliteX, y: satelliteY } = satellite;
    if (contact(satelliteX - 17, satelliteY, satelliteX + 17, satelliteY, 3, .75, 170)
      && clock >= satelliteReadyAt) {
      spinSpeed = Math.min(36, spinSpeed + 24);
      satelliteReadyAt = clock + .22;
      sparkle(satellite, '#91e7ff');
      emit('spinnerhit', { id: 'satellite' });
      get('pinball-status').textContent = 'Satellite spinning · +25 per turn';
    }
    bumpers.forEach((bumper, index) => {
      if (!circle(bumper)) return;
      const id = `bumper-${index}`;
      touching.add(id);
      hit('bumper', id, 100);
    });
    slings.forEach(({ edges }, index) => {
      const contacts = edges.map(edge => contact(...edge, 4, .9, slingshotKick));
      if (!contacts.some(Boolean)) return;
      const id = `slingshot-${index}`;
      touching.add(id);
      hit('slingshot', id, 50);
    });
    targets.forEach((target, index) => {
      if (!contact(target.x - targetHalfLength, target.y, target.x + targetHalfLength, target.y, 4, .85)) return;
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
      if (ball.x > launcher.left) ball.vy = -1020;
      else {
        ball.vx = (ball.x < drainX ? 1 : -1) * 155;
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

  function sprite(name, x, y, w, h) {
    const asset = art[name];
    if (!asset.complete || !asset.naturalWidth) return false;
    ctx.drawImage(asset, x, y, w, h);
    return true;
  }

  function halo(x, y, rx, ry, angle, color, weight) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI);
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
  }

  function star(x, y, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let index = 0; index < 10; index++) {
      const angle = index * Math.PI / 5 - Math.PI / 2;
      const distance = size * (index % 2 ? .44 : 1);
      ctx.lineTo(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawBackdrop() {
    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, '#10234e');
    background.addColorStop(.58, '#171132');
    background.addColorStop(1, '#081429');
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(0, 4, width, height - 5, 25);
    ctx.fill();
    ctx.save();
    ctx.clip();
    sprite('playfield', 0, 0, width, height);
    const edge = ctx.createLinearGradient(0, 0, 0, height);
    edge.addColorStop(0, '#050a20da');
    edge.addColorStop(.15, '#040a1907');
    edge.addColorStop(.7, '#040a1910');
    edge.addColorStop(1, '#030919aa');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, width, height);
    for (let index = 0; index < 32; index++) {
      const pulse = motion.matches ? .3 : .23 + .22 * Math.sin(clock * (1 + (index % 3) * .4) + index * 5);
      const x = 21 + index * 73 % (width - 66);
      const y = 23 + index * 97 % 496;
      disk(x, y, index % 6 ? .8 : 1.6, `rgba(195,235,255,${pulse})`);
    }
    if (!motion.matches) {
      for (let index = 0; index < 15; index++) {
        const angle = clock * .9 + index * 2.39;
        const radius = 71 + (index % 4) * 7;
        const horizontal = Math.cos(angle) * radius;
        const vertical = Math.sin(angle) * radius * .31;
        const x = singularity.x + horizontal * .93 + vertical * .36;
        const y = singularity.y - horizontal * .36 + vertical * .93;
        disk(x, y, 1.4 + index % 3 * .35, index % 4 ? '#ffcf8055' : '#fff3c6aa');
      }
    }
    drawOrbit();
    ctx.restore();

    // The chrome and light strips use the same paths as the physical rails.
    for (const [ax, ay, bx, by] of rails) {
      const path = [[ax, ay], [bx, by]];
      line(path, '#071022', 12);
      line(path, '#3f587f', 8);
      line(path, '#71bdd9', 4);
      line(path, '#a8f5f9', 1.4);
    }
    const open = clock < gateOpenUntil;
    const gate = [[launcher.right, launcher.gateY], open ? [launcher.right - 8, launcher.gateY - 27]
      : [launcher.left + 1, launcher.gateY]];
    line(gate, '#10152e', 7);
    line(gate, lit('launch-gate') ? '#fff6be' : '#ffc968', 3);
    disk(launcher.right - 1, launcher.gateY, 3.4, '#fff0b6');

    const title = ctx.createLinearGradient(0, 38, 0, 74);
    title.addColorStop(0, '#fff4c0');
    title.addColorStop(.52, '#ffcf76');
    title.addColorStop(1, '#e68944');
    text('BLACK HOLE', drainX, 61, '900 26px system-ui', title);
    text('P I N B A L L', drainX, 79, '800 10px system-ui', '#98edff');
    disk(drainX, drainY, 16, '#030612');
    halo(drainX, drainY, 18, 14, 0, '#854122', 5);
    halo(drainX, drainY, 18, 14, 0, '#ffc267', 1.5);
    for (let y = 170; y < 500; y += 29) {
      const energy = !motion.matches && state === 'live' && (Math.floor(clock * 14 - y / 29) % 5 + 5) % 5 === 0;
      line([[launchX - 6, y], [launchX, y - 6], [launchX + 6, y]], energy ? '#ffc66c' : '#5fa6cf83', 2.3);
    }
  }

  function drawOrbit() {
    const on = lit('orbit');
    const { x, y } = singularity;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(motion.matches ? 0 : Math.sin(clock * 1.3) * .045);
    ctx.globalAlpha = on ? .95 : .47;
    if (!sprite('orbit', -92, -48, 184, 96)) {
      halo(0, 0, 80, 23, -.32, '#ffaf68', on ? 4 : 2);
    }
    ctx.restore();
    if (on) halo(x, y, 66, 30, -.33, '#ffe2a780', 2);
  }

  function drawFeatures() {
    const livePortals = lit('wormholes');
    for (const [index, portal] of portals.entries()) {
      const { x, y, color } = portal;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(motion.matches ? 0 : clock * (index ? -.8 : .8));
      if (!sprite(portal.sprite, -19, -19, 38, 38)) {
        disk(0, 0, 17, '#10132b');
        halo(0, 0, 16, 16, 0, color, 4);
        star(0, 0, 9, color);
      }
      ctx.restore();
      if (livePortals) halo(x, y, 21, 21, 0, color, 2.5);
    }

    const { x, y } = satellite;
    const spinning = lit('satellite');
    disk(x, y, 10, '#0b1530');
    halo(x, y, 9, 9, 0, spinning ? '#fff4a8' : '#63bfc9', 2);
    ctx.save();
    ctx.translate(x, y);
    if (!motion.matches) ctx.scale(1, Math.max(.23, Math.abs(Math.cos(spinAngle))));
    if (!sprite('satellite', -20, -8, 40, 16)) {
      line([[-19, 0], [19, 0]], '#66bfff', 8);
      disk(0, 0, 5, '#ffc16e');
    }
    ctx.restore();
    if (spinning) star(x + 18, y - 14, 4, '#fff7a3');

    if (!constellation) return;
    if (clock < constellationEnds) {
      ctx.save();
      ctx.globalAlpha = motion.matches ? .88 : Math.min(1, (constellationEnds - clock) * 1.7);
      const outline = [...rocketConstellation, rocketConstellation[0]];
      line(outline, '#d68c5088', 6);
      line(outline, '#ffefa7', 1.65);
      for (const [x, y] of rocketConstellation) star(x, y, 4.2, '#fff2ac');
      ctx.restore();
    }
    for (let index = 0; index < bumpers.length; index++) {
      const next = (index + 1) % bumpers.length;
      if (!(constellation & (1 << index))) continue;
      const from = bumpers[index];
      const to = bumpers[next];
      star(from.x, from.y - from.r - 9, 5, '#ffeda3');
      if (constellation & (1 << next)) {
        const path = [[from.x, from.y], [to.x, to.y]];
        line(path, clock < constellationEnds ? '#ffe49caa' : '#9deaff77', 4);
        line(path, '#fff7cb', 1.2);
      }
    }
  }

  function fitTriangleArt(name, source, destination) {
    const [[u, v], [u1, v1], [u2, v2]] = source;
    const [[x, y], [x1, y1], [x2, y2]] = destination;
    const determinant = (u1 - u) * (v2 - v) - (u2 - u) * (v1 - v);
    const a = ((x1 - x) * (v2 - v) - (x2 - x) * (v1 - v)) / determinant;
    const b = ((y1 - y) * (v2 - v) - (y2 - y) * (v1 - v)) / determinant;
    const c = ((x2 - x) * (u1 - u) - (x1 - x) * (u2 - u)) / determinant;
    const d = ((y2 - y) * (u1 - u) - (y1 - y) * (u2 - u)) / determinant;
    ctx.save();
    ctx.transform(a, b, c, d, x - a * u - c * v, y - b * u - d * v);
    const drawn = sprite(name, 0, 0, 1, 1);
    ctx.restore();
    return drawn;
  }

  function drawSlingshot({ edges, tone, color }, index) {
    const vertices = edges.map(([x, y]) => [x, y]);
    const polygon = [...vertices, vertices[0]];
    const now = Math.max(0, (lights.get(`slingshot-${index}`) ?? 0) - clock);
    const source = [[.09, .085], [.89, .91], [.24, .91]];
    line(polygon, '#0b1330', 12);
    if (!fitTriangleArt(`sling-${tone}`, source, vertices)) {
      line(polygon, '#645298', 8);
      line(polygon, color, 3);
      for (const [x, y] of vertices) disk(x, y, 3.1, '#ffd88d');
    }
    if (!now) return;
    line(polygon, '#fff5d1', 1.7);
    if (motion.matches) return;
    const [[ax, ay], [bx, by]] = vertices;
    const length = Math.hypot(bx - ax, by - ay);
    const progress = 1 - now / .35;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(Math.atan2(by - ay, bx - ax));
    ctx.globalAlpha = now / .35;
    sprite(`sling-flash-${tone}`, -7 - progress * 7, -7 - progress * 6,
      length + 14 + progress * 14, 14 + progress * 12);
    ctx.restore();
  }

  function drawHardware() {
    targets.forEach(({ x, y, lit: enabled }, index) => {
      const on = lit(`target-${index}`);
      const path = [[x - targetHalfLength, y], [x + targetHalfLength, y]];
      line(path, '#091122', 15);
      line(path, '#80664a', 11);
      line(path, on || enabled ? '#ffdc85' : '#329bc8', 8);
      line(path, on ? '#fff9d8' : '#9defff', 2.5);
      disk(x, y + 14, 2.3, enabled ? '#fff2ab' : '#526181');
    });
    bumpers.forEach(({ x, y, r, color }, index) => {
      const on = lit(`bumper-${index}`);
      disk(x, y + 3, r + 4, '#03091dbb');
      if (on) {
        ctx.shadowColor = color;
        ctx.shadowBlur = motion.matches ? 0 : 12;
        disk(x, y, r + 5, color);
        ctx.shadowBlur = 0;
      }
      if (!sprite(index === 1 ? 'star-pink' : 'star-blue', x - r, y - r, r * 2, r * 2)) {
        disk(x, y, r, '#24385b');
        halo(x, y, r - 3, r - 3, 0, color, 3);
        star(x, y, r * .78, '#ffd477');
      }
      if (on) halo(x, y, r + 1, r + 1, 0, '#fff1b4', 2);
    });
    slings.forEach(drawSlingshot);
    for (const [index, flip] of flippers.entries()) {
      const tip = [flip.x + Math.cos(flip.angle) * length, flip.y + Math.sin(flip.angle) * length];
      const path = [[flip.x, flip.y], tip];
      const saveLight = savedFlipper?.index === index && clock < savedFlipper.end;
      line(path, '#090e22', 18);
      if (saveLight || flip.held.size) line(path, saveLight ? '#ffce79' : '#95ffff', 17);
      ctx.save();
      ctx.translate(flip.x, flip.y);
      ctx.rotate(flip.angle);
      if (index === 1) ctx.scale(1, -1);
      const flipperVisible = sprite('flipper', -14, -9, length + 20, 20);
      ctx.restore();
      if (!flipperVisible) {
        line(path, '#567799', 14);
        line(path, '#b7e6f4', 9);
        disk(flip.x, flip.y, 4, '#effcff');
      }
    }
  }

  function drawSparks() {
    while (sparks.length && clock - sparks[0].start > .38) sparks.shift();
    if (motion.matches) return;
    for (const { x, y, color, start } of sparks) {
      const progress = (clock - start) / .38;
      ctx.globalAlpha = (1 - progress) * .9;
      halo(x, y, 21 + progress * 24, 21 + progress * 24, 0, color, 1.5);
      for (let index = 0; index < 7; index++) {
        const angle = index * 2 * Math.PI / 7 + start;
        const distance = 19 + progress * 41;
        star(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, 4 * (1 - progress), color);
      }
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!canvas.width || !canvas.height) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    drawBackdrop();
    drawFeatures();
    drawHardware();
    drawSparks();
    if (state !== 'live' && state !== 'ready') return;
    if (state === 'live' && !motion.matches && trail.length > 1) {
      ctx.save();
      trail.forEach((point, index) => {
        const next = trail[index + 1] ?? ball;
        ctx.globalAlpha = (index + 1) / (trail.length + 2);
        line([[point.x, point.y], [next.x, next.y]], '#529dff', 2 + index * .65);
      });
      ctx.restore();
    }
    const glow = ctx.createRadialGradient(ball.x, ball.y, radius, ball.x, ball.y, radius + 10);
    glow.addColorStop(0, '#40eaffbb');
    glow.addColorStop(1, '#40eaff00');
    disk(ball.x, ball.y, radius + 10, glow);
    disk(ball.x, ball.y, radius + 1.6, '#062942');
    if (!sprite('ball', ball.x - radius, ball.y - radius, radius * 2, radius * 2)) {
      disk(ball.x, ball.y, radius, '#7deeff');
    }
    disk(ball.x, ball.y, radius - .8, '#31e7ff74');
    halo(ball.x, ball.y, radius - .2, radius - .2, 0, '#b9ffff', 1.9);
    disk(ball.x - 1.9, ball.y - 2.5, 2.2, '#f3ffff');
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
    prompts.style.setProperty('--pinball-prompt-top', `${(flippers[0].y - 35) / height * 100}%`);
    prompts.style.setProperty('--pinball-prompt-left', `${flippers[0].x / width * 100}%`);
    prompts.style.setProperty('--pinball-prompt-right', `${flippers[1].x / width * 100}%`);
    draw();
  }).observe(canvas);

  return { show, pause, resume, reset };
})();
