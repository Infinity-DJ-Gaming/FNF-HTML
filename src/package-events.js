import {bpmAt,beatAt} from './core.js?v=212becd5fc35f2';
import {eventEase} from './song-events.js?v=212becd5fc35f2';

const GIRLS=['yunjin','kazuha','sakura','chaewon','eunchae'];
const clamp=value=>Math.max(0,Math.min(1,value));
const tweenAt=(tween,time)=>tween.from+(tween.to-tween.from)*eventEase(tween.ease,tween.dir,tween.duration?clamp((time-tween.time)/tween.duration):1);

export function packageScreenState(chart,time){
  const last=kind=>(chart.events||[]).findLast(event=>event.e===kind&&event.t<=Math.max(0,time));
  const sample=(event,hud=false)=>{
    if(!event)return hud?1:0;
    const v=event.v||{},duration=(v.duration??4)*15000/bpmAt(chart,event.t);
    let eased=eventEase(v.ease||'linear',v.easeDir||'InOut',duration?clamp((time-event.t)/duration):1);
    if(v.retro&&v.retroSteps>0)eased=Math.floor(eased*v.retroSteps)/v.retroSteps;
    return clamp((v.startOpacity??(hud?1:0))+((v.endOpacity??(hud?0:1))-(v.startOpacity??(hud?1:0)))*eased);
  };
  const overlay=last('RemnantsOverlay'),hud=last('RemnantsHudOpacity'),end=last('sserafimEnd');
  const v=hud?.v||{},completed=hud?time>=hud.t+(v.duration??4)*15000/bpmAt(chart,hud.t):false;
  return {overlay:sample(overlay),white:!!overlay?.v?.white,overHUD:overlay?.v?.hud!==false,hud:sample(hud,true),disableKeys:!!v.disable&&(!v.disableAfter||completed),endAge:end?time-end.t:-1};
}

export function drawPackageOverlay(ctx,state,overHUD){
  if(state.overHUD!==overHUD||!state.overlay)return;
  ctx.save();ctx.globalAlpha*=state.overlay;ctx.fillStyle=state.white?'#fff':'#000';ctx.fillRect(0,0,1280,720);ctx.restore();
}

// A deterministic adapter for native chart events. Re-evaluation also supports
// chart-editor seeking and retries without leaving stale props or tweens behind.
export function spaghettiState(chart,time){
  let dark={from:0,to:0,time:0,duration:0},truck=null,pulse=null,kick=null,clearAt=Infinity,cover=false,flash=null;
  let visible=[true,false,false,false,false],doorAt=Infinity;
  for(const event of chart.events||[]){
    if(event.t>time)break;
    const v=event.v||{},duration=Math.max(0,Number(v.duration)||0)*15000/bpmAt(chart,event.t);
    switch(event.e){
      case 'sserafimShow':if(v.visible?.length>=5)visible=v.visible;break;
      case 'sserafimDark':dark={from:tweenAt(dark,event.t),to:Number(v.amount)||0,time:event.t,duration:v.ease==='INSTANT'?0:duration,ease:v.ease,dir:v.easeDir};break;
      case 'sserafimLights':truck={from:Number(v.amount)||0,to:0,time:event.t,duration,ease:v.ease,dir:v.easeDir};break;
      case 'sserafimPulseLights':pulse={...v,time:event.t};break;
      case 'sserafimKick':kick={time:event.t,final:!!v.final};if(v.dust)clearAt=event.t;if(v.final)doorAt=event.t+23/24*1000;break;
      case 'sserafimCover':cover=!!v.visible;break;
      case 'sserafimFlash':flash={time:event.t,duration:Math.max(0,Number(v.duration)||0)*1000};break;
    }
  }
  const beat=beatAt(chart,time),integer=Math.floor(beat),beatTime=time-(beat-integer)*60000/bpmAt(chart,time);
  let light=0,color='#CC3300';
  if(pulse?.enabled&&beatTime>=pulse.time){
    const durations=pulse.durations||[],intensities=pulse.intensities||[],colors=pulse.colors||[];
    const duration=Number(durations[integer%durations.length])*1000;
    light=(Number(intensities[integer%intensities.length])||0)*(1-eventEase('cube','InOut',duration?clamp((time-beatTime)/duration):1));
    color=String(colors[integer%colors.length]||color).replace(/^0xFF/i,'#');
  }
  return {visible,cover,kick,door:time>=doorAt,dark:clamp(tweenAt(dark,time)),truck:truck?clamp(tweenAt(truck,time)):0,light,color,clearAt,flash:flash?1-clamp((time-flash.time)/flash.duration):0};
}

export function spaghettiProp(prop,state,time){
  const result={...prop};
  const girl=GIRLS.indexOf(prop.name);
  if(girl>=0)result.alpha=state.visible[girl]?1:0;
  if(['backTablesCutscene','burgerCutscene'].includes(prop.name))result.alpha=0;
  if(prop.name==='truckDoor')result.alpha=state.door?1:0;
  if(prop.name==='solidCover')result.alpha=state.cover?1:0;
  if(prop.name==='truckLight1'||prop.name==='truckLight2')result.alpha=state.truck;
  if(prop.name==='truckLight1'||prop.name==='backLightColor')result.blend='add';
  if(prop.name==='backLightColor'){result.alpha=state.light*.8;result.tint=state.color;}
  if(prop.name==='backLightWhite')result.alpha=state.light*.7;
  if(prop.name==='yunjin'&&state.kick){
    const age=time-state.kick.time;
    result.danceEvery=state.kick.final&&age>=55/24*1000?2:0;
    if(!result.danceEvery)result.eventAnimation={name:state.kick.final?'kick2':'kick1',since:state.kick.time,until:Infinity};
    else result.startingAnimation='idle';
  }
  if(prop.dust){
    const {velocity,duration,rise}=prop.dust,age=Math.max(0,(time-state.clearAt)/1000),u=clamp(age/duration);
    const eased=Math.sin(u*Math.PI/2),travel=Number.isFinite(state.clearAt)?velocity*(state.clearAt/1000+age-duration*(1-Math.cos(u*Math.PI/2))*2/Math.PI):velocity*time/1000;
    result.position=[prop.position[0]+travel,prop.position[1]+rise*eased];result.alpha=.6*(1-eased);
  }
  return result;
}
