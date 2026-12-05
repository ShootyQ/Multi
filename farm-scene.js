const farmScene = (() => {
  const canvas = get('farm-scene');
  const context = canvas.getContext('2d');
  const areaSelect = get('farm-area');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const species = [
    { name: 'chicken', colors: ['#fff2d0', '#df9e54', '#b65d3d', '#918aaf', '#554759', '#eab28e'] },
    { name: 'sheep', colors: ['#f8ebd2', '#d3c3ad', '#a4a0ae', '#e2b49f', '#85738a', '#f7d47f'] },
    { name: 'cow', colors: ['#fff1da', '#d99157', '#c4a47c', '#756069', '#ddbdac', '#a86a4f'] },
    { name: 'pig', colors: ['#f7a7aa', '#ffd1b8', '#d993ab', '#b98cae', '#df8c76', '#a87391'] },
  ];
  const penCapacity = 6;
  const pens = [{ x: 1, y: 1 }, { x: 7, y: 1 }, { x: 1, y: 7 }, { x: 7, y: 7 }];
  const pasture = { x: 1, y: 1, size: 10 };
  let herd;
  let raidPen;
  let area = 0;
  let width = 0;
  let height = 0;
  let frame;
  let running = false;
  let transfers = [];
  let selected;
  let hitRegions = [];
  let onSelect;
  let questionTop;
  let decorations = [];
  let celebration;
  const wolfDuration = 1600;
  const track = new Map();

  function speciesName(id) {
    return species[id % species.length].name;
  }

  function project(x, y, z = 0) {
    return [(x - y) * 20, (x + y) * 10 - z];
  }

  function polygon(points, color) {
    context.fillStyle = color;
    context.beginPath();
    points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.closePath();
    context.fill();
  }

  function ellipse(x, y, rx, ry, color) {
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
  }

  function tile(x, y, w, h, color, z = 0) {
    polygon([project(x, y, z), project(x + w, y, z), project(x + w, y + h, z), project(x, y + h, z)], color);
  }

  function block(x, y, w, h, z, colors) {
    polygon([project(x + w, y), project(x + w, y + h), project(x + w, y + h, z), project(x + w, y, z)], colors[1]);
    polygon([project(x, y + h), project(x + w, y + h), project(x + w, y + h, z), project(x, y + h, z)], colors[2]);
    tile(x, y, w, h, colors[0], z);
  }

  function barn(x, y) {
    block(x, y, 2.25, 1.6, 34, ['#eaa192', '#a84e44', '#cb6651']);
    polygon([project(x + .73, y + 1.61), project(x + 1.55, y + 1.61), project(x + 1.55, y + 1.61, 22), project(x + .73, y + 1.61, 22)], '#693f42');
    polygon([project(x - .13, y - .12, 34), project(x + 2.37, y - .12, 34), project(x + 2.37, y + .8, 53), project(x - .13, y + .8, 53)], '#a9433f');
    polygon([project(x - .13, y + 1.73, 34), project(x + 2.37, y + 1.73, 34), project(x + 2.37, y + .8, 53), project(x - .13, y + .8, 53)], '#e17662');
  }

  function tree(x, y) {
    const [px, py] = project(x, y);
    ellipse(px + 4, py, 16, 6, '#789e60');
    context.fillStyle = '#78504a';
    context.fillRect(px - 3, py - 20, 6, 21);
    ellipse(px + 4, py - 23, 14, 14, '#588452');
    ellipse(px - 5, py - 29, 13, 14, '#78a957');
    ellipse(px + 4, py - 35, 10, 11, '#9abf65');
  }

  function fence(x, y, endX, endY) {
    const [ax, ay] = project(x, y);
    const [bx, by] = project(endX, endY);
    for (const [height, color] of [[7, '#9e683f'], [13, '#f0cc91']]) {
      context.strokeStyle = color;
      context.lineWidth = 3.5;
      context.beginPath();
      context.moveTo(ax, ay - height);
      context.lineTo(bx, by - height);
      context.stroke();
    }
    block(x - .055, y - .055, .11, .11, 17, ['#fff0bd', '#99663d', '#cf9e67']);
  }

  function animal(id, x, y, facing, step, opacity = 1, fresh = false, carried = false) {
    const type = id % species.length;
    const color = species[type].colors[Math.floor(id / species.length) % 6];
    const [px, py] = project(x, y);
    const chicken = type === 0;
    const sheep = type === 1;
    const cow = type === 2;
    const bodyY = chicken ? -12 : -16;
    const bob = Math.abs(step) * 1.7;
    context.save();
    context.globalAlpha = opacity;
    context.translate(px, py);
    if (fresh) ellipse(0, -1, 21, 8, '#f8df79');
    if (!carried) ellipse(0, 0, chicken ? 12 : 17, 4, '#536d465a');
    context.scale(facing, 1);
    context.fillStyle = chicken ? '#e2a050' : '#65474d';
    for (const leg of chicken ? [-3, 4] : [-10, -5, 6, 11]) {
      const dx = leg < 0 ? step : -step;
      context.fillRect(leg + dx * 2, -9, chicken ? 2 : 3, 9 - Math.abs(dx));
    }
    ellipse(-3, bodyY - bob, chicken ? 11 : 14, chicken ? 8 : 10, color);
    if (sheep) {
      for (const [ox, oy] of [[-12, -19], [-6, -24], [1, -23], [6, -18]]) {
        ellipse(ox, oy - bob, 6, 6, color);
      }
    }
    if (cow) {
      ellipse(-7, -19 - bob, 5, 5, '#56434b');
      ellipse(1, -13 - bob, 3, 4, '#56434b');
    }
    ellipse(10, bodyY - 4 - bob, chicken ? 6 : 8, chicken ? 6 : 7, sheep ? '#695361' : color);
    if (chicken) {
      ellipse(-5, -12 - bob, 6, 4, '#f8ecce77');
      ellipse(9, -23 - bob, 3, 2, '#d96754');
      polygon([[15, -16 - bob], [20, -14 - bob], [15, -12 - bob]], '#efb85d');
    } else {
      ellipse(6, -25 - bob, cow ? 3 : 4, 3, cow ? '#fff0d3' : color);
      ellipse(14, bodyY - 1 - bob, 5, 3.5, sheep ? '#8c6c6f' : '#e39492');
      if (!sheep && !cow) ellipse(16, bodyY - 1 - bob, 1, 1, '#815160');
    }
    ellipse(12, bodyY - 5 - bob, 1.2, 1.3, '#352a35');
    context.restore();
  }

  function plotPen(id, slot) {
    const pen = pens[id % species.length];
    return { x: pen.x + 1 + slot % 3 * 1.45, y: pen.y + 1.15 + Math.floor(slot / 3) * 2.35 };
  }

  function drawShip(pen, time) {
    const base = pens[pen];
    const [x, y] = project(base.x + 2.5, base.y + 2.5);
    const z = 56 + (reducedMotion.matches ? 0 : Math.sin(time / 230) * 4);
    polygon([[x - 15, y - z], [x + 15, y - z], [x + 38, y + 16], [x - 38, y + 16]], '#ddbcff8a');
    ellipse(x, y - z, 27, 10, '#6c52a1');
    ellipse(x, y - z - 5, 23, 8, '#b99ce5');
    ellipse(x, y - z - 11, 11, 9, '#8deddd');
    for (const offset of [-16, 0, 16]) ellipse(x + offset, y - z + 3, 2.5, 2, '#fff098');
  }

  function drawWolf(x, y, facing, time) {
    context.save();
    context.translate(x, y);
    context.scale(facing, 1);
    const px = 0;
    const py = 0;
    const step = Math.sin(time / 55) * 4;
    ellipse(px, py, 17, 5, '#536d465a');
    for (const offset of [-10, -4, 6, 12]) {
      polygon([[px + offset, py - 12], [px + offset + 3, py - 12], [px + offset + (offset < 0 ? step : -step), py]], '#3c4056');
    }
    ellipse(px, py - 16, 15, 8, '#666e85');
    polygon([[px + 9, py - 20], [px + 22, py - 24], [px + 25, py - 17], [px + 11, py - 12]], '#81869b');
    polygon([[px + 9, py - 20], [px + 12, py - 33], [px + 16, py - 22]], '#52586d');
    polygon([[px - 10, py - 16], [px - 26, py - 28], [px - 23, py - 15], [px - 12, py - 12]], '#52586d');
    ellipse(px + 18, py - 22, 1.8, 1.6, '#ffe095');
    context.restore();
  }

  function drawWolfChase({ id, point, started }, time, scale) {
    const age = Math.max(0, time - started);
    const [x, y] = project(point.x, point.y);
    const incoming = x <= 0 ? 1 : -1;
    const edge = -incoming * (width / (2 * scale) + 52);
    const contact = x - incoming * 22;
    const grabbing = age >= 650;
    const runningBack = age >= 750;
    const facing = age >= 700 ? -incoming : incoming;
    const progress = runningBack ? (age - 750) / (wolfDuration - 750) : Math.min(1, age / 650);
    const wolfX = runningBack
      ? contact + (edge - contact) * progress
      : edge + (contact - edge) * progress;
    if (!grabbing) animal(id, point.x, point.y, incoming, 0);
    drawWolf(wolfX, y, facing, time);
    if (grabbing) {
      context.save();
      const turn = Math.min(1, (age - 650) / 100);
      context.translate(runningBack ? wolfX - incoming * 22 : x - incoming * 44 * turn, y - 9);
      context.scale(.58, .58);
      animal(id, 0, 0, facing, 0, 1, false, true);
      context.restore();
    }
  }

  function sunflowers() {
    for (const [x, y, height] of [[3.05, .65, 14], [3.48, .43, 19], [3.63, .85, 12]]) {
      const [px, py] = project(x, y);
      context.fillStyle = '#4b7544';
      context.fillRect(px - 1, py - height, 2, height);
      ellipse(px + 3, py - 6, 4, 2, '#64944b');
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        ellipse(px + Math.cos(angle) * 4, py - height + Math.sin(angle) * 4, 2.6, 2.6, '#ffc535');
      }
      ellipse(px, py - height, 3, 3, '#865337');
    }
  }

  function pond() {
    const [x, y] = project(12.5, 4.15);
    ellipse(x, y, 15, 8, '#d4d89e');
    ellipse(x, y - 1, 13, 6, '#50afbd');
    ellipse(x + 3, y - 2, 7, 1.2, '#acdfd0');
    ellipse(x - 6, y, 3, 2, '#7eaa59');
  }

  function barnBunting() {
    const [x, y] = project(5.03, 1.23, 28);
    context.strokeStyle = '#fff3cc';
    context.lineWidth = 1.3;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + 19, y + 21, x + 39, y + 20);
    context.stroke();
    for (const [offset, drop, color] of [[6, 5, '#f8d24f'], [14, 12, '#87dcc3'], [22, 16, '#d9bcff'], [30, 19, '#ffe891']]) {
      polygon([[x + offset, y + drop], [x + offset + 6, y + drop + 2], [x + offset + 3, y + drop + 8]], color);
    }
  }

  function weatherVane() {
    const [x, y] = project(6.1, .4, 52);
    context.fillStyle = '#9d6734';
    context.fillRect(x - 1, y - 17, 2, 17);
    polygon([[x - 11, y - 13], [x + 6, y - 13], [x + 6, y - 17], [x + 12, y - 11], [x + 6, y - 7], [x + 6, y - 10], [x - 11, y - 10]], '#ffc84f');
    ellipse(x - 3, y - 17, 4.5, 3, '#ffe184');
  }

  function drawDecorationSparkle(time) {
    if (!celebration || reducedMotion.matches || time - celebration.started >= 1600) return;
    const anchors = { 3: [3.48, .65, 14], 6: [12.5, 4.15, 2], 9: [6.2, 1.24, 25], 12: [6.1, .4, 66] };
    const [x, y] = project(...anchors[celebration.milestone]);
    const progress = Math.max(0, (time - celebration.started) / 1600);
    for (let index = 0; index < 5; index++) {
      const angle = index * Math.PI * .4;
      const px = x + Math.cos(angle) * (10 + progress * 25);
      const py = y + Math.sin(angle) * (7 + progress * 18);
      const size = (1 - progress) * 7;
      polygon([[px - size, py], [px, py - size], [px + size, py], [px, py + size]], '#fff3a1');
    }
  }

  function draw(time = performance.now()) {
    if (!width || !height) return;
    const ratio = canvas.width / width;
    const ground = area ? 12 : 13;
    const questionSpace = Math.min(64, height * .38);
    const scale = Math.min((width - 16) / 548, (height - questionSpace - 4) / 328);
    const originY = (height - ground * 20 * scale - questionSpace) / 2;
    if (scale <= 0) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const sky = context.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#e5f1cb');
    sky.addColorStop(1, '#9bc595');
    context.fillStyle = sky;
    context.fillRect(0, 0, width, height);
    context.translate(width / 2, originY);
    context.scale(scale, scale);
    const nextQuestionTop = originY + (ground * 20 + 12) * scale + 3;
    if (questionTop !== nextQuestionTop) {
      questionTop = nextQuestionTop;
      canvas.parentElement.style.setProperty('--farm-question-top', `${questionTop}px`);
    }
    hitRegions = [];
    block(0, 0, ground, ground, -10, ['#9fbf74', '#61764a', '#758951']);
    tile(0, 0, ground, ground, '#a7c781');
    for (let y = 0; y < ground; y++) {
      for (let x = 0; x < ground; x++) {
        if ((x * 7 + y * 3) % 5 === 0) tile(x, y, 1, 1, '#b3ce88');
      }
    }
    if (!area) {
      tile(0, 6, 13, 1, '#dfce9d');
      tile(6, 0, 1, 13, '#dfce9d');
      tile(0, 12, 13, 1, '#dfce9d');
    }

    const objects = [];
    const add = (x, y, paint) => objects.push({ depth: x + y, paint });
    if (!area) {
      add(6, .4, () => {
        barn(4.9, -.4);
        if (decorations.includes(9)) barnBunting();
        if (decorations.includes(12)) weatherVane();
      });
      if (decorations.includes(3)) add(3.48, .65, sunflowers);
      if (decorations.includes(6)) add(12.5, 4.15, pond);
      add(.5, .6, () => tree(.5, .6));
      add(12.2, 12.1, () => tree(12.2, 12.1));
    } else {
      add(.65, .5, () => tree(.65, .5));
      add(11.55, 11.35, () => tree(11.55, 11.35));
    }
    for (const { x, y, size = 5 } of area ? [pasture] : pens) {
      tile(x, y, size, size, area ? '#b5cd83' : '#bdd18d');
      tile(x + .3, y + .3, .62, .48, '#a5cebc');
      for (let index = 0; index < size; index++) {
        add(x + index, y, () => fence(x + index, y, x + index + 1, y));
        add(x, y + index, () => fence(x, y + index, x, y + index + 1));
        add(x + size, y + index, () => fence(x + size, y + index, x + size, y + index + 1));
        if (area || index !== 2) {
          add(x + index, y + size, () => fence(x + index, y + size, x + index + 1, y + size));
        } else {
          add(x + index, y + size, () => fence(x + index, y + size, x + index, y + size - .75));
        }
      }
    }

    for (const [id, { born, point }] of track) {
      const phase = time / 1050 + id * 1.71;
      const x = point.x + (reducedMotion.matches ? 0 : Math.sin(phase) * .39);
      const y = point.y + (reducedMotion.matches ? 0 : Math.sin(phase * .79) * .27);
      const step = reducedMotion.matches || Math.sin(phase * .71) < -.4 ? 0 : Math.sin(time / 100 + id);
      add(x, y, () => {
        animal(id, x, y, Math.cos(phase) >= 0 ? 1 : -1, step, 1, selected === id || (!reducedMotion.matches && time - born < 850));
        const [px, py] = project(x, y);
        hitRegions.push({ id, x: width / 2 + px * scale, y: originY + (py - 15) * scale, rx: Math.max(9, 23 * scale), ry: Math.max(9, 19 * scale) });
      });
    }

    if (!area && !reducedMotion.matches) {
      transfers = transfers.filter(({ started, kind }) => time - started < (kind === 'wolf' ? wolfDuration : 1250));
      for (const { id, started, point, kind } of transfers) {
        if (kind === 'wolf') continue;
        const progress = Math.max(0, (time - started) / 1250);
        const pen = pens[id % species.length];
        const fade = Math.min(1, (1 - progress) * 4);
        if (kind === 'abduction') {
          add(point.x, point.y, () => {
            context.save();
            context.translate(0, -progress * 54);
            animal(id, point.x, point.y, 1, 0, fade);
            context.restore();
          });
        } else {
          const approach = Math.min(1, progress / .65);
          const x = point.x + (pen.x + 2.5 - point.x) * approach;
          const y = point.y + (pen.y + 5.65 - point.y) * progress;
          add(x, y, () => {
            animal(id, x, y, -1, Math.sin(time / 75), fade);
          });
        }
      }
    }

    objects.sort((first, second) => first.depth - second.depth);
    for (const { paint } of objects) paint();
    if (!area) {
      for (const transfer of transfers) {
        if (transfer.kind === 'wolf') drawWolfChase(transfer, time, scale);
      }
      drawDecorationSparkle(time);
    }
    const beam = transfers.find(({ kind }) => kind === 'abduction');
    if (!area && (raidPen !== undefined || beam)) drawShip(raidPen ?? beam.id % species.length, time);
  }

  function tick(time) {
    draw(time);
    frame = requestAnimationFrame(tick);
  }

  function pause() {
    running = false;
    cancelAnimationFrame(frame);
    frame = undefined;
    transfers = [];
  }

  function resume() {
    running = true;
    draw();
    if (frame === undefined && !reducedMotion.matches) frame = requestAnimationFrame(tick);
  }

  function update(nextHerd = herd, { earned, moved = [], wolf, abduction = [] } = {}) {
    if (herd !== nextHerd) {
      transfers = [];
      track.clear();
      selectAnimal();
    }
    herd = nextHerd;
    const pages = herd.pastures.length;
    while (areaSelect.options.length > pages + 1) areaSelect.remove(areaSelect.options.length - 1);
    for (let page = areaSelect.options.length; page <= pages; page++) {
      areaSelect.add(new Option(`Pasture ${page}`, page));
    }
    const now = performance.now();
    if (!area && !reducedMotion.matches) {
      const addTransfer = (id, kind, fallbackSlot = 0) => {
        const point = track.get(id)?.point ?? plotPen(id, fallbackSlot);
        transfers.push({ id, kind, point, started: now });
      };
      moved.forEach((id, index) => addTransfer(id, 'move', index % penCapacity));
      if (wolf !== undefined) addTransfer(wolf, 'wolf');
      abduction.forEach((id) => addTransfer(id, 'abduction'));
    }
    const previous = new Map(track);
    track.clear();
    const put = (id, point) => track.set(id, { born: id === earned ? now : previous.get(id)?.born ?? -Infinity, point });
    if (area) {
      herd.pastures[area - 1].forEach((id, slot) => {
        put(id, { x: 2 + (slot % 6) * 1.53, y: 2.2 + Math.floor(slot / 6) * 2.45 });
      });
    } else {
      herd.pens.forEach((pen) => pen.forEach((id, slot) => put(id, plotPen(id, slot))));
    }
    if (selected !== undefined && !track.has(selected)) selectAnimal();
    const label = area ? `Pasture ${area}` : 'Four pens';
    const total = [...herd.pens, ...herd.pastures].reduce((sum, animals) => sum + animals.length, 0);
    canvas.setAttribute('aria-label', `Isometric farm. ${label}, ${track.size} animals`);
    get('farm-herd').textContent = `${total} farm ${total === 1 ? 'animal' : 'animals'}`;
    draw(now);
  }

  function viewArea(nextArea) {
    area = nextArea;
    areaSelect.value = String(area);
    selectAnimal();
    track.clear();
    transfers = [];
    if (herd) update();
  }

  function selectAnimal(id) {
    selected = id;
    onSelect?.(id);
    if (!running || reducedMotion.matches) draw();
  }

  canvas.addEventListener('click', (event) => {
    const bounds = canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const hit = hitRegions.map((region) => ({
      id: region.id,
      distance: Math.hypot((x - region.x) / region.rx, (y - region.y) / region.ry),
    })).filter(({ distance }) => distance <= 1).sort((a, b) => a.distance - b.distance)[0];
    selectAnimal(hit?.id);
  });

  canvas.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      selectAnimal();
    } else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key) && track.size) {
      event.preventDefault();
      const ids = [...track.keys()];
      const current = ids.indexOf(selected);
      const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
      const index = current < 0 ? (direction > 0 ? 0 : ids.length - 1) : (current + direction + ids.length) % ids.length;
      selectAnimal(ids[index]);
    }
  });

  areaSelect.addEventListener('change', () => viewArea(Number(areaSelect.value)));

  reducedMotion.addEventListener('change', () => {
    if (running) {
      pause();
      resume();
    }
  });

  new ResizeObserver(([{ contentRect }]) => {
    width = contentRect.width;
    height = contentRect.height;
    if (!width || !height) return;
    const density = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    draw();
  }).observe(canvas);

  return {
    update, resume, pause, speciesName, penCapacity, speciesCount: species.length, clearSelection: selectAnimal,
    showPens() { if (area) viewArea(0); },
    setDecorations(unlocked, milestone) {
      decorations = unlocked;
      celebration = milestone ? { milestone, started: performance.now() } : undefined;
      draw();
    },
    setRaid(pen) {
      raidPen = pen;
      draw();
    },
    onAnimalSelect(callback) { onSelect = callback; },
  };
})();
