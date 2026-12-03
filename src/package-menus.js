import {modAnimateLoad,modAssetPath,modImage,modXMLFrames,loadModFreeplayIcon} from './package-visuals.js?v=212becd5fc35f2';

// Menu media lives outside song caches so changing songs cannot dispose it.
export class PackageMenus {
  constructor(library,selector,freeplay){this.library=library;this.selector=selector;this.freeplay=freeplay;this.pending=new Map();}
  load(character){
    const profile=this.library.playerProfile(character);
    if(!profile||!this.library.packageRecord.enabled)return Promise.resolve();
    if(!this.pending.has(character)){
      const task=this.install(character,profile).catch(error=>{this.pending.delete(character);throw error;});
      this.pending.set(character,task);
    }
    return this.pending.get(character);
  }
  async loadSelection(){for(const id of ['remnants-pico','remnants-bf'])await this.load(id);}
  async install(id,profile){
    const zip=await this.library.archive(this.library.packageRecord),item={root:this.library.packageRecord.root||''};
    const source=profile.source,short=profile.id.split('/').at(-1);
    const image=async asset=>{const path=modAssetPath(zip,item,asset,'png');return path?modImage(zip,path):null;};
    const atlas=async asset=>{
      const [img,path]=await Promise.all([image(asset),Promise.resolve(modAssetPath(zip,item,asset,'xml'))]);
      return {image:img,frames:path?modXMLFrames(await zip.text(path)):[]};
    };
    const [player,partner,icon,nameImage,dj,style]=await Promise.all([
      modAnimateLoad(zip,item,'charSelect/'+short+'Chill'),
      modAnimateLoad(zip,item,source.charSelect.gf.assetPath),
      loadModFreeplayIcon(zip,item,profile.ownedChars[0]),
      image('charSelect/'+short+'Nametag'),
      modAnimateLoad(zip,item,source.freeplayDJ.assetPath),
      zip.json(item.root+'data/ui/freeplay/styles/'+source.freeplayStyle+'.json')
    ]);
    if(!player||!partner||!dj)throw Error('Original Remnants menu animation is missing.');
    const [bg,capsule,selector,numbers,album]=await Promise.all([image(style.bgAsset),atlas(style.capsuleAsset),atlas(style.selectorAsset),atlas(style.numbersAsset),zip.json(item.root+'data/ui/freeplay/albums/remnants.json')]);
    const [albumArt,albumTitle]=await Promise.all([image(album.albumArtAsset),atlas(album.albumTitleAsset)]);
    this.selector.registerCharacter(id,{name:profile.name,slot:id==='remnants-bf'?8:source.charSelect.position,player,partner,icon,nameImage});
    this.freeplay.customProfiles??={};
    const bgName=id+'Bg',capsuleName=id+'Capsule';
    this.freeplay.images[bgName]=bg;
    this.freeplay.images[capsuleName]=capsule.image;
    this.freeplay.atlases[capsuleName]=capsule.frames;
    const selectorName=id+'Selector',numbersName=id+'Numbers';
    for(const [name,resource] of [[selectorName,selector],[numbersName,numbers]]){this.freeplay.images[name]=resource.image;this.freeplay.atlases[name]=resource.frames;}
    this.freeplay.images.remnants=albumArt;this.freeplay.images.remnantstitle=albumTitle.image;this.freeplay.atlases.remnantstitle=albumTitle.frames;
    this.freeplay.skyAlbums??={};this.freeplay.skyAlbums.remnants={...album,label:album.albumOSTName};
    this.freeplay.customProfiles[id]={dj,source:source.freeplayDJ,bgName,capsuleName,selectorName,numbersName};
  }
}
