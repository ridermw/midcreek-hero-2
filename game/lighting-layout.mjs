export const floorField={x:-7.6,z:-5.4,span:17.6,depth:11.6,width:528,height:348};
export const fittingHeight=3.934;
export const rows=[-4.64,-2.32,0,2.32,4.64];
export const runs=Array.from({length:6},(_,i)=>{
  const left=-9.6+i*3.28;
  return [Math.max(-7.46,left),Math.min(9.5,left+3.06)];
});
export const westSun=[-1,.447,.173];

// Older ballasts alternate with newer high-output strips. The offline
// transfer and the two luminous faces of a fitting share these values.
export function tubeColor(row,run,side) {
  const factor=[.90,1,.73,1.04,.82,.98][(run+(row+2)*4)%6];
  const source=rows[row+2]+side*.082<0?[8.91,9.9,10.83]:[10.49,9.79,8.32];
  return source.map(channel=>channel*factor);
}
