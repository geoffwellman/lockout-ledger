import { Duel } from './duel.js';

// All encounters use simulation time. Leaving the basement freezes a run.
const go = 1.85, warning = 2.32, cycle = 3.45;
const objectTime = 2.45;
const inRing = new Set(['ready','roll','rebuttal','object','strike','late','hit','lost']);
export const auditStart = .71;

export class AfterHours {
  constructor(audio, onWin) {
    this.hard = this.rewarded = false;
    this.best = new Map();
    this.fight = new Duel();
    this.audio = audio;
    this.onWin = onWin;
    this.lane = this.visualLane = 0;
    this.visualZ = 1.55;
    this.time = this.steps = this.coins = this.wave = this.hits = 0;
    this.spotted = this.misses = this.perfects = this.retries = 0;
    this.returns = 0;
    this.health = 3;
    this.shield = this.blocked = this.perfect = false;
    this.change('scan');
  }

  change(stage) {
    if (stage !== 'paid') this.perfect = false;
    this.stage = stage;
    this.elapsed = 0;
  }

  get signal() {
    const t = this.elapsed % cycle;
    return t < go ? 'GO' : t < warning ? 'WAIT' : 'STOP';
  }

  get voidEnding() {
    return this.returns>=3 && this.health===3 && this.hits===3;
  }

  get grade() {
    if(this.voidEnding)return 'The fine print fought back';
    if (this.retries) return 'Approved on appeal';
    if (this.health === 3 && !this.spotted && !this.misses && this.perfects === 3) return 'Audit proof';
    if (this.health === 3) return 'Unanimous decision';
    return this.health === 1 ? 'By a single clause' : 'Objection sustained';
  }

  get inRing() { return inRing.has(this.stage); }
  get moving() { return this.stage === 'bill' || this.stage === 'roll'; }
  get progress() { return Math.min(1, this.elapsed / this.duration); }
  get canAudit() {
    return this.stage === 'bill' && this.lane === this.target &&
      this.progress >= auditStart && !this.perfect;
  }

  // Fraction of time remaining on the current cue.
  get clock() {
    if (this.stage === 'roll' && this.fight.scroll) {
      return Math.max(0, 1 - this.elapsed / this.fight.flightTime);
    }
    if (this.moving) return 1 - this.progress;
    if (this.stage === 'object') return Math.max(0, 1 - this.elapsed / objectTime);
    if (this.stage !== 'scan') return null;
    const t = this.elapsed % cycle;
    return t < go ? 1 - t/go : t < warning ? (warning-t)/(warning-go) : (cycle-t)/(cycle-warning);
  }

  sendWave(boss, followUp = false) {
    if (boss) {
      this.duration = this.fight.prepare(this.hits,followUp,this.hard);
    } else {
      const options = [-1, 0, 1].filter(lane => lane !== this.lane);
      this.target = options[Math.floor(Math.random()*options.length)];
      this.duration = 2.15;
    }
    this.followUp = followUp;
    this.blocked = false;
    this.wave++;
    this.change(boss ? 'roll' : 'bill');
    this.audio.playIntercomClick();
  }

  move(dir) {
    if (this.stage !== 'bill') return;
    const lane = Math.max(-1, Math.min(1,this.lane+dir));
    if (lane !== this.lane) {
      this.audio.playUiBrassClick();
      this.perfect = false;
    }
    this.lane = lane;
  }

  action() {
    switch (this.stage) {
      case 'scan':
        if (this.time < (this.nextStep ?? 0)) break;
        if (this.signal === 'STOP') {
          this.spotted++;
          this.steps = Math.max(0,this.steps-2);
          this.audio.playDmGhosted();
          this.change('caught');
        } else if (this.signal === 'GO') {
          this.audio.playFootstep({crouch:true});
          this.steps++;
          this.nextStep = this.time+.36;
          if (this.steps === 8) {
            this.audio.playIronDoorUnbolt();
            this.change('billing');
          }
        }
        break;
      case 'billing': this.sendWave(false); break;
      case 'bill':
        if (this.canAudit) {
          this.perfect = true;
          this.audio.playBowlRaiseClink();
        }
        break;
      case 'door':
        this.change('opening');
        this.audio.playIronDoorUnbolt();
        break;
      case 'desk':
        this.change('summon');
        this.audio.playDenialOrgan(1);
        break;
      case 'ready':
      case 'lost':
        if (this.stage === 'lost') {
          this.retries++;
          this.fight = new Duel();
        }
        this.returns = 0;
        this.startedAt = this.time;
        this.hits = this.lane = 0;
        this.health = 3;
        this.shield = this.perfects > 0;
        this.sendWave(true);
        break;
      case 'roll':
        if (this.fight.scroll && !this.fight.attempted) {
          // One attempt per scroll. A missed counter still leaves time to
          // jump or crouch. The distance test follows a moving player.
          const caught=this.fight.canReturn;
          this.fight.attempted=true;
          if (caught) {
            this.returns++;
            this.fight.guard=.36;
            this.fight.dash=0;
            this.audio.playRustySlabClang();
            this.change('rebuttal');
          }
        } else this.fight.parry();
        break;
      case 'object':
        if (!this.fight.inRange) break;
        this.objectElapsed = this.elapsed;
        this.hits++;
        if (this.hits === 3) {
          this.finishTime = this.time - this.startedAt;
          this.best.set(this.hard,Math.min(this.best.get(this.hard) ?? Infinity,this.finishTime));
        }
        this.change('strike');
        break;
      case 'won': return 'exit';
    }
  }

  update(dt) {
    this.time += dt;
    const lastSignal = this.signal;
    const lastAudit = this.canAudit;
    const before = this.elapsed;
    this.elapsed += dt;
    if (this.stage==='rebuttal' && before<.39 && this.elapsed>=.39) {
      if(this.returns%2===0)this.shield=true;
      this.audio.playStampSlam(true);
    }
    if (this.stage === 'strike' && before < .18 && this.elapsed >= .18) this.audio.playStampSlam(true);
    if (this.stage === 'strike' && this.hits === 3 && before < 1.44 && this.elapsed >= 1.44) this.audio.playPaperTear();
    if (this.inRing && this.fight.step(dt,this.stage,this.elapsed,this.blocked)) {
      this.audio.playFootstep({sprint:this.fight.landing > 0,crouch:this.fight.crouch > .5});
    }
    if (this.stage === 'scan' && lastSignal !== this.signal) {
      if (this.signal === 'GO') this.audio.playBowlRaiseClink();
      else this.audio.playIntercomClick();
    }
    if (!lastAudit && this.canAudit) this.audio.playDmTypingTick();
    const blend = 1-Math.exp(-dt*23);
    this.visualLane += (this.lane-this.visualLane)*blend;
    this.visualZ += ((this.steps<8 ? 1.55-this.steps*.56 : .48)-this.visualZ)*(1-Math.exp(-dt*9));
    switch (this.stage) {
      case 'rebuttal':
        if (this.elapsed>=.74) {
          if(this.fight.nextMove)this.sendWave(true,true);
          else this.change('object');
        }
        break;
      case 'caught': if (this.elapsed > 1.05) this.change('scan'); break;
      case 'roll': {
        const { windup, move } = this.fight;
        if (move !== 'stamp' && this.elapsed >= windup && before < windup) this.audio.playPneumaticWhoosh();
        const outcome = this.fight.resolve(this.elapsed, this.duration);
        if (outcome === 'clear') {
          if (move === 'stamp') this.audio.playStampSlam();
          if (this.fight.parried) {
            this.shield = true;
            this.audio.playRustySlabClang();
          }
          if (this.fight.nextMove) {
            this.sendWave(true, true);
          } else {
            this.change('object');
            this.audio.playBowlRaiseClink();
          }
        } else if (outcome === 'hit') {
          this.blocked = this.shield;
          if (this.blocked) {
            this.shield = false;
            this.audio.playRustySlabClang();
          } else {
            this.health--;
            this.audio.playSweeperKnockback();
          }
          this.change(this.health ? 'hit' : 'lost');
        }
        break;
      }
      case 'bill':
        if (this.progress < 1) break;
        if (this.target === this.lane) {
          if (this.perfect) {
            this.perfects++;
            this.shield = true;
          }
          this.audio.playShardChime(this.coins++);
          this.change('paid');
        } else {
          this.misses++;
          this.audio.playDmGhosted();
          this.change('miss');
        }
        break;
      case 'paid':
      case 'miss':
        if (this.elapsed < .86) break;
        if (this.coins === 3) {
          this.change('door');
          this.lane = 0;
          this.audio.playHydraulicCraneSequence();
        } else this.sendWave(false);
        break;
      case 'opening': if (this.elapsed > 4.56) this.change('desk'); break;
      case 'summon': if (this.elapsed > 1.42) this.change('ready'); break;
      case 'object': if (this.elapsed > objectTime) this.change('late'); break;
      case 'late':
      case 'hit':
      case 'strike':
        if (this.elapsed < (this.hits === 3 ? 3.2 : .98)) break;
        if (this.hits === 3) {
          this.change('won');
          this.audio.playCloutFanfare();
          this.onWin();
          this.rewarded = true;
        } else this.sendWave(true);
        break;
    }
  }

  rematch() {
    if (this.stage !== 'won') return;
    this.returns = this.hits = this.retries = 0;
    this.health = 3;
    this.shield = this.perfects > 0;
    this.fight = new Duel();
    this.change('ready');
  }

  get hud() {
    const lane = ['LEFT','CENTRE','RIGHT'][this.target+1];
    const cleared = this.steps === 8;
    if (!cleared) {
      const caught = this.stage === 'caught';
      const go = this.signal === 'GO' && !caught;
      return ['Incognito', 'CHECKPOINT  ·  '+this.steps+' / 8',
        caught ? 'Moustache detected. Back in line.' : go ? 'Tap once per step on green. Freeze on red.' : 'Freeze. The clerk is watching.',
        caught ? 'Spotted' : go ? 'Sneak one step' : this.signal==='WAIT' ? 'Wait…' : 'Stop', !caught];
    }
    if (['billing','bill','paid','miss'].includes(this.stage)) {
      return ['Billing Department', 'PAYMENTS  ·  '+this.coins+' / 3' + (this.shield ? '   ◆ INSURED' : ''),
        this.stage==='billing' ? 'Catch three coins. Stamp one on green to block a hit later.' :
        this.stage==='paid' ? (this.perfect ? 'Payment stamped. One hit covered.' : 'Payment accepted. Access still denied.') :
        this.stage==='miss' ? 'Missed payment. Retrying at no extra charge.' :
        this.perfect ? 'Stamped. Stay in this lane.' : this.canAudit ? 'Stamp now for insurance!' :
        this.target===this.lane ? 'Hold this lane. Stamp on green.' : 'Move into the gold lane.',
        this.stage==='billing' ? 'Start collecting' : this.canAudit ? 'Stamp payment' :
        this.perfect ? 'Insured' : this.moving ? lane : 'Processing…', this.stage==='billing' || this.canAudit];
    }
    if (['door','opening','desk'].includes(this.stage)) {
      return ['The 404th Door', 'HUMAN SUPPORT  ·  BASEMENT',
        this.stage==='desk' ? 'The last human left in 1998. Try the bell.' : 'Three payments, zero answers. One door just appeared.',
        this.stage==='desk' ? 'Ring for service' : this.stage==='opening' ? 'Unlocking…' : 'Open Door 404', this.stage!=='opening'];
    }
    if (this.stage === 'won') {
      if(this.voidEnding)return ['Terms of your service','SECRET ENDING  ·  THE REVERSAL',
        'They clicked “I agree” without reading. They now owe you support. Priority reply earned.', 'Return to the hall',true];
      return ['Clause not found','CASE DISMISSED  ·  '+this.health+' / 3 APPEALS LEFT',this.accessRestored ? 'You beat the Terms. Your account is already restored.' : 'Priority DM earned. A human must reply but can uphold the ban.', 'Return to the hall', true];
    }
    // The match has its own two-sided HUD and input prompts.
    return ['Terms of Service','HUMAN SUPPORT  ·  BASEMENT',
      'Someone read the fine print. It woke up.', 'Unrolling…',false];
  }
}
