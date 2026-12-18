// Set relative filenames only when licensed recordings are available.
const recordings = { music:'christmas-music.mp3', bell:'', hang:'', fireworks:'', success:'' };

export function winterAudio(button,signal,notice) {
  const tracks = new Map();
  let music;
  let enabled=false, allowed=false, interacted=false;
  try { enabled=localStorage.getItem('xmas-2027.sound')==='on'; } catch {}
  function play(key) {
    if (!allowed || !enabled || !interacted || document.hidden || signal.aborted || !recordings[key]) return;
    if (!tracks.has(key)) {
      const audio=new Audio(key==='music' && music ? music : new URL('../../assets/events/xmas/audio/'+recordings[key],import.meta.url));
      audio.loop=key==='music';
      if(audio.loop && music)audio.addEventListener('error',()=>{
        if(signal.aborted || tracks.get(key)!==audio)return;
        audio.src=new URL('../../assets/events/xmas/audio/'+recordings.music,import.meta.url).href;
        play(key);
      },{once:true});
      tracks.set(key,audio);
    }
    const audio=tracks.get(key);
    if (!audio.loop) audio.currentTime=0;
    audio.play().catch(()=>{});
  }
  function pause() { tracks.forEach(audio=>audio.pause()); }
  function sync() {
    button.disabled=!allowed;
    button.textContent=enabled && allowed ? 'ปิดเสียง' : 'เปิดเสียง';
    button.setAttribute('aria-pressed',String(enabled && allowed));
    if (document.hidden || !enabled || !allowed) pause();
    else play('music');
  }
  function unlock(e) {
    if (!interacted && e.target!==button) { interacted=true; sync(); }
  }
  for (const type of ['pointerdown','keydown']) document.addEventListener(type,unlock,{signal});
  button.addEventListener('click',()=>{
    interacted=true;
    if (!Object.values(recordings).some(Boolean)) return notice('ยังไม่มีไฟล์เสียงสำหรับกิจกรรมนี้');
    enabled=!enabled;
    try { localStorage.setItem('xmas-2027.sound',enabled?'on':'off'); } catch {}
    sync();
    play('bell');
  },{signal});
  document.addEventListener('visibilitychange',sync,{signal});
  signal.addEventListener('abort',()=>{ pause(); tracks.clear(); },{once:true});
  return {play,update(value,url){
    if(music!==url){
      tracks.get('music')?.pause();
      tracks.delete('music');
      music=url;
    }
    allowed=value;sync();
  }};
}
