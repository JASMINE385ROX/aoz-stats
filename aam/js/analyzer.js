
'use strict';

const $=id=>document.getElementById(id);
const canvas=document.createElement('canvas');
const ctx=canvas.getContext('2d',{willReadFrequently:true});

const VERSION='2.7';

const fields={
 event:'イベント',
 date:'開催日時',
 participants:'公式参加者数',
 members:'公式メンバー数',
 rank:'同盟順位',
 alliancePoints:'同盟ポイント'
};

const events=[
 ['Polar','A',/極地|遠征|Polar/i],
 ['Frenzy','B',/激戦|カーニバル|Frenzy/i],
 ['頂上戦争','A',/頂上|頂戦/],
 ['鉄血のバトルフィールド','C',/鉄血|バトルフィールド/],
 ['Wasteland','D',/荒廃|世界の対決|Wasteland/i],
 ['DOD','A',/決戦|デルタ|DOD/i],
 ['Void','B',/時空|Void/i],
 ['グローバル覇権の争い','A',/グローバル|覇権/]
];

const layouts={
 A:[
  ['participants',.18,.20],
  ['rank',.40,.20],
  ['alliancePoints',.61,.22]
 ],
 B:[
  ['members',.28,.22],
  ['alliancePoints',.49,.40]
 ],
 C:[['participants',.39,.22]],
 D:[
  ['participants',.28,.22],
  ['alliancePoints',.49,.27]
 ]
};

const DICT_KEY='aoz_player_dictionary_v27';
const MIGRATION_KEY='aoz_player_dictionary_v27_migrated';

const OLD_DICT_KEYS=[
 'aoz_player_dictionary_v26',
 'aoz_player_dictionary_v25',
 'aoz_player_dictionary_v24'
];

const NAME_IMAGE_LIMIT=12;

const NAME_IMAGE_CONFIG={
 width:160,
 height:24,
 strongDistance:.19,
 veryStrongDistance:.12,
 candidateDistance:.32,
 conflictMargin:.065,
 duplicateDistance:.035
};

let files=[],data=[],issues=[];
let selected=new Set();

let busy=false,cancel=false,complete=false;
let layout=null;
let merged=0,sequence=0;
let absentMode=false,absentBoundary=null;
let autoEnabled=true,startedAt=0;
let previousPage=[],skippedOCR=0;
let recoveredRows=0,visualDashCount=0,pageGaps=0;
let nameWorker=null;
let dictionary=[];
let originalImage=null;
let originalURL='';
let nameChanges=0;
let avatarMatches=0;
let namePassComplete=false;

let nameOCRSkipped=0;
let nameOCRSkippedRows=0;
let dictionaryOCRSkipped=0;
let simpleOCRSkipped=0;
let additionalNameOCR=0;
let nameImageMatches=0;
let dictionaryConflicts=0;
let highConfidenceConflicts=0;
let multilingualStarts=0;
let multilingualFailed=false;
let initialNameReview=0;
let regressionProtected=false;
let previewToken=0;

function log(s){
 $('log').textContent+=s+'\n';
}

function unique(a){
 return [...new Set(a.filter(x=>
  x!==null&&x!==undefined&&x!==''
 ))];
}

function rawName(s){
 return String(s??'')
  .replace(/[\r\n]+/g,' ')
  .trim();
}

/*
 基本集計・重複判定専用。
 V2.5の正規化を変更しない。
 正式名称の保存には使用しない。
*/
function norm(s){
 return String(s??'')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]/gu,'');
}

/*
 辞書照合用。
 NFKCによる特殊文字の同一化を行わない。
*/
function nameKey(s){
 return rawName(s).normalize('NFC');
}

function looseKey(s){
 return rawName(s)
  .normalize('NFC')
  .toLowerCase();
}

function editSimilarity(a,b){
 a=Array.from(a);
 b=Array.from(b);

 if(!a.length||!b.length)return 0;

 let d=Array.from(
  {length:a.length+1},
  (_,i)=>[i]
 );

 for(let j=1;j<=b.length;j++)d[0][j]=j;

 for(let i=1;i<=a.length;i++){
  for(let j=1;j<=b.length;j++){
   d[i][j]=Math.min(
    d[i-1][j]+1,
    d[i][j-1]+1,
    d[i-1][j-1]+(a[i-1]!==b[j-1])
   );
  }
 }

 return 1-d[a.length][b.length]/
  Math.max(a.length,b.length);
}

function sim(a,b){
 return editSimilarity(norm(a),norm(b));
}

function suffix(a,b,min=5){
 a=String(a??'');
 b=String(b??'');

 if(a.length<b.length)[a,b]=[b,a];

 return b.length>=min&&
  a.length===b.length+1&&a.endsWith(b);
}

function num(s){
 let t=String(s??'')
  .normalize('NFKC')
  .trim()
  .replace(/[, .\s]/g,'');

 return /^\d+$/.test(t)&&
  Number.isSafeInteger(Number(t))
  ?Number(t):null;
}

function point(s){
 let t=String(s??'').normalize('NFKC').trim();

 return t&&/^[-—–−ー_\s]+$/.test(t)
  ?'--':num(t);
}

function vote(a){
 let m=new Map();

 for(let x of a){
  if(x===null||x===undefined||x==='')continue;
  m.set(x,(m.get(x)||0)+1);
 }

 return [...m].sort((a,b)=>b[1]-a[1])[0]?.[0]??null;
}

function newPlayerId(){
 return 'P'+Date.now().toString(36)+
  Math.random().toString(36).slice(2,10);
}

function simpleName(s){
 return /^[A-Za-z0-9][A-Za-z0-9 ]{2,29}$/.test(rawName(s));
}

function complexName(s){
 return !!rawName(s)&&!simpleName(s);
}

function nameQuality(s){
 let t=rawName(s);

 if(!t)return -100;

 let penalty=0;

 if(t.includes('\uFFFD'))penalty+=30;
 if(/[\u0000-\u001F]/u.test(t))penalty+=25;

 return -penalty;
}

/* ==================================================
 プレイヤー辞書
================================================== */

function validAvatar(a){
 return Array.isArray(a)&&
  a.length===768&&
  a.every(v=>Number.isInteger(v)&&v>=0&&v<=16);
}

function validNameImage(f){
 if(!f||f.version!==1)return false;

 const size=
  NAME_IMAGE_CONFIG.width*
  NAME_IMAGE_CONFIG.height;

 return typeof f.mask==='string'&&
  f.mask.length===size/4&&
  /^[0-9a-f]+$/i.test(f.mask)&&
  /[1-9a-f]/i.test(f.mask)&&
  Number.isFinite(f.aspect)&&
  f.aspect>0&&f.aspect<=100&&
  Number.isFinite(f.width)&&
  f.width>0&&f.width<=405&&
  Number.isFinite(f.height)&&
  f.height>0&&f.height<=49&&
  Number.isFinite(f.density)&&
  f.density>0&&f.density<=1;
}

function validateDictionary(list){
 if(!Array.isArray(list)){
  if(list&&Array.isArray(list.players)){
   list=list.players;
  }else{
   throw new Error('辞書形式が不正です');
  }
 }

 let ids=new Set();

 return list
  .filter(e=>e&&typeof e.name==='string'&&rawName(e.name))
  .map(e=>{
   let id=String(e.id||newPlayerId());

   if(ids.has(id)){
    throw new Error('辞書内でプレイヤーIDが重複しています：'+id);
   }

   ids.add(id);

   return {
    id,
    name:rawName(e.name),
    aliases:unique(
     Array.isArray(e.aliases)
      ?e.aliases.filter(x=>typeof x==='string').map(rawName)
      :[]
    ),
    powers:unique(
     Array.isArray(e.powers)
      ?e.powers.map(num)
      :[]
    ).slice(-20),
    avatars:Array.isArray(e.avatars)
     ?e.avatars.filter(validAvatar).slice(-5)
     :[],
    nameImages:Array.isArray(e.nameImages)
     ?e.nameImages.filter(validNameImage).slice(-NAME_IMAGE_LIMIT)
     :[],
    updated:String(e.updated||'')
   };
  });
}

function avatarDistance(a,b){
 if(!validAvatar(a)||!validAvatar(b))return 1;

 let sum=0;

 for(let i=0;i<a.length;i++){
  sum+=Math.abs(a[i]-b[i]);
 }

 return sum/(a.length*16);
}

function mergeAvatars(a,b){
 let result=[...(a||[])];

 for(let fp of b||[]){
  if(!validAvatar(fp))continue;

  if(!result.some(x=>avatarDistance(x,fp)<.025)){
   result.push(fp);
  }
 }

 return result.slice(-5);
}

function mergeDictionaryEntry(a,b){
 a.aliases=unique([
  ...a.aliases,...b.aliases
 ]);

 a.powers=unique([
  ...a.powers,...b.powers
 ]).slice(-20);

 a.avatars=mergeAvatars(
  a.avatars,b.avatars
 );

 a.nameImages=mergeNameImages(
  a.nameImages,b.nameImages
 );

 if(String(b.updated)>String(a.updated)){
  a.updated=b.updated;
 }

 return a;
}

function loadDictionary(){
 try{
  const saved=localStorage.getItem(DICT_KEY);
  const migrated=localStorage.getItem(MIGRATION_KEY);

  if(saved!==null){
   dictionary=validateDictionary(JSON.parse(saved));

   if(!migrated){
    localStorage.setItem(MIGRATION_KEY,'1');
   }

   return;
  }

  if(migrated){
   dictionary=[];
   return;
  }

  let result=[];

  /*
   V2.5を優先。
   V2.4にしか存在しないIDも保持する。
   異なるIDを名前だけで統合しない。
  */
  for(let key of OLD_DICT_KEYS){
   let old=localStorage.getItem(key);

   if(old===null)continue;

   let entries;

   try{
    entries=validateDictionary(JSON.parse(old));
   }catch(e){
    log('旧辞書読み込み失敗 '+key+'：'+e.message);
    throw e;
   }

   for(let e of entries){
    let existing=result.find(x=>x.id===e.id);

    if(existing){
     mergeDictionaryEntry(existing,e);
    }else{
     result.push(e);
    }
   }
  }

  dictionary=result;

  localStorage.setItem(
   DICT_KEY,JSON.stringify(dictionary)
  );

  localStorage.setItem(MIGRATION_KEY,'1');

  log('V2.7辞書初回移行：'+dictionary.length+'人');

 }catch(e){
  log('辞書読み込み失敗：'+e.message);
  alert('辞書の読み込み・移行に失敗しました。旧辞書は削除していません。');
 }
}

function persistDictionary(){
 try{
  localStorage.setItem(
   DICT_KEY,JSON.stringify(dictionary)
  );

  localStorage.setItem(MIGRATION_KEY,'1');

  renderDictionary();
  return true;

 }catch(e){
  alert('辞書を保存できません。容量不足の可能性があります。JSONバックアップを保存してください。');
  renderDictionary();
  return false;
 }
}

function renderDictionary(){
 let images=dictionary.reduce(
  (s,e)=>s+(e.nameImages||[]).length,0
 );

 $('dictionaryStatus').textContent=
  '登録済み：'+dictionary.length+'人 / '+
  'プロフィール画像：'+
  dictionary.filter(e=>e.avatars.length).length+'人 / '+
  '名前画像：'+
  dictionary.filter(e=>e.nameImages?.length).length+
  '人・'+images+'件';

 let root=$('dictionaryList');
 root.replaceChildren();

 for(let e of dictionary){
  let p=document.createElement('div');
  p.className='dictionaryEntry';

  let input=document.createElement('input');

  input.value=e.name;
  input.disabled=busy;
  input.dir='auto';
  input.spellcheck=false;
  input.autocapitalize='off';

  input.onchange=()=>{
   let n=rawName(input.value);

   if(!n){
    input.value=e.name;
    return;
   }

   if(dictionary.some(x=>
    x.id!==e.id&&nameKey(x.name)===nameKey(n)
   )){
    alert('同じ登録名が存在します');
    input.value=e.name;
    return;
   }

   if(!confirm(
    'プレイヤーIDを維持して正式名称を変更しますか？\n'+
    e.name+' → '+n+
    '\n所有者が変わった場合は、新規プレイヤーとして登録してください。'
   )){
    input.value=e.name;
    return;
   }

   e.name=n;
   e.updated=new Date().toISOString();

   persistDictionary();
  };

  let info=document.createElement('small');

  info.textContent=
   'ID：'+e.id+
   ' / OCR別名：'+e.aliases.join(' / ')+
   ' / 戦力履歴：'+e.powers.length+'件'+
   ' / プロフィール画像：'+e.avatars.length+'件'+
   ' / 名前画像：'+e.nameImages.length+'件';

  let del=document.createElement('button');

  del.textContent='削除';
  del.disabled=busy;

  del.onclick=()=>{
   if(busy)return;

   if(!confirm(e.name+'を辞書から削除しますか？'))return;

   dictionary=dictionary.filter(x=>x.id!==e.id);

   for(let r of data){
    if(r.playerId===e.id){
     r.playerId='';
     r.nameRegistered=false;
     r.dictionaryMatched=false;
     r.nameImageMatched=false;
    }
   }

   persistDictionary();
   render();
  };

  let clearImages=document.createElement('button');

  clearImages.textContent='名前画像のみ削除';
  clearImages.disabled=busy||!e.nameImages.length;

  clearImages.onclick=()=>{
   if(!confirm(e.name+'の名前画像特徴を削除しますか？'))return;

   e.nameImages=[];
   persistDictionary();
  };

  p.append(input,del,clearImages,info);
  root.append(p);
 }
}

function observedNames(r){
 return unique([
  r.originalName,
  ...(r.names||[]),
  ...(r.nameCandidates||[]),
  ...r.obs.flatMap(o=>[
   o.name,
   ...(o.nameCandidates||[])
  ])
 ].map(rawName));
}

function registerName(r,forceNew=false){
 if(!rawName(r.name))return false;

 let exact=dictionary.filter(e=>
  nameKey(e.name)===nameKey(r.name)
 );

 let e=null;

 if(!forceNew){
  if(exact.length>1){
   e=exact.find(x=>x.id===r.playerId);

   if(!e){
    alert('同じ正式名称の登録が複数あります。既存IDを特定できません。');
    return false;
   }
  }else{
   e=exact[0]||null;
  }
 }

 if(e&&data.some(x=>
  x!==r&&x.playerId===e.id
 )){
  alert('同じイベントの別の行にこのプレイヤーIDが割り当てられています。');
  return false;
 }

 if(!e){
  e={
   id:newPlayerId(),
   name:rawName(r.name),
   aliases:[],
   powers:[],
   avatars:[],
   nameImages:[],
   updated:''
  };

  dictionary.push(e);
 }

 let original=rawName(r.originalName);

 if(
  original&&
  original!==e.name&&
  !dictionary.some(x=>
   x.id!==e.id&&
   (
    nameKey(x.name)===nameKey(original)||
    x.aliases.some(a=>nameKey(a)===nameKey(original))
   )
  )
 ){
  if(confirm(
   '正式名称：'+e.name+
   '\nOCR原文：'+original+
   '\nこのOCR原文を同じプレイヤーの別名として登録しますか？'
  )){
   e.aliases=unique([...e.aliases,original]);
  }
 }

 e.powers=unique([...e.powers,r.power]).slice(-20);

 e.avatars=mergeAvatars(
  e.avatars||[],
  r.avatars||[]
 );

 /*
  名前画像特徴の保存は明示的な登録時のみ。
  自動辞書照合では辞書を更新しない。
 */
 e.nameImages=mergeNameImages(
  e.nameImages||[],
  rowNameImages(r)
 );

 e.updated=new Date().toISOString();

 r.playerId=e.id;
 r.nameRegistered=true;
 r.nameReview=false;
 r.identityConflict=false;
 r.nameConfidence=100;

 refreshLow(r);

 log(
  '正式名称登録：'+e.name+
  ' / ID：'+e.id+
  ' / 名前画像 '+e.nameImages.length+'件'
 );

 return true;
}

$('saveConfirmed').onclick=()=>{
 if(busy)return;

 let rows=data.filter(r=>r.confirmed&&r.name);

 if(!rows.length){
  alert('先に正式名称を確認してください');
  return;
 }

 if(!confirm(
  rows.length+'人の正式名称と名前画像特徴を辞書へ登録しますか？'
 ))return;

 let count=0;

 for(let r of rows){
  if(registerName(r))count++;
 }

 let saved=persistDictionary();
 render();

 alert(
  count+'人の名前を登録しました'+
  (saved?'':'（端末への保存失敗・バックアップしてください）')
 );
};

function downloadFile(content,type,filename){
 let a=document.createElement('a');

 let url=URL.createObjectURL(
  new Blob([content],{type})
 );

 a.href=url;
 a.download=filename;

 document.body.append(a);
 a.click();
 a.remove();

 setTimeout(()=>URL.revokeObjectURL(url),30000);
}

$('exportDictionary').onclick=()=>{
 if(busy)return;

 downloadFile(
  JSON.stringify(dictionary,null,2),
  'application/json',
  'aoz-player-dictionary-v27.json'
 );
};

$('importDictionary').onclick=()=>{
 if(!busy)$('dictionaryFile').click();
};

$('dictionaryFile').onchange=async()=>{
 if(busy)return;

 try{
  let file=$('dictionaryFile').files[0];

  if(!file)return;

  let incoming=validateDictionary(
   JSON.parse(await file.text())
  );

  if(!confirm(
   incoming.length+'人の辞書を読み込みますか？\n'+
   '同一IDは履歴を統合し、異なるIDは維持します。'
  ))return;

  for(let e of incoming){
   let existing=dictionary.find(x=>x.id===e.id);

   if(existing){
    if(nameKey(existing.name)!==nameKey(e.name)){
     if(confirm(
      '同一IDの正式名称が異なります。\n'+
      '現在：'+existing.name+
      '\n読み込み：'+e.name+
      '\n読み込み側の正式名称に変更しますか？'
     )){
      existing.name=e.name;
     }
    }

    mergeDictionaryEntry(existing,e);
   }else{
    dictionary.push(e);
   }
  }

  persistDictionary();
  render();

 }catch(e){
  alert('辞書読み込みエラー：'+e.message);
 }finally{
  $('dictionaryFile').value='';
 }
};

$('clearDictionary').onclick=()=>{
 if(busy)return;

 if(!confirm(
  '登録済み辞書をすべて削除しますか？\n'+
  '旧バージョンの辞書は自動復活しません。'
 ))return;

 dictionary=[];

 for(let r of data){
  r.playerId='';
  r.nameRegistered=false;
  r.dictionaryMatched=false;
  r.nameImageMatched=false;
  r.dictionarySuggestions=[];
 }

 persistDictionary();
 render();
};

/* ==================================================
 イベント入力欄
================================================== */

for(const [k,l] of Object.entries(fields)){
 let p=document.createElement('p');
 let i;

 if(k==='event'){
  i=document.createElement('select');

  let empty=document.createElement('option');
  empty.value='';
  empty.textContent='未認識';
  i.append(empty);

  for(let e of events){
   let o=document.createElement('option');
   o.value=e[0];
   o.textContent=e[0];
   i.append(o);
  }
 }else{
  i=document.createElement('input');
  i.placeholder='未認識・不明';
 }

 p.id='field_'+k;
 p.textContent=l+'：';
 i.id=k;

 i.onchange=()=>{
  if(k==='event'){
   layout=events.find(e=>e[0]===i.value)?.[1]||null;
   showFields();
  }

  summary();
 };

 p.append(i);
 $('meta').append(p);
}

function showFields(){
 for(let k in fields){
  $('field_'+k).hidden=
   !!layout&&
   ![
    'event','date',
    ...layouts[layout].map(x=>x[0])
   ].includes(k);
 }
}

function reset(){
 data=[];
 issues=[];
 selected.clear();
 complete=false;
 layout=null;
 merged=0;
 sequence=0;
 absentMode=false;
 absentBoundary=null;
 previousPage=[];
 skippedOCR=0;
 recoveredRows=0;
 visualDashCount=0;
 pageGaps=0;
 nameChanges=0;
 avatarMatches=0;
 namePassComplete=false;
 originalImage=null;
 originalURL='';

 nameOCRSkipped=0;
 nameOCRSkippedRows=0;
 dictionaryOCRSkipped=0;
 simpleOCRSkipped=0;
 additionalNameOCR=0;
 nameImageMatches=0;
 dictionaryConflicts=0;
 highConfidenceConflicts=0;
 multilingualStarts=0;
 multilingualFailed=false;
 initialNameReview=0;
 regressionProtected=false;

 for(let k in fields)$(k).value='';

 $('log').textContent='';
 $('bar').value=0;
 $('timer').textContent='';

 showFields();
}

function thumbnails(){
 let d=$('thumbs');
 d.replaceChildren();

 files.forEach((f,i)=>{
  let box=document.createElement('div');
  box.className='thumb';

  let im=document.createElement('img');
  im.src=f.url;

  let label=document.createElement('span');
  label.textContent=`画像 ${i+1}`;

  box.append(im,label);

  let controls=document.createElement('div');
  controls.className='thumbControls';

  for(let delta of [-1,1]){
   let b=document.createElement('button');
   b.textContent=delta<0?'←':'→';

   b.disabled=busy||
    i+delta<0||i+delta>=files.length;

   b.onclick=()=>{
    [files[i],files[i+delta]]=
    [files[i+delta],files[i]];

    reset();
    thumbnails();
    render();

    $('status').textContent='画像順を変更しました';
   };

   controls.append(b);
  }

  box.append(controls);
  d.append(box);
 });
}

$('files').onchange=()=>{
 if(busy)return;

 files.forEach(f=>URL.revokeObjectURL(f.url));

 files=[...$('files').files].map(f=>({
  name:f.name,
  url:URL.createObjectURL(f)
 }));

 reset();
 thumbnails();
 render();

 $('status').textContent=`${files.length}枚選択済み`;
};

/* ==================================================
 元画像の解像度を維持
================================================== */

async function load(f){
 let im;

 if(originalURL===f.url&&originalImage){
  im=originalImage;
 }else{
  im=new Image();
  im.src=f.url;
  await im.decode();

  originalImage=im;
  originalURL=f.url;
 }

 canvas.width=1003;
 canvas.height=Math.round(
  im.naturalHeight*1003/im.naturalWidth
 );

 ctx.drawImage(im,0,0,canvas.width,canvas.height);
}

function crop(x,y,w,h,scale=2,mode=0){
 let c=document.createElement('canvas');

 c.width=Math.max(1,Math.round(canvas.width*w*scale));
 c.height=Math.max(1,Math.round(canvas.height*h*scale));

 let g=c.getContext('2d');

 g.drawImage(
  canvas,
  canvas.width*x,
  canvas.height*y,
  canvas.width*w,
  canvas.height*h,
  0,0,c.width,c.height
 );

 if(mode===3)return c;

 let im=g.getImageData(0,0,c.width,c.height);

 for(let i=0;i<im.data.length;i+=4){
  let r=im.data[i];
  let gr=im.data[i+1];
  let b=im.data[i+2];

  let ink=
   r*.299+gr*.587+b*.114>
   (mode===2?85:mode===1?110:145)||
   (gr>85&&gr>r*1.2&&gr>b*1.15);

  im.data[i]=im.data[i+1]=im.data[i+2]=ink?0:255;
 }

 g.putImageData(im,0,0);

 return c;
}

function patch(x,y,w,h,mode=1){
 return crop(
  x/1003,y/canvas.height,
  w/1003,h/canvas.height,
  2.5,mode
 );
}

function originalPatch(x,y,w,h,scale=4){
 if(!originalImage){
  return crop(
   x/1003,y/canvas.height,
   w/1003,h/canvas.height,
   scale,3
  );
 }

 const ratio=originalImage.naturalWidth/1003;

 let c=document.createElement('canvas');

 c.width=Math.max(1,Math.round(w*scale));
 c.height=Math.max(1,Math.round(h*scale));

 let g=c.getContext('2d');

 g.imageSmoothingEnabled=true;
 g.imageSmoothingQuality='high';

 g.drawImage(
  originalImage,
  x*ratio,y*ratio,
  w*ratio,h*ratio,
  0,0,c.width,c.height
 );

 return c;
}

async function read(w,c,white='',psm='7'){
 await w.setParameters({
  tessedit_pageseg_mode:psm,
  tessedit_char_whitelist:white,
  preserve_interword_spaces:'1'
 });

 let r=await w.recognize(c);

 return {
  text:r.data.text.trim(),
  confidence:r.data.confidence??0
 };
}

/* ==================================================
 イベント情報認識：V2.5維持
================================================== */

async function header(w,page){
 let r=await read(
  w,
  crop(.12,0,.76,184/canvas.height,3,1),
  '',
  '6'
 );

 let text=r.text.normalize('NFKC');

 log('HEADER '+(page+1)+' '+text);

 let e=events.find(e=>
  e[2].test(text.replace(/\s/g,''))
 );

 if(e){
  if($('event').value&&$('event').value!==e[0]){
   issues.push('画像'+(page+1)+'：イベント不一致');
   return false;
  }

  $('event').value=e[0];
  layout=e[1];
  showFields();
 }

 let m=text.match(
  /(20\d{2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})\s+(\d{1,2})\s*[:：]\s*(\d{2})/
 );

 if(
  m&&+m[2]>=1&&+m[2]<=12&&
  +m[3]>=1&&+m[3]<=31&&
  +m[4]<24&&+m[5]<60
 ){
  let date=
   `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')} ${m[4].padStart(2,'0')}:${m[5]}`;

  if($('date').value&&$('date').value!==date){
   issues.push('画像'+(page+1)+'：開催日時不一致');
   return false;
  }

  $('date').value=date;
 }

 if(!layout)return true;

 for(let [k,x,width] of layouts[layout]){
  if($(k).value)continue;

  let vals=[];

  for(let mode of [0,1]){
   let a=await read(
    w,
    crop(x,223/canvas.height,width,52/canvas.height,3,mode),
    '0123456789,'
   );

   let n=num(a.text);

   if(n===null)continue;
   if(k==='rank'&&n<1)continue;

   vals.push({value:n,confidence:a.confidence});
  }

  if(vals.length){
   vals.sort((a,b)=>b.confidence-a.confidence);
   $(k).value=vals[0].value;

   if(unique(vals.map(v=>v.value)).length>1){
    issues.push(
     `${fields[k]}の認識候補：`+
     unique(vals.map(v=>v.value)).join(' / ')
    );
   }
  }
 }

 return true;
}

/* ==================================================
 枠線検出：V2.5維持
================================================== */

function detectOriginal(){
 let h=canvas.height;
 let pix=ctx.getImageData(510,0,130,h).data;
 let s=new Float64Array(h);
 let d=new Float64Array(h);

 for(let y=0;y<h;y++){
  for(let x=0;x<130;x++){
   let i=(y*130+x)*4;
   s[y]+=(pix[i]+pix[i+1]+pix[i+2])/390;
  }
 }

 for(let y=1;y<h-1;y++){
  d[y]=s[y+1]-s[y-1];
 }

 let best=0,quality=-1;

 for(let phase=0;phase<143;phase++){
  let q=0;

  for(let y=340+phase;y<h-110;y+=143){
   q+=Math.max(0,...d.slice(y-2,y+3));
  }

  if(q>quality){
   quality=q;
   best=phase;
  }
 }

 let ys=[];

 for(let y=340+best-143;y<h-100;y+=143){
  if(y<337)continue;

  let z=y;

  for(let k=y-3;k<=y+3;k++){
   if(d[k]>d[z])z=k;
  }

  if(d[z]>6&&z+108<Math.min(h-12,1493)){
   ys.push(z);
  }
 }

 return {ys,phase:best,d};
}

function inkCount(x,y,w,h){
 x=Math.round(x);
 y=Math.round(y);
 w=Math.round(w);
 h=Math.round(h);

 if(
  x<0||y<0||
  x+w>canvas.width||
  y+h>canvas.height
 )return 0;

 let p=ctx.getImageData(x,y,w,h).data;
 let count=0;

 for(let i=0;i<p.length;i+=4){
  let r=p[i],g=p[i+1],b=p[i+2];

  let bright=r*.299+g*.587+b*.114;

  if(
   bright>145||
   (g>85&&g>r*1.2&&g>b*1.15)
  )count++;
 }

 return count;
}

function validRow(y){
 if(y<337)return false;

 if(y+108>=Math.min(canvas.height-12,1493)){
  return false;
 }

 return inkCount(248,y+25,390,40)>=12&&
  inkCount(292,y+66,250,39)>=45;
}

function detect(){
 let base=detectOriginal();
 let ys=[...base.ys];

 if(!ys.length)return ys;

 let anchor=ys[0];

 while(anchor-143>=337)anchor-=143;

 for(
  let y=anchor;
  y+108<Math.min(canvas.height-12,1493);
  y+=143
 ){
  if(ys.some(z=>Math.abs(z-y)<18))continue;

  let best=y;

  for(let k=y-5;k<=y+5;k++){
   if(k<337)continue;
   if(base.d[k]>base.d[best])best=k;
  }

  if(validRow(best)){
   ys.push(best);
   recoveredRows++;
   log('枠線補完：y='+best);
  }
 }

 return ys.sort((a,b)=>a-b);
}

/* ==================================================
 基本重複判定：V2.5維持
 名前画像辞書はこの処理に介入しない
================================================== */

function fingerprint(y){
 let c=document.createElement('canvas');
 c.width=96;
 c.height=24;

 let g=c.getContext('2d');

 g.drawImage(
  canvas,245,y+24,390,76,
  0,0,96,24
 );

 let p=g.getImageData(0,0,96,24).data;

 return Array.from(
  {length:2304},
  (_,i)=>Math.max(
   p[i*4],p[i*4+1],p[i*4+2]
  )>115?1:0
 );
}

function distance(a,b){
 if(!a||!b)return 1;

 let diff=0,ink=0;

 for(let i=0;i<a.length;i++){
  diff+=a[i]!==b[i];
  ink+=a[i]||b[i];
 }

 return ink?diff/ink:1;
}

function shiftedDistance(a,b){
 if(!a||!b)return 1;

 let best=1;

 for(let dy=-2;dy<=2;dy++){
  for(let dx=-2;dx<=2;dx++){
   let diff=0,ink=0;

   for(let y=2;y<22;y++){
    for(let x=2;x<94;x++){
     let p=a[y*96+x];
     let q=b[(y+dy)*96+x+dx];

     diff+=p!==q;
     ink+=p||q;
    }
   }

   if(ink)best=Math.min(best,diff/ink);
  }
 }

 return best;
}

function samePage(a,b){
 return a.obs.some(x=>
  b.obs.some(y=>x.page===y.page)
 );
}

function adjacent(a,b){
 return a.obs.some(x=>
  b.obs.some(y=>Math.abs(x.page-y.page)<=1)
 );
}

function samePower(a,b){
 return a.power!==null&&
  b.power!==null&&a.power===b.power;
}

function sameScore(a,b){
 return typeof a.points==='number'&&
  a.points>0&&a.points===b.points;
}

function matchStrength(a,b){
 if(samePage(a,b))return 0;

 let ns=sim(a.name,b.name);
 let power=samePower(a,b);
 let score=sameScore(a,b);

 let exactName=norm(a.name).length>=3&&
  norm(a.name)===norm(b.name);

 let visual=shiftedDistance(a.fp,b.fp);

 if(power&&visual<.30)return 100;
 if(power&&score)return 98;
 if(power&&exactName)return 97;

 if(
  adjacent(a,b)&&visual<.18&&
  (ns>=.65||power||score||suffix(a.power,b.power,7))
 )return 96;

 if(adjacent(a,b)&&power&&ns>=.75)return 94;
 if(adjacent(a,b)&&score&&ns>=.85)return 92;

 if(
  adjacent(a,b)&&power&&
  suffix(norm(a.name),norm(b.name),5)
 )return 92;

 if(
  adjacent(a,b)&&exactName&&
  suffix(a.power,b.power,7)&&visual<.35
 )return 90;

 return 0;
}

function bestMatch(r){
 let candidates=data
  .map(a=>({row:a,strength:matchStrength(a,r)}))
  .filter(x=>x.strength>=90)
  .sort((a,b)=>b.strength-a.strength);

 if(!candidates.length)return null;

 if(
  candidates.length>1&&
  candidates[0].strength-candidates[1].strength<3
 )return null;

 return candidates[0].row;
}

function overlapMap(current){
 let result=new Map();

 if(!previousPage.length)return result;

 let best=null;

 let max=Math.min(previousPage.length,current.length);

 for(let count=1;count<=max;count++){
  let start=previousPage.length-count;
  let distances=[];

  for(let j=0;j<count;j++){
   distances.push(
    shiftedDistance(
     previousPage[start+j].fp,
     current[j].fp
    )
   );
  }

  let average=distances.reduce((s,v)=>s+v,0)/count;

  let valid=count===1
   ?distances[0]<.13
   :average<.18&&distances.every(v=>v<.28);

  if(valid&&(!best||count>best.count)){
   best={count,start,average};
  }
 }

 if(best){
  for(let j=0;j<best.count;j++){
   result.set(j,previousPage[best.start+j].row);
  }

  log(
   '画像重複：'+best.count+
   '行 / 距離 '+best.average.toFixed(3)
  );
 }

 return result;
}

function chooseNumeric(results,parser){
 let valid=results
  .map(r=>({
   value:parser(r.text),
   confidence:r.confidence
  }))
  .filter(r=>r.value!==null);

 if(!valid.length){
  return {value:null,confidence:0,candidates:[]};
 }

 let values=unique(valid.map(r=>r.value));

 let groups=values.map(v=>{
  let group=valid.filter(r=>r.value===v);

  return {
   value:v,
   count:group.length,
   confidence:Math.max(...group.map(r=>r.confidence))
  };
 });

 groups.sort((a,b)=>
  b.count-a.count||b.confidence-a.confidence
 );

 return {
  value:groups[0].value,
  confidence:groups[0].confidence,
  candidates:values
 };
}

/* ==================================================
 基本名前・戦力認識
 基本OCRの条件と選択方式はV2.5維持
 実際のOCR処理履歴のみ追加
================================================== */

async function readIdentity(w,y,page){
 let n=await read(w,patch(244,y+25,400,40));

 let names=[{
  ...n,
  source:`base:${page}:${y}:1`,
  family:'base',
  page
 }];

 if(!n.text||n.confidence<75||norm(n.text).length<2){
  let a=await read(w,patch(244,y+24,400,43,0));

  names.push({
   ...a,
   source:`base:${page}:${y}:0`,
   family:'base',
   page
  });
 }

 let evidence=names.map(x=>({...x}));

 names=names.filter(r=>r.text);
 names.sort((a,b)=>b.confidence-a.confidence);

 let best=names[0]||{text:'',confidence:0};

 for(let candidate of names){
  if(
   suffix(norm(best.text),norm(candidate.text),5)&&
   norm(candidate.text).length>norm(best.text).length
  )best=candidate;
 }

 let p=await read(
  w,patch(291,y+66,250,40),
  '0123456789,'
 );

 let powers=[p];

 if(num(p.text)===null||p.confidence<85){
  powers.push(
   await read(
    w,patch(289,y+65,255,43,0),
    '0123456789,'
   )
  );
 }

 let power=chooseNumeric(powers,num);

 return {
  name:best.text,
  nameConfidence:best.confidence,
  nameCandidates:unique(names.map(r=>r.text)),
  nameEvidence:evidence,
  power:power.value,
  powerConfidence:power.confidence,
  powerCandidates:power.candidates
 };
}

/* ==================================================
 横線画像認識・得点認識：V2.5維持
================================================== */

function detectDash(y){
 const x0=645;
 const y0=Math.round(y+39);
 const width=200,height=46;

 if(y0<0||y0+height>canvas.height)return false;

 let p=ctx.getImageData(x0,y0,width,height).data;
 let mask=new Uint8Array(width*height);

 let minX=width,maxX=-1;
 let minY=height,maxY=-1;
 let total=0;

 for(let yy=0;yy<height;yy++){
  for(let xx=0;xx<width;xx++){
   let i=(yy*width+xx)*4;
   let r=p[i],g=p[i+1],b=p[i+2];

   if(r*.299+g*.587+b*.114>=145){
    mask[yy*width+xx]=1;
    minX=Math.min(minX,xx);
    maxX=Math.max(maxX,xx);
    minY=Math.min(minY,yy);
    maxY=Math.max(maxY,yy);
    total++;
   }
  }
 }

 if(!total)return false;

 let bw=maxX-minX+1;
 let bh=maxY-minY+1;

 let centerX=x0+(minX+maxX)/2;
 let centerY=y0+(minY+maxY)/2;

 if(bw<8||bw>23)return false;
 if(bh<1||bh>6)return false;
 if(bw/bh<2.5)return false;
 if(Math.abs(centerX-728)>9)return false;
 if(Math.abs(centerY-(y+62))>8)return false;
 if(total<10||total>110)return false;

 let columns=[];

 for(let xx=minX;xx<=maxX;xx++){
  let count=0;

  for(let yy=minY;yy<=maxY;yy++){
   count+=mask[yy*width+xx];
  }

  columns.push(count>0);
 }

 let groups=0,active=false;

 for(let v of columns){
  if(v&&!active){
   groups++;
   active=true;
  }else if(!v){
   active=false;
  }
 }

 if(groups<1||groups>2)return false;

 return total/(bw*bh)>=.35;
}

async function readScore(w,y){
 if(detectDash(y)){
  visualDashCount++;
  skippedOCR++;

  log('横線画像認識：y='+y+' / --');

  return {
   points:'--',
   confidence:100,
   candidates:['--'],
   confirmedDash:true,
   visual:true
  };
 }

 let q=await read(
  w,patch(650,y+43,190,40),
  '0123456789,-'
 );

 let scores=[q];

 if(
  point(q.text)===null||
  point(q.text)==='--'||
  q.confidence<85
 ){
  scores.push(
   await read(
    w,patch(645,y+42,200,43,0),
    '0123456789,-'
   )
  );
 }

 let result=chooseNumeric(scores,point);

 if(result.value===null||result.candidates.length>1){
  scores.push(
   await read(
    w,patch(645,y+42,200,43,2),
    '0123456789,-'
   )
  );

  result=chooseNumeric(scores,point);
 }

 return {
  points:result.value,
  confidence:result.confidence,
  candidates:result.candidates,
  confirmedDash:result.value==='--',
  visual:false
 };
}

/* ==================================================
 プロフィール画像特徴：V2.5維持
================================================== */

function avatarFingerprint(y){
 let source=originalPatch(
  116,y+24,96,80,1
 );

 let c=document.createElement('canvas');

 c.width=16;
 c.height=16;

 let g=c.getContext('2d');

 g.drawImage(source,0,0,16,16);

 let p=g.getImageData(0,0,16,16).data;

 let result=[];

 for(let i=0;i<p.length;i+=4){
  result.push(
   Math.round(p[i]/16),
   Math.round(p[i+1]/16),
   Math.round(p[i+2]/16)
  );
 }

 return result;
}

/* ==================================================
 V2.6 名前画像特徴
 プロフィール画像・戦力を含めない専用領域
================================================== */

function nameSource(y,scale=3){
 /*
  x=238～643
  y+15～y+64

  プロフィール画像はx=116～212。
  戦力文字はy+66以降。
 */
 return originalPatch(238,y+15,405,49,scale);
}

function encodeMask(bits){
 let s='';

 for(let i=0;i<bits.length;i+=4){
  let v=
   (bits[i]?8:0)|
   (bits[i+1]?4:0)|
   (bits[i+2]?2:0)|
   (bits[i+3]?1:0);

  s+=v.toString(16);
 }

 return s;
}

const decodedMaskCache=new WeakMap();

function decodeMask(f){
 if(decodedMaskCache.has(f)){
  return decodedMaskCache.get(f);
 }

 let result=new Uint8Array(f.mask.length*4);

 for(let i=0;i<f.mask.length;i++){
  let v=parseInt(f.mask[i],16);

  result[i*4]=(v>>3)&1;
  result[i*4+1]=(v>>2)&1;
  result[i*4+2]=(v>>1)&1;
  result[i*4+3]=v&1;
 }

 decodedMaskCache.set(f,result);

 return result;
}

function extractNameFingerprint(y){
 const scale=3;

 let c=nameSource(y,scale);
 let g=c.getContext('2d',{willReadFrequently:true});
 let im=g.getImageData(0,0,c.width,c.height);

 let w=c.width,h=c.height;

 let minX=w,minY=h,maxX=-1,maxY=-1;
 let total=0;

 /*
  明るい文字・緑色文字・装飾色を抽出。
  特殊記号を文字種で除外しない。
 */
 for(let yy=0;yy<h;yy++){
  for(let xx=0;xx<w;xx++){
   let i=(yy*w+xx)*4;

   let r=im.data[i];
   let gr=im.data[i+1];
   let b=im.data[i+2];

   let light=r*.299+gr*.587+b*.114;

   let colored=
    Math.max(r,gr,b)>150&&
    Math.max(r,gr,b)-Math.min(r,gr,b)>45;

   let green=
    gr>80&&gr>r*1.15&&gr>b*1.10;

   let ink=light>125||green||colored;

   im.data[i]=
   im.data[i+1]=
   im.data[i+2]=ink?255:0;

   if(ink){
    total++;
    minX=Math.min(minX,xx);
    minY=Math.min(minY,yy);
    maxX=Math.max(maxX,xx);
    maxY=Math.max(maxY,yy);
   }
  }
 }

 if(total<12||maxX<minX||maxY<minY)return null;

 let bw=maxX-minX+1;
 let bh=maxY-minY+1;

 let density=total/(bw*bh);

 /*
  背景全体や大きな枠線を誤登録しない。
  短い記号名も考慮し、文字数では除外しない。
 */
 if(density>.90||density<.015)return null;

 if(
  bw>=w*.98&&
  bh>=h*.90
 )return null;

 g.putImageData(im,0,0);

 let normalized=document.createElement('canvas');

 normalized.width=NAME_IMAGE_CONFIG.width;
 normalized.height=NAME_IMAGE_CONFIG.height;

 let ng=normalized.getContext(
  '2d',{willReadFrequently:true}
 );

 ng.fillStyle='#000';
 ng.fillRect(0,0,normalized.width,normalized.height);

 /*
  文字形状を共通サイズに変換。
  実際の横幅・高さ・縦横比は別途保持。
 */
 ng.imageSmoothingEnabled=true;

 ng.drawImage(
  c,
  minX,minY,bw,bh,
  2,2,
  normalized.width-4,
  normalized.height-4
 );

 let p=ng.getImageData(
  0,0,normalized.width,normalized.height
 ).data;

 let bits=new Uint8Array(
  normalized.width*normalized.height
 );

 let ink=0;

 for(let i=0;i<bits.length;i++){
  bits[i]=p[i*4]>=100?1:0;
  ink+=bits[i];
 }

 if(ink<8)return null;

 let feature={
  version:1,
  mask:encodeMask(bits),
  aspect:bw/bh,
  width:bw/scale,
  height:bh/scale,
  density
 };

 return validNameImage(feature)?feature:null;
}

function nameImageDistance(a,b){
 if(!validNameImage(a)||!validNameImage(b))return 1;

 let aspectPenalty=
  Math.abs(Math.log(a.aspect/b.aspect));

 let widthPenalty=
  Math.abs(a.width-b.width)/
  Math.max(a.width,b.width);

 let heightPenalty=
  Math.abs(a.height-b.height)/
  Math.max(a.height,b.height);

 if(
  aspectPenalty>.40||
  widthPenalty>.30||
  heightPenalty>.35
 )return 1;

 let aa=decodeMask(a);
 let bb=decodeMask(b);

 let w=NAME_IMAGE_CONFIG.width;
 let h=NAME_IMAGE_CONFIG.height;

 let best=1;

 /*
  小さな切り出し位置のずれを許容。
  背景一致ではなく文字画素の一致を評価。
 */
 for(let dy=-1;dy<=1;dy++){
  for(let dx=-2;dx<=2;dx++){
   let diff=0,ink=0;

   for(let yy=0;yy<h;yy++){
    for(let xx=0;xx<w;xx++){
     let ax=aa[yy*w+xx];

     let bx=xx+dx;
     let by=yy+dy;

     let bv=
      bx>=0&&bx<w&&by>=0&&by<h
       ?bb[by*w+bx]:0;

     diff+=ax!==bv;
     ink+=ax||bv;
    }
   }

   if(ink)best=Math.min(best,diff/ink);
  }
 }

 let result=
  best*.80+
  Math.min(1,aspectPenalty)*.09+
  widthPenalty*.06+
  heightPenalty*.03+
  Math.abs(a.density-b.density)*.02;

 return Math.min(1,result);
}

function mergeNameImages(a,b){
 let result=(a||[]).filter(validNameImage);

 for(let f of b||[]){
  if(!validNameImage(f))continue;

  if(!result.some(x=>
   nameImageDistance(x,f)<
   NAME_IMAGE_CONFIG.duplicateDistance
  )){
   result.push(f);
  }
 }

 return result.slice(-NAME_IMAGE_LIMIT);
}

function rowNameImages(r){
 return (r.obs||[])
  .map(o=>o.nameImage)
  .filter(validNameImage);
}

function bestNameImageDistance(r,e){
 let best=1;
 let current=rowNameImages(r);

 for(let a of current){
  for(let b of e.nameImages||[]){
   best=Math.min(best,nameImageDistance(a,b));
  }
 }

 return best;
}

/* ==================================================
 行生成・統合：基本集計維持
================================================== */

function makeRow(o){
 return {
  id:++sequence,
  name:o.name,
  originalName:o.name,
  baseName:o.name,
  nameCandidates:o.nameCandidates||[],
  nameEvidence:o.nameEvidence||[],
  nameRanking:[],
  power:o.power,
  points:o.points,
  obs:[o],
  names:o.name?[o.name]:[],
  powers:o.power===null?[]:[o.power],
  scores:o.auto||o.points===null?[]:[o.points],
  scoreCandidates:o.scoreCandidates||[],
  fp:o.fp,
  avatars:o.avatar?[o.avatar]:[],
  nameConfidence:o.nameConfidence,
  powerConfidence:o.powerConfidence,
  scoreConfidence:o.scoreConfidence,
  auto:o.auto,
  visualDash:!!o.visualDash,
  conflict:!o.auto&&unique(o.scoreCandidates||[]).length>1,
  possible:false,
  confirmed:false,
  nameReview:false,
  dictionaryMatched:false,
  dictionarySuggestions:[],
  avatarSuggestion:false,
  nameImageMatched:false,
  identityConflict:false,
  playerId:'',
  nameRegistered:false,
  low:o.nameConfidence<75||
   o.powerConfidence<75||
   (!o.auto&&o.points!=='--'&&o.scoreConfidence<75)
 };
}

function combine(a,b){
 a.obs.push(...b.obs);
 a.names.push(...b.names);
 a.powers.push(...b.powers);
 a.scores.push(...b.scores);

 a.avatars=mergeAvatars(
  a.avatars||[],b.avatars||[]
 );

 a.nameCandidates=unique([
  ...(a.nameCandidates||[]),
  ...(b.nameCandidates||[])
 ]);

 a.nameEvidence=[
  ...(a.nameEvidence||[]),
  ...(b.nameEvidence||[])
 ];

 a.visualDash=a.visualDash||b.visualDash;

 a.scoreCandidates=unique([
  ...a.scoreCandidates,...b.scoreCandidates
 ]);

 if(
  b.name&&
  (
   !a.name||
   b.nameConfidence>a.nameConfidence||
   (
    suffix(norm(a.name),norm(b.name),5)&&
    norm(b.name).length>norm(a.name).length
   )
  )
 ){
  a.name=b.name;
  a.nameConfidence=b.nameConfidence;
 }

 if(
  b.power!==null&&
  (a.power===null||b.powerConfidence>a.powerConfidence)
 ){
  a.power=b.power;
  a.powerConfidence=b.powerConfidence;
 }

 if(a.scores.length){
  a.points=vote(a.scores);
  a.auto=false;
 }else if(a.auto||b.auto){
  a.points='--';
  a.auto=true;
 }else if(a.points===null){
  a.points=b.points;
 }

 a.scoreConfidence=Math.max(
  a.scoreConfidence||0,b.scoreConfidence||0
 );

 a.conflict=
  unique(a.scores).length>1||
  unique(a.scoreCandidates).length>1;

 a.low=a.low&&b.low;
 a.confirmed=false;

 merged++;

 log('統合：'+b.name+' → '+a.name);

 return a;
}

function officialParticipants(){
 if(!layout)return null;

 if(!layouts[layout].some(x=>x[0]==='participants')){
  return null;
 }

 return num($('participants').value);
}

function officialMembers(){
 if(!layout)return null;

 if(!layouts[layout].some(x=>x[0]==='members')){
  return null;
 }

 return num($('members').value);
}

function beginAbsent(page,y,row){
 if(absentMode)return;

 let index=data.indexOf(row);

 if(index<0)return;

 absentMode=true;
 absentBoundary={page,y,rowId:row.id};

 let official=officialParticipants();

 log(
  '不参加領域開始：画像'+(page+1)+
  ' / No.'+(index+1)+' / '+row.name
 );

 if(official!==null&&index!==official){
  log('公式参加者数との境界差：'+(index-official));
 }
}

function setAbsent(r){
 r.points='--';
 r.auto=true;
 r.scores=[];
 r.scoreCandidates=[];
 r.scoreConfidence=100;
 r.conflict=false;
 r.orderConflict=false;
 r.low=r.nameConfidence<75||r.powerConfidence<75;
}

function finalizeAbsent(){
 if(!autoEnabled)return;

 let index=-1;

 if(absentBoundary){
  index=data.findIndex(r=>r.id===absentBoundary.rowId);
 }

 let firstDash=data.findIndex(r=>r.points==='--');

 if(firstDash>=0){
  index=index<0?firstDash:Math.min(index,firstDash);
 }

 if(index<0){
  let official=officialParticipants();

  if(official!==null&&data.length>official){
   issues.push('不参加開始位置を検出できませんでした');
  }

  return;
 }

 let official=officialParticipants();

 if(official!==null&&official!==index){
  issues.push(
   '不参加境界要確認：公式参加者'+official+
   '人 / 検出境界 No.'+(index+1)
  );
 }

 for(let i=index;i<data.length;i++){
  let r=data[i];

  if(r.points!=='--'){
   log('不参加最終補完：'+r.name+' / '+r.points+' → --');
   setAbsent(r);
  }
 }
}

/* ==================================================
 基本ページ解析
 名前画像抽出は基本集計終了後に実施
================================================== */

async function parse(w,page){
 let ys=detect();

 if(!ys.length){
  issues.push(`画像${page+1}：枠未検出`);
  previousPage=[];
  return;
 }

 log('画像'+(page+1)+'：検出枠 '+ys.length);

 let current=ys.map(y=>({y,fp:fingerprint(y)}));
 let hadPrevious=previousPage.length>0;
 let overlap=overlapMap(current);
 let pageRows=[];
 let matchedOnPage=0;

 for(let j=0;j<current.length&&!cancel;j++){
  let {y,fp}=current[j];

  $('status').textContent=
   `画像 ${page+1}/${files.length}・行 ${j+1}/${current.length}`+
   (absentMode?'・不参加モード':'');

  updateTimer();

  let avatar=avatarFingerprint(y);
  let known=overlap.get(j);

  if(known&&!known.obs.some(o=>o.page===page)){
   known.obs.push({
    page,y,fp,avatar,
    overlap:true,auto:known.auto
   });

   known.avatars=mergeAvatars(
    known.avatars||[],[avatar]
   );

   merged++;
   skippedOCR+=3;
   matchedOnPage++;

   if(known.points===null&&detectDash(y)){
    known.points='--';
    known.scores=['--'];
    known.scoreCandidates=['--'];
    known.scoreConfidence=100;
    known.visualDash=true;
    known.auto=false;
    visualDashCount++;

    known.low=
     known.nameConfidence<75||known.powerConfidence<75;

    if(autoEnabled&&!absentMode){
     beginAbsent(page,y,known);
    }
   }

   pageRows.push({fp,row:known,overlap:true});
   log('画像重複再利用：'+known.name);

   continue;
  }

  let identity=await readIdentity(w,y,page);

  let score={
   points:null,
   confidence:0,
   candidates:[],
   confirmedDash:false,
   visual:false
  };

  let auto=false;

  if(absentMode&&autoEnabled){
   score.points='--';
   score.confidence=100;
   score.candidates=[];
   auto=true;
   skippedOCR++;
  }else{
   score=await readScore(w,y);
  }

  let observation={
   page,y,fp,avatar,...identity,
   points:score.points,
   scoreConfidence:score.confidence,
   scoreCandidates:score.candidates,
   visualDash:score.visual,
   auto
  };

  let r=makeRow(observation);
  let existing=bestMatch(r);

  if(existing){
   matchedOnPage++;

   if(r.auto&&typeof existing.points==='number'){
    r.points=existing.points;
    r.auto=false;
    r.scores=[];
    r.scoreCandidates=[];
   }

   r=combine(existing,r);
  }else{
   data.push(r);
  }

  if(
   autoEnabled&&!absentMode&&
   score.confirmedDash&&r.points==='--'
  ){
   beginAbsent(page,y,r);
  }

  pageRows.push({fp,row:r,overlap:false});

  log(
   `画像${page+1} y=${y}: ${r.name} | ${r.power} | ${r.points}`+
   (auto?' AUTO':'')+
   (score.visual?' VISUAL DASH':'')
  );
 }

 if(hadPrevious&&matchedOnPage===0){
  pageGaps++;

  issues.push(
   '画像'+page+'→'+(page+1)+
   '：重複未確認・撮影漏れの可能性'
  );
 }

 previousPage=pageRows;
}

/* ==================================================
 V2.6 名前画像一括抽出
 画像ごとに処理し、再読み込みを減らす
================================================== */

async function collectNameImages(){
 let pages=new Map();

 for(let r of data){
  for(let o of r.obs){
   if(!files[o.page])continue;

   if(!pages.has(o.page)){
    pages.set(o.page,[]);
   }

   pages.get(o.page).push(o);
  }
 }

 let count=0;
 let index=0;

 for(let [page,observations] of pages){
  if(cancel)break;

  $('status').textContent=
   `名前画像特徴抽出 ${++index}/${pages.size}枚`;

  await load(files[page]);

  for(let o of observations){
   try{
    o.nameImage=extractNameFingerprint(o.y);

    if(o.nameImage)count++;

   }catch(e){
    o.nameImage=null;

    log(
     '名前画像抽出失敗：画像'+(page+1)+
     ' / y='+o.y+' / '+e.message
    );
   }
  }

  $('bar').value=.75+.04*(index/pages.size);
  updateTimer();
 }

 log('名前画像特徴抽出：'+count+'件');
}

/* ==================================================
 名前専用高解像度OCR
================================================== */

function namePatchV26(y,mode=0){
 let c=nameSource(y,4);

 let g=c.getContext('2d');
 let im=g.getImageData(0,0,c.width,c.height);

 for(let i=0;i<im.data.length;i+=4){
  let r=im.data[i];
  let gr=im.data[i+1];
  let b=im.data[i+2];

  let light=r*.299+gr*.587+b*.114;

  let green=
   gr>80&&
   gr>r*1.15&&
   gr>b*1.10;

  let ink=false;

  if(mode===0)ink=light>125||green;
  if(mode===1)ink=light>90||green;
  if(mode===2)ink=Math.min(r,gr,b)>110||green;
  if(mode===3)ink=Math.max(r,gr,b)>155||green;

  im.data[i]=im.data[i+1]=im.data[i+2]=ink?0:255;
 }

 g.putImageData(im,0,0);

 let padded=document.createElement('canvas');

 padded.width=c.width+64;
 padded.height=c.height+64;

 let pg=padded.getContext('2d');

 pg.fillStyle='#ffffff';

 pg.fillRect(
  0,0,padded.width,padded.height
 );

 pg.drawImage(c,32,32);

 return padded;
}

/* ==================================================
 OCR候補評価
 実際のOCR処理IDで重複を排除
================================================== */

function collectEvidence(r){
 let map=new Map();

 let all=[
  ...(r.nameEvidence||[]),
  ...r.obs.flatMap(o=>o.nameEvidence||[])
 ];

 for(let c of all){
  if(!c.source||!rawName(c.text))continue;

  let existing=map.get(c.source);

  if(!existing||c.confidence>existing.confidence){
   map.set(c.source,c);
  }
 }

 return [...map.values()];
}

function rankNameCandidates(candidates){
 let groups=new Map();
 let sources=new Set();

 for(let c of candidates){
  let text=rawName(c.text);

  if(!text||!c.source||sources.has(c.source))continue;

  sources.add(c.source);

  let key=nameKey(text);

  if(!groups.has(key)){
   groups.set(key,{
    text,
    confidence:0,
    sources:new Set(),
    strongSources:new Set(),
    pages:new Set(),
    strongPages:new Set(),
    families:new Set(),
    readings:[]
   });
  }

  let g=groups.get(key);

  let confidence=Math.max(
   0,Math.min(100,Number(c.confidence)||0)
  );

  g.confidence=Math.max(g.confidence,confidence);

  g.sources.add(c.source);
  g.readings.push(confidence);

  if(Number.isInteger(c.page)){
   g.pages.add(c.page);
  }

  if(confidence>=80){
   g.strongSources.add(c.source);
   g.families.add(c.family||'unknown');

   if(Number.isInteger(c.page)){
    g.strongPages.add(c.page);
   }
  }
 }

 return [...groups.values()]
  .map(g=>{
   let sorted=[...g.readings].sort((a,b)=>b-a);

   let quality=
    g.confidence+
    Math.min(Math.max(g.strongSources.size-1,0),2)*3+
    Math.min(Math.max(g.strongPages.size-1,0),2)*9+
    Math.min(Math.max(g.families.size-1,0),1)*3+
    nameQuality(g.text);

   return {
    ...g,
    quality,
    secondConfidence:sorted[1]||0
   };
  })
  .sort((a,b)=>b.quality-a.quality);
}

function strongNameConflict(ranked){
 if(ranked.length<2)return false;

 let best=ranked[0];

 return ranked.slice(1).some(g=>{
  if(g.confidence<85)return false;
  if(best.confidence<85)return false;

  let independentlySupported=
   g.strongPages.size>=2||
   g.strongSources.size>=2;

  return (
   independentlySupported||
   best.quality-g.quality<12
  );
 });
}

function chooseNameV26(candidates,original){
 let ranked=rankNameCandidates(candidates);

 if(!ranked.length){
  return {
   name:original,
   confidence:0,
   review:true,
   conflict:false,
   candidates:[],
   ranked
  };
 }

 let best=ranked[0];
 let second=ranked[1];

 let conflict=strongNameConflict(ranked);

 let margin=second
  ?best.quality-second.quality
  :100;

 let singleReliable=
  simpleName(best.text)&&
  best.confidence>=95&&
  nameQuality(best.text)===0&&
  !conflict&&
  (!second||second.confidence<80||margin>=15);

 let repeatedReliable=
  best.confidence>=87&&
  best.strongSources.size>=2&&
  !conflict&&
  (!second||second.confidence<80||margin>=10);

 let multiPageReliable=
  best.confidence>=84&&
  best.strongPages.size>=2&&
  !conflict&&
  (!second||second.confidence<80||margin>=10);

 let ordinaryReliable=
  /^[A-Za-z0-9 _-]{3,40}$/.test(best.text)&&
  best.confidence>=90&&best.secondConfidence>=85&&
  best.strongPages.size>=2&&!conflict&&
  (!second||second.confidence<80||margin>=15);
 let reliable=
  ordinaryReliable||
  singleReliable||
  repeatedReliable||
  multiPageReliable;

 /*
  複雑なUnicode名は単一OCRだけでは
  自動的に確認済み扱いにしない。
 */
 if(
  complexName(best.text)&&!ordinaryReliable&&
  best.strongPages.size<2&&
  best.families.size<2
 ){
  reliable=false;
 }

 let chosen=
  reliable||!original
   ?best.text
   :original;

 let chosenGroup=ranked.find(g=>
  nameKey(g.text)===nameKey(chosen)
 );

 return {
  name:chosen,
  confidence:chosenGroup?.confidence||0,
  review:!reliable||conflict||!chosen,
  conflict,
  candidates:ranked.map(g=>g.text),
  ranked
 };
}

function refreshLow(r){
 r.low=
  r.nameConfidence<75||
  r.powerConfidence<75||
  (
   !r.auto&&
   r.points!=='--'&&
   r.scoreConfidence<75
  );
}

/* ==================================================
 辞書照合
 名前画像・OCR・戦力・プロフィール画像を評価
================================================== */

function powerSupport(r,e){
 if(r.power===null||!r.power)return false;

 return e.powers.some(p=>
  p>0&&Math.abs(p-r.power)/Math.max(p,r.power)<=.15
 );
}

function bestAvatarDistance(r,e){
 if(!$('useAvatar').checked)return 1;

 let best=1;

 for(let a of r.avatars||[]){
  for(let b of e.avatars||[]){
   best=Math.min(best,avatarDistance(a,b));
  }
 }

 return best;
}

function dictionaryMatches(r){
 let evidence=collectEvidence(r);
 let ranked=rankNameCandidates(evidence);

 let names=unique([
  r.name,
  ...ranked.map(g=>g.text),
  ...observedNames(r)
 ]);

 let results=[];

 for(let e of dictionary){
  let aliases=unique([e.name,...e.aliases]);

  let exact=nameKey(r.name)===nameKey(e.name);

  let aliasExact=e.aliases.some(a=>
   nameKey(a)===nameKey(r.name)
  );

  let candidateExact=names.some(n=>
   aliases.some(a=>nameKey(a)===nameKey(n))
  );

  let strongOCR=ranked.some(g=>
   g.confidence>=85&&
   aliases.some(a=>nameKey(a)===nameKey(g.text))
  );

  let exactConfidence=0;

  for(let g of ranked){
   if(aliases.some(a=>nameKey(a)===nameKey(g.text))){
    exactConfidence=Math.max(
     exactConfidence,g.confidence
    );
   }
  }

  let similarity=0;

  for(let n of names){
   for(let a of aliases){
    similarity=Math.max(
     similarity,
     editSimilarity(looseKey(n),looseKey(a))
    );
   }
  }

  let power=powerSupport(r,e);
  let avatar=bestAvatarDistance(r,e);
  let imageSupport=avatar<.055;

  let nameDistance=bestNameImageDistance(r,e);

  let nameImageStrong=
   nameDistance<=NAME_IMAGE_CONFIG.strongDistance;

  let nameImageVeryStrong=
   nameDistance<=NAME_IMAGE_CONFIG.veryStrongDistance;

  let nameImageCandidate=
   nameDistance<=NAME_IMAGE_CONFIG.candidateDistance;

  let score=
   (exact?38:aliasExact?35:candidateExact?30:similarity*23)+
   (strongOCR?12:0)+
   (nameImageCandidate?(1-nameDistance)*55:0)+
   (power?7:0)+
   (imageSupport?9:0);

  /*
   プロフィール画像＋戦力だけでは
   自動確定しない。
  */
  let imageConfirmed=
   nameImageStrong&&
   (
    strongOCR||
    (
     candidateExact&&
     (power||imageSupport)
    )||
    (
     nameImageVeryStrong&&
     power&&imageSupport
    )||
    (
     nameImageVeryStrong&&
     similarity>=.72&&
     (power||imageSupport)
    )
   );

  /*
   旧辞書に名前画像がない場合の互換照合。
   OCR完全一致に加え、戦力または画像の裏付け。
  */
  let textConfirmed=
   (exact||aliasExact||candidateExact)&&
   strongOCR&&
   (
    power||
    imageSupport||
    (
     exact&&
     exactConfidence>=96&&
     simpleName(e.name)
    )
   )&&
   !(
    rowNameImages(r).length&&
    e.nameImages?.length&&
    nameDistance>.40
   );

  let autoEligible=
   imageConfirmed||textConfirmed;

  if(
   exact||
   aliasExact||
   candidateExact||
   similarity>=.70||
   nameImageCandidate||
   (imageSupport&&power)
  ){
   results.push({
    entry:e,
    exact,
    aliasExact,
    candidateExact,
    strongOCR,
    exactConfidence,
    similarity,
    power,
    avatar,
    imageSupport,
    nameDistance,
    nameImageStrong,
    nameImageVeryStrong,
    nameImageCandidate,
    imageConfirmed,
    textConfirmed,
    autoEligible,
    score
   });
  }
 }

 return results.sort((a,b)=>b.score-a.score);
}

function evaluateDictionary(r){
 if(!$('useDictionary').checked){
  return {matches:[],best:null,conflict:false};
 }

 let matches=dictionaryMatches(r);

 if(!matches.length){
  return {matches,best:null,conflict:false};
 }

 let eligible=matches.filter(m=>m.autoEligible);

 if(!eligible.length){
  let plausible=matches.filter(m=>
   m.exact||
   m.aliasExact||
   m.strongOCR||
   m.nameImageStrong
  );

  return {
   matches,
   best:null,
   conflict:plausible.length>1
  };
 }

 let best=eligible[0];

 let competing=matches.some(m=>{
  if(m.entry.id===best.entry.id)return false;

  let scoreClose=best.score-m.score<12;

  let imageClose=
   best.nameImageStrong&&
   m.nameImageStrong&&
   Math.abs(best.nameDistance-m.nameDistance)<
    NAME_IMAGE_CONFIG.conflictMargin;

  let exactConflict=
   m.strongOCR&&
   (m.exact||m.aliasExact||m.candidateExact);

  return (
   (m.autoEligible&&scoreClose)||
   imageClose||
   exactConflict
  );
 });

 let ranked=rankNameCandidates(collectEvidence(r));

 let conflictingOCR=ranked.some(g=>
  g.confidence>=90&&
  ![best.entry.name,...best.entry.aliases]
   .some(n=>nameKey(n)===nameKey(g.text))&&
  (
   g.strongPages.size>=2||
   g.strongSources.size>=2
  )
 );

 /*
  名前画像が非常に強く一致していても、
  強い別候補が存在する場合は自動確定しない。
 */
 if(competing||conflictingOCR){
  return {matches,best:null,conflict:true};
 }

 return {matches,best,conflict:false};
}

function buildDictionaryProposals(){
 let result=new Map();

 if(!$('useDictionary').checked)return result;

 for(let r of data){
  result.set(r.id,evaluateDictionary(r));
 }

 let claims=new Map();

 for(let [id,evaluation] of result){
  if(!evaluation.best)continue;

  let pid=evaluation.best.entry.id;

  if(!claims.has(pid))claims.set(pid,[]);

  claims.get(pid).push(id);
 }

 for(let ids of claims.values()){
  if(ids.length<2)continue;

  for(let id of ids){
   let e=result.get(id);

   e.best=null;
   e.conflict=true;
  }
 }

 /*
  別行に同じ正式名称が残っている場合も
  IDの自動確定を保留する。
 */
 for(let r of data){
  let e=result.get(r.id);

  if(!e?.best)continue;

  if(data.some(x=>
   x!==r&&
   nameKey(x.name)===nameKey(e.best.entry.name)
  )){
   e.best=null;
   e.conflict=true;
  }
 }

 return result;
}

function applyDictionary(){
 if(!$('useDictionary').checked)return;

 let proposals=buildDictionaryProposals();

 for(let r of data){
  r.dictionarySuggestions=[];
  r.dictionaryMatched=false;
  r.avatarSuggestion=false;
  r.nameImageMatched=false;
  r.identityConflict=false;
  r.playerId='';
  r.nameRegistered=false;

  let evaluation=proposals.get(r.id);

  if(!evaluation)continue;

  let matches=evaluation.matches;

  r.dictionarySuggestions=unique(
   matches.slice(0,5).map(m=>m.entry.name)
  );

  r.dictionaryDetails=matches.slice(0,5).map(m=>({
   id:m.entry.id,
   name:m.entry.name,
   score:m.score,
   nameDistance:m.nameDistance,
   avatar:m.avatar,
   power:m.power,
   strongOCR:m.strongOCR,
   autoEligible:m.autoEligible
  }));

  if(matches.some(m=>m.imageSupport)){
   r.avatarSuggestion=true;
   avatarMatches++;
  }

  if(evaluation.conflict){
   r.nameReview=true;
   r.identityConflict=true;
   dictionaryConflicts++;

   log('辞書競合：'+r.name);

   continue;
  }

  let best=evaluation.best;

  if(!best){
   /*
    弱い類似候補が存在するだけでは
    名前要確認を追加しない。
   */
   if(matches.some(m=>
    m.nameImageStrong||
    m.exact||
    m.aliasExact
   )){
    r.nameReview=true;
   }

   continue;
  }

  let e=best.entry;

  r.dictionaryMatched=r.name!==e.name;
  r.name=e.name;
  r.playerId=e.id;
  r.nameRegistered=true;
  r.nameReview=false;

  r.nameImageMatched=best.imageConfirmed;

  r.nameConfidence=Math.max(
   r.nameConfidence,
   best.imageConfirmed?95:best.exactConfidence
  );

  if(r.nameImageMatched)nameImageMatches++;

  refreshLow(r);

  log(
   '辞書確定：'+r.originalName+' → '+r.name+
   ' / ID '+e.id+
   ' / 名前画像距離 '+best.nameDistance.toFixed(3)+
   ' / 戦力 '+(best.power?'一致':'なし')+
   ' / プロフィール '+best.avatar.toFixed(3)
  );
 }
}

/* ==================================================
 名前追加OCRの省略・多言語エンジン遅延起動
================================================== */

async function getNameWorker(baseWorker){
 if(nameWorker)return nameWorker;

 if(multilingualFailed)return baseWorker;

 if(cancel)return baseWorker;

 let languages=$('nameLanguages').value;

 $('status').textContent=
  '必要な多言語OCRエンジンを準備中';

 try{
  nameWorker=await Tesseract.createWorker(languages);
  multilingualStarts++;

  log('多言語OCR起動：'+languages);

  return nameWorker;

 }catch(e){
  multilingualFailed=true;

  issues.push('追加言語読み込み失敗：基本OCRを使用');

  log(e.message);

  return baseWorker;
 }
}

async function additionalRead(
 worker,o,mode,psm,family
){
 let result=await read(
  worker,namePatchV26(o.y,mode),'',psm
 );

 additionalNameOCR++;

 return {
  ...result,
  source:
   `extra:${o.page}:${o.y}:${family}:${mode}:${psm}`,
  family,
  page:o.page
 };
}

function canSkipSimple(r,result){
 if(!simpleName(result.name))return false;

 if(result.conflict)return false;

 if(result.review)return false;

 if(result.confidence<95)return false;

 let best=result.ranked[0];

 if(!best)return false;

 if(result.ranked.some(g=>
  nameKey(g.text)!==nameKey(best.text)&&
  g.confidence>=85
 ))return false;

 /*
  画像の幅に対してOCR文字数が極端に少ない場合は、
  装飾・特殊文字の脱落を疑い追加解析する。
 */
 let features=rowNameImages(r);

 if(!features.length)return false;

 let length=Array.from(result.name).length;

 if(features.some(f=>
  f.aspect/Math.max(length,1)>1.35
 ))return false;

 return true;
}

function applyNameResult(r,result){
 r.name=result.name;
 r.nameConfidence=result.confidence;
 r.nameReview=result.review;

 r.nameCandidates=unique([
  ...observedNames(r),
  ...result.candidates
 ]);

 r.nameRanking=result.ranked;

 refreshLow(r);
}

function markNameSkip(reason){
 /*
  V2.5の標準追加OCRは2回。
  省略回数はこの標準処理を基準に計上。
  条件付きの追加3回は推定加算しない。
 */
 nameOCRSkipped+=2;
 nameOCRSkippedRows++;

 if(reason==='dictionary'){
  dictionaryOCRSkipped++;
 }else{
  simpleOCRSkipped++;
 }
}

async function enhanceAllNames(baseWorker){
 let initialProposals=buildDictionaryProposals();

 let loadedPage=-1;

 for(let i=0;i<data.length&&!cancel;i++){
  let r=data[i];

  $('status').textContent=
   `名前高精度解析 ${i+1}/${data.length}人`;

  $('bar').value=.79+.20*(i/data.length);

  updateTimer();

  let candidates=collectEvidence(r);

  let initial=chooseNameV26(
   candidates,r.originalName
  );

  if(initial.review)initialNameReview++;

  let evaluation=initialProposals.get(r.id);

  /*
   辞書照合の確証が十分な場合、
   追加OCRを起動しない。
   最終ID割り当ては全行の解析後に実施。
  */
  if(
   evaluation?.best&&
   !evaluation.conflict&&
   (
    evaluation.best.imageConfirmed||
    (
     evaluation.best.textConfirmed&&
     !initial.conflict&&
     !initial.review
    )
   )
  ){
   applyNameResult(r,initial);

   markNameSkip('dictionary');

   log('名前OCR省略・辞書確証：'+r.name);

   continue;
  }

  if(
   !evaluation?.conflict&&
   canSkipSimple(r,initial)
  ){
   applyNameResult(r,initial);

   markNameSkip('simple');

   log(
    '名前OCR省略・高信頼度：'+r.name+
    ' / '+r.nameConfidence
   );

   continue;
  }

  let observations=r.obs.length>1
   ?[r.obs[0],r.obs[r.obs.length-1]]
   :r.obs.slice(0,1);

  for(let o of observations){
   if(cancel)break;
   if(!files[o.page])continue;

   if(loadedPage!==o.page||originalURL!==files[o.page].url){
    await load(files[o.page]);
    loadedPage=o.page;
   }

   /*
    まず既存の基本エンジンで高解像度OCR。
    この段階で十分なら多言語起動を省略。
   */
   let a=await additionalRead(
    baseWorker,o,0,'7','base-high'
   );

   candidates.push(a);

   if(cancel)break;

   let b=await additionalRead(
    baseWorker,o,1,'7','base-high'
   );

   candidates.push(b);

   let intermediate=chooseNameV26(
    candidates,r.originalName
   );

   let difficult=
    intermediate.review||
    intermediate.conflict||
    complexName(r.originalName)||
    complexName(a.text)||
    complexName(b.text)||
    !!evaluation?.conflict;

   if(!difficult)continue;

   let worker=await getNameWorker(baseWorker);

   if(cancel)break;

   let family=worker===baseWorker
    ?'base-high':'multilingual';

   /*
    基本エンジンへのフォールバック時は、
    同じ画像・同じ前処理・同じPSMを再評価しない。
   */
   if(worker!==baseWorker){
    let c=await additionalRead(
     worker,o,0,'7',family
    );

    candidates.push(c);

    if(cancel)break;

    let d=await additionalRead(
     worker,o,1,'7',family
    );

    candidates.push(d);
   }

   if(cancel)break;

   let e=await additionalRead(
    worker,o,2,'7',family
   );

   candidates.push(e);

   if(cancel)break;

   let f=await additionalRead(
    baseWorker,o,3,'7','base-high'
   );

   candidates.push(f);

   if(
    !cancel&&
    candidates.every(c=>c.confidence<85)
   ){
    let g=await additionalRead(
     worker,o,0,'13',family
    );

    candidates.push(g);
   }
  }

  r.nameEvidence=candidates;

  if(cancel)break;

  let result=chooseNameV26(
   candidates,r.originalName
  );

  applyNameResult(r,result);

  if(result.conflict)highConfidenceConflicts++;

  log(
   '名前再解析：'+r.originalName+' → '+r.name+
   ' / 要確認 '+(r.nameReview?'YES':'NO')+
   ' / 候補：'+
   result.ranked.map(g=>
    g.text+
    '['+g.confidence.toFixed(0)+
    ',処理'+g.sources.size+
    ',画像'+g.pages.size+']'
   ).join(' | ')
  );
 }

 namePassComplete=!cancel;
}

function evaluateBaseNames(){
 for(let r of data){
  let result=chooseNameV26(
   collectEvidence(r),
   r.originalName
  );

  /*
   追加解析OFFの場合は初回OCR名を維持。
   信頼度と候補競合のみ評価する。
  */
  r.nameReview=result.review;
  r.nameRanking=result.ranked;

  if(result.review)initialNameReview++;

  refreshLow(r);
 }

 namePassComplete=true;
}

/* ==================================================
 要確認処理
 基本重複候補は初回OCR名を利用して維持
================================================== */

function review(){
 for(let r of data){
  r.possible=false;
  r.candidates=[];
  r.orderConflict=false;
 }

 for(let i=0;i<data.length;i++){
  for(let j=i+1;j<data.length;j++){
   let a=data[i],b=data[j];

   if(samePage(a,b))continue;

   /*
    名前補正によって基本重複判定が
    変化しないよう初回OCR名を使用。
   */
   let ns=sim(
    a.baseName??a.name,
    b.baseName??b.name
   );

   let power=samePower(a,b);
   let score=sameScore(a,b);
   let visual=distance(a.fp,b.fp);

   let possible=
    (power&&score)||
    (power&&visual<.40)||
    (adjacent(a,b)&&power&&ns>=.60)||
    (
     ns>=.85&&
     (power||score||suffix(a.power,b.power,7))
    );

   if(possible){
    a.possible=true;
    b.possible=true;
    a.candidates.push(b.name||'名前不明');
    b.candidates.push(a.name||'名前不明');
   }
  }
 }

 let seenAbsent=false;
 let previousScore=null;

 for(let r of data){
  if(r.points==='--'){
   seenAbsent=true;
  }else if(typeof r.points==='number'){
   if(seenAbsent)r.orderConflict=true;

   if(previousScore!==null&&r.points>previousScore){
    r.orderConflict=true;
   }

   previousScore=r.points;
  }
 }
}

function needs(r){
 if(r.identityConflict)return true;

 if(r.confirmed)return false;

 return !r.name||
  r.power===null||
  r.points===null||
  r.conflict||
  r.possible||
  r.low||
  r.orderConflict||
  r.nameReview;
}

function addStat(root,label,value){
 let box=document.createElement('div');
 box.className='stat';

 let small=document.createElement('small');
 small.textContent=label;

 let strong=document.createElement('strong');
 strong.textContent=value;

 box.append(small,strong);
 root.append(box);
}

function summary(){
 let positive=data.filter(r=>
  typeof r.points==='number'&&r.points>0
 );

 let zero=data.filter(r=>r.points===0);
 let absent=data.filter(r=>r.points==='--');
 let unknown=data.filter(r=>r.points===null);
 let auto=data.filter(r=>r.auto);

 let participants=positive.length+zero.length;
 let total=positive.reduce((s,r)=>s+r.points,0);

 let rate=data.length
  ?(participants/data.length*100).toFixed(1)+'%'
  :'--';

 let official=officialParticipants();
 let members=officialMembers();

 let nameReviewCount=data.filter(r=>
  (r.nameReview&&!r.confirmed)||r.identityConflict
 ).length;

 let stats=[
  ['検出人数',data.length+'人'],
  ['参加者',participants+'人'],
  ['不参加者',absent.length+'人'],
  ['参加率',rate],
  ['個人得点合計',total.toLocaleString()],
  ['未認識得点',unknown.length+'人'],
  ['要確認',data.filter(needs).length+'人'],
  ['名前要確認',nameReviewCount+'人']
 ];

 let details=[
  ['公式メンバー数',members===null?'不明':members+'人'],
  ['得点獲得者',positive.length+'人'],
  ['0ポイント参加',zero.length+'人'],
  ['不参加自動入力',auto.length+'人'],
  ['初回名前要確認',initialNameReview+'人'],
  ['名前再解析補正',nameChanges+'人'],
  ['辞書補正',data.filter(r=>r.dictionaryMatched).length+'人'],
  ['辞書照合済み',data.filter(r=>r.playerId).length+'人'],
  ['名前画像照合',nameImageMatches+'人'],
  ['画像照合候補',avatarMatches+'人'],
  ['辞書競合',dictionaryConflicts+'人'],
  ['高信頼OCR競合',highConfidenceConflicts+'人'],
  ['重複統合',merged+'回'],
  ['枠線補完',recoveredRows+'行'],
  ['横線画像認識',visualDashCount+'回'],
  ['基本OCR省略',skippedOCR+'回'],
  ['名前OCR省略',nameOCRSkipped+'回'],
  ['名前OCR省略人数',nameOCRSkippedRows+'人'],
  ['単純名による省略',simpleOCRSkipped+'人'],
  ['辞書確証による省略',dictionaryOCRSkipped+'人'],
  ['名前追加OCR実行',additionalNameOCR+'回'],
  ['多言語エンジン起動',multilingualStarts+'回'],
  ['画像間重複未確認',pageGaps+'箇所'],
  ['基本集計保護',regressionProtected?'確認済み':'未確認']
 ];

 $('stats').replaceChildren();
 $('diagnosticStats').replaceChildren();

 for(let [label,value] of stats){
  addStat($('stats'),label,value);
 }

 for(let [label,value] of details){
  addStat($('diagnosticStats'),label,value);
 }

 let m=[...issues];

 if(!complete)m.push('解析未完了');

 if(!$('event').value||!$('date').value){
  m.push('イベント情報未認識');
 }

 let ap=num($('alliancePoints').value);

 if(official!==null){
  let diff=official-participants;

  m.push(
   diff===0
    ?'公式参加者数一致'
    :'公式参加者との差：'+diff+'人'
  );
 }

 if(members!==null){
  let diff=members-data.length;

  m.push(
   diff===0
    ?'公式メンバー数一致'
    :'公式メンバーとの差：'+diff+'人'
  );
 }else if(complete){
  m.push('公式総人数の表示なし・画像から集計');
 }

 if(layout==='B'&&ap!==null){
  let diff=ap-total;

  m.push(
   diff===0
    ?'公式得点合計一致'
    :'公式ポイントとの差：'+diff.toLocaleString()
  );
 }

 if(absentBoundary){
  let index=data.findIndex(r=>r.id===absentBoundary.rowId);

  m.push(
   '不参加開始：画像'+(absentBoundary.page+1)+
   (index>=0?' / No.'+(index+1):'')
  );
 }

 if(data.some(r=>r.orderConflict)){
  m.push('得点順に矛盾があります');
 }

 if(unknown.length){
  m.push('未認識得点：'+unknown.length+'人');
 }

 if(data.some(r=>r.identityConflict)){
  m.push('プレイヤーID競合あり');
 }

 $('warning').textContent=unique(m).join(' / ');
}

/* ==================================================
 元画像・名前候補確認
================================================== */

function resetIdentity(r){
 r.dictionaryMatched=false;
 r.playerId='';
 r.nameRegistered=false;
 r.nameImageMatched=false;
 r.identityConflict=false;
}

function manualName(r,value){
 r.name=rawName(value);
 r.baseName=r.name;

 r.names=unique([
  ...r.names,r.name
 ]);

 r.nameConfidence=100;
 r.nameReview=!r.name;
 r.confirmed=false;

 resetIdentity(r);
 refreshLow(r);
}

async function preview(r){
 if(busy)return;

 let token=++previewToken;

 $('previewContent').replaceChildren();
 $('preview').hidden=false;

 let title=document.createElement('h2');
 title.textContent=r.name||'名前不明';

 $('previewContent').append(title);

 let original=document.createElement('p');

 original.textContent=
  '初回OCR：'+(r.originalName||'不明')+
  ' / ID：'+(r.playerId||'未確定');

 $('previewContent').append(original);

 let edit=document.createElement('input');

 edit.value=r.name;
 edit.style.width='100%';
 edit.dir='auto';
 edit.autocapitalize='off';
 edit.spellcheck=false;

 let save=document.createElement('button');
 save.textContent='この名前に修正';

 save.onclick=()=>{
  manualName(r,edit.value);

  review();
  render();

  $('preview').hidden=true;
  previewToken++;
 };

 let saveRegister=document.createElement('button');

 saveRegister.textContent='修正して正式名称登録';

 saveRegister.onclick=()=>{
  if(!rawName(edit.value))return;

  if(!confirm(
   '「'+rawName(edit.value)+'」を正式名称として登録しますか？'
  ))return;

  manualName(r,edit.value);

  if(registerName(r)){
   persistDictionary();
   review();
   render();

   $('preview').hidden=true;
   previewToken++;
  }
 };

 let newOwner=document.createElement('button');

 newOwner.textContent='新規ID・所有者変更';

 newOwner.onclick=()=>{
  if(!rawName(edit.value))return;

  if(!confirm(
   '既存プレイヤーとは別の新しいIDを作成しますか？\n'+
   '旧所有者の辞書・戦力履歴は維持されます。'
  ))return;

  manualName(r,edit.value);

  if(registerName(r,true)){
   persistDictionary();
   review();
   render();

   $('preview').hidden=true;
   previewToken++;
  }
 };

 $('previewContent').append(
  edit,save,saveRegister,newOwner
 );

 let candidateTitle=document.createElement('p');
 candidateTitle.textContent='名前候補';

 $('previewContent').append(candidateTitle);

 let candidates=unique([
  ...(r.nameCandidates||[]),
  ...(r.dictionarySuggestions||[])
 ]);

 for(let n of candidates){
  let b=document.createElement('button');

  let ranked=r.nameRanking?.find(g=>
   nameKey(g.text)===nameKey(n)
  );

  b.textContent=n+
   (ranked?' ['+ranked.confidence.toFixed(0)+'%]':'');

  b.onclick=()=>{edit.value=n};

  $('previewContent').append(b);
 }

 if(r.dictionaryDetails?.length){
  let details=document.createElement('details');

  let heading=document.createElement('summary');
  heading.textContent='辞書照合の詳細';

  let pre=document.createElement('pre');

  pre.textContent=r.dictionaryDetails.map(d=>
   d.name+
   '\nID：'+d.id+
   '\n名前画像類似度：'+
    ((1-d.nameDistance)*100).toFixed(1)+'%'+
   '\nプロフィール画像類似度：'+
    ((1-d.avatar)*100).toFixed(1)+'%'+
   '\n戦力裏付け：'+(d.power?'あり':'なし')+
   '\nOCR裏付け：'+(d.strongOCR?'あり':'なし')
  ).join('\n\n');

  details.append(heading,pre);
  $('previewContent').append(details);
 }

 try{
  for(let o of r.obs){
   if(token!==previewToken)break;
   if(!files[o.page])continue;

   await load(files[o.page]);

   if(token!==previewToken)break;

   let label=document.createElement('p');

   label.textContent=
    '画像 '+(o.page+1)+
    (o.auto?' / 自動入力':'')+
    (o.nameImage?' / 名前画像特徴取得済み':'');

   let im=document.createElement('img');

   im.src=originalPatch(
    100,o.y,800,126,2
   ).toDataURL('image/png');

   let nameImage=document.createElement('img');

   nameImage.className='nameImage';

   nameImage.src=nameSource(
    o.y,4
   ).toDataURL('image/png');

   $('previewContent').append(
    label,im,nameImage
   );
  }
 }catch(e){
  log('元画像表示エラー：'+e.message);
 }
}

$('closePreview').onclick=()=>{
 previewToken++;
 $('preview').hidden=true;
};

/* ==================================================
 一覧表示
================================================== */

function render(){
 let body=$('rows');
 body.replaceChildren();

 data.forEach((r,i)=>{
  if($('onlyReview').checked&&!needs(r))return;

  if(
   $('onlyNameReview').checked&&
   !(
    (r.nameReview&&!r.confirmed)||
    r.identityConflict
   )
  )return;

  let tr=document.createElement('tr');
  tr.dataset.rowId=r.id;

  if(needs(r))tr.className='warn';

  let cell=t=>{
   let td=document.createElement('td');
   td.textContent=t;
   tr.append(td);
   return td;
  };

  let check=document.createElement('input');

  check.type='checkbox';
  check.checked=selected.has(r.id);
  check.disabled=busy;

  check.onchange=()=>{
   if(check.checked)selected.add(r.id);
   else selected.delete(r.id);
  };

  cell('').append(check);
  cell(i+1);

  for(let k of ['name','power','points']){
   let td=cell('');
   let inp=document.createElement('input');

   inp.value=r[k]??'';
   inp.setAttribute('aria-label',k);
   td.dataset.label={name:'名前',power:'戦力',points:'得点'}[k];
   inp.disabled=busy;

   if(k==='name'){
    inp.dir='auto';
    inp.autocorrect='off';
    inp.autocapitalize='off';
    inp.spellcheck=false;
   }else{
    inp.inputMode='text';
   }

   inp.onchange=()=>{
    if(k==='name'){
     manualName(r,inp.value);
    }

    if(k==='power'){
     r.power=num(inp.value);
     r.powers=[r.power];
     r.powerConfidence=100;
    }

    if(k==='points'){
     r.points=point(inp.value);
     r.scores=[r.points];
     r.scoreCandidates=[r.points];
     r.scoreConfidence=100;
     r.conflict=false;
     r.auto=false;
     r.visualDash=false;
    }

    r.confirmed=false;

    refreshLow(r);

    review();
    summary();
   };

   td.append(inp);
  }

  cell(unique(r.obs.map(o=>o.page+1)).join(','));

  cell([
   r.auto?'AUTO':'',
   r.visualDash?'画像判定--':'',
   r.dictionaryMatched?'DICT':'',
   r.nameImageMatched?'NAME IMG':'',
   r.nameRegistered?'辞書登録名':'',
   r.confirmed?'確認済み':'',
   r.avatarSuggestion?'画像照合候補':'',
   r.identityConflict?'ID競合':'',
   r.nameReview&&!r.confirmed
    ?'名前要確認':'',
   r.dictionarySuggestions?.length&&!r.confirmed
    ?'辞書候補：'+r.dictionarySuggestions.join('/')
    :'',
   r.conflict
    ?'得点候補：'+unique([
     ...r.scores,...r.scoreCandidates
    ]).join('/')
    :'',
   r.possible
    ?'重複候補：'+r.candidates.join('/')
    :'',
   r.orderConflict?'得点順要確認':'',
   !r.confirmed&&r.nameConfidence<75?'名前OCR低信頼':'',
   !r.confirmed&&r.powerConfidence<75?'戦力OCR低信頼':'',
   !r.confirmed&&!r.auto&&r.points!=='--'&&r.scoreConfidence<75?'得点OCR低信頼':'',
   needs(r)?'要確認':''
  ].filter(Boolean).join(' '));

  let controls=cell('');

  let view=document.createElement('button');

  view.textContent='画像・候補';
  view.disabled=busy||!r.obs.length;
  view.onclick=()=>preview(r);

  controls.append(view);

  let ok=document.createElement('button');

  ok.textContent='確認済';
  ok.disabled=busy;

  ok.onclick=()=>{
   if(!r.name||r.power===null||r.points===null){
    alert('名前・戦力・得点を確認してください');
    return;
   }

   if(r.identityConflict){
    if(!confirm(
     '辞書のプレイヤーIDを確定せず、表示名を確認済みにしますか？'
    ))return;

    resetIdentity(r);
   }

   r.confirmed=true;
   r.conflict=false;
   r.nameReview=false;

   render();
   const next=[...$('rows').children].find(el=>el.classList.contains('warn')&&Number(el.dataset.rowId)>r.id)||$('rows').querySelector('.warn');
   next?.scrollIntoView({block:'nearest'});
  };

  controls.append(ok);

  let register=document.createElement('button');

  register.textContent='名前登録';
  register.disabled=busy;

  register.onclick=()=>{
   if(!r.name)return;

   if(!confirm(
    '「'+r.name+'」を正式名称として登録しますか？'
   ))return;

   if(registerName(r)){
    persistDictionary();
    render();
   }
  };

  controls.append(register);

  let del=document.createElement('button');

  del.textContent='削除';
  del.disabled=busy;

  del.onclick=()=>{
   if(!confirm(r.name+'を削除しますか？'))return;

   data=data.filter(a=>a.id!==r.id);
   selected.delete(r.id);

   review();
   render();
  };

  controls.append(del);
  body.append(tr);
 });

 summary();
}

$('onlyReview').onchange=render;
$('onlyNameReview').onchange=render;

$('merge').onclick=()=>{
 if(busy)return;

 let rows=data.filter(r=>selected.has(r.id));

 if(rows.length<2){
  alert('統合する行を2件以上選択してください');
  return;
 }

 if(!confirm(
  rows.map(r=>r.name).join(' / ')+' を統合しますか？'
 ))return;

 let first=rows[0];

 for(let r of rows.slice(1)){
  if(absentBoundary&&absentBoundary.rowId===r.id){
   absentBoundary.rowId=first.id;
  }

  combine(first,r);
  data=data.filter(a=>a.id!==r.id);
 }

 resetIdentity(first);

 first.baseName=first.name;
 first.nameReview=true;

 selected.clear();

 review();
 render();
};

$('add').onclick=()=>{
 if(busy)return;

 data.push({
  id:++sequence,
  name:'',
  originalName:'',
  baseName:'',
  nameCandidates:[],
  nameEvidence:[],
  nameRanking:[],
  power:null,
  points:null,
  obs:[],
  names:[],
  powers:[],
  scores:[],
  scoreCandidates:[],
  avatars:[],
  nameConfidence:0,
  powerConfidence:0,
  scoreConfidence:0,
  auto:false,
  visualDash:false,
  conflict:false,
  possible:false,
  low:true,
  confirmed:false,
  nameReview:true,
  dictionaryMatched:false,
  dictionarySuggestions:[],
  avatarSuggestion:false,
  nameImageMatched:false,
  identityConflict:false,
  playerId:'',
  nameRegistered:false
 });

 review();
 render();
};

function updateTimer(){
 $('timer').textContent=
  '経過時間：'+
  Math.floor((Date.now()-startedAt)/1000)+'秒';
}

function setBusy(value){
 busy=value;

 for(let id of [
  'start','files','autoAbsent',
  'enhanceNames','useDictionary','nameLanguages',
  'useAvatar',
  'saveConfirmed','exportDictionary',
  'importDictionary','clearDictionary',
  'merge','add','csv','copy'
 ]){
  $(id).disabled=value;
 }

 $('stop').disabled=!value;

 for(let k in fields)$(k).disabled=value;

 thumbnails();
 renderDictionary();
 render();
}

/* ==================================================
 基本集計保護
================================================== */

function captureAggregate(){
 return {
  count:data.length,
  participants:data.filter(r=>
   typeof r.points==='number'
  ).length,
  positive:data.filter(r=>
   typeof r.points==='number'&&r.points>0
  ).length,
  zero:data.filter(r=>r.points===0).length,
  absent:data.filter(r=>r.points==='--').length,
  unknown:data.filter(r=>r.points===null).length,
  total:data.reduce((s,r)=>
   s+(typeof r.points==='number'?r.points:0),0
  ),
  merged,
  rows:data.map(r=>({
   id:r.id,
   power:r.power,
   points:r.points,
   auto:r.auto,
   conflict:r.conflict,
   scores:[...r.scores],
   scoreCandidates:[...r.scoreCandidates],
   powerConfidence:r.powerConfidence,
   scoreConfidence:r.scoreConfidence
  }))
 };
}

function verifyAggregate(snapshot){
 if(data.length!==snapshot.rows.length){
  throw new Error('基本集計の人数に変化が発生しました');
 }

 for(let i=0;i<data.length;i++){
  let r=data[i];
  let saved=snapshot.rows[i];

  if(r.id!==saved.id){
   throw new Error('基本集計の行順に変化が発生しました');
  }

  if(
   r.power!==saved.power||
   r.points!==saved.points||
   r.auto!==saved.auto||
   r.conflict!==saved.conflict||
   r.powerConfidence!==saved.powerConfidence||
   r.scoreConfidence!==saved.scoreConfidence||
   JSON.stringify(r.scores)!==JSON.stringify(saved.scores)||
   JSON.stringify(r.scoreCandidates)!==
    JSON.stringify(saved.scoreCandidates)
  ){
   r.power=saved.power;
   r.points=saved.points;
   r.auto=saved.auto;
   r.conflict=saved.conflict;
   r.scores=[...saved.scores];
   r.scoreCandidates=[...saved.scoreCandidates];
   r.powerConfidence=saved.powerConfidence;
   r.scoreConfidence=saved.scoreConfidence;

   refreshLow(r);

   issues.push('基本集計値を保護・復元しました');
  }
 }

 let after=captureAggregate();

 for(let k of [
  'count','participants','positive','zero',
  'absent','unknown','total','merged'
 ]){
  if(snapshot[k]!==after[k]){
   throw new Error('基本集計保護エラー：'+k);
  }
 }

 regressionProtected=true;

 log(
  '基本集計保護確認：'+
  '人数 '+after.count+
  ' / 参加者 '+after.participants+
  ' / 得点獲得者 '+after.positive+
  ' / 0ポイント '+after.zero+
  ' / 不参加 '+after.absent+
  ' / 未認識 '+after.unknown+
  ' / 合計 '+after.total+
  ' / 統合 '+after.merged
 );
}

function verifyPlayerIds(){
 let groups=new Map();

 for(let r of data){
  if(!r.playerId)continue;

  if(!groups.has(r.playerId)){
   groups.set(r.playerId,[]);
  }

  groups.get(r.playerId).push(r);
 }

 for(let [id,rows] of groups){
  if(rows.length<2)continue;

  for(let r of rows){
   resetIdentity(r);

   r.nameReview=true;
   r.identityConflict=true;
  }

  issues.push('プレイヤーID重複を検出・解除：'+id);
 }
}

/* ==================================================
 解析開始
================================================== */

$('start').onclick=async()=>{
 if(busy||!files.length)return;

 previewToken++;
 $('preview').hidden=true;

 reset();

 cancel=false;
 autoEnabled=$('autoAbsent').checked;
 startedAt=Date.now();

 setBusy(true);

 let w;
 let baseComplete=false;
 let snapshot=null;

 try{
  $('status').textContent='OCR準備中';

  w=await Tesseract.createWorker('jpn+eng');

  for(let i=0;i<files.length&&!cancel;i++){
   $('status').textContent=
    `解析中 ${i+1}/${files.length}枚`;

   await load(files[i]);

   let missingHeader=
    !$('event').value||
    !$('date').value||
    (
     layout&&
     layouts[layout].some(([k])=>!$(k).value)
    );

   if(i===0||(i<3&&missingHeader)){
    let ok=await header(w,i);

    if(!ok){
     previousPage=[];
     $('bar').value=(i+1)/files.length*.75;
     continue;
    }
   }

   await parse(w,i);

   $('bar').value=(i+1)/files.length*.75;

   review();
   render();
  }

  if(!cancel){
   finalizeAbsent();

   for(let r of data){
    r.originalName=r.name;
    r.baseName=r.name;
   }

   review();

   baseComplete=true;

   /*
    名前画像抽出・追加OCR・辞書照合の前に
    V2.5方式の基本集計結果を保存する。
   */
   snapshot=captureAggregate();

   log(
    '基本集計確定：'+
    snapshot.count+'人 / 参加 '+snapshot.participants+
    ' / 不参加 '+snapshot.absent+
    ' / 得点 '+snapshot.total
   );

   try{
    await collectNameImages();

    if(!cancel){
     if($('enhanceNames').checked){
      await enhanceAllNames(w);
     }else{
      evaluateBaseNames();
     }
    }

    if(!cancel){
     nameChanges=data.filter(r=>
      r.name!==r.originalName
     ).length;

     applyDictionary();
     verifyPlayerIds();

    }else{
     issues.push('名前追加解析を停止しました');
    }

   }catch(e){
    issues.push(
     '名前追加解析が途中で終了：'+e.message
    );

    log(e.stack||e.message);

    namePassComplete=false;
   }

   verifyAggregate(snapshot);

   complete=true;
   review();

   $('bar').value=1;

   $('status').textContent=
    namePassComplete&&!cancel
     ?'解析完了。結果を確認してください'
     :'基本集計完了・名前追加解析未完了';

  }else{
   $('status').textContent='停止しました';
  }

 }catch(e){
  complete=baseComplete;

  $('status').textContent='エラー：'+e.message;
  issues.push(e.message);

  log(e.stack||e.message);

 }finally{
  try{
   if(nameWorker)await nameWorker.terminate();
  }catch(e){
   log('名前OCR終了エラー：'+e.message);
  }

  nameWorker=null;

  try{
   if(w)await w.terminate();
  }catch(e){
   log('OCR終了エラー：'+e.message);
  }

  originalImage=null;
  originalURL='';

  $('timer').textContent=
   '解析時間：'+
   Math.floor((Date.now()-startedAt)/1000)+'秒';

  review();
  setBusy(false);
 }
};

$('stop').onclick=()=>{
 cancel=true;
 $('status').textContent='停止処理中';
};

/* ==================================================
 CSV・表出力：従来の13列を維持
================================================== */

function matrix(){
 return [
  [
   'Event',
   'Date',
   'Participants',
   'AllianceMembers',
   'AllianceRank',
   'AlliancePoints',
   'Player',
   'Power',
   'Points',
   'Participation',
   'Review',
   'AutoFilled',
   'SourceImages'
  ],

  ...data.map(r=>[
   ...Object.keys(fields).map(k=>{
    if(
     layout&&
     k!=='event'&&k!=='date'&&
     !layouts[layout].some(x=>x[0]===k)
    )return '';

    return $(k).value;
   }),

   r.name,
   r.power??'',
   r.points??'',

   r.points===null||(r.conflict&&!r.confirmed)
    ?'Unknown'
    :r.points==='--'
    ?'Absent'
    :'Participated',

   needs(r)?'YES':'',
   r.auto?'YES':'',

   unique(r.obs.map(o=>o.page+1)).join(',')
  ])
 ];
}

function exportOK(){
 if(busy||!complete||!data.length){
  alert('解析を完了してください');
  return false;
 }

 let members=officialMembers();
 let participants=officialParticipants();

 let count=data.filter(r=>
  typeof r.points==='number'
 ).length;

 let ap=num($('alliancePoints').value);

 let total=data.reduce(
  (s,r)=>s+(typeof r.points==='number'?r.points:0),
  0
 );

 let mismatch=
  (members!==null&&members!==data.length)||
  (participants!==null&&participants!==count)||
  (layout==='B'&&ap!==null&&ap!==total);

 if(
  mismatch||
  issues.length||
  data.some(needs)||
  !$('event').value||
  !$('date').value
 ){
  return confirm(
   '公式数値との差または要確認項目があります。'+
   '確認用データとして出力しますか？'
  );
 }

 return true;
}

function safeCell(x){
 let s=String(x??'');

 if(/^[=+@\t\r]/.test(s))return "'"+s;

 if(s.startsWith('-')&&s!=='--')return "'"+s;

 return s;
}

$('csv').onclick=()=>{
 if(!exportOK())return;

 let rows=matrix();

 if(rows.some(r=>r.length!==13)){
  alert('CSV列数エラー');
  return;
 }

 let s=rows.map(r=>
  r.map(x=>
   '"'+safeCell(x).replaceAll('"','""')+'"'
  ).join(',')
 ).join('\r\n');

 downloadFile(
  '\ufeff'+s,
  'text/csv;charset=utf-8',
  'aoz-event-v27.csv'
 );
};

$('copy').onclick=async()=>{
 if(!exportOK())return;

 try{
  await navigator.clipboard.writeText(
   matrix().map(r=>
    r.map(safeCell).join('\t')
   ).join('\n')
  );

  $('status').textContent='コピーしました';

 }catch(e){
  alert('コピーできませんでした');
 }
};

/* 初期化 */

loadDictionary();
renderDictionary();
render();

