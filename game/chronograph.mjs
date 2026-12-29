import { gridDown } from './squall.mjs';

// The recorder supplies the running clock, but a plant, storm or drill can
// stop, skip or advance independently. Zero is a valid reading on each.
export function readChronograph(state,job,time,out={}) {
  const {plant,storm,grid,phase,elapsed}=state;
  const standby=!elapsed && (phase==='ready'||phase==='route');
  const value=plant?.time ?? storm?.time ?? grid?.drill?.seconds ??
    (grid||standby ? time : elapsed??time);
  out.whole=Math.floor(value);
  out.angle=-((state.reduced?out.whole:value)%60)*Math.PI/30;

  const source=plant??storm??grid;
  const backup=plant ? plant.shed||gridDown(plant)||!plant.sites[2].step :
    source ? source.power<.5 : job.type==='power'&&!state.step&&phase!=='clear'&&phase!=='done';
  const trip=plant?.trip||plant?.alert>=2||phase==='lost'||storm?.phase==='lost'||
    grid?.phase==='tripped'||grid?.phase==='locked';
  // In a normal call the strip is a feed indicator, not an invented battery.
  out.bars=source?Math.ceil(source.charge/20):backup?1:5;
  out.tint=trip||!out.bars?0xff6652:backup||plant?.alert||out.bars===1?0xffba49:0x84ffe1;
  return out;
}
