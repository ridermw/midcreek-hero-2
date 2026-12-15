let context;
let enabled=false;

export function toggleSound() {
  if (!enabled) {
    context??=new AudioContext();
    context.resume();
  }
  enabled=!enabled;
  cue('on');
  return enabled;
}

export function cue(event) {
  if (!enabled) return;
  const notes={ on:[440,660], wrong:[220,165], dispatch:[330,494],
    work:[700,830], clear:[523,659,784], done:[523,659,784,1046], lost:[330,247,165] };
  notes[event]?.forEach((hz,i)=>{
    const start=context.currentTime+i*.095;
    const tone=context.createOscillator();
    const gain=context.createGain();
    tone.frequency.value=hz;
    tone.type='triangle';
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(.11,start+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,start+.22);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(start+.23);
  });
}
