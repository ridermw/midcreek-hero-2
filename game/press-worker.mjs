import { mill } from './mill.mjs';

self.onmessage = ({data:{pitch,kinds}}) => {
  const plates=Array.from(mill(pitch,kinds));
  self.postMessage(plates,plates.flatMap(p => [p.albedo.buffer,p.normal.buffer,p.orm.buffer]));
};
