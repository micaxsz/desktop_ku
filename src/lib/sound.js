// Bunyi chiptune sederhana pakai gelombang kotak (square wave).
let ctx;

export function chip(notes, type = 'square', volume = 0.06) {
  ctx ??= new AudioContext();
  let t = ctx.currentTime;
  for (const [freq, dur] of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
    t += dur;
  }
}

export const meow = () => chip([[880, 0.06], [1046, 0.05], [698, 0.12]]);
export const purr = () => chip([[110, 0.07], [98, 0.07], [110, 0.07], [98, 0.09]], 'triangle', 0.1);
export const chomp = () => chip([[240, 0.04], [180, 0.05]], 'square', 0.04);
export const happy = () => chip([[660, 0.07], [880, 0.07], [1320, 0.14]]);
