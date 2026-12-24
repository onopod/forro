// Overlap short windowed grains. Source spacing sets tempo, local slope sets pitch.
function voicePCM(buffer, pitch, speed) {
  const rate = 8000, scale = buffer.sampleRate / rate;
  const src = buffer.getChannelData(0);
  const n = Math.min(24000, Math.round(Math.min(3,buffer.duration)*rate/speed));
  const mix = new Float32Array(n);
  const width = Math.ceil(scale*pitch);
  for (let center=0; center<n+128; center+=128) {
    for (let j=-128;j<128;j++) {
      const i=center+j;
      if (i<0 || i>=n) continue;
      const pos=Math.floor((center*speed+j*pitch)*scale);
      let sum=0;
      for(let k=0;k<width;k++) sum+=src[pos+k]||0;
      mix[i]+=sum/width*(.5+.5*Math.cos(Math.PI*j/128));
    }
  }
  let peak=.12;
  for(const x of mix) peak=Math.max(peak,Math.abs(x));
  return Uint8Array.from(mix,(x,i)=>Math.round(128+110*x/peak*Math.min(1,i/40,(n-i)/40)));
}

const voice = (() => {
  const el=id=>document.getElementById(id);
  const record=el("record"), listen=el("listen"), speak=el("speak");
  const pitch=el("pitch"), speed=el("speed"), stop=el("cancelVoice");
  const say=text=>el("voiceStatus").textContent=text;
  let context, clip, player, recorder, pending=false, channel, job, ready=false, silent=false;
  function refresh(){
    const locked=pending||!!recorder||!!job;
    record.disabled=pending||!!job;
    record.textContent=recorder?"■ 録音停止":"● 録音開始";
    listen.disabled=locked||!clip;
    speak.disabled=listen.disabled||!ready||!channel||silent;
    stop.disabled=!job&&!player&&!recorder;
    pitch.disabled=speed.disabled=locked;
    el("voiceHelp").textContent=!channel?"本体再生にはボイス対応版のフォロと接続してください。":
      !ready?"「操作開始」を押してください。":silent?"本体再生には音を ON にしてください。":"";
  }
  function cancel(){
    if(job||player) say("停止しました。");
    job=null;
    player?.stop();
    player=null;
    refresh();
  }
  stop.onclick=()=>{cancel(); if(recorder?.state==="recording") recorder.stop();};
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop.click();});
  function settings(){
    cancel();
    for(const slider of [pitch,speed]) slider.nextElementSibling.value=(+slider.value).toFixed(2)+" 倍";
    if(clip) say(clip.duration/+speed.value>3.005?"加工後の先頭3秒を使います。":"試聴して声を確認できます。");
  }
  pitch.oninput=speed.oninput=settings;
  settings();
  record.onclick=async()=>{
    if(recorder){if(recorder.state==="recording")recorder.stop(); return;}
    halt();
    pending=true;
    refresh();
    let stream;
    try{
      context??=new AudioContext();
      await context.resume();
      stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}});
      const mic=new MediaRecorder(stream);
      const parts=[];
      mic.ondataavailable=e=>parts.push(e.data);
      mic.onstop=async()=>{
        clearInterval(clock);
        clearTimeout(limit);
        stream.getTracks().forEach(t=>t.stop());
        pending=true; recorder=null; refresh();
        try{
          clip=await context.decodeAudioData(await new Blob(parts).arrayBuffer());
          el("duration").value=Math.min(3,clip.duration).toFixed(1)+" / 3.0 秒";
          settings();
        }catch{say("録音を読み取れません。もう一度録音してください。");}
        finally{pending=false;refresh();}
      };
      mic.start();
      recorder=mic; clip=null;
      const start=performance.now();
      const clock=setInterval(()=>el("duration").value=Math.min(3,(performance.now()-start)/1000).toFixed(1)+" / 3.0 秒",80);
      const limit=setTimeout(()=>{if(mic.state==="recording")mic.stop();},3000);
      say("録音中…");
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      say("マイクを使えません。ブラウザの録音許可をご確認ください。");
    }finally{pending=false;refresh();}
  };
  const render=()=>voicePCM(clip,+pitch.value,+speed.value);
  listen.onclick=()=>{
    cancel();
    context.resume();
    const pcm=render(), buffer=context.createBuffer(1,pcm.length,8000);
    buffer.copyToChannel(Float32Array.from(pcm,x=>(x-128)/128),0);
    const node=player=context.createBufferSource();
    node.buffer=buffer;
    node.connect(context.destination);
    node.onended=()=>{if(player===node){player=null;say("試聴終了");refresh();}};
    node.start();say("試聴中…");refresh();
  };
  speak.onclick=()=>{
    halt();
    job={pcm:render(),offset:-1};
    say("送信準備中…");refresh();
  };
  // Only panel.tick owns GATT. A cancelled job yields to the next control packet.
  async function step(output,input){
    const current=job;
    const {pcm,offset}=current;
    if(offset===-1){
      await output.writeValueWithResponse(Uint8Array.of(85,48));
      current.offset=0;
    }else if(offset<pcm.length){
      const packet=new Uint8Array(20);
      packet[0]=offset&255;packet[1]=offset>>8;
      packet[2]=pcm.length&255;packet[3]=pcm.length>>8;
      packet.set(pcm.subarray(offset,offset+16),4);
      await channel.writeValueWithResponse(packet);
      current.offset=Math.min(offset+16,pcm.length);
      if(job===current) say("転送中 "+Math.floor(current.offset*100/pcm.length)+"%");
      if(current.offset%320!==0 && current.offset<pcm.length)return;
    }else{
      await output.writeValueWithResponse(new TextEncoder().encode(current.started?"PK":"P1"));
      current.started=true;
      await new Promise(resolve=>setTimeout(resolve,40));
    }
    if(job!==current)return;
    const state=new TextDecoder().decode(await input.readValue());
    if(job!==current)return;
    if(state==="P")say("本体で再生中…");
    else if(state==="S"&&current.started){job=null;say("再生終了");refresh();}
    else if(current.started && state==="U"){cancel();say("本体から再生の応答がありません。");}
    else if(!["S","U"].includes(state)){
      cancel();say("本体が転送を停止しました。接続と操作開始を確認してください。");
    }
  }
  return {step,cancel,get busy(){return !!job;},attach(c){channel=c;refresh();},
    update(active,muted){ready=active;silent=muted;refresh();}};
})();
