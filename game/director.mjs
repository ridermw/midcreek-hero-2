import { cutAt, returnAt } from './squall.mjs';

// Build once from the bounded recorder. Choose the shot before the action,
// not when a render happens to notice a new state. No new simulation clock.
export const westWindow=7,returnRun=8;
const follow=0,side=1,visor=3,detail=4,crew=5,lead=6;

export function editTake(count,read) {
  const first=read(0),last=read(count-1);
  const cues=[];
  function cue(t,view,priority) {
    cues.push({at:Math.max(first.t,t),view,priority});
  }
  const wide=first.partner?crew:follow;
  cue(first.t,wide,0);
  for(let i=1;i<count;i++) {
    const a=read(i-1),b=read(i),t=b.t;
    const p=b.plant;
    if(p?.squall&&!p.untimed&&!b.reduced) {
      if(a.plant.time<cutAt&&p.time>=cutAt&&p.time<returnAt&&!p.trip) {
        cue(t-.92,westWindow,10);
        cue(t+1.19,b.partner?crew:follow,7);
      }
      if(a.plant.time<returnAt&&p.time>=returnAt&&!p.trip)cue(t-.46,returnRun,10);
    }
    if(b.partner?.phase==='work'&&a.partner?.phase!=='work')cue(t-.18,lead,5);
    if(b.hero?.pushing&&!a.hero?.pushing)cue(t+.16,detail,3);
    if(b.hero?.hit!==a.hero?.hit&&b.hero?.contact==='crew')cue(t-.51,crew,5);
    if(b.wash?.strike&&!a.wash?.strike&&b.jobs[b.index][0]==='coolant')cue(t-.34,detail,4);
    if(b.phase===a.phase)continue;
    if(b.phase==='work') {
      const fire=b.jobs[b.index][0]==='fire';
      cue(t-.09,fire&&b.step?follow:b.step?visor:detail,6);
    } else if(b.phase==='walk')cue(t+.16,b.partner?crew:side,2);
    else if(b.phase==='repair')cue(t-.26,b.partner?crew:follow,1);
    else if(b.phase==='done'||b.phase==='clear'||b.phase==='lost')cue(t,wide,3);
  }
  // Keep the strongest beat where two would otherwise produce a jump cut.
  const shots=[];
  for(const candidate of cues.sort((a,b)=>b.priority-a.priority||a.at-b.at)) {
    if(candidate.at>last.t||shots.some(shot=>Math.abs(candidate.at-shot.at)<1.2))continue;
    shots.push(candidate);
  }
  shots.sort((a,b)=>a.at-b.at);
  return t=>{
    let shot=shots[0];
    for(const next of shots) {
      if(next.at>t)break;
      shot=next;
    }
    return shot.view;
  };
}
