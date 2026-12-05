function createFarmTrials({ isMastered, getBest, saveBest, onOpen, onClose }) {
  const dialog = get('farm-trials');
  const choices = get('trials-choices');
  const pad = get('trials-keypad');
  const targets = [
    { name: 'Bronze', limit: 40000, colors: ['#ffcf9e', '#aa5f42', '#652f38'] },
    { name: 'Silver', limit: 35000, colors: ['#f3fcff', '#9ab6c9', '#405979'] },
    { name: 'Gold', limit: 30000, colors: ['#fff0a2', '#f4b63e', '#965523'] },
    { name: 'Speed Trophy', limit: 26000, colors: ['#fff4bf', '#e8a441', '#93492a'] },
  ];
  const grand = { ...targets[3], name: 'Grand Championship Trophy', colors: ['#fff8bd', '#ffba49', '#985125'] };
  const mixedTargets = [...targets.slice(0, 3), grand];
  const motifs = ['Seed', 'Sprout', 'Sunflower', 'Bee', 'Apple blossom', 'Water lily', 'Horseshoe', 'Windmill', 'Harvest crown', 'Comet', 'Constellation', 'Star crown'];
  const ribbons = ['#a85539', '#55864c', '#bf7b26', '#c6912e', '#a94c76', '#397b89', '#4762a0', '#7751a0', '#9c4777', '#453a92', '#225a95', '#59378c'];
  const views = ['lobby', 'run', 'result', 'collection'];
  let selection = 1;
  let run;
  let frame;

  function labelFor(table) {
    return table === 'mixed' ? 'Full Test' : `${table}s trial`;
  }

  function eligible(table) {
    return table === 'mixed' ? numbers.every(isMastered) : isMastered(table);
  }

  function awardsFor(table, record) {
    if (!record) return [];
    return (table === 'mixed' ? mixedTargets : targets).filter(award => record.ms <= award.limit);
  }

  function targetTime(award) {
    return `≤${award.limit / 1000}s`;
  }

  function hasAwards() {
    return [...numbers, 'mixed'].some(table => awardsFor(table, getBest(table)).length);
  }

  function timeText(ms) {
    return `${(ms / 1000).toFixed(3)}s`;
  }

  function shuffle(items) {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  }

  function questionsFor(table) {
    if (table === 'mixed') {
      const extraTables = new Set(shuffle(numbers).slice(0, 6));
      const facts = numbers.flatMap(number => shuffle(allFacts.filter(fact => fact.a === number))
        .slice(0, extraTables.has(number) ? 3 : 2));
      return shuffle(facts);
    }
    const facts = allFacts.filter(fact => fact.a === table);
    const pool = shuffle([...facts, ...facts, ...shuffle(facts).slice(0, 6)]);
    for (let index = 1; index < pool.length; index++) {
      if (pool[index] !== pool[index - 1]) continue;
      const swap = pool.findIndex((fact, position) => position > index && fact !== pool[index]);
      if (swap >= 0) [pool[index], pool[swap]] = [pool[swap], pool[index]];
      else {
        const earlier = pool.findIndex((fact, position) => position < index
          && fact !== pool[index] && pool[position - 1] !== pool[index] && pool[position + 1] !== pool[index]);
        [pool[index], pool[earlier]] = [pool[earlier], pool[index]];
      }
    }
    return pool;
  }

  function showView(view, title) {
    for (const name of views) get(`trials-${name}`).hidden = view !== name;
    get('trials-title').textContent = title;
    dialog.querySelector('.trials-body').scrollTop = 0;
  }

  function lobby(message = '', focus = true) {
    showView('lobby', 'Timed Trials');
    get('trials-notice').textContent = message;
    get('trials-targets').textContent = targets.map(award => `${award.name} ${targetTime(award)}`).join(' · ');
    choices.replaceChildren(...[...numbers, 'mixed'].map(table => {
      const button = document.createElement('button');
      button.type = 'button';
      button.disabled = !eligible(table);
      button.setAttribute('aria-pressed', String(table === selection));
      button.textContent = labelFor(table);
      const detail = document.createElement('small');
      const best = getBest(table);
      detail.textContent = button.disabled ? 'Mastery required'
        : best ? `Best ${timeText(best.ms)}` : 'Ready';
      button.append(detail);
      button.addEventListener('click', () => {
        selection = table;
        for (const item of choices.children) item.setAttribute('aria-pressed', String(item === button));
        get('trials-start').disabled = false;
        get('trials-start').textContent = `Start ${labelFor(table)}`;
      });
      return button;
    }));
    get('trials-start').disabled = !eligible(selection);
    get('trials-start').textContent = `Start ${labelFor(selection)}`;
    const hasCollection = hasAwards();
    get('trials-barn').disabled = !hasCollection;
    get('trials-barn-note').hidden = hasCollection;
    if (focus) get('trials-title').focus();
  }

  function showDigits(value = '') {
    if (run) run.digits = value;
    get('trials-answer').textContent = value || '—';
  }

  function setKeypad(enabled) {
    for (const button of [...pad.children, get('trials-clear')]) button.disabled = !enabled;
  }

  function showQuestion() {
    const { a, b } = run.facts[run.index];
    get('trials-question').textContent = `${a} × ${b} =`;
    get('trials-progress').textContent = `${run.index} / 30 solved`;
    showDigits();
  }

  function tick(now) {
    if (!run) return;
    if (run.startedAt === undefined) {
      const remaining = run.startsAfter - now;
      if (remaining > 0) get('trials-question').textContent = Math.ceil(remaining / 1000);
      else {
        run.startedAt = performance.now();
        showQuestion();
        setKeypad(true);
      }
    } else {
      get('trials-time').textContent = timeText(now - run.startedAt);
    }
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (!eligible(selection) || document.hidden) return;
    showView('run', labelFor(selection));
    run = { facts: questionsFor(selection), index: 0, firstTry: 0, missed: false, digits: '', startsAfter: performance.now() + 3000 };
    get('trials-question').textContent = '3';
    get('trials-time').textContent = '0.000s';
    get('trials-progress').textContent = '0 / 30 solved';
    get('trials-feedback').textContent = '';
    showDigits();
    setKeypad(false);
    get('trials-title').focus();
    frame = requestAnimationFrame(tick);
  }

  function abort() {
    cancelAnimationFrame(frame);
    frame = undefined;
    run = undefined;
  }

  function finish() {
    const result = { ms: Math.max(0, performance.now() - run.startedAt), firstTry: run.firstTry };
    const previous = getBest(selection);
    const previousAwards = awardsFor(selection, previous);
    const improved = !previous || result.ms < previous.ms || (result.ms === previous.ms && result.firstTry > previous.firstTry);
    if (improved) saveBest(selection, result);
    const earned = awardsFor(selection, result).filter(award => !previousAwards.includes(award));
    abort();
    showView('result', labelFor(selection));
    get('trials-result-title').textContent = improved ? 'New personal best!' : 'Run complete';
    get('trials-summary').textContent = `${timeText(result.ms)} · ${result.firstTry}/30 correct on the first try`;
    get('trials-result-note').textContent = earned.length ? 'New awards for your Trophy Barn!'
      : `Personal best ${timeText(getBest(selection).ms)}`;
    get('trials-new-awards').replaceChildren(...earned.map(award => awardSlot(selection, award, true)));
    get('trials-result-barn').hidden = !hasAwards();
    get('trials-result-title').focus();
  }

  function enterDigit(digit) {
    if (!run || run.startedAt === undefined || document.hidden) return;
    const { a, b } = run.facts[run.index];
    const answer = String(a * b);
    const entered = run.digits + digit;
    if (entered === answer) {
      if (!run.missed) run.firstTry++;
      run.index++;
      if (run.index === run.facts.length) {
        finish();
      } else {
        run.missed = false;
        get('trials-feedback').textContent = '';
        showQuestion();
      }
    } else if (answer.startsWith(entered)) {
      showDigits(entered);
    } else {
      run.missed = true;
      get('trials-feedback').textContent = 'Try that fact again.';
      showDigits();
    }
  }

  function awardSlot(table, award, earned) {
    const slot = document.createElement('figure');
    slot.className = earned ? 'award-slot' : 'award-slot locked';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 240;
    canvas.setAttribute('aria-hidden', 'true');
    drawAward(canvas, table, award);
    const caption = document.createElement('figcaption');
    caption.textContent = award.name;
    const status = document.createElement('small');
    status.textContent = `${targetTime(award)} · ${earned ? 'Earned' : 'Locked'}`;
    slot.append(canvas, caption, status);
    return slot;
  }

  function collection() {
    showView('collection', 'Trophy Barn');
    const center = get('trials-grand-display');
    const championshipAwards = awardsFor('mixed', getBest('mixed'));
    const title = document.createElement('h3');
    title.textContent = 'Full Test';
    const medals = document.createElement('div');
    medals.className = 'award-row championship-medals';
    medals.append(...mixedTargets.slice(0, 3).map(award => awardSlot('mixed', award, championshipAwards.includes(award))));
    center.replaceChildren(title, awardSlot('mixed', grand, championshipAwards.includes(grand)), medals);
    get('trials-shelves').replaceChildren(...numbers.map(table => {
      const shelf = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = `${table}s · ${motifs[table - 1]}`;
      const row = document.createElement('div');
      row.className = 'award-row';
      const earned = awardsFor(table, getBest(table));
      row.append(...targets.map(award => awardSlot(table, award, earned.includes(award))));
      shelf.append(title, row);
      return shelf;
    }));
    get('trials-title').focus();
  }

  function drawAward(canvas, table, award) {
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    const mixed = table === 'mixed';
    const number = mixed ? 12 : table;
    const ribbon = ribbons[number - 1];
    const stage = Math.floor((number - 1) / 3);
    const trophy = award === grand || award === targets[3];
    const tier = Math.max(0, targets.indexOf(award));
    const [light, middle, dark] = award.colors;

    function shape(points, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
    }
    function oval(x, y, rx, ry, color) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    function line(points, color, width = 2) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      points.forEach(([x,y], index) => index ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.stroke();
    }
    function star(x, y, size, color) {
      shape(Array.from({ length: 10 }, (_, index) => {
        const angle = index * Math.PI / 5 - Math.PI / 2;
        const radius = index % 2 ? size * .43 : size;
        return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
      }), color);
    }
    function motif() {
      switch (number) {
        case 1: oval(0, 0, 5, 8, light); line([[0,5],[2,-4]],dark); break;
        case 2: line([[0,8],[0,-4]],light,3); oval(-4,-4,5,3,light); oval(5,-7,5,3,light); break;
        case 3:
          for (let i = 0; i < 8; i++) oval(7*Math.cos(i*Math.PI/4),7*Math.sin(i*Math.PI/4),3.4,3.4,light);
          oval(0,0,4.4,4.4,'#a14e41'); break;
        case 4: oval(-3,-5,4,5,'#ffefc6'); oval(3,-5,4,5,'#ffefc6'); oval(0,2,8,5,light); line([[-3,-2],[-3,6]],dark); line([[2,-3],[2,7]],dark); break;
        case 5:
          for(let i=0;i<5;i++) oval(6*Math.cos(i*2*Math.PI/5),6*Math.sin(i*2*Math.PI/5),4,4,'#ffe0e5');
          oval(0,0,3,3,light); break;
        case 6: oval(0,5,10,3,'#79c5ab'); shape([[-9,2],[-5,-4],[-1,0],[0,-9],[4,-1],[8,-4],[9,3],[0,6]],light); break;
        case 7: ctx.beginPath(); ctx.arc(0,0,7,0,Math.PI); ctx.strokeStyle=light; ctx.lineWidth=4; ctx.stroke(); line([[-7,1],[-7,-6]],light,4); line([[7,1],[7,-6]],light,4); break;
        case 8: shape([[-5,9],[-3,-4],[3,-4],[5,9]],light); line([[-8,-8],[8,5]],light,3); line([[-7,5],[7,-8]],light,3); break;
        case 9: shape([[-10,-5],[-6,7],[6,7],[10,-5],[4,-2],[0,-8],[-4,-2]],light); oval(0,2,2,2,ribbon); break;
        case 10: line([[-10,7],[2,-3]],light,2); line([[-7,9],[4,-1]],light,1.5); star(5,-4,7,light); break;
        case 11: line([[-8,4],[-2,-7],[5,0],[9,-5]],light,1); for(const [x,y] of [[-8,4],[-2,-7],[5,0],[9,-5]])star(x,y,3,light); break;
        case 12: star(0,-2,9,light); star(-10,4,3.5,light); star(10,4,3.5,light); break;
      }
    }
    const sheen = ctx.createLinearGradient(27, 30, 88, 100);
    sheen.addColorStop(0, light);
    sheen.addColorStop(.48, middle);
    sheen.addColorStop(1, dark);
    oval(60, 105, 39, 7, '#140c1377');

    if (!trophy) {
      shape([[27,10],[48,7],[64,47],[48,60]],ribbon);
      shape([[93,10],[72,7],[56,47],[72,60]],ribbon);
      line([[32,12],[48,48]],light,2+tier);
      line([[88,12],[72,48]],light,2+tier);
      oval(60,68,32,32,dark);
      if (stage >= 2) {
        for(let i=0;i<12;i++) {
          const angle=i*Math.PI/6;
          oval(60+32*Math.cos(angle),68+32*Math.sin(angle),4,4,middle);
        }
      }
      oval(60,66,31,31,sheen);
      oval(60,66,24,24,stage ? ribbon : dark);
      if(stage>=1) {
        for(let i=0;i<12;i++) {
          const angle=i*Math.PI/6;
          oval(60+27*Math.cos(angle),66+27*Math.sin(angle),stage===3 ? 1.6 : 1,light);
        }
      }
      if(stage===3) { star(37,86,5,light); star(83,86,5,light); }
    } else {
      ctx.strokeStyle=middle;
      ctx.lineWidth=stage+4;
      for(const direction of [-1,1]){
        ctx.beginPath();
        ctx.moveTo(60+direction*23,34);
        ctx.bezierCurveTo(60+direction*(35+stage*7),18,60+direction*47,55,60+direction*14,67);
        ctx.stroke();
      }
      shape([[30-stage*2,28],[90+stage*2,28],[83,61],[70,76],[65,79],[65,94],[82,98],[82,105],[38,105],[38,98],[55,94],[55,79],[50,76],[37,61]],sheen);
      oval(60,29,30+stage*2,6,light);
      oval(60,56,21,21,ribbon);
      shape([[42,98],[78,98],[78,104],[42,104]],dark);
      if(stage>=1){ star(34,34,5,light); star(86,34,5,light); }
      if(stage>=2){ star(39,75,6,light); star(81,75,6,light); }
      if(stage>=3)star(60,15,9,light);
      if(mixed){
        for(let i=0;i<12;i++){const angle=i*Math.PI/6;star(60+49*Math.cos(angle),57+45*Math.sin(angle),3.3,light);}
      }
    }

    ctx.save();
    ctx.translate(60,trophy ? 49 : 56);
    if (mixed) {
      shape([[-10,6],[-10,-3],[0,-10],[10,-3],[10,6]],'#fff3be');
      shape([[-3,6],[-3,-1],[3,-1],[3,6]],'#b26048');
    } else motif();
    ctx.restore();
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff8de';
    ctx.fillText(mixed ? '1–12' : number,60,trophy ? 72 : 79);
  }

  populateKeypad(pad, enterDigit);
  get('trials-start').addEventListener('click', start);
  get('trials-again').addEventListener('click', start);
  get('trials-return').addEventListener('click', () => lobby());
  get('trials-quit').addEventListener('click', () => { abort(); lobby('Run ended.'); });
  get('trials-clear').addEventListener('click', () => showDigits());
  get('trials-barn').addEventListener('click', collection);
  get('trials-result-barn').addEventListener('click', collection);
  get('trials-collection-back').addEventListener('click', () => lobby());
  get('trials-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    abort();
    onClose();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && dialog.open && run) {
      abort();
      lobby('Run ended when you left the tab.', false);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (!dialog.open || !run || event.altKey || event.ctrlKey || event.metaKey) return;
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      if (!event.repeat) enterDigit(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      showDigits(run.digits.slice(0,-1));
    }
  });

  return {
    isOpen: () => dialog.open,
    open(table) {
      if (table !== undefined && eligible(table)) selection = table;
      if (!eligible(selection)) selection = numbers.find(isMastered) ?? 1;
      if (!dialog.open) dialog.showModal();
      onOpen();
      lobby();
    },
    close() {
      if (dialog.open) {
        abort();
        dialog.close();
      }
    },
  };
}
