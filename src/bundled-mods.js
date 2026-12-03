import {ModLibrary as ImportedLibrary} from './mods.js?v=49e04a2274364f';
import {ModLibrary as PackageLibrary} from './package-library.js?v=49e04a2274364f';

const PACKAGE_ROOT='assets/packages/remnants/';
const MIME={png:'image/png',ogg:'audio/ogg',mp3:'audio/mpeg',wav:'audio/wav',mp4:'video/mp4',json:'application/json',xml:'application/xml'};

export class HostedArchive {
  constructor(root,files){
    this.root=root;this.entries=new Map(Object.entries(files));
    this.casePaths=new Map([...this.entries.keys()].map(path=>[path.toLowerCase(),path]));
    this.urls=new Map();this.jsonCache=new Map();
  }
  find(path){return this.casePaths.get(String(path).replaceAll('\\','/').toLowerCase())||null;}
  suffix(ending){return [...this.entries.keys()].find(path=>path.toLowerCase().endsWith(ending.toLowerCase()))||null;}
  async bytes(path){
    const actual=this.find(path),entry=this.entries.get(actual);
    if(!entry)throw Error('Package asset is missing: '+path);
    const buffers=await Promise.all(entry.parts.map(async part=>{
      const response=await fetch(this.root+part);
      if(!response.ok)throw Error('Could not load package asset: '+actual);
      return response.arrayBuffer();
    }));
    const bytes=new Uint8Array(await new Blob(buffers).arrayBuffer());
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),value=>value.toString(16).padStart(2,'0')).join('');
    if(bytes.length!==entry.size||hash!==entry.sha256)throw Error('Package integrity check failed: '+actual);
    return bytes;
  }
  async text(path){return new TextDecoder().decode(await this.bytes(path)).replace(/^\uFEFF/,'');}
  async json(path){
    const actual=this.find(path)||path;
    if(!this.jsonCache.has(actual)){
      const pending=this.text(actual).then(JSON.parse);
      this.jsonCache.set(actual,pending);
      pending.catch(()=>this.jsonCache.delete(actual));
    }
    return this.jsonCache.get(actual);
  }
  async url(path){
    const actual=this.find(path)||path;
    if(!this.urls.has(actual)){
      const pending=this.bytes(actual).then(bytes=>URL.createObjectURL(new Blob([bytes],{type:MIME[actual.split('.').at(-1).toLowerCase()]||'application/octet-stream'})));
      this.urls.set(actual,pending);pending.catch(()=>this.urls.delete(actual));
    }
    return this.urls.get(actual);
  }
  releaseUrls(){for(const url of this.urls.values())url.then(URL.revokeObjectURL);this.urls.clear();}
  dispose(){this.releaseUrls();this.jsonCache.clear();}
}

export class BundledMods extends ImportedLibrary {
  constructor(){super();this.packages=new PackageLibrary();this.packageRecord=null;}
  async init(){
    await super.init();
    try{
      const response=await fetch(PACKAGE_ROOT+'catalog.json',{cache:'no-cache'});
      if(!response.ok)throw Error('Remnants catalogue could not load.');
      const {record,files}=await response.json();
      record.enabled=localStorage.getItem('fnf-bundled-remnants-enabled')!=='false';
      this.packageRecord=record;this.packages.records=[record];this.records.push(record);
      this.packages.archives.set(record.id,Promise.resolve(new HostedArchive(PACKAGE_ROOT,files)));
    }catch(error){console.warn('Remnants package unavailable',error);this.packageError=error.message;}
    return this.songs();
  }
  isPackage(choice){return Boolean(this.packageRecord&&choice?.mod?.recordId===this.packageRecord.id);}
  async preparePackage(choice,assets){
    const key=this.isPackage(choice)?choice.mod.itemKey+JSON.stringify(choice.visualOverrides||{}):null;
    if(key===this.activeVisualKey)return;
    const prefix='mod/'+this.packageRecord?.id+'/';
    for(const name of Object.keys(assets.images))if(name.startsWith(prefix))delete assets.images[name];
    for(const name of Object.keys(assets.atlases))if(name.startsWith(prefix))delete assets.atlases[name];
    for(const name of assets.groups.keys())if(name.startsWith(prefix))assets.groups.delete(name);
    this.packages.visuals.clear();
    if(this.activeVisualKey)(await this.packages.archive(this.packageRecord)).releaseUrls();
    this.activeVisualKey=key;
  }
  archive(record){return record.bundled?this.packages.archive(record):super.archive(record);}
  save(record){if(record.bundled){localStorage.setItem('fnf-bundled-remnants-enabled',String(record.enabled));return Promise.resolve(true);}return super.save(record);}
  remove(id){if(id===this.packageRecord?.id)return this.enable(id,false);return super.remove(id);}
  choice(song,...args){const choice=this.isPackage(song)?this.packages.choice(song,...args):super.choice(song,...args);if(this.isPackage(song))choice.mod.bundled=true;return choice;}
  chart(choice){return this.isPackage(choice)?this.packages.chart(choice):super.chart(choice);}
  instrumentals(song){return this.isPackage(song)?this.packages.instrumentals(song):super.instrumentals(song);}
  audioSources(choice){return this.isPackage(choice)?this.packages.audioSources(choice):super.audioSources(choice);}
  getVisuals(choice,assets){return this.isPackage(choice)?this.packages.getVisuals(choice,assets):super.getVisuals(choice,assets);}
  freeplayIcon(song){return this.isPackage(song)?this.packages.freeplayIcon(song):super.freeplayIcon(song);}
  album(song){return this.isPackage(song)?this.packages.album(song):super.album(song);}
  syncWeeks(weeks,songs){
    for(let index=weeks.length-1;index>=0;index--)if(weeks[index].bundledPackage)weeks.splice(index,1);
    for(const week of this.packages.weeks(songs))weeks.push({...week,bundledPackage:true,character:'bf'});
  }
}

export function openBundledSongs(library,{onPlay,onClose}={}){
  const record=library.packageRecord;
  const panel=document.createElement('section');panel.className='bundled-song-picker';
  panel.setAttribute('aria-label',"Funkin' Remnants");
  const title=document.createElement('h1');title.textContent=record?.title||"Funkin' Remnants";panel.append(title);
  if(!record){const error=document.createElement('p');error.textContent=library.packageError||'Package unavailable.';panel.append(error);}
  const close=()=>{panel.remove();onClose?.();};
  const toolbar=document.createElement('div');toolbar.className='bundled-toolbar';panel.append(toolbar);
  const roster=document.createElement('select');roster.setAttribute('aria-label','Remnants playable character');
  for(const player of [{id:'all',name:'All Remnants songs'},...(record?.players||[])]){
    const option=document.createElement('option');option.value=player.id;option.textContent=player.name;roster.append(option);
  }
  const difficulty=document.createElement('select');difficulty.setAttribute('aria-label','Remnants difficulty');
  for(const name of ['easy','normal','hard','erect','nightmare']){const option=document.createElement('option');option.value=name;option.textContent=name;difficulty.append(option);}
  difficulty.value='normal';toolbar.append(roster,difficulty);
  const list=document.createElement('div');list.className='bundled-songs';panel.append(list);
  const render=()=>{
    list.replaceChildren();
    const profile=record?.players.find(player=>player.id===roster.value);
    for(const song of library.packages.songs()){
      if(profile&&!library.packages.playerOwnsSong(profile,song))continue;
      const button=document.createElement('button');button.textContent=song.name;
      button.disabled=!song.difficulties.includes(difficulty.value);
      button.onclick=async()=>{await library.enable(record.id,true);close();onPlay?.(song,difficulty.value);};
      list.append(button);
    }
  };
  roster.onchange=difficulty.onchange=render;render();
  const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Package credits and compatibility';details.append(summary);
  const credits=document.createElement('p');credits.textContent=record?[record.author,record.version,record.license].filter(Boolean).join(' · '):'';details.append(credits);
  for(const line of record?.report||[]){const p=document.createElement('p');p.textContent=line;details.append(p);}
  panel.append(details);
  const back=document.createElement('button');back.textContent='Back';back.onclick=close;panel.append(back);
  panel.addEventListener('keydown',event=>{event.stopPropagation();if(event.code==='Escape')close();});
  document.querySelector('#game').append(panel);roster.focus();
}
