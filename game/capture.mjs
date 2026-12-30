import { reelMix } from './reel.mjs';

// Read only the rendered hall, directly after a draw. No device, screen,
// microphone or OS capture. The scratch canvas fixes the encoder size even
// if a phone rotates during a replay.
export function replayCapture(el,recorder,request) {
  const still=el('still'),clip=el('clip'),note=el('captureNote'),save=el('saveClip');
  const formats=['video/mp4;codecs=avc1.4d0028','video/webm;codecs=vp8','video/mp4'];
  const mime=globalThis.MediaRecorder?.isTypeSupported&&HTMLCanvasElement.prototype.captureStream&&
    formats.find(type=>MediaRecorder.isTypeSupported(type));
  const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;
  let soundMime=mime&&Audio?.prototype?.createMediaStreamDestination&&
    ['video/mp4;codecs=avc1.4d0028,mp4a.40.2','video/webm;codecs=vp8,opus'].find(type=>MediaRecorder.isTypeSupported(type));
  const soundOn=()=>el('sound')?.getAttribute('aria-pressed')==='true';
  clip.hidden=!mime;
  let pending=false,take,version=0,idleSound;

  function idle() {
    idleSound=soundOn();
    const mode=idleSound&&soundMime?'Clip with game sound':'Silent clip';
    note.textContent=mime?mode+' from playhead · up to 18 s':'Save a frame without the controls';
  }
  idle();

  function clearSave() {
    if(!save.hidden)URL.revokeObjectURL(save.href);
    save.hidden=true;
    save.removeAttribute('href');
    clip.hidden=!mime;
    idle();
  }

  function closeAudio(current) {
    if(!current.context)return;
    current.cancelResume?.();
    current.track?.stop();
    current.context.close().catch(()=>{});
    current.context=current.mix=current.cancelResume=null;
  }

  function finish(discard=false) {
    const current=take;
    if(!current)return;
    take=null;
    current.discard=discard||!current.encoder;
    clearTimeout(current.stop);
    try {
      if(current.encoder && current.encoder.state!=='inactive')current.encoder.stop();
    } catch {
      current.discard=true;
    }
    for(const track of current.stream.getVideoTracks())track.stop();
    closeAudio(current);
    clip.textContent='Make clip';
    clip.disabled=!current.discard;
    if(current.discard)idle();
    else note.textContent='Finishing clip…';
  }

  function close() {
    version++;
    pending=false;
    finish(true);
    still.disabled=clip.disabled=false;
    clearSave();
  }

  function failed(current) {
    const audio=!!current.mix;
    current.discard=true;
    if(take===current)finish(true);
    // A platform encoder can reject a supported codec after start().
    // Offer a silent retry without starting another take automatically.
    if(audio)soundMime=null;
    note.textContent=audio?'Game sound unavailable. Retry a silent clip.':'Clip unavailable. Try a still frame.';
    clip.disabled=false;
  }

  function record(current,type) {
    const encoder=new MediaRecorder(current.stream,{mimeType:type,videoBitsPerSecond:7000000});
    const chunks=[],withSound=!!current.mix;
    encoder.ondataavailable=({data})=>{if(!current.discard&&data.size)chunks.push(data)};
    encoder.onerror=()=>{
      if(encoder!==current.encoder||current.version!==version||current.discard)return;
      failed(current);
    };
    encoder.onstop=()=>{
      if(encoder!==current.encoder||current.discard||current.version!==version)return;
      if(take===current)finish();
      clip.disabled=false;
      if(!chunks.length){note.textContent='No frames recorded.';return}
      const format=encoder.mimeType||type;
      const suffix=format.includes('mp4')?'mp4':'webm';
      save.download='Cel-Shift.'+suffix;
      save.textContent='Save '+suffix.toUpperCase();
      save.href=URL.createObjectURL(new Blob(chunks,{type:format}));
      save.hidden=false;
      clip.hidden=true;
      note.textContent=withSound?'Clip ready · game sound only':'Clip ready · local and silent';
      save.focus({preventScroll:true});
    };
    encoder.start();
    current.encoder=encoder;
  }

  async function start() {
    if(take){finish();return}
    clearSave();
    const canvas=el('hall'),out=document.createElement('canvas');
    const scale=Math.min(1,1920/Math.max(canvas.width,canvas.height),1080/Math.min(canvas.width,canvas.height));
    out.width=Math.max(2,2*Math.floor(canvas.width*scale/2));
    out.height=Math.max(2,2*Math.floor(canvas.height*scale/2));
    const ctx=out.getContext('2d',{alpha:false});
    const {cursor,playing}=recorder;
    const sound=soundOn();
    try {
      const stream=out.captureStream(30);
      const current=take={stream,ctx,out,last:-Infinity,version,discard:false};
      if(sound&&soundMime) {
        clip.textContent='Cancel';
        note.textContent='Preparing game sound…';
        try {
          const context=current.context=new Audio();
          const output=context.createMediaStreamDestination();
          current.track=output.stream.getAudioTracks()[0];
          if(current.track?.readyState!=='live')throw new Error('No audio track');
          if(context.state!=='running') {
            // Resume may stall under browser audio policies. Never let that
            // block a silent export or restart playback after Back or a seek.
            const timeout=new Promise(resolve=>{
              current.cancelResume=resolve;
              current.stop=setTimeout(resolve,1000);
            });
            await Promise.race([context.resume(),timeout]);
            clearTimeout(current.stop);
            if(take!==current)return;
            current.cancelResume=null;
            if(context.state!=='running')throw new Error('Audio unavailable');
          }
          current.mix=reelMix(context,output);
          stream.addTrack(current.track);
          record(current,soundMime);
        } catch {
          if(take!==current)return;
          clearTimeout(current.stop);
          if(stream.getAudioTracks().length)stream.removeTrack(current.track);
          closeAudio(current);
        }
      }
      if(!recorder.playing&&(playing||recorder.cursor!==cursor)){finish(true);return}
      if(!current.encoder)record(current,mime);
      current.stop=setTimeout(()=>finish(),18000);
      clip.textContent='Finish';
      note.textContent=current.mix?'Recording · game sound only':sound?'Sound unavailable · recording silently':'Recording the hall · no sound';
      if(!recorder.playing)recorder.play();
      request();
    } catch {
      finish(true);
      clip.disabled=true;
      note.textContent='Clip unavailable. Try a still frame.';
    }
  }

  function draw(sample) {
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
    if(!take) {
      if(save.hidden && idleSound!==soundOn())idle();
      return;
    }
    if(!take.encoder)return;
    // The playhead, not the display rate, drives footsteps and tool beats.
    if(!recorder.playing && sample.state.frozen){finish();return}
    if(take.mix) {
      const dt=sample.time-(take.time??sample.time);
      if(dt<0||dt>.11){finish();return}
      try {
        take.mix(sample,dt);
      } catch {
        failed(take);
        return;
      }
      take.time=sample.time;
    }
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
  // Seeking right to the end has the same cursor as a natural finish.
  // Stop before the draw, even if playback resumes in the same frame.
  el('scrub').addEventListener('input',()=>finish());
  save.onclick=()=>{
    clip.hidden=false;
    save.hidden=true;
    const url=save.href;
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    idle();
  };
  return {draw,close};
}
