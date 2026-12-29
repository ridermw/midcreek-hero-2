// Read only the rendered hall, directly after a draw. No device, screen,
// microphone or OS capture. The scratch canvas fixes the encoder size even
// if a phone rotates during a replay.
export function replayCapture(el,recorder,request) {
  const still=el('still'),clip=el('clip'),note=el('captureNote'),save=el('saveClip');
  const formats=['video/mp4;codecs=avc1.4d0028','video/webm;codecs=vp8','video/mp4'];
  const mime=globalThis.MediaRecorder?.isTypeSupported&&HTMLCanvasElement.prototype.captureStream&&
    formats.find(type=>MediaRecorder.isTypeSupported(type));
  clip.hidden=!mime;
  const idle=mime?'Silent clip from playhead · up to 18 s':'Save a frame without the controls';
  note.textContent=idle;
  let pending=false,take,version=0;

  function clearSave() {
    if(!save.hidden)URL.revokeObjectURL(save.href);
    save.hidden=true;
    save.removeAttribute('href');
    clip.hidden=!mime;
    note.textContent=idle;
  }

  function finish(discard=false) {
    const current=take;
    if(!current)return;
    take=null;
    current.discard=discard;
    clearTimeout(current.stop);
    if(current.encoder.state!=='inactive')current.encoder.stop();
    for(const track of current.stream.getTracks())track.stop();
    clip.textContent='Make clip';
    clip.disabled=!discard;
    if(!discard)note.textContent='Finishing clip…';
  }

  function close() {
    version++;
    pending=false;
    finish(true);
    still.disabled=clip.disabled=false;
    clearSave();
  }

  function start() {
    if(take){finish();return}
    clearSave();
    const canvas=el('hall'),out=document.createElement('canvas');
    const scale=Math.min(1,1920/Math.max(canvas.width,canvas.height),1080/Math.min(canvas.width,canvas.height));
    out.width=Math.max(2,2*Math.floor(canvas.width*scale/2));
    out.height=Math.max(2,2*Math.floor(canvas.height*scale/2));
    const ctx=out.getContext('2d',{alpha:false});
    let stream;
    try {
      stream=out.captureStream(30);
      const encoder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:7000000});
      const current={encoder,stream,ctx,out,last:-Infinity,version,discard:false};
      const chunks=[];
      encoder.ondataavailable=({data})=>{if(data.size)chunks.push(data)};
      encoder.onerror=()=>{
        if(current.version!==version||current.discard)return;
        finish(true);
        note.textContent='Clip unavailable. Try a still frame.';
        clip.disabled=false;
      };
      encoder.onstop=()=>{
        if(current.discard||current.version!==version)return;
        clip.disabled=false;
        if(!chunks.length){note.textContent='No frames recorded.';return}
        const type=encoder.mimeType||mime;
        const suffix=type.includes('mp4')?'mp4':'webm';
        save.download='Cel-Shift.'+suffix;
        save.textContent='Save '+suffix.toUpperCase();
        save.href=URL.createObjectURL(new Blob(chunks,{type}));
        save.hidden=false;
        clip.hidden=true;
        note.textContent='Clip ready · local and silent';
        save.focus({preventScroll:true});
      };
      encoder.start();
      take=current;
      current.stop=setTimeout(()=>finish(),18000);
      clip.textContent='Finish';
      note.textContent='Recording the hall · no sound';
      if(!recorder.playing)recorder.play();
      request();
    } catch {
      if(stream)for(const track of stream.getTracks())track.stop();
      clip.disabled=true;
      note.textContent='Clip unavailable. Try a still frame.';
    }
  }

  function draw() {
    if(pending) {
      pending=false;
      const mark=version;
      el('hall').toBlob(blob=>{
        if(mark!==version)return;
        still.disabled=false;
        if(!blob){note.textContent='Frame unavailable.';return}
        const link=document.createElement('a');
        link.download='Cel-Shift.png';
        link.href=URL.createObjectURL(blob);
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      });
    }
    if(!take)return;
    const now=performance.now();
    if(now-take.last>=32||!recorder.playing) {
      const {ctx,out}=take;
      ctx.drawImage(el('hall'),0,0,out.width,out.height);
      take.last=now;
    }
    if(!recorder.playing)finish();
  }
  still.onclick=()=>{pending=still.disabled=true;request()};
  clip.onclick=start;
  save.onclick=()=>{
    clip.hidden=false;
    save.hidden=true;
    const url=save.href;
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    note.textContent=idle;
  };
  return {draw,close};
}
