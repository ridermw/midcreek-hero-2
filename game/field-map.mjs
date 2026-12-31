import { bounds, boxes, placeAt, sites } from './aisle-layout.mjs';
import { consult, name, position, station } from './fieldwork.mjs';
import { report } from './field-route.mjs';

export const itinerary=s=>[...Object.keys(s.aisle.tickets),'stock','dbd','green','cart','bench','far','east','home'];
export const address=key=>key==='cart'?'CART':sites[key]?.id;

export function mapLegend(s) {
  const me=position(s),p=position(s.partner),cart=s.aisle.cart;
  const compass=['N','NE','E','SE','S','SW','W','NW'];
  const here=compass[(Math.round(s.hero.yaw*4/Math.PI)%8+8)%8];
  return `Blue: ${name(s)} · ${placeAt(me.x,me.z)}, facing ${here}. Mint: ${name(s.partner)} · ${placeAt(p.x,p.z)}. Gold: cart · ${placeAt(cart.x,cart.z)} · ${cart.items.length}/4.`;
}

export function description(s,key) {
  const a=s.aisle,t=a.tickets[key],site=sites[key];
  if(key==='cart')return `Field cart · ${a.cart.items.length}/4 · ${a.cart.items.join(', ')||'empty'}`;
  if(!site)return 'Choose a service side, or close the map to explore.';
  if(key==='home'||key==='east')return `${site.id} · ${site.label}`;
  const approach=site.side>0?'south face':site.side<0?'north face':key==='stock'?'east shelf':'west bench';
  return `${site.id} · ${site.zone} · ${approach} · ${t?consult(s,key):site.label}`;
}

export function workList(s) {
  return itinerary(s).map(key=>{
    const t=s.aisle.tickets[key],site=sites[key];
    const label=key==='cart'?'Field cart':`${site.id} · ${site.label}`;
    const need=t?.part??(key==='tray'?'Two people':key==='cable'?'4 links':key==='fan'?'Rising':'Local');
    const urgency=key==='fan'?'Rising':t?.part?'Offline':key==='cable'?'Link down':'Stable';
    const status=t?.done?'Resolved':t?.service?'Return pending':t?.owner==='partner'?name(s.partner):
      t?`${key==='fan'?'Filter check':need} · ${site.side===1?'South':'North'} · ${urgency}`:site?.zone??'Park / transfer';
    return {key,label,status,style:t?.done?'solved':t?.part?'return':key==='catch'?'basic':''};
  });
}

export function drawPlan(canvas,s,zoom) {
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const a=s.aisle,me=position(s),pin=a.selected,recap=report(s);
  const scale=Math.min((w-48)/(bounds.x1-bounds.x0),(h-48)/(bounds.z1-bounds.z0))*zoom;
  const target=pin?station(s,pin):me;
  const centerX=zoom>1?(target.x+me.x)/2:0,centerZ=zoom>1?(target.z+me.z)/2:0;
  const x=n=>w/2+(n-centerX)*scale,z=n=>h/2+(n-centerZ)*scale;
  const rect=(b,color)=>{
    c.fillStyle=color;c.fillRect(x(b.x0),z(b.z0),(b.x1-b.x0)*scale,(b.z1-b.z0)*scale);
  };
  const text=(value,u,v,color='#ceedf3',size=17)=>{
    c.fillStyle=color;c.font=`bold ${size}px ui-monospace, monospace`;c.textAlign='center';
    c.fillText(value,x(u),z(v)+size*.34);
  };
  c.fillStyle='#091922';
  c.fillRect(0,0,w,h);
  rect(bounds,'#1c3541');
  for(const box of boxes) {
    rect(box,({old:'#70624f',dense:'#33576c',quiet:'#41555d',original:'#286c72'})[box.style]??'#81949a');
    if(box.row){
      const n=v=>box.row+String(v).padStart(2,'0');
      text(zoom>1?`${n(box.first)} → ${n(box.last)}`:box.row,(box.x0+box.x1)/2,(box.z0+box.z1)/2);
    }
  }
  if(zoom===1){
    for(const [title,u,v] of [['OLD BANK',-13,-6.8],['COMMISSIONING',1,-15.45],['NEW BANK',14.5,6.5],
      ['BRIDGE',9.3,-6.8],['STORAGE',-3.1,7.15],['SERVICE SPINE',5,1.78],['N ↑',19,-16.2]])
      text(title,u,v,'#93b6c3',16);
  }
  if(recap)for(const [i,track] of a.trails.entries()){
    c.beginPath();
    track.points.forEach((p,n)=>n?c.lineTo(x(p.x),z(p.z)):c.moveTo(x(p.x),z(p.z)));
    c.strokeStyle=i?'#74e7c7':'#7acaff';c.lineWidth=3;c.stroke();
  }
  for(const k of itinerary(s)){
    if(k==='cart')continue;
    const site=sites[k],t=a.tickets[k],at=station(s,k);
    const u=x(at.x),v=z(at.z),marked=k===pin;
    c.strokeStyle=t?.done?'#84ffb8':t?.part?'#ff8973':'#ffda7e';
    c.beginPath();c.moveTo(u,v);c.lineTo(x(site.x),z(site.z));c.lineWidth=3;c.stroke();
    c.beginPath();c.arc(u,v,marked?10:5,0,Math.PI*2);c.fillStyle=c.strokeStyle;c.fill();
    if(marked||recap?.highlights.includes(k)){c.lineWidth=2;c.strokeStyle='white';c.arc(u,v,15,0,Math.PI*2);c.stroke()}
    if(zoom>1||marked)text(site.id,at.x,at.z+(site.side||1)*25/scale,'#fff',18);
  }
  const cart=a.cart;
  c.fillStyle='#ffc651';c.fillRect(x(cart.x)-8,z(cart.z)-8,16,16);
  for(const p of [s.partner,s]){
    const at=position(p);
    c.save();c.translate(x(at.x),z(at.z));c.rotate(p.hero.yaw);
    c.beginPath();c.moveTo(0,-17);c.lineTo(11,12);c.lineTo(0,7);c.lineTo(-11,12);c.closePath();
    c.fillStyle=p===s?'#50baff':'#67ffbd';c.fill();c.strokeStyle='#071a25';c.lineWidth=2;c.stroke();c.restore();
  }
}
