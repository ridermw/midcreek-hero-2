import stems from './stems.bin?url&inline';
import pickup from './pickup.bin?url&inline';
import install from './install.bin?url&inline';
import remove from './remove.bin?url&inline';
import putBack from './return.bin?url&inline';
import recycle from './recycle.bin?url&inline';

// Vite and the standalone esbuild loader both supply data URLs, even on file:.
function unpack(url) {
  const base64=url.slice(url.indexOf(',')+1);
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64).buffer;
  const text=atob(base64), bytes=new Uint8Array(text.length);
  for (let i=0;i<text.length;i++) bytes[i]=text.charCodeAt(i);
  return bytes.buffer;
}

export async function decodeWorkshop(context) {
  const clips=Object.create(null);
  const urls={stems,pickup,install,remove,return:putBack,recycle};
  await Promise.all(Object.entries(urls).map(async ([name,url])=>{
    try {
      clips[name]=await context.decodeAudioData(unpack(url));
    } catch {
      // A device without native FLAC can still play the PCM part contacts.
      console.warn(`Workshop: cannot decode ${name}.`);
    }
  }));
  return clips;
}
