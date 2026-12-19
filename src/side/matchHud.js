import { canMove, stampRadius } from './duel.js';

const moves = [
  ['left', 'A', 'Left', 'M15 5l-7 7 7 7'],
  ['right', 'D', 'Right', 'M9 5l7 7-7 7'],
  ['jump', 'Space', 'Jump', 'M5 11l7-7 7 7M12 4v16'],
  ['duck', 'S', 'Duck', 'M5 13l7 7 7-7M12 20V4'],
  ['dash', 'Shift', 'Dash', 'M4 5l7 7-7 7M13 5l7 7-7 7']
];

function fighter(side, name, label) {
  return `<div class="fighter ${side}">
    <div class="fighter-name"><b>${label}</b>${name}</div>
    <div class="fighter-life" role="meter" aria-label="${name} health" aria-valuemin="0" aria-valuemax="3">
      <i></i><i></i><i></i>
    </div>
  </div>`;
}

function direction([action, key, label, path]) {
  return `<button type="button" data-fight="${action}" aria-keyshortcuts="${key}">
    <kbd>${key}</kbd>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
    <span>${label}</span>
  </button>`;
}

function instruction(run, clearOfStamp) {
  switch (run.stage) {
    case 'ready': return run.hard ? 'Dodge twice, close in, strike' : 'Dodge, close in, strike';
    case 'rebuttal': return run.returns%2 ? 'Returned to sender!' : 'Double return • Insured!';
    case 'roll': {
      const { move, imminent } = run.fight;
      if (move === 'rush') {
        if (run.fight.safe) return 'Clear • Get ready to strike';
        if (run.fight.guard) return 'Guard up!';
        if (run.fight.attempted) return 'Too early! Dash back!';
        return imminent ? 'Parry now!' : 'Dash back or time a parry';
      }
      if (move === 'stamp') {
        if (!clearOfStamp) return 'Dodge the mark!';
        return run.fight.nextMove==='high' ? 'Clear • Duck next' : 'Clear • Jump next';
      }
      if (run.fight.attempted) return move==='low' ? 'Too early • Jump!' : 'Too early • Duck!';
      if (run.fight.canReturn) return move==='low' ? 'Jump or return!' : 'Duck or return!';
      if (imminent) return move === 'low' ? 'Jump now!' : 'Hold duck!';
      return (run.followUp ? 'Follow-up • ' : '') + (move === 'low' ? 'Low scroll' : 'High scroll');
    }
    case 'object':
      if (!run.fight.inRange) return 'Close in!';
      return run.fight.parried ? 'Shield earned • Strike!' : 'Strike now!';
    case 'strike': return ['', 'One seal broken', run.hard ? 'Final clause • Four attacks' : 'Final clause • Three attacks', run.health === 3 ? 'Flawless appeal!' : 'Case dismissed!'][run.hits];
    case 'hit': return run.blocked ? 'Insurance paid out' : 'Appeal denied';
    case 'late': return 'Too late!';
    case 'lost': return 'Out of appeals';
  }
}

export function createMatchHud(hud, setHard) {
  const ring = document.createElement('div');
  ring.className = 'match-hud';
  ring.innerHTML = `
    <div class="match-score">
      ${fighter('challenger', 'The Revoked', 'P1')}
      <div class="match-vs">VS</div>
      ${fighter('terms', 'Terms of Service', 'CPU')}
      <div class="match-insured" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L3 5v6q0 6 9 11 9-5 9-11V5ZM8 11l3 3 5-6"/></svg>
        Insured
      </div>
    </div>
    <button type="button" class="match-mode" aria-pressed="false" hidden>Hard mode</button>
    <button class="match-exit" type="button" aria-label="Back to hall">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 4h7v16h-7M3 12h12M8 7l-5 5 5 5"/></svg><span>Hall</span>
    </button>
    <div class="match-panel">
      <div class="match-record" hidden></div>
      <div class="match-prompt" role="status"></div>
      <div class="match-clock" aria-hidden="true"><i></i></div>
      <div class="match-keys">
        ${moves.map(direction).join('')}
        <button type="button" data-fight="attack" aria-keyshortcuts="E Enter"><kbd>E</kbd><span></span></button>
      </div>
    </div>`;
  hud.append(ring);
  const find = selector => ring.querySelector(selector);
  const health = find('.challenger .fighter-life');
  const seals = find('.terms .fighter-life');
  const insured = find('.match-insured');
  const prompt = find('.match-prompt');
  const timer = find('.match-clock i');
  const attack = find('[data-fight="attack"]');
  const buttons = ring.querySelectorAll('[data-fight]');
  const exit = find('.match-exit');
  const mode = find('.match-mode');
  const record = find('.match-record');
  mode.addEventListener('click', () => {
    setHard(mode.getAttribute('aria-pressed') !== 'true');
    attack.focus({preventScroll:true});
  });
  exit.addEventListener('click', () => document.getElementById('quest-exit').click());

  let previous;
  return (run, mobile) => {
    if (!run.inRing) {
      if (previous) hud.classList.remove('in-ring');
      previous = null;
      return;
    }
    const { stage, fight } = run;
    const active = stage === 'roll' || stage === 'object';
    const clearOfStamp = stage === 'roll' && fight.move === 'stamp' &&
      Math.abs(fight.x - fight.mark) >= stampRadius;
    if (active) timer.style.transform = 'scaleX(' + run.clock + ')';

    const signature = [stage, run.hard, fight.safe, fight.attempted, !!fight.guard, !!fight.cooldown, run.health, run.hits, run.shield, run.blocked,
      run.returns, fight.canReturn, run.followUp, fight.move, fight.imminent, fight.inRange, clearOfStamp, mobile].join('/');
    if (signature === previous) return;
    previous = signature;
    hud.classList.add('in-ring');
    ring.classList.toggle('touch', mobile);
    health.setAttribute('aria-valuenow', run.health);
    seals.setAttribute('aria-valuenow', 3 - run.hits);
    insured.hidden = !run.shield;
    prompt.textContent = instruction(run, clearOfStamp);
    timer.parentElement.hidden = !active;

    const start = stage === 'ready' || stage === 'lost';
    mode.hidden = !start;
    mode.setAttribute('aria-pressed',String(run.hard));
    record.hidden = !start && stage!=='roll' && stage!=='rebuttal';
    if(stage==='rebuttal')record.textContent=run.returns%2 ? 'One more return earns insurance' : 'Two returns · One free block';
    if(stage==='roll'){
      const phase=['§1  ·  Reading is consent','§2  ·  Silence is consent','§3  ·  Dissent is consent'][run.hits];
      record.textContent=phase+'   /   '+(fight.index+1)+' of '+fight.sequence.length;
    }
    if (start) {
      const best = run.best.get(run.hard);
      record.textContent = best ? 'Best · '+best.toFixed(2)+'s' : run.hard ? 'Hard · Faster combos' : 'Normal · Three seals';
    }
    const counter = stage === 'object' && fight.inRange;
    const rush = stage === 'roll' && fight.move === 'rush';
    const scroll=stage==='roll' && fight.scroll;
    const reflect=scroll && !fight.attempted;
    const parry = rush && !fight.safe && !fight.attempted;
    ring.classList.toggle('can-parry',parry);
    ring.classList.toggle('parry-now',(parry && fight.imminent) || (reflect && fight.canReturn));
    if (parry) ring.style.setProperty('--window',100*fight.parryTime/run.duration+'%');
    attack.lastElementChild.textContent = start ? (stage === 'ready' ? 'Fight' : 'Retry') : rush ? 'Parry' : scroll ? 'Return' : counter && run.hits===2 ? 'Finish' : 'Strike';
    attack.disabled = !start && !counter && !parry && !reflect;
    find('[data-fight=dash]').disabled = !canMove(stage) || !!fight.cooldown;
    let guide = '';
    if (stage === 'object') guide = counter ? 'attack' : 'right dash';
    if (stage === 'roll') {
      if (rush) guide = fight.safe || fight.guard ? '' : fight.imminent && parry ? 'attack' : 'left dash';
      else if (fight.move === 'stamp') guide = clearOfStamp ? '' : 'left right';
      else if (fight.imminent) guide = (fight.move === 'low' ? 'jump' : 'duck')+(fight.canReturn?' attack':'');
    }
    for (const button of buttons) {
      button.classList.toggle('guide', !button.disabled && guide.includes(button.dataset.fight));
    }
  };
}
