import {EXTRA_EVENT_SCHEMAS,extensionPackage} from './extra-events.js?v=1d6779225eb1b2';
import {ZipArchive} from './zip.js?v=1d6779225eb1b2';
import {vsliceLevels,vsliceToClassic} from './package-vslice.js?v=1d6779225eb1b2';
import {loadModVisuals,loadModFreeplayIcon,modAssetPath} from './package-visuals.js?v=1d6779225eb1b2';
import {isBuiltInQtDuplicate} from './expanded-content.js?v=1d6779225eb1b2';
const MOD_EVENTS=new Set([...Object.keys(EXTRA_EVENT_SCHEMAS),'FocusCamera','ZoomCamera','PlayAnimation','SetCameraBop','ScrollSpeed','SetTargetBopSpeed','SetHealthIcon']);
const MOD_EXTENSIONS=['ogg','mp3','wav'];
function modRequest(request){return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
export class ModLibrary {
  constructor(){this.records=[];this.archives=new Map();this.visuals=new Map();this.menuIcons=new Map();this.db=null;this.sessionOnly=false;}
  async init(){try{this.db=await new Promise((resolve,reject)=>{const request=indexedDB.open('fnf-browser-mods',1);request.onupgradeneeded=()=>request.result.createObjectStore('mods',{keyPath:'id'});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});this.records=await modRequest(this.db.transaction('mods').objectStore('mods').getAll());}catch{this.sessionOnly=true;}for(const record of this.records)if(!record.players){await this.loadPlayers(record,await this.archive(record));await this.save(record);}return this.songs();}
  async save(record){if(this.db){try{await new Promise((resolve,reject)=>{const tx=this.db.transaction('mods','readwrite');tx.objectStore('mods').put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});return true;}catch{this.sessionOnly=true;return false;}}return false;}
  async archive(record){if(!this.archives.has(record.id))this.archives.set(record.id,ZipArchive.open(record.blob));return this.archives.get(record.id);}
  async loadPlayers(record,zip){
    record.players=[];
    const folders=[record.root+'data/players/',record.root+'assets/data/players/'];
    for(const path of zip.entries.keys()){
      const folder=folders.find(folder=>path.startsWith(folder)&&!path.slice(folder.length).includes('/'));
      if(!folder||!path.endsWith('.json'))continue;
      try{
        const data=await zip.json(path);
        if(!Array.isArray(data.ownedChars)||!data.ownedChars.length)continue;
        const id=path.slice(folder.length,-5);
        record.players.push({id:record.id+'/'+id,name:String(data.name||id),ownedChars:data.ownedChars.filter(id=>typeof id==='string'),recordId:record.id,source:data});
      }catch(error){record.report.push('Player profile '+path+': '+error.message);}
    }
  }
  players(){return this.records.filter(record=>record.enabled).flatMap(record=>record.players||[]);}
  playerOwnsSong(profile,song){
    if(song.mod?.recordId!==profile.recordId)return false;
    const {item}=this.item(song);
    return profile.ownedChars.includes(item.metadata.playData?.characters?.player);
  }
  findAudio(zip,root,songId,stem,near=''){for(const folder of [`${root}songs/${songId}/`,`${root}assets/songs/${songId}/`,near,root])for(const ext of MOD_EXTENSIONS){const found=zip.find(folder+stem+'.'+ext);if(found)return found;}return null;}
  async importFile(file,onProgress=()=>{}){
    onProgress('Reading ZIP directory…');const zip=await ZipArchive.open(file),id='zip-'+zip.signature;let manifest={};const manifestPath=zip.suffix('_polymod_meta.json');if(manifestPath){try{manifest=await zip.json(manifestPath);}catch(e){throw new Error('The mod manifest is invalid: '+e.message);}}
    const record={id,root:manifestPath?manifestPath.slice(0,-'_polymod_meta.json'.length):'',packageId:manifest.id,title:String(manifest.title||manifest.name||file.name.replace(/\.(zip|fnfc)$/i,'')),description:String(manifest.description||''),author:String(manifest.author||manifest.contributors?.map(c=>c.name).join(', ')||'Unknown'),version:String(manifest.mod_version||manifest.version||''),enabled:true,created:Date.now(),blob:file,size:file.size,items:[],report:[],scriptCount:0};
    const paths=[...zip.entries.keys()];
    const songMetadata=/[^/]+-metadata(?:-[^/]+)?\.json$/i;
    const sourcePaths=paths.filter(p=>p.startsWith(record.root)&&/^(?:assets\/)?data\/songs\//i.test(p.slice(record.root.length))&&songMetadata.test(p));
    const metadataPaths=sourcePaths.length?sourcePaths:paths.filter(p=>songMetadata.test(p)&&zip.find(p.replace(/-metadata(?=-|\.json$)/i,'-chart')));
    record.scriptCount=paths.filter(p=>/\.(hxc|hxs|hx|dll|exe|so|dylib)$/i.test(p)).length;
    record.extension=extensionPackage(manifest,[...zip.entries.keys()]);
    if(record.extension)record.report.push(record.extension==='extra-events'?'Extra Events compatibility enabled: camera fade, flash, shake, rotation, vignette, lyrics, countdowns, strumline movement, sound playback and track volume.':'Duplicate Variations Handler compatibility enabled: matching songs share a Freeplay row and open an album selector. Every version keeps its own charts, audio and assets.');
    if(record.scriptCount&&!record.extension)record.report.push(`${record.scriptCount} script/native-code files are present. This player loads their song data and assets but does not execute Haxe scripts or native extensions.`);
    let done=0;for(const metadataPath of metadataPaths){onProgress(`Reading song metadata ${++done}/${metadataPaths.length}…`);const m=metadataPath.match(/^(.*\/)?(.+)-metadata(?:-(.+))?\.json$/i);if(!m)continue;const folder=m[1]||'',songId=m[2],variation=m[3]||'default',marker=metadataPath.toLowerCase().indexOf('data/songs/'),root=marker>=0?metadataPath.slice(0,marker):folder,chartPath=zip.find(folder+songId+'-chart'+(variation==='default'?'':'-'+variation)+'.json');
      if(!chartPath){record.report.push(`${songId}/${variation}: chart file is missing.`);continue;}
      let metadata,chart;try{metadata=await zip.json(metadataPath);chart=await zip.json(chartPath);}catch(e){record.report.push(`${songId}: invalid song JSON (${e.message}).`);continue;}
      if(metadata.timeFormat&&metadata.timeFormat!=='ms'){record.report.push(`${songId}: timeFormat "${metadata.timeFormat}" is not supported.`);continue;}const levels=vsliceLevels(metadata,chart);if(!levels.length){record.report.push(`${songId}: no playable difficulty arrays.`);continue;}
      const chars=metadata.playData?.characters||{},instId=chars.instrumental||'',inst=this.findAudio(zip,root,songId,'Inst'+(instId?'-'+instId:''),folder)||this.findAudio(zip,root,songId,'Inst'+(variation!=='default'?'-'+variation:''),folder)||this.findAudio(zip,root,songId,'Inst',folder);
      if(!inst){record.report.push(`${songId}/${variation}: instrumental audio is missing.`);continue;}
      const style=metadata.playData?.noteStyle;if(style&&!['funkin','normal','pixel'].includes(style)&&!zip.find(root+'data/notestyles/'+style+'.json'))record.report.push(songId+': the definition for note style "'+style+'" is missing.');
      if(levels.some(l=>chart.notes[l].some(n=>n.d>=8)))record.report.push(songId+': notes beyond the two standard strumlines are not playable in this browser.');
      const unknownEvents=[...new Set((chart.events||[]).map(e=>e.e).filter(e=>e&&!MOD_EVENTS.has(e)))],noteKinds=[...new Set(levels.flatMap(l=>chart.notes[l].map(n=>n.k).filter(Boolean)))];if(unknownEvents.length)record.report.push(`${songId}: custom events not implemented: ${unknownEvents.join(', ')}.`);if(noteKinds.length)record.report.push(`${songId}: custom note kinds are kept in exports; scripted mechanics are not run (${noteKinds.join(', ')}).`);
      const name=String(metadata.songName||songId);
      const instrumentals=(chars.altInstrumentals||[]).filter(alt=>alt!==instId&&this.findAudio(zip,root,songId,'Inst'+(alt?'-'+alt:''),folder));
      record.items.push({key:songId+':'+variation,songId,variation,root,folder,metadataPath,chartPath,metadata,levels,instrumental:inst,defaultInstId:instId,instrumentals,name:name+(variation==='default'||/\([^)]*mix\)|\berect\b/i.test(name)?'':` (${variation})`),bpm:Number(metadata.timeChanges?.[0]?.bpm)||100,noteCounts:Object.fromEntries(levels.map(l=>[l,chart.notes[l].length])),unknownEvents,noteKinds});
    }
    await this.loadPlayers(record,zip);
    record.levels=[];
    for(const path of paths.filter(p=>p.startsWith(record.root)&&/^data\/levels\/[^/]+\.json$/i.test(p.slice(record.root.length)))){
      try{
        const level=await zip.json(path);
        if(level.visible===false||!Array.isArray(level.songs)||!level.songs.length)continue;
        const songs=level.songs.map(id=>record.items.find(item=>item.songId===id&&item.variation==='default')||record.items.find(item=>item.songId===id));
        if(songs.some(item=>!item))continue;
        record.levels.push({id:path.split('/').at(-1).slice(0,-5),name:String(level.name||record.title),color:level.background,
          titleAsset:modAssetPath(zip,{root:record.root},level.titleAsset,'png'),items:songs.map(song=>song.key)});
      }catch(error){record.report.push(`Story level ${path.split('/').at(-1)}: ${error.message}.`);}
    }
    if(!record.items.length&&!record.extension)record.report.push('No playable V-Slice songs were found. Expected <song>-metadata.json, matching <song>-chart.json and an instrumental audio file.');
    if(record.items.length&&!record.report.length)record.report.push('Song charts, audio and supported visual assets are compatible.');this.archives.set(id,Promise.resolve(zip));const previous=this.records.find(r=>r.id===id);if(previous)record.created=previous.created;this.records=this.records.filter(r=>r.id!==id);this.records.push(record);onProgress('Saving this mod in your browser…');const persisted=await this.save(record);if(!persisted)record.report.push('Browser storage is unavailable or full; this mod is available for this session only.');return record;
  }
  songs(content){return this.records.filter(r=>r.enabled).sort((a,b)=>a.created-b.created).flatMap(record=>record.items
    .filter(item=>!content||!isBuiltInQtDuplicate(record,item,content))
    .map(item=>({id:`mod/${record.id}/${item.key}`,name:item.name,originalSongId:item.songId,bpm:item.bpm,week:'MOD',mod:{recordId:record.id,itemKey:item.key},difficulties:item.levels,opponent:item.metadata.playData?.characters?.opponent||'dad',stage:item.metadata.playData?.stage||'mainStage',artist:item.metadata.artist||record.author,file:'mod'})));}
  weeks(songs){
    const ids=new Set(songs.map(song=>song.id));
    return this.records.filter(record=>record.enabled).flatMap(record=>(record.levels||[]).flatMap(level=>{
      const ordered=level.items.map(key=>`mod/${record.id}/${key}`);
      if(ordered.some(id=>!ids.has(id)))return [];
      return [{id:`mod/${record.id}/${level.id}`,name:level.name,color:level.color,songs:ordered,mod:true,titleAsset:level.titleAsset,record}];
    }));
  }
  item(song){const record=this.records.find(r=>r.id===song.mod.recordId),item=record?.items.find(i=>i.key===song.mod.itemKey);if(!record||!item)throw new Error('This mod is no longer enabled.');return {record,item};}
  freeplayIcon(song){
    if(!song.mod)return null;
    if(!this.menuIcons.has(song.id)){
      const {record,item}=this.item(song),entry={art:null};
      this.menuIcons.set(song.id,entry);
      this.archive(record).then(zip=>loadModFreeplayIcon(zip,item,song.opponent))
        .then(art=>{entry.art=art;}).catch(()=>{});
    }
    return this.menuIcons.get(song.id)?.art;
  }
  choice(song,level,instrumental='default'){const {record,item}=this.item(song);if(!item.levels.includes(level))throw new Error('This mod has no '+level+' difficulty.');return {id:song.id,name:item.name,originalSongId:item.songId,bpm:item.bpm,level,character:item.metadata.playData?.characters?.player?.includes('pico')?'pico':'bf',characters:item.metadata.playData?.characters||{},stage:item.metadata.playData?.stage||'mainStage',noteStyle:item.metadata.playData?.noteStyle,album:item.metadata.playData?.album||'volume1',chartUrl:`mod:${record.id}/${item.key}/${level}`,mod:{recordId:record.id,itemKey:item.key,instrumental},previewStart:item.metadata.playData?.previewStart??15000,previewEnd:item.metadata.playData?.previewEnd??45000,ratings:item.metadata.playData?.ratings||{},artist:item.metadata.artist,charter:item.metadata.charter};}
  resolve(choice){const record=this.records.find(r=>r.id===choice.mod?.recordId),item=record?.items.find(i=>i.key===choice.mod?.itemKey);if(!record||!item)throw new Error('Mod data is unavailable.');return {record,item};}
  async chart(choice){const {record,item}=this.resolve(choice),zip=await this.archive(record);return vsliceToClassic(item.metadata,await zip.json(item.chartPath),choice.level);}
  instrumentals(song){const {item}=this.item(song);return ['default',...(item.instrumentals||item.metadata.playData?.characters?.altInstrumentals||[]).map(id=>id||'original')];}
  async audioSources(choice){const {record,item}=this.resolve(choice),zip=await this.archive(record),chars=item.metadata.playData?.characters||{},selected=choice.mod.instrumental,alternate=selected&&selected!=='default',instId=alternate?(selected==='original'?'':selected):item.defaultInstId;let instrumental=alternate?this.findAudio(zip,item.root,item.songId,'Inst'+(instId?'-'+instId:''),item.folder):item.instrumental;if(!instrumental)throw new Error('The selected instrumental is not included in this ZIP.');const offsets=item.metadata.offsets||{},useAlternateOffsets=alternate||!!instId&&(Object.hasOwn(offsets.altInstrumentals||{},instId)||Object.hasOwn(offsets.altVocals||{},instId)),baseOffset=useAlternateOffsets?(offsets.altInstrumentals?.[instId]??offsets.instrumental??0):(offsets.instrumental||0),paths=[instrumental],trackOffsets=[Number(baseOffset)||0],roles=['instrumental'];
    for(const side of ['player','opponent']){const ids=Array.isArray(chars[side+'Vocals'])?chars[side+'Vocals']:[chars[side]|| (side==='player'?'bf':'dad')];for(const original of ids){let char=original,found=null;while(char&&!found){for(const suffix of [item.variation==='default'?'':'-'+item.variation,'']){found=this.findAudio(zip,item.root,item.songId,'Voices-'+char+suffix,item.folder);if(found)break;}char=char.includes('-')?char.slice(0,char.lastIndexOf('-')):'';}if(found&&!paths.includes(found)){paths.push(found);roles.push(side);const extra=useAlternateOffsets?(offsets.altVocals?.[instId]?.[original]??0):(offsets.vocals?.[original]??0);trackOffsets.push((Number(baseOffset)||0)+(Number(extra)||0));}}}
    if(paths.length===1){const combined=this.findAudio(zip,item.root,item.songId,'Voices'+(item.variation==='default'?'':'-'+item.variation),item.folder)||this.findAudio(zip,item.root,item.songId,'Voices',item.folder);if(combined){paths.push(combined);roles.push('combined');trackOffsets.push(Number(baseOffset)||0);}}
    return {urls:await Promise.all(paths.map(p=>zip.url(p))),offsets:trackOffsets,roles};
  }
  async getVisuals(choice,assets){const key=choice.mod.recordId+'/'+choice.mod.itemKey+JSON.stringify(choice.visualOverrides||{});if(!this.visuals.has(key)){const {record,item}=this.resolve(choice);this.visuals.set(key,this.archive(record).then(zip=>loadModVisuals(zip,choice.visualOverrides?{...item,metadata:{...item.metadata,playData:{...item.metadata.playData,characters:choice.visualOverrides.characters,stage:choice.visualOverrides.stage}}}:item,assets,key)).then(result=>{for(const line of result.report)if(!record.report.includes(line))record.report.push(line);return result;}));}return this.visuals.get(key);}
  extensionEnabled(id){return this.records.some(record=>record.enabled&&record.extension===id);}
  async album(song){
    const {record,item}=this.item(song),zip=await this.archive(record),id=item.metadata.playData?.album;
    if(!id)return null;
    const path=zip.find(item.root+'data/ui/freeplay/albums/'+id+'.json')||zip.suffix('/data/ui/freeplay/albums/'+id+'.json');
    if(!path)return null;
    const data=await zip.json(path),asset=data.albumArtAsset||'';
    const image=modAssetPath(zip,item,asset,'png');
    return image?zip.url(image):null;
  }
  async enable(id,value){const r=this.records.find(r=>r.id===id);if(!r)return;r.enabled=value;await this.save(r);}
  async remove(id){const r=this.records.find(r=>r.id===id);this.records=this.records.filter(r=>r.id!==id);if(this.db)await new Promise((resolve,reject)=>{const tx=this.db.transaction('mods','readwrite');tx.objectStore('mods').delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});const archive=await this.archives.get(id);archive?.dispose();this.archives.delete(id);for(const key of this.visuals.keys())if(key.startsWith(id+'/'))this.visuals.delete(key);for(const key of this.menuIcons.keys())if(key.startsWith('mod/'+id+'/'))this.menuIcons.delete(key);return r;}
}
