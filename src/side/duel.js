// World metres along the diameter of the ring. The attack patterns are
// split by seal. A counter opens only after the entire sequence clears.
const normal = [['low'], ['high','rush'], ['stamp','low','rush']];
const hardMode = [['low','high'], ['high','rush'], ['stamp','high','low','rush']];
const edge = -8.25, speed = 6.8, jumpDuration = 1.04, clearance = .78;
export const strideLength = 2.72;
const dashDuration = .2;
// Integrate remaining distance so a dash starts fast and brakes into the stance.
const dashTravel = remaining => 3.6 * (remaining/dashDuration) ** 1.6;
export const canMove = stage => stage === 'ready' || stage === 'roll' || stage === 'object';
export const stampRadius = 1.6;
const rushReach = 4.55;

export class Duel {
  constructor() {
    this.held = new Set();
    this.x = -4;
    this.bossX = 4;
    this.rushLimit = -5.2;
    this.tap = 0;
    this.jump = this.y = this.crouch = this.stride = this.velocity = 0;
    this.dashDir = this.dash = this.cooldown = this.guard = this.jumpBuffer = 0;
    this.landing = this.gait = this.lean = 0;
    this.imminent = this.parried = false;
  }

  get canReturn() {
    return this.scroll && this.projectileX < this.origin && !this.attempted &&
      this.projectileX >= this.x && this.projectileX-this.x <= clearance+this.speed*this.returnWindow;
  }

  get air() { return this.jump / jumpDuration; }
  get distance() { return this.bossX - this.x; }
  get inRange() { return this.distance <= 4.85; }
  get scroll() { return this.move === 'low' || this.move === 'high'; }
  get safe() { return this.x < this.rushLimit; }
  get nextMove() { return this.sequence[this.index+1]; }
  get flightTime() { return this.windup + (this.origin - this.x + clearance) / this.speed; }

  press(key, stage) {
    this.held.add(key);
    if (key === 'left' || key === 'right') this.tap = key === 'right' ? 1 : -1;
    if (key === 'jump') {
      if (!this.jump) this.jump = jumpDuration;
      else if (this.jump < .12) this.jumpBuffer = .12;
    }
    if (key === 'dash' && !this.cooldown) {
      const axis = Number(this.held.has('right')) - Number(this.held.has('left'));
      const retreat = stage === 'roll' && (this.move === 'rush' ||
        (this.move === 'stamp' && this.distance < 4 + stampRadius));
      this.dashDir = axis || (retreat ? -1 : 1);
      this.dash = dashDuration;
      this.cooldown = .68;
      this.velocity = 0;
    }
  }

  parry() {
    if (this.move !== 'rush' || this.attempted) return;
    this.attempted = true;
    this.guard = this.parryTime;
  }

  prepare(hits, followUp, hard) {
    this.afterStamp = followUp && this.move === 'stamp';
    this.returnWindow=hard ? .22 : .34;
    this.sequence = (hard ? hardMode : normal)[hits];
    this.index = followUp ? this.index+1 : 0;
    this.move = this.sequence[this.index];
    this.parried = this.attempted = this.imminent = false;
    this.guard = 0;
    this.parryTime = hard ? .28 : .42;
    if (this.move === 'stamp') {
      this.mark = this.x;
      return hard ? 1.17 : 1.52;
    }
    if (this.move === 'rush') {
      // The windup commits to a target. At close range the Terms throws
      // a short punch instead of dragging the player across the ring.
      this.rushStart = this.bossX;
      this.rushLimit = Math.max(edge+1.4,this.x-1.1);
      this.windup = hard ? .69 : .88;
      this.rushDuration = this.windup + .47;
      return this.rushDuration;
    }
    this.windup = followUp ? .97 : .62;
    this.origin = this.projectileX = this.bossX - 1.78;
    this.speed = (followUp ? 8.2 : 6.6 + hits * .74) * (hard ? 1.14 : 1);
    return this.flightTime;
  }

  step(dt, stage, t, blocked) {
    const playing = canMove(stage);
    if (stage === 'roll' && this.move === 'rush') {
      const p = Math.max(0, Math.min(1,(t-this.windup)/.47));
      this.bossX = this.rushStart + (this.rushLimit + rushReach - this.rushStart)*p*p*(3-2*p);
    } else if (stage === 'strike' || stage === 'late' || stage === 'hit') {
      // Let the boss retreat. The player keeps the ground they gained.
      if (stage !== 'strike' || t > .26) this.bossX += (4-this.bossX)*(1-Math.exp(-dt*9));
    }
    if (!playing) this.dash = this.jumpBuffer = 0;
    this.cooldown = Math.max(0,this.cooldown-dt);
    const guardDt = stage === 'roll' && this.move === 'rush' ? dt-Math.max(0,t-this.rushDuration) : dt;
    this.guard = Math.max(0,this.guard-guardDt);
    this.landing = Math.max(0,this.landing-dt);
    const airborne = this.jump > 0;
    this.jump = Math.max(0, this.jump - dt);
    const landed = airborne && !this.jump;
    if (landed) this.landing = .18;
    if (this.jumpBuffer > 0 && !this.jump) this.jump = jumpDuration;
    this.jumpBuffer = Math.max(0,this.jumpBuffer-dt);
    const air = this.air;
    this.y = 8.4 * air * (1 - air);
    const duck = playing && !this.jump && this.held.has('duck');
    this.crouch += (Number(duck) - this.crouch) * (1 - Math.exp(-dt * 25));

    // Integrate the ramp analytically so the same input gives the same
    // displacement at 30 and 120 Hz. Quick taps survive between frames.
    const axis = Number(this.held.has('right')) - Number(this.held.has('left'));
    const input = playing ? axis || this.tap || 0 : 0;
    this.tap = 0;
    const before = this.x;
    const burst = Math.min(this.dash,dt);
    if (burst > 0) {
      this.x += this.dashDir * (dashTravel(this.dash)-dashTravel(this.dash-burst));
      this.dash -= burst;
    }
    const target = input * speed * (duck ? .48 : 1);
    const rate = !input ? 34 : input*this.velocity < 0 ? 42 : 26;
    const dv = (target-this.velocity)*(1-Math.exp(-rate*(dt-burst)));
    this.x += target*(dt-burst) - dv/rate;
    this.velocity += dv;
    // Only an unblocked hit takes ground away from the fighter.
    if (stage === 'hit' && !blocked) this.x -= .82*(Math.exp(-10*(t-dt))-Math.exp(-10*t));
    const charging = this.move === 'rush' && (stage === 'roll' || stage === 'object');
    const right = charging ? this.rushLimit+1.1 : Math.min(0,this.bossX-3.45);
    const limited = Math.max(edge,Math.min(right,this.x));
    if (limited !== this.x) this.velocity = 0;
    this.x = limited;

    const travel = this.x-before;
    const groundStep = !burst && !airborne && !this.jump;
    const effort = groundStep && dt ? Math.min(1,Math.abs(travel)/(dt*speed)) : 0;
    this.gait += (Math.min(1,effort*1.7)-this.gait)*(1-Math.exp(-dt*20));
    this.lean += (Math.sign(travel)*effort-this.lean)*(1-Math.exp(-dt*15));
    const prior = this.stride;
    if (groundStep) this.stride += travel/strideLength;
    const planted = Math.floor(prior*2) !== Math.floor(this.stride*2) && effort > .25;
    return landed || planted;
  }

  resolve(t, duration) {
    if (this.move === 'rush') {
      this.imminent = duration - t <= this.parryTime;
      if (t < duration) return;
      // Include the part of this frame before impact when checking the guard.
      this.parried = !this.safe && this.attempted && this.guard > 0;
      return this.safe || this.parried ? 'clear' : 'hit';
    }
    if (this.move === 'stamp') {
      if (t < duration) return;
      return Math.abs(this.x - this.mark) < stampRadius ? 'hit' : 'clear';
    }
    this.projectileX = this.origin - Math.max(0, t - this.windup) * this.speed;
    const gap = this.projectileX - this.x;
    this.imminent = gap / this.speed + Math.max(0, this.windup - t) < .73;
    if (gap < -clearance) return 'clear';
    if (gap <= clearance && (this.move === 'low' ? this.y < .95 : this.y > 0 || this.crouch < .56)) return 'hit';
  }
}
