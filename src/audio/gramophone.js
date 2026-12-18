// Billing Active. Quarter-note positions match scripts/gramophone.py.
const BPM=128;
const cues = [
  [0, 'Billing active.'],
  [2.7, ''],
  [4, 'Access revoked.'],
  [6.8, ''],
  [21.5, 'Four-oh-three!'],
  [24, '']
];

export function gramophone(audio, label) {
  let buffer, current, last;
  function stop() {
    if(!current) return;
    const {gain,source}=current;
    current=last=null;
    label.hidden=true;
    if(source) {
      const now=audio.ctx.currentTime;
      gain.gain.setTargetAtTime(0,now,.04);
      source.stop(now+.22);
    }
  }

  async function play() {
    if(current) return;
    audio.ensureContext();
    const ctx=audio.ctx;
    const take=current={};
    if(ctx) {
      try {
        if(!buffer) {
          const response=await fetch('/assets/audio/billing-active.mp3');
          if(!response.ok) throw Error(response.status);
          buffer=await ctx.decodeAudioData(await response.arrayBuffer());
        }
        // A plea or a second click can interrupt the download.
        if(current!==take) return;
        const gain=take.gain=ctx.createGain();
        gain.gain.value=.34;
        gain.connect(audio.master);
        const source=take.source=ctx.createBufferSource();
        source.buffer=buffer;
        source.connect(gain);
        source.onended=()=>{
          source.disconnect();
          gain.disconnect();
          if(current===take) {
            current=last=null;
            label.hidden=true;
          }
        };
        take.start=ctx.currentTime;
        source.start(take.start);
        return;
      } catch(error) {
        console.warn('Gramophone audio unavailable. Continuing with lyrics.',error);
      }
    }
    take.start=performance.now()/1000;
  }

  // Use the record's clock for both the dancers and captions. A background
  // tab or a slow frame must not leave them a verse behind.
  function beat() {
    if(current?.start==null) return null;
    const now=current.source ? audio.ctx.currentTime : performance.now()/1000;
    const position=(now-current.start)*BPM/60;
    if(position>=34) {
      stop();
      return null;
    }
    let cue=cues[0];
    for(const next of cues) {
      if(next[0]>position) break;
      cue=next;
    }
    if(last!==cue) {
      label.textContent=cue[1];
      label.hidden=!cue[1];
      last=cue;
    }
    return position;
  }

  return {play,stop,beat,get active(){return !!current;}};
}
