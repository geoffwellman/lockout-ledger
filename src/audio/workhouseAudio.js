import { queueLine,exchange } from '../world/queueLines.js';
/**
 * Workhouse 403 — Master Voice, Automaton DSP, Cathedral Reverb & Foley SFX Engine
 * Combines studio ElevenLabs MP3 character lines (routed through custom Web Audio
 * Cast-Iron Megaphone / Sub-Octave Automaton / Spatial Whisper buses + Cathedral Convolver)
 * with 12 tactile procedural foley & mechanical sound effects.
 */

// Later dialogue is already fetched on demand by playVoice.
const VOICE_IDS = ['plea_act1', 'overseer_act1_deny'];

export class WorkhouseAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbNode = null;
    this.noiseBuffer = null;
    this.barrierHumGain = null;

    this.rawVoiceBytes = new Map();
    this.voiceBuffers = new Map();
    this.activePlayerNodes = [];
    this.activeOverseerNodes = [];
    this.activeTimers = [];

    this.droneStarted = false;
    this.muted = false;
    this.stepCounter = 0;
    this.nextWhisper = 0;
    this.answer = null;
    this.whisperNodes = [];
    this.whisperVersion = 0;
  }

  /**
   * Pre-fetches studio MP3 voice bytes during asset boot (before AudioContext user gesture).
   */
  async preloadVoices(onProgress = () => {}) {
    let loaded = 0;
    await Promise.all(
      VOICE_IDS.map(async (id) => {
        try {
          const res = await fetch(`/assets/audio/voices/${id}.mp3`);
          if (res.ok) {
            const buf = await res.arrayBuffer();
            this.rawVoiceBytes.set(id, buf);
          }
        } catch {}
        loaded++;
        onProgress(loaded / VOICE_IDS.length);
      })
    );
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.decodePendingVoices();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.68;

    // Gentle master compressor so layered voices + organ + shockwaves never clip
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.18;

    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    this.noiseBuffer = this.buildNoiseBuffer(2.0);
    this.reverbNode = this.buildCathedralConvolver(2.45);
    const revReturn = this.ctx.createGain();
    revReturn.gain.value = 0.75;
    this.reverbNode.connect(revReturn);
    revReturn.connect(this.master);

    this.startAmbientSoundscape();
    this.decodePendingVoices();
  }

  async decodePendingVoices() {
    if (!this.ctx || this.rawVoiceBytes.size === 0) return;
    const entries = [...this.rawVoiceBytes.entries()];
    this.rawVoiceBytes.clear();

    await Promise.all(
      entries.map(async ([id, raw]) => {
        if (this.voiceBuffers.has(id)) return;
        try {
          const decoded = await this.ctx.decodeAudioData(raw.slice(0));
          this.voiceBuffers.set(id, decoded);
        } catch {}
      })
    );
  }

  toggleMute() {
    this.ensureContext();
    this.muted = !this.muted;
    if (this.muted) this.stopQueueVoices();
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0.0 : 0.68, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  buildNoiseBuffer(seconds = 2.0) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  buildCathedralConvolver(duration = 2.4) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, len, rate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Early iron-wall reflections + smooth gothic nave decay
        const early = i < rate * 0.045 && i % 380 < 12 ? 0.45 : 0;
        const env = Math.pow(1 - t, 2.7);
        data[i] = ((Math.random() * 2 - 1) * 0.65 + early) * env;
      }
    }

    const conv = this.ctx.createConvolver();
    conv.buffer = impulse;
    return conv;
  }

  stopGroup(list) {
    while (list.length > 0) {
      const s = list.pop();
      try {
        s.stop();
      } catch {}
    }
  }

  /**
   * Plays a studio ElevenLabs character voice line through the matching character DSP bus!
   * @param {string} id - Clip ID in `VOICE_IDS`
   * @param {{ bus?: 'player' | 'overseer' | 'overseer_vip' | 'whisper', delayMs?: number, pan?: number }} opts
   */
  playVoice(id, { bus = 'overseer', delayMs = 0, pan = 0, queue } = {}) {
    this.ensureContext();
    if (!this.ctx || this.muted) {
      if (queue) this.onQueueCaption?.(queue);
      return;
    }
    if(bus==='whisper' && !queue)return;
    if(bus!=='whisper'){
      this.stopQueueVoices();
      this.nextWhisper=performance.now()+8000+delayMs;
    }
    const version = this.whisperVersion;
    const run = async () => {
      if (this.muted || !this.ctx) return;
      if (!this.voiceBuffers.has(id)) {
        // Attempt on-demand decode if triggered in the first 300ms after click
        try {
          const res = await fetch(`/assets/audio/voices/${id}.mp3`);
          if (res.ok) {
            const arr = await res.arrayBuffer();
            const dec = await this.ctx.decodeAudioData(arr);
            this.voiceBuffers.set(id, dec);
          }
        } catch {}
      }

      const buffer = this.voiceBuffers.get(id);
      // The full takes load on demand. Start their captions after decoding
      // and keep text available if an audio request fails.
      if (queue) {
        if (version !== this.whisperVersion) return;
        this.onQueueCaption?.(queue, buffer?.duration);
      }
      if (!buffer) return;

      const now = this.ctx.currentTime;

      if (bus === 'player') {
        this.stopGroup(this.activePlayerNodes);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;

        const dry = this.ctx.createGain();
        dry.gain.value = 0.96;
        const wet = this.ctx.createGain();
        wet.gain.value = 0.22;

        src.connect(dry);
        src.connect(wet);
        dry.connect(this.master);
        wet.connect(this.reverbNode);

        src.start(now);
        this.activePlayerNodes.push(src);
        return;
      }

      if (bus === 'whisper') {
        // Let the reply overlap only the last syllable of the first take.
        if(!queue.reply)this.stopGroup(this.whisperNodes);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;

        // Keep speech full-band up close. The far side loses some highs
        // and sends more of its signal into the room.
        const air=this.ctx.createBiquadFilter();
        air.type='lowpass';
        air.frequency.value=queue.distant ? 4700 : 12500;
        const panner=this.ctx.createStereoPanner();
        panner.pan.value=pan;
        const dry=this.ctx.createGain(), wet=this.ctx.createGain();
        const level=id==='whisper_1' ? 1.23 : id==='plea_act2' ? .68 : .9;
        dry.gain.value=level*(queue.distant ? .44 : .89);
        wet.gain.value=level*(queue.distant ? .29 : .13);
        const {offset,duration}=queue.take;
        const length=duration || buffer.duration;
        const fade=this.ctx.createGain();
        fade.gain.setValueAtTime(0,now);
        fade.gain.linearRampToValueAtTime(1,now+.012);
        fade.gain.setValueAtTime(1,now+length-.05);
        fade.gain.linearRampToValueAtTime(0,now+length);
        src.connect(fade).connect(air).connect(panner);
        panner.connect(dry).connect(this.master);
        panner.connect(wet).connect(this.reverbNode);
        this.whisperNodes.push(src);
        queue.actor.speaking=length;
        if(this.answer?.first===queue.actor){
          this.answer.second.listening=length;
          this.nextWhisper=this.answer.at=performance.now()+length*1000-180;
        }
        src.start(now,offset,length);
        return;
      }

      // OVERSEER CAST-IRON AUTOMATON MEGAPHONE + SUB-HARMONIC DOUBLER + CATHEDRAL REVERB!
      this.stopGroup(this.activeOverseerNodes);
      this.playIntercomClick();

      const isVip = bus === 'overseer_vip';
      const mainSrc = this.ctx.createBufferSource();
      mainSrc.buffer = buffer;
      mainSrc.playbackRate.value = isVip ? 1.0 : 0.95;

      // Sub-harmonic iron chest layer (-3.5 semitones)
      const subSrc = this.ctx.createBufferSource();
      subSrc.buffer = buffer;
      subSrc.playbackRate.value = isVip ? 0.89 : 0.81;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 135;

      // Victorian brass horn resonance peak
      const horn = this.ctx.createBiquadFilter();
      horn.type = 'peaking';
      horn.frequency.value = isVip ? 1350 : 980;
      horn.Q.value = 1.6;
      horn.gain.value = isVip ? 3.5 : 5.5;

      const mainGain = this.ctx.createGain();
      mainGain.gain.value = 0.92;

      const subGain = this.ctx.createGain();
      subGain.gain.value = isVip ? 0.14 : 0.34;

      const dryOut = this.ctx.createGain();
      dryOut.gain.value = 0.88;
      const revSend = this.ctx.createGain();
      revSend.gain.value = 0.56;

      mainSrc.connect(mainGain);
      subSrc.connect(subGain);
      mainGain.connect(hp);
      subGain.connect(hp);
      hp.connect(horn);
      horn.connect(dryOut);
      horn.connect(revSend);

      dryOut.connect(this.master);
      revSend.connect(this.reverbNode);

      mainSrc.start(now + 0.04);
      subSrc.start(now + 0.045);
      this.activeOverseerNodes.push(mainSrc, subSrc);
    };

    if (delayMs > 0) {
      const tid = setTimeout(run, delayMs);
      this.activeTimers.push(tid);
    } else {
      run();
    }
  }

  stopQueueVoices() {
    this.whisperVersion++;
    this.answer = null;
    this.stopGroup(this.whisperNodes);
  }

  playQueueLine(actor,take,distant=false,reply=false) {
    if(!distant){
      this.stopQueueVoices();
      this.nextWhisper=performance.now()+7500;
    }
    if(!take.clip || this.muted)return;
    this.playVoice(take.clip,{bus:'whisper',pan:(distant ? .61 : .22)*Math.sign(actor.pos.x),
      queue:{actor,take,distant,reply}});
  }

  maybePlayQueueWhisper(actor,queue) {
    const now=performance.now();
    if (!this.ctx || this.muted || now<this.nextWhisper) return;
    // Only answer if the listener stayed in earshot of this pair.
    if (this.answer) {
      const {first,second,at,reply}=this.answer;
      this.answer=null;
      if(now-at>900 || (actor!==first && actor!==second))return;
      this.nextWhisper=now+13000;
      first.listening=3.1;
      this.playQueueLine(second,reply??queueLine(second.voice??second.variant,false,true),true,true);
      return;
    }
    const partner=queue.find(o=>o!==actor && !o.isVip && (o.row??o.pos.z)===(actor.row??actor.pos.z));
    const pair=partner && exchange(actor,partner);
    const first=pair?.first??actor,second=pair?.second??partner;
    const take=pair?.opening??queueLine(first.voice??first.variant,false,true);
    const duration=take.duration || this.voiceBuffers.get(take.clip)?.duration || 5.4;
    this.nextWhisper=now+(second ? duration*1000+450 : 11000);
    if(second)this.answer={first,second,at:this.nextWhisper,reply:pair?.reply};
    this.playQueueLine(first,take,true);
  }

  // ==================== CONTINUOUS WORKHOUSE SOUNDSCAPE ====================
  startAmbientSoundscape() {
    if (!this.ctx || this.droneStarted) return;
    this.droneStarted = true;
    this.ambience = this.ctx.createGain();
    this.ambience.connect(this.master);
    const now = this.ctx.currentTime;

    // 1. Deep Workhouse Boiler & Distant Pipe-Organ Pedal (D1 + A1 + D2)
    for (const f of [36.71, 55.0, 73.42]) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = f < 50 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(135, now);
      g.gain.setValueAtTime(0.032, now);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ambience);
      osc.start(now);
    }

    // 2. Gentle Gaslamp Flame Hiss & Furnace Draft (filtered looping white noise)
    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    hiss.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 0.8;
    const hissGain = this.ctx.createGain();
    hissGain.gain.value = 0.012;
    hiss.connect(bp);
    bp.connect(hissGain);
    hissGain.connect(this.ambience);
    hiss.start(now);

    // 3. Proximity 403 Forcefield Hum (modulated dynamically by player distance to counter!)
    const hum1 = this.ctx.createOscillator();
    const hum2 = this.ctx.createOscillator();
    hum1.type = 'sawtooth';
    hum2.type = 'sine';
    hum1.frequency.value = 60;
    hum2.frequency.value = 120.5;
    const humFilter = this.ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 260;
    this.barrierHumGain = this.ctx.createGain();
    this.barrierHumGain.gain.value = 0.002;

    hum1.connect(humFilter);
    hum2.connect(humFilter);
    humFilter.connect(this.barrierHumGain);
    this.barrierHumGain.connect(this.ambience);
    hum1.start(now);
    hum2.start(now);
  }

  softenHall(quiet) {
    this.ambience?.gain.setTargetAtTime(quiet ? .14 : 1, this.ctx.currentTime, .27);
  }

  updateSpatialAmbience(distToCounter = 30, sweepersActive = false) {
    if (!this.ctx || !this.barrierHumGain || this.muted) return;
    const proximity = Math.max(0, 1 - distToCounter / 16);
    const target = 0.002 + proximity * proximity * 0.042 + (sweepersActive ? 0.012 : 0);
    this.barrierHumGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  // ==================== 12 TACTILE PROCEDURAL FOLEY & MECHANICAL SFX ====================

  playIntercomClick() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.032);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.038);
  }

  playUiBrassClick() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1920, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.04);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /**
   * Heavy Cast-Iron Deadbolt Slide + Creaking Hinges + Cathedral Thud when entering the Hall!
   */
  playIronDoorUnbolt() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Metallic bolt scrape (filtered noise)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, now);
    bp.frequency.linearRampToValueAtTime(420, now + 0.28);
    bp.Q.value = 3.5;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    ng.connect(this.reverbNode);
    noise.start(now);
    noise.stop(now + 0.32);

    // 2. Heavy iron latch clunk + cathedral thud
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(125, now + 0.16);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.62);
    sg.gain.setValueAtTime(0.32, now + 0.16);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    sub.connect(sg);
    sg.connect(this.master);
    sg.connect(this.reverbNode);
    sub.start(now + 0.16);
    sub.stop(now + 0.68);
  }

  /**
   * Cobblestone / VIP Velvet Footsteps + Subtle Hollow Brass Bowl Clink!
   */
  playFootstep({ sprint = false, crouch = false, vipCarpet = false } = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.stepCounter++;

    const vol = crouch ? 0.045 : sprint ? 0.115 : 0.08;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const startFreq = vipCarpet ? 66 : 96 + (this.stepCounter % 2) * 14;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(vipCarpet ? 28 : 36, now + 0.085);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.095);

    // Cobble grit click (omitted on plush VIP velvet carpet!)
    if (!vipCarpet && this.noiseBuffer) {
      const grit = this.ctx.createBufferSource();
      grit.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(vol * 0.35, now);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      grit.connect(hp);
      hp.connect(gg);
      gg.connect(this.master);
      grit.start(now);
      grit.stop(now + 0.045);
    }

    // Subtle hollow tarnished-brass bowl ring every 2nd step
    if (this.stepCounter % 2 === 0) {
      const clink = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      clink.type = 'sine';
      clink.frequency.setValueAtTime(1180 + (this.stepCounter % 3) * 45, now + 0.02);
      cg.gain.setValueAtTime(0.016, now + 0.02);
      cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);
      clink.connect(cg);
      cg.connect(this.master);
      clink.start(now + 0.02);
      clink.stop(now + 0.15);
    }
  }

  playBowlRaiseClink() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    for (const [f, amp, dec] of [
      [820, 0.065, 0.28],
      [1385, 0.045, 0.22],
      [2190, 0.025, 0.16]
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dec);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + dec + 0.02);
    }
  }

  // Short, uneven bursts of fibres breaking as the two gloves pull apart.
  playPaperTear() {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, now);
    filter.frequency.exponentialRampToValueAtTime(4900, now + .34);
    const level = this.ctx.createGain();
    level.gain.setValueAtTime(0, now);
    for (let i=0; i<17; i++) {
      const t = now + i*.02;
      level.gain.linearRampToValueAtTime(.18+.09*Math.sin(i*4), t+.005);
      level.gain.linearRampToValueAtTime(.032, t+.019);
    }
    level.gain.linearRampToValueAtTime(0, now+.36);
    noise.connect(filter).connect(level).connect(this.master);
    noise.start(now);
    noise.stop(now+.37);
  }

  // A flash of paper catching fire, then the low draught through the bars.
  playPaperBurn() {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3100, now);
    filter.frequency.exponentialRampToValueAtTime(175, now + .58);
    const level = this.ctx.createGain();
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(.19, now + .045);
    level.gain.exponentialRampToValueAtTime(.001, now + .67);
    noise.connect(filter).connect(level).connect(this.master);
    noise.start(now);
    noise.stop(now + .7);
  }

  playCrouchRustle(isCrouching = true) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isCrouching ? 900 : 520, now);
    bp.frequency.exponentialRampToValueAtTime(isCrouching ? 420 : 980, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.16);
  }

  /**
   * Visceral Bureaucratic Rubber-Stamp / Cast-Iron Seal SLAM!
   */
  playStampSlam(isVipGold = false) {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // Impact transient
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = isVipGold ? 2800 : 1600;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      n.connect(lp);
      lp.connect(ng);
      ng.connect(this.master);
      ng.connect(this.reverbNode);
      n.start(now);
      n.stop(now + 0.14);
    }

    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(isVipGold ? 180 : 140, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    tg.gain.setValueAtTime(0.26, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thud.connect(tg);
    tg.connect(this.master);
    thud.start(now);
    thud.stop(now + 0.25);

    if (isVipGold) {
      // Golden wax-seal bell shimmer
      const bell = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      bell.type = 'triangle';
      bell.frequency.setValueAtTime(1174.66, now + 0.02);
      bg.gain.setValueAtTime(0.09, now + 0.02);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      bell.connect(bg);
      bg.connect(this.master);
      bg.connect(this.reverbNode);
      bell.start(now + 0.02);
      bell.stop(now + 0.52);
    }
  }

  /**
   * Sub-bass plasma discharge + crackling electrostatic arc when blasted backward!
   */
  playShockwaveBlast() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const sweep = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(260, now);
    sweep.frequency.exponentialRampToValueAtTime(28, now + 0.58);
    sg.gain.setValueAtTime(0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1200, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.58);

    sweep.connect(lp);
    lp.connect(sg);
    sg.connect(this.master);
    sg.connect(this.reverbNode);
    sweep.start(now);
    sweep.stop(now + 0.64);
  }

  /**
   * Pressurized Steampunk Steam-Hiss + Brass Ratchet Cogwheel Clicks during Crane Extension!
   */
  playPressLatch() {
    if (!this.ctx || this.muted) return;
    const now=this.ctx.currentTime;
    for(const [delay,hz] of [[0,910],[.084,483]]) {
      const t=now+delay;
      const tooth=this.ctx.createOscillator(), level=this.ctx.createGain();
      tooth.type='triangle';
      tooth.frequency.setValueAtTime(hz,t);
      tooth.frequency.exponentialRampToValueAtTime(hz*.55,t+.045);
      level.gain.setValueAtTime(.14,t);
      level.gain.exponentialRampToValueAtTime(.001,t+.085);
      tooth.connect(level);
      level.connect(this.master);
      level.connect(this.reverbNode);
      tooth.start(t);
      tooth.stop(t+.09);
    }
  }

  playHydraulicCraneSequence() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const steam = this.ctx.createBufferSource();
      steam.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.frequency.exponentialRampToValueAtTime(1100, now + 0.85);
      bp.Q.value = 1.8;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.14, now + 0.06);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
      steam.connect(bp);
      bp.connect(sg);
      sg.connect(this.master);
      sg.connect(this.reverbNode);
      steam.start(now);
      steam.stop(now + 0.9);
    }

    // 7 Brass Ratchet Clicks as the crane swings out
    for (let i = 0; i < 7; i++) {
      const t = now + 0.08 + i * 0.11;
      const r = this.ctx.createOscillator();
      const rg = this.ctx.createGain();
      r.type = 'square';
      r.frequency.setValueAtTime(620 + i * 35, t);
      r.frequency.exponentialRampToValueAtTime(210, t + 0.03);
      rg.gain.setValueAtTime(0.065, t);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      r.connect(rg);
      rg.connect(this.master);
      r.start(t);
      r.stop(t + 0.04);
    }
  }

  /**
   * Heavy Inharmonic Cast-Iron Anvil Clang when the Rusty 403 Slab hits the brass counter tray!
   */
  playRustySlabClang() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const partials = [312, 468, 742, 1128, 1690];
    partials.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(f, now);
      const dur = 0.75 / (idx * 0.45 + 1);
      g.gain.setValueAtTime(0.16 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g);
      g.connect(this.master);
      g.connect(this.reverbNode);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    });
  }

  /**
   * Dissonant Victorian Pipe-Organ Diminished Seventh + Harsh Bureaucratic 403 Buzzer
   */
  playDenialOrgan(intensity = 1) {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    this.playShockwaveBlast();

    const now = this.ctx.currentTime;
    const chord = [73.42, 146.83, 174.61, 207.65, 246.94, 293.66];
    const dur = 1.35 + intensity * 0.22;

    for (const freq of chord) {
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 1.004, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1350, now);
      filter.frequency.exponentialRampToValueAtTime(360, now + dur);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.052, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      gain.connect(this.reverbNode);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + dur + 0.02);
      osc2.stop(now + dur + 0.02);
    }

    const buzz = this.ctx.createOscillator();
    const buzzGain = this.ctx.createGain();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(92, now);
    buzz.frequency.setValueAtTime(68, now + 0.14);
    buzzGain.gain.setValueAtTime(0.15, now);
    buzzGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    buzz.connect(buzzGain);
    buzzGain.connect(this.master);
    buzz.start(now);
    buzz.stop(now + 0.42);
  }

  playShardChime(shardIndex = 0) {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const base = [587.33, 698.46, 880.0][shardIndex % 3];
    const partials = [1, 2.0, 2.76, 4.07];

    partials.forEach((ratio, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(base * ratio, now);

      const amp = 0.14 / (idx + 1);
      const decay = 1.15 / (idx * 0.6 + 1);
      gain.gain.setValueAtTime(amp, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + decay);

      osc.connect(gain);
      gain.connect(this.master);
      gain.connect(this.reverbNode);
      osc.start(now);
      osc.stop(now + decay + 0.02);
    });
  }

  playSweeperKnockback() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.36);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(g);
    g.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.4);

    const zap = this.ctx.createOscillator();
    const zg = this.ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(480, now);
    zap.frequency.exponentialRampToValueAtTime(88, now + 0.2);
    zg.gain.setValueAtTime(0.12, now);
    zg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    zap.connect(zg);
    zg.connect(this.master);
    zap.start(now);
    zap.stop(now + 0.24);
  }

  playLadleFakeout() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    this.playHydraulicCraneSequence();

    const now = this.ctx.currentTime;
    const notes = [293.66, 369.99, 440.0, 587.33];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.18);
      g.gain.setValueAtTime(0.001, now + i * 0.18);
      g.gain.linearRampToValueAtTime(0.095, now + i * 0.18 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(g);
      g.connect(this.master);
      g.connect(this.reverbNode);
      osc.start(now + i * 0.18);
      osc.stop(now + 0.92);
    });

    setTimeout(() => {
      this.playRustySlabClang();
      this.playDenialOrgan(2.0);
    }, 950);
  }

  playCloutFanfare() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    this.playHydraulicCraneSequence();

    const now = this.ctx.currentTime;
    const chord = [73.42, 146.83, 185.0, 220.0, 293.66, 369.99];
    const dur = 2.4;

    for (const freq of chord) {
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 1.002, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.05, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      gain.connect(this.reverbNode);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + dur + 0.05);
      osc2.stop(now + dur + 0.05);
    }

    // Sparkling 8-gem crystalline pour into the brass bowl
    const arpeggio = [587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0, 2217.46];
    arpeggio.forEach((f, i) => {
      const t = now + 0.88 + i * 0.095;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(g);
      g.connect(this.master);
      g.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  playPneumaticWhoosh() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.95;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3.2;
    bp.frequency.setValueAtTime(240, now);
    bp.frequency.exponentialRampToValueAtTime(2400, now + 0.55);
    bp.frequency.exponentialRampToValueAtTime(420, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.master);
    gain.connect(this.reverbNode);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playDmTypingTick() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.07);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playDmGhosted() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [392.0, 311.13, 233.08].forEach((f, i) => {
      const t = now + i * 0.16;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playCloutBoostFanfare() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const t = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.master);
      g.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}
