import {spaghettiState,spaghettiProp} from './package-events.js?v=212becd5fc35f2';
import {bpmAt,dancePeriod} from './core.js?v=212becd5fc35f2';
import {actorCameraPoint,nativeChartCamera} from './stage-camera.js?v=212becd5fc35f2';
import {drawModCharacter,drawModStageProp} from './package-visuals.js?v=212becd5fc35f2';

export function drawPackageStage(ctx,assets,game,actors,time,{reducedMotion=false,cameraZooms=true,aspect=1,backgroundDim=0}={}){
  const stage=game.modVisuals.stage,metadata=stage.metadata,casts=metadata.characters||{};
  const state=stage.id==='sserafimRemnants'?spaghettiState(game.chart,time):null;
  const placements={},positions={},focus={},layers=stage.props.map(source=>{const prop=state?spaghettiProp(source,state,time):source;return {z:prop.zIndex??0,prop};});
  const roles=[['girlfriend','gf',100],['opponent','dad',200],['player','bf',300]];
  for(const [role,key,z] of roles){
    const config=game.modVisuals.characters[role];
    if(!config)continue;
    const placement=casts[role]||casts[key];
    if(!placement?.position?.every(Number.isFinite)||placement.position.some(value=>Math.abs(value)>100000))continue;
    placements[role]=placement;positions[role]=placement.position;
    focus[role]=actorCameraPoint(placement.position,placement,{logicalIdleSize:[config.width,config.height],metadata:config.meta},1);
    if(placement.alpha!==0)layers.push({z:placement.zIndex??z,role,config});
  }
  const initial=focus.girlfriend||focus.opponent||focus.player||[640,360];
  const zoom=Math.min(5,Math.max(.15,(metadata.cameraZoom||1)*((game.eventZoom||1)+(cameraZooms?game.cameraBump||0:0))));
  const center=reducedMotion?initial:nativeChartCamera(game,time,initial,([role,x,y])=>{
    const point=role==='position'?[0,0]:focus[role]||initial;
    return [point[0]+x,point[1]+y];
  });
  const camera=[center[0]-640,center[1]-360],bpm=bpmAt(game.chart,time);
  ctx.fillStyle='#19131b';ctx.fillRect(0,0,1280,720);
  ctx.save();ctx.translate(640,360);ctx.scale(zoom,zoom);ctx.translate(-center[0],-center[1]);
  for(const layer of layers.sort((a,b)=>a.z-b.z)){
    if(state&&layer.prop?.name==='fucker'){
      const image=assets.images[layer.prop.image];
      if(image){
        const bottom=[760-camera[0]*.05,1375-camera[1]*.05],top=[790+camera[0]*.07,625+camera[1]*.07];
        const dx=top[0]-bottom[0],dy=top[1]-(bottom[1]-image.height);
        ctx.save();ctx.translate(bottom[0]-image.width/2,bottom[1]-image.height);
        ctx.transform(1,0,-dx/image.height,1-dy/image.height,dx/2,dy/2);
        ctx.drawImage(image,0,0);ctx.restore();
      }
      continue;
    }
    if(layer.prop){drawModStageProp(ctx,assets,layer.prop,{time,beat:game.beat,bpm,camera,worldScale:1,originX:0,originY:0,forced:layer.prop.eventAnimation||game.propAnimations?.[layer.prop.name]});continue;}
    const {role,config}=layer,placement=placements[role],actor=actors[role];
    const [px,py]=positions[role],[sx=1,sy=1]=placement.scroll||[];
    const period=game.eventBop[role]??(role==='girlfriend'?1:dancePeriod(bpm));
    const idle=actor.direction==='idle'||time>actor.until,forced=actor.forced&&time<actor.forced.until?actor.forced:null;
    const phase=forced?time-forced.since:idle?period===0?0:((game.beat%period+period)%period)*60000/bpm:time-actor.since;
    ctx.save();ctx.globalAlpha*=placement.alpha??1;ctx.translate(px+camera[0]*(1-sx),py+camera[1]*(1-sy));
    if(placement.angle)ctx.rotate(placement.angle*Math.PI/180);
    ctx.scale(1,aspect);
    drawModCharacter(ctx,assets,config,{x:0,y:0,scale:placement.scale??1,direction:idle?'idle':actor.direction,animation:forced?.name,time:phase,beat:game.beat,bopBeats:period,player:role==='player'});
    ctx.restore();
  }
  ctx.restore();
  if(state?.dark){ctx.fillStyle='rgba(0,0,0,'+state.dark+')';ctx.fillRect(0,0,1280,720);}
  if(state?.flash){ctx.fillStyle='rgba(255,255,255,'+state.flash+')';ctx.fillRect(0,0,1280,720);}
  if(backgroundDim){ctx.fillStyle='rgba(0,0,0,'+backgroundDim+')';ctx.fillRect(0,0,1280,720);}
  const project=position=>[640+(position[0]-center[0])*zoom,360+(position[1]-center[1])*zoom];
  return {scale:zoom,...Object.fromEntries(roles.filter(([role])=>positions[role]).map(([role,key])=>[key,project(positions[role])]))};
}

export function drawPackageIcon(ctx,assets,game,id,x,y,scale,losing,flip){
  const role=id===game.choice.characters?.player?'player':id===game.choice.characters?.opponent?'opponent':null;
  const art=game.modVisuals?.healthIcons?.[role],image=assets.images[art?.image];
  if(!image)return false;
  const frames=art.frames||[],prefix=losing?'losing':'idle';
  const frame=frames.find(frame=>frame.name.startsWith(prefix))||frames[0];
  const size=image.height,s=scale*(art.scale??1);
  ctx.save();if(art.isPixel)ctx.imageSmoothingEnabled=false;
  ctx.translate(x,y);if(flip!==!!art.flipX){ctx.translate(150*s,0);ctx.scale(-1,1);}
  if(frame){const width=frame.frameWidth||frame.width,height=frame.frameHeight||frame.height;assets.draw(ctx,art.image,frame,0,0,150*s/Math.max(width,height));}
  else ctx.drawImage(image,Math.min(losing?size:0,image.width-size),0,size,size,0,0,150*s,150*s);
  ctx.restore();return true;
}
