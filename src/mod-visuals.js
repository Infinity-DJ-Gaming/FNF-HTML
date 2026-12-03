import {clamp} from './core.js?v=31a64cef976ccb';
import {nativeFacing} from './rhythm.js?v=31a64cef976ccb';
export function modAssetPath(zip,item,asset,extension){
  if(typeof asset!=='string'||!asset)return null;
  const colon=asset.indexOf(':');
  const library=colon<0?item.directory:asset.slice(0,colon);
  const relative=asset.slice(colon+1).replace(/^\/+/, '');
  const name=relative.toLowerCase().endsWith('.'+extension)?relative:relative+'.'+extension;
  const local=library?[library+'/images/'+name,'assets/'+library+'/images/'+name]:[];
  for(const candidate of [...local,'images/'+name,'shared/images/'+name,''+name,name]){
    const found=zip.find(item.root+candidate);
    if(found)return found;
  }
  const suffix='/images/'+name.toLowerCase();
  const matches=[...zip.entries.keys()].filter(path=>path.startsWith(item.root)&&path.toLowerCase().endsWith(suffix));
  return matches.length===1?matches[0]:null;
}
function modDataPath(zip,item,type,id){for(const candidate of [`${item.root}data/${type}/${id}.json`,`${item.root}assets/data/${type}/${id}.json`]){const found=zip.find(candidate);if(found)return found;}return zip.suffix(`/data/${type}/${id}.json`);}
async function modImage(zip,path){const img=new Image();img.src=await zip.url(path);await img.decode();if(img.width*img.height>64*1024*1024)throw new Error('Image exceeds the 64 megapixel browser texture limit.');return img;}
function modXMLFrames(xml){if(/<!DOCTYPE/i.test(xml))throw new Error('Unsupported XML document type.');const doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.querySelector('parsererror'))throw new Error('Invalid sprite XML.');return [...doc.querySelectorAll('SubTexture')].map(el=>{const out={};for(const attr of el.attributes)out[attr.name]=attr.name==='name'?attr.value:attr.name==='rotated'?attr.value==='true':Number(attr.value);return out;}).filter(f=>f.name&&f.width>0&&f.height>0);}
export function modPackerFrames(text){
  return text.split(/\r?\n/).flatMap(line=>{
    const match=line.match(/^\s*(.+?)\s*=\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$/);
    if(!match)return [];
    const [,name,x,y,width,height]=match;
    return +width&&+height?[{name,x:+x,y:+y,width:+width,height:+height}]:[];
  });
}
export async function loadModFreeplayIcon(zip,item,id){
  if(!id)return null;
  const path=modDataPath(zip,item,'characters',id);
  if(!path)return null;
  const {healthIcon}=await zip.json(path),iconId=healthIcon?.id||id;
  for(const asset of ['freeplay/icons/'+id+'pixel','freeplay/icons/'+iconId+'pixel']){
    const png=modAssetPath(zip,item,asset,'png'),xml=modAssetPath(zip,item,asset,'xml');
    if(png&&xml)return {image:await modImage(zip,png),frames:modXMLFrames(await zip.text(xml))};
  }
  const png=modAssetPath(zip,item,'icons/icon-'+iconId,'png')||modAssetPath(zip,item,'icons/'+iconId,'png');
  return png?{image:await modImage(zip,png)}:null;
}
const MOD_IDENTITY=[1,0,0,1,0,0];
function modMatrixMultiply(p,q){const[a,b,c,d,x,y]=p,[e,f,g,h,u,v]=q;return[a*e+c*f,b*e+d*f,a*g+c*h,b*g+d*h,a*u+c*v+x,b*u+d*v+y];}
function modElementMatrix(el){if(Array.isArray(el.MX))return el.MX;const m=el.M3D;if(m)return[m.m00??m[0]??1,m.m01??m[1]??0,m.m10??m[4]??0,m.m11??m[5]??1,m.m30??m[12]??0,m.m31??m[13]??0];return MOD_IDENTITY;}
class ModAnimate {
  constructor(data,pages){this.data=data;this.pages=pages;this.symbols=new Map((data.SD?.S||[]).map(s=>[s.SN,s.TL]));this.root=data.AN?.TL||data.TL;this.cache=new Map();this.labels=[];for(const layer of this.root?.L||[])for(const f of layer.FR||[])if(f.N)this.labels.push({name:f.N,start:f.I,length:f.DU||1});this.width=500;this.height=500;this.bounds=null;}
  duration(tl){let duration=1;for(const l of tl.L||[])for(const f of l.FR||[])duration=Math.max(duration,f.I+(f.DU||1));return duration;}
  commands(prefix,time,fps=24,loop=false,indices=null){const label=this.labels.find(l=>l.name===prefix)||this.labels.find(l=>l.name.toLowerCase().startsWith(String(prefix).toLowerCase())),symbol=this.symbols.get(prefix),tl=symbol||this.root;if(!tl)return[];const start=symbol?0:label?.start||0,length=symbol?this.duration(symbol):label?.length||this.duration(tl),offset=Math.floor(Math.max(0,time)*fps/1000),index=start+(indices?.length?indices[loop?offset%indices.length:Math.min(indices.length-1,offset)]:(loop?offset%length:Math.min(length-1,offset))),key=(symbol?prefix:'root')+':'+index;if(this.cache.has(key))return this.cache.get(key);const commands=[];
    const walk=(timeline,frame,matrix,alpha,depth)=>{if(depth>30||commands.length>5000)return;for(const layer of [...(timeline.L||[])].reverse()){const fr=(layer.FR||[]).find(f=>f.I<=frame&&frame<f.I+(f.DU||1));if(!fr)continue;for(const el of fr.E||[]){if(el.SI){const si=el.SI,sub=this.symbols.get(si.SN);if(!sub)continue;const duration=this.duration(sub),offset=(si.FF||0)+(si.LP==='SF'?0:frame-fr.I),childFrame=si.LP==='LP'?offset%duration:Math.min(offset,duration-1);walk(sub,childFrame,modMatrixMultiply(matrix,modElementMatrix(si)),alpha*(si.C?.AM??si.C?.A??1),depth+1);}else if(el.ASI){const a=el.ASI,s=this.pages.sprites.get(String(a.N));if(s)commands.push({matrix:modMatrixMultiply(matrix,modElementMatrix(a)),sprite:s,alpha});}}}};
    walk(tl,index,MOD_IDENTITY,1,0);if(commands.length>5000)throw new Error('Animate frame is too complex for this browser player.');this.cache.set(key,commands);return commands;
  }
  length(prefix){const symbol=this.symbols.get(prefix);if(symbol)return this.duration(symbol);return this.labels.find(label=>label.name===prefix)?.length||this.duration(this.root||{});}
  measure(prefix){const commands=this.commands(prefix,0),points=[];for(const c of commands){const s=c.sprite,[a,b,d,e,x,y]=c.matrix,w=s.rotated?s.h:s.w,h=s.rotated?s.w:s.h;for(const [u,v] of [[0,0],[w,0],[0,h],[w,h]])points.push([a*u+d*v+x,b*u+e*v+y]);}if(points.length){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);this.bounds={x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};this.width=this.bounds.w;this.height=this.bounds.h;return this.bounds;}}
  draw(ctx,prefix,time,fps,loop,indices=null,origin=null){ctx.save();if(origin)ctx.translate(-origin[0],-origin[1]);for(const c of this.commands(prefix,time,fps,loop,indices)){const s=c.sprite;ctx.save();ctx.globalAlpha*=c.alpha;ctx.transform(...c.matrix);if(s.rotated){ctx.translate(0,s.w);ctx.rotate(-Math.PI/2);}ctx.drawImage(s.image,s.x,s.y,s.w,s.h,0,0,s.w,s.h);ctx.restore();}ctx.restore();}
}
async function modAnimateLoad(zip,item,asset){const animationPath=modAssetPath(zip,item,asset+'/Animation','json');if(!animationPath)return null;const folder=animationPath.slice(0,animationPath.lastIndexOf('/')+1),mapPaths=[...zip.entries.keys()].filter(p=>p.startsWith(folder)&&/^spritemap\d+\.json$/i.test(p.slice(folder.length))),sprites=new Map();for(const mapPath of mapPaths){const map=await zip.json(mapPath),imagePath=zip.find(mapPath.replace(/\.json$/i,'.png'));if(!imagePath)continue;const image=await modImage(zip,imagePath);for(const item of map.ATLAS?.SPRITES||[]){const s=item.SPRITE||item;sprites.set(String(s.name),{...s,image});}}if(!sprites.size)return null;return new ModAnimate(await zip.json(animationPath),{sprites});}
export async function loadModVisuals(zip,item,assets,key){
  const result={characters:{},stage:null,noteStyle:null,report:[]};
  const play=item.metadata.playData||{},chars=play.characters||{};
  const resources=new Map(),healthIcons={};

  async function loadResource(asset,renderType,location=item,{still=false}={}){
    const id=[location.directory,asset,renderType,still].join('|');
    if(resources.has(id))return resources.get(id);
    const atlas='mod/'+key+'/resource'+resources.size;
    const task=(async()=>{
      if(/animateatlas/i.test(renderType||'')){
        const animate=await modAnimateLoad(zip,location,asset);
        if(!animate)throw Error('Animate files are missing');
        return {animate};
      }
      const png=modAssetPath(zip,location,asset,'png');
      if(!png)throw Error('Image is missing');
      const packer=renderType==='packer';
      const atlasPath=modAssetPath(zip,location,asset,packer?'txt':'xml');
      if(!atlasPath&&!still)throw Error('Atlas metadata is missing');
      const image=await modImage(zip,png);
      assets.images[atlas]=image;
      if(!atlasPath)return {image:atlas,atlas};
      const metadata=await zip.text(atlasPath);
      const frames=packer?modPackerFrames(metadata):modXMLFrames(metadata);
      if(!frames.length)throw Error('Atlas contains no usable frames');
      assets.atlases[atlas]=frames;
      return {image:atlas,atlas,frames};
    })();
    resources.set(id,task);
    return task;
  }

  await Promise.all(['player','opponent','girlfriend'].map(async role=>{
    const id=chars[role];
    if(!id)return;
    const path=modDataPath(zip,item,'characters',id);
    if(!path)return;
    try{
      const meta=await zip.json(path);
      if(!meta.assetPath)return;
      const animations=meta.animations||[];
      const config={id,meta,role,animations,scale:Number(meta.scale)||1,
        globalOffsets:meta.offsets||[0,0],width:400,height:500,resources:{}};
      const base=await loadResource(meta.assetPath,meta.renderType);
      config.resources[meta.assetPath+'|'+meta.renderType]=base;
      await Promise.all(animations.filter(anim=>anim.assetPath).map(async anim=>{
        const type=anim.renderType||meta.renderType;
        try{config.resources[anim.assetPath+'|'+type]=await loadResource(anim.assetPath,type);}
        catch(error){result.report.push(`${id}: ${anim.assetPath} (${error.message}).`);}
      }));
      Object.assign(config,base);
      const idle=animations.find(anim=>anim.name===meta.startingAnimation)
        ||animations.find(anim=>anim.name==='idle'||anim.name==='danceLeft')||animations[0];
      const idleResource=config.resources[idle?.assetPath+'|'+(idle?.renderType||meta.renderType)]||base;
      if(idleResource.animate){
        const bounds=idleResource.animate.measure(idle?.prefix||'idle');
        if(bounds){config.width=bounds.w;config.height=bounds.h;config.origin=[bounds.x,bounds.y];}
      }else{
        const frame=idleResource.frames.find(f=>f.name.startsWith(idle?.prefix||''))||idleResource.frames[0];
        config.width=frame.frameWidth||frame.width;
        config.height=frame.frameHeight||frame.height;
      }
      result.characters[role]=config;
      if(role==='girlfriend')return;
      const health=meta.healthIcon||{},iconId=health.id||id;
      for(const icon of ['icons/icon-'+iconId,'icons/'+iconId]){
        if(!modAssetPath(zip,item,icon,'png'))continue;
        const art=await loadResource(icon,'sparrow',item,{still:true});
        healthIcons[role]={...health,...art};
        break;
      }
    }catch(error){result.report.push(`${id}: ${error.message}.`);}
  }));
  result.healthIcons=healthIcons;

  const stagePath=play.stage&&modDataPath(zip,item,'stages',play.stage);
  if(stagePath){
    const metadata=await zip.json(stagePath),location={...item,directory:metadata.directory};
    const props=await Promise.all((metadata.props||[]).map(async prop=>{
      if(prop.assetPath?.startsWith('#'))return {...prop,solid:prop.assetPath};
      try{return {...prop,...await loadResource(prop.assetPath,prop.animType,location,{still:!prop.animations?.length})};}
      catch(error){result.report.push(`Stage prop ${prop.name||prop.assetPath}: ${error.message}.`);return null;}
    }));
    result.stage={metadata,props:props.filter(Boolean).sort((a,b)=>(a.zIndex||0)-(b.zIndex||0))};
  }

  const stylePath=play.noteStyle&&modDataPath(zip,item,'notestyles',play.noteStyle);
  if(stylePath){
    const style=await zip.json(stylePath),entries={};
    await Promise.all(Object.entries(style.assets||{}).map(async ([name,entry])=>{
      if(!entry?.assetPath)return;
      try{entries[name]={...entry,...await loadResource(entry.assetPath,'sparrow',item,{still:true})};}
      catch(error){result.report.push(`Note style ${play.noteStyle}/${name}: ${error.message}.`);}
    }));
    if(Object.keys(entries).length)result.noteStyle=entries;
  }
  return result;
}

export function modAnimationDuration(assets,config,name){
  const animation=config?.animations.find(anim=>anim.name===name);
  if(!animation)return 0;
  const resource=modAnimationResource(config,animation);
  const count=animation.frameIndices?.length|| (resource.animate
    ?resource.animate.length(animation.prefix||animation.name)
    :assets.frames(resource.atlas,animation.prefix||animation.name).length);
  return count*1000/(animation.frameRate||24);
}

function modAnimationResource(config,anim){
  const asset=anim.assetPath||config.meta.assetPath;
  const type=anim.renderType||config.meta.renderType;
  return config.resources?.[asset+'|'+type]||config;
}

export function drawModCharacter(ctx,assets,config,{x,y,scale=.65,direction='idle',animation=null,time=0,beat=0,bopBeats=1,player=false}={}){
  const halves=config.animations.some(anim=>anim.name==='danceLeft');
  const dance=halves?(Math.floor(Math.max(0,beat)/Math.max(.00001,bopBeats))%2?'danceRight':'danceLeft'):'idle';
  const requested=animation||(direction==='idle'?dance:'sing'+direction);
  const names=[requested,requested.replace(/miss|-alt/g,''),dance,config.meta.startingAnimation,'idle'];
  const anim=names.flatMap(name=>config.animations.filter(item=>item.name===name))[0]||config.animations[0]||{prefix:'idle'};
  const resource=modAnimationResource(config,anim),size=scale*config.scale;
  const [offsetX=0,offsetY=0]=anim.offsets||[],[globalX=0,globalY=0]=config.globalOffsets||[];
  const flip=nativeFacing(config.meta.flipX,player)!==!!anim.flipX;
  ctx.save();
  if(config.meta.isPixel)ctx.imageSmoothingEnabled=false;
  ctx.translate(x-config.width*size/2-(globalX+offsetX)*size,y-config.height*size-(globalY+offsetY)*size);
  ctx.scale(size,size);
  if(flip){ctx.translate(config.width,0);ctx.scale(-1,1);}
  if(anim.flipY){ctx.translate(0,config.height);ctx.scale(1,-1);}
  renderModAnimation(ctx,assets,resource,anim,time,config.origin);
  ctx.restore();
}

function renderModAnimation(ctx,assets,resource,animation,time,origin){
  const prefix=animation.prefix??animation.name??'',fps=animation.frameRate||24;
  const indices=animation.frameIndices?.length?animation.frameIndices:null,loop=!!animation.looped;
  if(resource.animate){resource.animate.draw(ctx,prefix,time,fps,loop,indices,origin);return;}
  const frames=assets.frames(resource.atlas,prefix);
  const age=Math.floor(Math.max(0,time)*fps/1000),length=indices?.length||frames.length;
  if(!length)return;
  const cursor=loop?age%length:Math.min(length-1,age);
  assets.draw(ctx,resource.atlas,frames[indices?.[cursor]??cursor]||frames[0],0,0,1);
}

export function drawModStageProps(ctx,assets,stage,options={}){
  const {foreground=false}=options;
  if(!stage)return;
  for(const prop of stage.props){
    if(((prop.zIndex||0)>=350)!==foreground)continue;
    drawModStageProp(ctx,assets,prop,options);
  }
}

export function drawModStageProp(ctx,assets,prop,{time=0,beat=0,bpm=100,worldScale=.72,originX=180,originY=-20,pan=0,camera=null,forced=null}={}){
  const [px,py]=prop.position||[0,0];
  const [sx,sy]=Array.isArray(prop.scale)?prop.scale:[prop.scale??1,prop.scale??1];
  const [scrollX=1,scrollY=1]=prop.scroll||[];
  const [cameraX,cameraY]=camera||[0,0];
  const x=originX+px*worldScale-pan*scrollX+cameraX*(1-scrollX);
  const y=originY+py*worldScale+cameraY*(1-scrollY);
  const image=assets.images[prop.image];
  const period=prop.danceEvery||0;
  const current=forced&&time<forced.until?forced:null;
  const dance=period&&Math.floor(Math.max(0,beat)/period)%2?'danceRight':'danceLeft';
  const animations=prop.animations||[];
  const animation=animations.find(anim=>anim.name===(current?.name||dance))
    ||animations.find(anim=>anim.name===prop.startingAnimation)||animations[0];
  ctx.save();
  ctx.globalAlpha*=prop.alpha??1;
  if(prop.isPixel)ctx.imageSmoothingEnabled=false;
  const blend=String(prop.blend||prop.blendMode||'').toLowerCase();
  if(blend==='add')ctx.globalCompositeOperation='lighter';
  else if(['multiply','screen','overlay','darken','lighten','difference'].includes(blend))ctx.globalCompositeOperation=blend;
  if(prop.solid){
    ctx.fillStyle=prop.solid;
    ctx.fillRect(x,y,sx*worldScale,sy*worldScale);
  }else if(animation&&(prop.frames||prop.animate)||prop.angle||prop.flipX||prop.flipY){
    const frame=prop.frames?.find(f=>f.name.startsWith(animation?.prefix||''));
    const width=frame?.frameWidth||frame?.width||image?.width||0,height=frame?.frameHeight||frame?.height||image?.height||0;
    const [ox=0,oy=0]=animation?.offsets||[];
    const age=current?time-current.since:period?Math.max(0,beat)%period*60000/bpm:time;
    ctx.translate(x,y);
    ctx.scale(sx*worldScale,sy*worldScale);
    if(prop.angle){ctx.translate(width/2,height/2);ctx.rotate(prop.angle*Math.PI/180);ctx.translate(-width/2,-height/2);}
    if(!!prop.flipX!==!!animation?.flipX){ctx.translate(width,0);ctx.scale(-1,1);}
    if(!!prop.flipY!==!!animation?.flipY){ctx.translate(0,height);ctx.scale(1,-1);}
    ctx.translate(-ox,-oy);
    if(animation&&(prop.frames||prop.animate))renderModAnimation(ctx,assets,prop,animation,age);
    else if(image)assets.image(ctx,prop.image,0,0,width,height);
  }else if(image){
    assets.image(ctx,prop.image,x,y,image.width*worldScale*sx,image.height*worldScale*sy);
  }
  ctx.restore();
}
