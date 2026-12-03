import {ModLibrary as ImportedLibrary} from './mods.js?v=212becd5fc35f2';
import {ModLibrary as PackageLibrary} from './package-library.js?v=212becd5fc35f2';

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
  playerProfile(character){
    const id={'remnants-bf':'bf-remnants','remnants-pico':'pico-remnants'}[character];
    return id?this.packageRecord?.players.find(player=>player.id.endsWith('/'+id)):null;
  }
  supportsPlayer(song,character){
    if(!this.isPackage(song))return !character.startsWith('remnants-');
    const profile=this.playerProfile(character);
    if(profile)return this.packages.playerOwnsSong(profile,song);
    const player=this.item(song).item.metadata.playData?.characters?.player;
    return character==='bf'&&player==='bf-default-remnants'||character==='pico'&&player==='pico-default-remnants';
  }
  characterName(character){
    return this.playerProfile(character)?.name||{bf:'Boyfriend',pico:'Pico',sky:'Sky'}[character]||character;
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
