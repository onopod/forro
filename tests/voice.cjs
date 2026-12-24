const fs=require("node:fs"), assert=require("node:assert/strict");
const elements={};
global.document={addEventListener(){},getElementById(id){
  return elements[id]??={value:1,nextElementSibling:{}};
}};
global.halt=()=>voice.cancel();
global.AudioContext=class{
  async resume(){}
  async decodeAudioData(){return {sampleRate:8000,duration:3,getChannelData:()=>new Float32Array(24000).fill(.2)};}
};
global.MediaRecorder=class{
  start(){this.state="recording";}
  stop(){this.done=this.onstop();}
};
Object.defineProperty(global,"navigator",{value:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[]})}}});
const voice=new Function(fs.readFileSync("docs/voice.js","utf8")+";return voice;")();
(async()=>{
  const frames=[],cmd=[];
  const out={writeValueWithResponse:async a=>cmd.push(Buffer.from(a).toString())};
  const input={readValue:async()=>Buffer.from(({P1:"P",PK:"S"})[cmd.at(-1)]||"U")};
  await elements.record.onclick();
  await elements.record.onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements.listen.disabled,false);
  voice.update(true,false);
  assert.equal(elements.speak.disabled,true);
  voice.attach({writeValueWithResponse:async a=>frames.push(Buffer.from(a))});
  elements.speak.onclick();
  await voice.step(out,input);
  voice.cancel();
  assert.equal(voice.busy,false);
  elements.speed.value=1.5;
  elements.pitch.value=1.25;
  elements.speak.onclick();
  for(let i=0;voice.busy&&i<1100;i++)await voice.step(out,input);
  assert.deepEqual(cmd,["U0","U0","P1","PK"]);
  assert.equal(frames.length,1000);
  assert.equal(voice.busy,false);
  process.stdout.write(Buffer.concat(frames));
})();
