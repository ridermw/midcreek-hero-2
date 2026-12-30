export const floorField={x:-7.6,z:-5.4,span:17.6,depth:11.6,width:528,height:348};
export const fittingHeight=3.934;
export const tubeRange=16;
export const supplyBays=[-4,-2,0,2];
export const galleryInset=.126;
export const rows=[-4.64,-2.32,0,2.32,4.64];
export const runs=Array.from({length:6},(_,i)=>{
  const left=-9.6+i*3.28;
  return [Math.max(-7.46,left),Math.min(9.5,left+3.06)];
});
export const westSun=[-1,.447,.173];

// Cool supply side, warm maintenance side. The two lamps above the
// rack line straddle the split, including in the offline light transfer.
export function tubeColor(row,run,side) {
  const factor=[.91,1,.76,1.04,.85,.98][(run+(row+2)*4)%6];
  const source=rows[row+2]+side*.082<0?[9.25,12.41,14.65]:
    row===1?[15.05,13.97,11.6]:[12.84,12.67,11.33];
  return source.map(channel=>channel*factor);
}
