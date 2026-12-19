import { canMove } from './duel.js';
import { createMatchHud } from './matchHud.js';
import { AfterHours, auditStart } from './afterHours.js';
import { createChamber } from './chamber.js';

const controls = {
  ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right',
  Space:'jump', ArrowUp:'jump', KeyW:'jump', ArrowDown:'duck', KeyS:'duck',
  ShiftLeft:'dash', ShiftRight:'dash', KeyE:'attack', KeyF:'attack', KeyJ:'attack', Enter:'attack'
};

export function createSideQuest(world,onExit,onWin) {
  const chamber=createChamber(world);
  const hud=document.getElementById('side-quest');
  const byId=name=>document.getElementById('quest-'+name);
  const left=byId('left'), right=byId('right'), action=byId('action');
  const place=byId('place'), stat=byId('stat'), cue=byId('cue');
  const timer=byId('timer'), bar=timer.firstElementChild;
  timer.style.setProperty('--bonus',(1-auditStart)*100+'%');
  const renderPass=world.composer.passes[0];
  let run=new AfterHours(world.audio,onWin);
  let previous='';

  const updateMatch = createMatchHud(hud,hard=>{ run.hard=hard; display(); });
  const rematch = byId('rematch');
  rematch.addEventListener('click',()=>{
    releaseAll();
    run.rematch();
    display();
  });
  function display() {
    updateMatch(run, world.mobile);
    if (run.inRing) {
      if (hud.dataset.stage !== run.stage) hud.dataset.stage=run.stage;
      return;
    }
    const clock=run.clock;
    if (clock!==null) bar.style.transform='scaleX('+clock+')';
    const scan=run.stage==='scan';
    const signature=[run.stage,run.steps,scan && run.signal,run.wave,run.lane,run.hits,run.coins,run.perfect,run.canAudit].join('/');
    if (previous===signature) return;
    previous=signature;
    const [title,status,hint,label,enabled]=run.hud;
    timer.hidden=clock===null;
    hud.dataset.stage=run.stage;
    hud.dataset.tone=scan ? run.signal :
      run.canAudit || run.stage==='object' || run.stage==='won' || run.perfect ? 'GO' :
      ['hit','caught','lost','miss','late'].includes(run.stage) ? 'STOP' : 'WAIT';
    if (run.moving) {
      left.classList.toggle('guide',run.target<run.lane);
      right.classList.toggle('guide',run.target>run.lane);
    }
    place.textContent=title;
    stat.textContent=status;
    if (cue.textContent!==hint) cue.textContent=hint;
    left.hidden=right.hidden=!run.moving;
    left.disabled=run.lane===-1;
    right.disabled=run.lane===1;
    action.disabled=!enabled;
    const freeze=run.stage==='scan' && run.signal!=='GO';
    action.classList.toggle('freeze',freeze);
    const keys=enabled && !freeze ? ' · Space' : run.moving && !run.perfect ? ' · A/D' : '';
    action.textContent=label+(world.mobile ? '' : keys);
    const won=run.stage==='won';
    byId('result').hidden=byId('reward').hidden=rematch.hidden=!won;
    if (won) {
      byId('grade').textContent=run.grade;
      byId('time').textContent=(run.hard?'Hard':'Normal')+' · '+run.finishTime.toFixed(2)+'s · Best '+run.best.get(run.hard).toFixed(2)+'s';
      byId('record').textContent=run.returns+' returned  /  '+run.perfects+' stamped  /  '+run.health+(run.health===1?' appeal left':' appeals left');
    }
  }

  function leave() {
    releaseAll();
    renderPass.scene=world.scene;
    renderPass.camera=world.camera;
    document.body.classList.remove('on-quest');
    hud.hidden=true;
    onExit();
  }
  function act() {
    if (run.action()==='exit') leave();
    else display();
  }
  function shift(dir) { run.move(dir); display(); }
  byId('exit').addEventListener('click',leave);
  left.addEventListener('click',()=>shift(-1));
  right.addEventListener('click',()=>shift(1));
  action.addEventListener('click',act);

  const held = new Map();
  function press(id, control) {
    if (control === 'attack') return act();
    if (!canMove(run.stage)) return;
    if (control==='dash' && !run.fight.cooldown) world.audio.playCrouchRustle();
    held.set(id,control);
    run.fight.press(control,run.stage);
  }
  function release(id) {
    const control = held.get(id);
    if (!control) return;
    held.delete(id);
    if (![...held.values()].includes(control)) run.fight.held.delete(control);
  }
  function releaseAll() {
    held.clear();
    run.fight.held.clear();
  }
  window.addEventListener('blur', releaseAll);
  window.addEventListener('keyup', e=>release(e.code));
  hud.addEventListener('pointerdown', e=>{
    const button = e.target.closest('[data-fight]');
    if (!run.inRing || !button || button.disabled || e.button !== 0) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    press(e.pointerId,button.dataset.fight);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    hud.addEventListener(type, e=>release(e.pointerId));
  }
  // Space is the jump key. Stop it from also pressing a focused fight button.
  hud.addEventListener('keyup', e=>{
    if (e.code==='Space' && e.target.closest?.('[data-fight]')) e.preventDefault();
  });
  hud.addEventListener('click', e=>{
    const button = e.target.closest('[data-fight]');
    if (!button || e.detail || !run.inRing) return;
    press('click',button.dataset.fight);
    release('click');
  });

  return {
    get run() { return run; },
    enter() {
      if(run.stage==='won') {
        const best=run.best;
        run=new AfterHours(world.audio,onWin);
        run.best=best;
      }
      document.body.classList.add('on-quest');
      hud.hidden=false;
      renderPass.scene=chamber.scene;
      renderPass.camera=chamber.camera;
      previous='';
      display();
      world.audio.playUiBrassClick();
    },
    key(e) {
      if(e.code==='Escape') { leave(); return; }
      if (e.code==='Enter' && hud.contains(e.target)) return;
      if (e.code==='Space' && e.target.closest?.('.match-mode,.match-exit,#quest-rematch')) return;
      if (run.inRing && controls[e.code]) {
        e.preventDefault();
        // Space rings the bell, as it starts everything else in the game.
        // Once the bout is on it is the jump key. A beaten player who is
        // still hammering it does not skip the verdict.
        const bell=e.code==='Space' && (run.stage==='ready' || (run.stage==='lost' && run.elapsed>.6));
        if (!e.repeat) press(e.code,bell ? 'attack' : controls[e.code]);
        return;
      }
      const keys={KeyA:-1,ArrowLeft:-1,KeyD:1,ArrowRight:1,Space:0,KeyE:0,Enter:0};
      if(!(e.code in keys)) return;
      e.preventDefault();
      if (!e.repeat) keys[e.code] ? shift(keys[e.code]) : act();
    },
    frame(dt) {
      run.update(world.reducedMotion ? dt*.8 : dt);
      display();
      chamber.pose(run,world.camera.aspect,world.reducedMotion);
      world.composer.render();
    }
  };
}
