'use strict';
const $=id=>document.getElementById(id), app=$('app');
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
  import:'M4 14v6h16v-6M12 3v12m-5-5 5 5 5-5',
  lock:'M6 10h12v11H6z M8 10V7a4 4 0 1 1 8 0v3 M12 15v2',
  arrow:'M3 12h17m-6-6 6 6-6 6',
  back:'M21 12H4m6-6-6 6 6 6',
  pen:'m5 14-1 6 6-1L21 8l-5-5zM13 6l5 5M3 23h18',
  timer:'M9 2h6m-3 0v3M20 5l-2 2M12 10v4l3 1m5-2a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  copy:'M9 8h11v13H9zM15 5V3H4v13h2',
  star:'M11 3C10 10 9 11 2 12c7 1 8 2 9 9 1-7 2-8 9-9-7-1-8-2-9-9M19 2v5M16.5 4.5h5',
  card:'M2 5h20v14H2z M6 10a4 4 0 0 1 0 4 M9 8a7 7 0 0 1 0 8 M14 14h4',
  mail:'M2 5h20v14H2z M2 6l10 8L22 6', check:'M4 13l5 5L20 6'
};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${paths[name]}"/></svg>`;
const names={river:'江上落日',night:'夜里一盏灯',field:'回家的小路'};
const samples=[
  ['今天在路上，','我最近在学','我舍不得忘记'],
  ['当时我听见','我还记得','有个很小的细节，'],
  ['十年后的你，还会','希望你一直','不用急着']
];
const starting='今天的哪一刻，你想让十年后的自己也记得？';
const today=new Date(), year=today.getFullYear(), target=year+10;
const pad=n=>String(n).padStart(2,'0'), date=year+'.'+pad(today.getMonth()+1)+'.'+pad(today.getDate());
const readID=location.pathname.match(/^\/c\/([A-Za-z0-9_-]{22})$/)?.[1];
const trip=['此刻站','回忆站','未来站'];
let state='home', answers=[], results=[], artwork='river', draft='', started=0, duration=0, aiReady=false;
let cloudInfo={enabled:false,configured:false}, useCloud=false, suggested='', busy=false;
const freeLimit=2000;
const blankLetter=()=>({body:'',art:'river',undo:null,returnAt:null});
let manual=blankLetter(),myQuestions=[];
let toastTimer=0,sound=false,mailInfo={enabled:false,reason:'正在检查邮件服务…'};
function say(msg){
 clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').classList.add('on');
 toastTimer=setTimeout(()=>$('toast').classList.remove('on'),3500)
}
function popup(html){
 clearTimeout(toastTimer);$('toast').classList.remove('on');
 $('inside').innerHTML=html;
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
}
$('cross').onclick=()=>$('modal').close();
$('modal').onclose=()=>{$('inside').replaceChildren()};
$('help').onclick=()=>popup(`<h2>乘车指南</h2>
<h3>想自己写？坐直达车</h3><p>点「自由写信」，直接写一段话、日记或整封信。问答、清单都可反复添加，也能导入全文。不必回答任何预设问题。回车站后本页可续写，刷新会清掉未封存的草稿。</p>
<h3>改一道题，或随时自由写</h3><p>三站旅程中，点「改问题」写自己的题目，选择是否把题目也放进信里。点「自由写信」可带着已有回答直接写完，不必坐满三站。</p>
<h3>三站，写完一封信</h3><p>从「此刻站」出发。写下一件小事，水豚车长会接着问两句。没有灵感？点一句开头接着写。右下角可以直接进入下一站。</p>
<h3>带一段记忆上车</h3><p>首页点「导入信息」，选 TXT、Markdown、JSON、CSV 文件或粘贴文字。先在浏览器预览，再按三站修改。只填第一站也可以。</p>
<h3>谁来陪你写？</h3><p>默认在本机处理。点「DeepSeek」或左下角切换，本次旅程经你同意后才将逐站提交的回答发给 DeepSeek V4.1 Flash。AI 可追问、选插画；「AI 整理」需单独确认。取信码、地址和邮箱无需填入回答。</p>
<h3>原话由你决定</h3><p>收集三枚车票后，核对信纸、换图、勾选同意并盖章。三分钟是建议用时，不会自动提交。</p>
<h3>封存 ≠ 寄出</h3><p>普通封存只存密文，取信链接和取信码请分开保存。邮件需另行授权托管、验证邮箱及预约。纸信可导出打印，自行到官方渠道办理寄件。</p>
<h3>关于这趟列车</h3><p>音乐默认关闭。可以暂停场景、跳过动画，也可以按 Ctrl + Enter 提交回答。展台请使用虚构的故事，离开时清空页面和剪贴板。</p>`);
$('brand').onclick=e=>{if((['chat','review','done','depart'].includes(state)||manual.body||answers.some(Boolean)||myQuestions.some(Boolean))&&!confirm(['done','depart'].includes(state)?'请先收好取信链接和取信码，确认要离开吗？':'回到车站将清空未保存的文字，确定吗？'))e.preventDefault()};
function soundIcon(){
 $('music').innerHTML=`<svg width="21" height="21" viewBox="0 0 22 22" fill="currentColor" aria-hidden="true"><path d="M1 8h4l6-5v16l-6-5H1z"/><path stroke="currentColor" stroke-width="2" fill="none" d="${sound?'M14 7q4 4 0 8M17 4q7 7 0 14':'M14 8l6 6m0-6-6 6'}"/></svg>`;
 $('music').title=sound?'关闭音乐':'开启音乐';$('music').setAttribute('aria-label',$('music').title);
 $('motion').innerHTML=Rail.paused?'▶':'<i></i><i></i>';$('motion').title=Rail.paused?'继续动画':'暂停动画';$('motion').setAttribute('aria-label',$('motion').title);
 document.body.classList.toggle('still',Rail.paused)
}
$('music').onclick=()=>{try{sound=Sound.toggle();soundIcon()}catch{say('当前浏览器不支持音乐')}};
$('motion').onclick=()=>{Rail.toggle();soundIcon()};
soundIcon();
async function request(path,data,timeout=10000){
 const init={signal:AbortSignal.timeout(timeout),cache:'no-store'};
 if(data)Object.assign(init,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const r=await fetch(path,init),result=await r.json();
 if(!r.ok)throw Error(result.error||('请求未完成（'+r.status+'）'));return result;
}
async function status(){
 try{
  const s=await request('/api/status');aiReady=!!s.ai;mailInfo=s.mail;cloudInfo=s.deepseek||{enabled:false};
 }catch{mailInfo={enabled:false,reason:'服务未连接，请启动程序后重新打开。'}}
 updateMode()
}
function updateMode(){
 const canSwitch=state==='home'||state==='chat';
 $('ai').disabled=!canSwitch||busy;
 const free=!!$('freeDesk');
 $('ai').textContent=free?'自由写信 · 本机编辑':useCloud?'DeepSeek V4.1 Flash':aiReady?'本地 AI · Qwen':'固定问题模式';
 if($('freeWrite'))$('freeWrite').innerHTML=icon('pen')+(manual.body?'继续写信':'自由写信');
 $('ai').classList.toggle('active',useCloud||aiReady);
 $('ai').title=canSwitch?'切换 AI 模式':'当前模式';
 if($('openMode')){
  $('openMode').setAttribute('aria-pressed', String(useCloud));
  $('openMode').innerHTML=icon(useCloud?'check':'star')+'DeepSeek'+(useCloud?' 已开':'')
 }
}
function modeDialog(){
 if(busy||!['home','chat'].includes(state))return;
 const ready=cloudInfo.enabled&&cloudInfo.configured;
 popup(`<h2>选择你的车长</h2>
 <div class="modeCard"><b>${aiReady?'本地 AI · Qwen':'本地 · 固定问题'}${useCloud?'':'　✓ 当前'}</b>
 <p>回答留在本机，${aiReady?'根据原话选择问题和插画。':'用固定问题引导你完成三站。'}</p>
 <button class="plain" id="localMode">${useCloud?'切回本地':'继续使用本地模式'} ${icon('arrow')}</button></div>
 <div class="modeCard cloud"><b>${icon('star')} DeepSeek V4.1 Flash${useCloud?'　✓ 当前':''}</b>
 <p>围绕你的故事追问细节，选出重点和插画。</p>
 ${!cloudInfo.enabled?'<p class="notice">当前服务仅开放本地模式。</p>':!ready?
 '<p class="notice">请在服务电脑上双击「配置DeepSeek.cmd」，输入自己的 API Key，验证成功后刷新页面。请勿把密钥写进信中。</p>':
 '<p class="notice">每次点「下一站」或「合成信件」，会将本次旅程到该站为止的回答发给 DeepSeek，按服务商规则计费。不会上传原文件。可随时切回本地。</p>'}
 ${ready&&!useCloud?'<label class="agree"><input type="checkbox" id="allowCloud">我同意本次旅程按上述方式使用云端 AI。</label><button class="btn" id="cloudMode" disabled>启用 DeepSeek</button>':''}</div>`);
 const select=use=>{useCloud=use;updateMode();$('modal').close();say(use?'已启用 DeepSeek V4.1 Flash':'已使用本地模式')};
 $('localMode').onclick=()=>select(false);
 if($('allowCloud')){
  $('allowCloud').onchange=()=>$('cloudMode').disabled=!$('allowCloud').checked;
  $('cloudMode').onclick=()=>{if($('allowCloud').checked)select(true)}
 }
}
$('ai').onclick=modeDialog;
app.addEventListener('click',e=>{
 if(state!=='home')return;
 if(e.target.closest('#openMode'))modeDialog();
 if(e.target.closest('#freeWrite'))openFree();
 if(e.target.closest('#importMemory'))openMemoryImport({answers:answers.slice(),onFree:text=>openFree(text),onApply(values){
  answers=values;results=[];myQuestions=[];draft=suggested='';artwork='river';
  started=performance.now();Sound.station();chat(0);
  say('已带入旅程，可逐站修改和确认')
 }})
});
status();
function elapsed(){const n=Math.floor((performance.now()-started)/1000);return pad(Math.floor(n/60))+':'+pad(n%60)}
setInterval(()=>{if($('elapsed'))$('elapsed').textContent=elapsed()},400);
function show(view,html,theme='river'){
 state=view;document.body.dataset.state=view;
 app.innerHTML=html;scrollTo(0,0);Rail.set(view,theme);updateMode()
}
function home(){
 show('home',`<section class="splash">
 <div class="routeLine"><i></i> 武汉 · 江岸站 <b>→</b> ${target} 年 <i></i></div>
 <h1 aria-label="十年见"><canvas id="logo" aria-hidden="true"></canvas></h1>
 <div class="strap"><span>写封信给十年后的自己</span></div>
 <button class="btn embark" id="start"><em></em> 开始旅程</button>
 <div class="stationTools">
 <button id="freeWrite">${icon('pen')}自由写信</button>
 <button id="importMemory" aria-haspopup="dialog">${icon('import')}导入信息</button>
 <button id="openMode" aria-haspopup="dialog">${icon('star')}DeepSeek</button>
 </div></section>`);
 railLogo();$('start').onclick=()=>{started=performance.now();Sound.station();chat(0)}
}
const punct=s=>/[，,、。！？；：.!?…~～”’」』]$/.test(s)?s:s+'。';
const joinedAnswers=(values,addPunctuation)=>values.map((answer,i)=>{
 const text=answer||'',q=myQuestions[i];
 if(!text.trim())return '';
 return (q?.include?q.title+'\n':'')+(addPunctuation?punct(text):text)
}).filter(Boolean).join('\n');
const combined=()=>joinedAnswers(answers,true);
function openFree(text,returnAt=null){
 if(text!==undefined&&text!==manual.body){
  if(manual.body&& !confirm('自由写信里已有草稿。用这次的内容替换吗？取消可保留原稿。'))return false;
  manual={...blankLetter(),body:text,art:returnAt===null?'river':artwork};
 }
 manual.returnAt=returnAt;
 if(returnAt===null)started=performance.now();
 useCloud=false;Sound.station();review(true);return true
}
function editQuestion(k,value){
 const item=myQuestions[k];
 popup(`<h2>自定义问题</h2>
 <p class="fine">只改「${trip[k]}」这一站。题目可以是一句话，也可以是想聊的主题。</p>
 <label for="myQuestion">我的问题或主题</label>
 <textarea id="myQuestion" rows="2" autocomplete="off" maxlength="48" placeholder="比如：十年后的你，还会一个人去看海吗？"></textarea>
 <label class="agree includeQ"><input type="checkbox" id="includeQ">把这个问题和回答一起写进信里</label>
 <p class="fine">车长访谈只读取回答，题目留在本机。</p>
 <div class="row actions"><button class="plain" id="defaultQ">恢复原题</button>
 <button class="btn" id="applyQ">换成这道题</button></div>`);
 const field=$('myQuestion'),include=$('includeQ');
 field.value=item?.title||'';include.checked=item?.include??true;
 field.oninput=()=>$('applyQ').disabled=!field.value.trim();field.oninput();field.focus();
 function apply(next){
  if((item?.include?item.title:'')!==(next?.include?next.title:'')&&draft&&draft!==combined()
    &&!confirm('更新题目将用三站原话重新生成正文，覆盖之前编辑的内容。继续吗？'))return;
  if(value!==answers[k]||(item?.include?item.title:'')!==(next?.include?next.title:''))draft=suggested='';
  answers[k]=value;myQuestions[k]=next;$('modal').close();chat(k);$('answer').focus()
 }
 $('defaultQ').disabled=!item;
 $('defaultQ').onclick=()=>apply(null);
 $('applyQ').onclick=()=>{if(field.value.trim())apply({title:field.value.trim(),include:include.checked})}
}
const watch=()=>`<span class="watch">${icon('timer')}<b id="elapsed">${elapsed()}</b> / 03:00</span>`;
function typeText(q){
 let i=0,txt=$('question');txt.textContent=q;
 if(Rail.paused)return;
 const arr=Array.from(q);
 const timer=setInterval(()=>{
   i+=2;if(!txt.isConnected||Rail.paused||i>=arr.length){clearInterval(timer);txt.textContent=q;return}
   txt.textContent=arr.slice(0,i).join('')
 },30);
 txt.onclick=()=>{clearInterval(timer);txt.textContent=q}
}
function chat(k){
 const r=results[k-1],raw=k?r.question:starting;
 const cut=raw.indexOf('\n'), quote=cut<0?'':raw.slice(0,cut),question=raw.slice(cut+1);
 const v=answers[k]||'',mine=myQuestions[k];
 show('chat',`<section class="talk panel">
 <div class="row stops"><div class="track">${trip.map((item,n)=>`<span class="${n<k?'got':n===k?'at':''}">${n<k?'✓ ':''}${item}</span>`).join('<i></i>')}</div>${watch()}</div>
 <div class="speech"><div class="portrait"><img src="/art/postman.svg" alt="水豚车长"></div>
 <div class="words"><div class="qBar"><b class="smallCap">${mine?'我的问题':k?(r.provider==='deepseek'?'DeepSeek 追问':r.ai?'水豚车长 · 本地 AI':'水豚车长 · 引导问题'):'水豚车长 · 三站之旅'}</b>
 <button class="plain" id="editQuestion" aria-haspopup="dialog">${icon('pen')}改问题</button></div>
 ${quote&&!mine?`<div class="quote">${escapeText(quote)}</div>`:''}
 <h2 id="question"></h2></div></div>
 <div class="entry"><textarea id="answer" aria-label="你的回答" placeholder="说一句自己的话…" rows="2" autocomplete="off" maxlength="180" spellcheck="false">${escapeText(v)}</textarea>
 <span><b id="count">${v.length}</b> / 180</span></div>
 <div class="ideas">${mine?`<span class="fine">${mine.include?'题目和回答都会写入信中':'只把回答写入信中'}</span>`:samples[k].map((s,i)=>`<button class="chip" data-p="${i}">${escapeText(s)}…</button>`).join('')}
 <button id="chatFree" class="plain">自由写信 ${icon('arrow')}</button></div>
 <div class="row actions"><button id="prev" class="plain">${icon('back')} ${k?'上一站':'回车站'}</button>
 <div class="tokens" title="收集三枚记忆车票">${trip.map((n,i)=>`<i class="${i<k?'lit':''}">${icon('mail')}</i>`).join('')} <b>${k}/3</b></div>
 <button class="btn" id="send" disabled>${k===2?'合成信件':'下一站'} ${icon('arrow')}</button></div>
 </section>`,['river','field','night'][k]);typeText(mine?mine.title:question);
 const input=$('answer');
 $('editQuestion').onclick=()=>editQuestion(k,input.value);
 $('chatFree').onclick=()=>{
  const values=answers.slice();values[k]=input.value;
  const contents=draft&&answers[k]===input.value?draft:joinedAnswers(values,false);
  if(openFree(contents||undefined,k)){
   if(answers[k]!==input.value)draft=suggested='';
   answers=values
  }
 };
 function update(){
  $('count').textContent=input.value.length;
  $('send').disabled=!input.value.trim()||(!mine&&samples[k].includes(input.value.trim()))
 }
 input.oninput=update;update();
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&(e.ctrlKey||e.metaKey))$('send').click()};
 document.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{
  if(input.value.trim()&&!samples[k].includes(input.value.trim())&&!confirm('用新开头替换当前答案？'))return;
  input.value=samples[k][Number(b.dataset.p)];update();input.focus()
 });
 $('prev').onclick=()=>{
  if(input.value!==answers[k])draft=suggested='';
  answers[k]=input.value;Sound.tick();
  if(k)chat(k-1);else{useCloud=false;home()}
 };
 $('send').onclick=async()=>{
  const val=input.value.trim();if(!val)return;
  app.querySelectorAll('button,textarea').forEach(b=>b.disabled=true);
  busy=true;updateMode();Sound.tick();$('send').textContent=useCloud||aiReady?'车长在读…':'整理中…';
  if(answers[k]!==val)draft=suggested='';
  answers[k]=val;
  try{
   const data={answers:answers.slice(0,k+1)};
   if(useCloud)Object.assign(data,{provider:'deepseek',cloudConsent:true});
   results[k]=await request('/api/interview',data,useCloud?23000:13000);
   if(results[k].cloudError){
    useCloud=false;
    say(results[k].cloudError+'，已切回'+(results[k].ai?'本地 AI。':'固定问题。'))
   }
  }catch{
   useCloud=false;
   results[k]={ai:false,question:k?'想给十年后的自己留一句什么话？':'再想想，那一刻有什么细节值得记住？',art:'river',focus:0};
   say('暂时没有连上模型，改用固定问题。')
  }
  Sound.station();
  if(!Rail.paused){
   const tokens=app.querySelectorAll('.tokens i');tokens[k].classList.add('lit','award');
   $('send').textContent='已收集 '+(k+1)+' / 3';
   await new Promise(r=>setTimeout(r,430));
  }
  busy=false;
  if(k===2){
   if(!draft){draft=combined();artwork=results[k].art}
   review()
  }else chat(k+1)
 }
}
function paper(l){
 return `<article class="paper">
 <div class="picture"><img src="/art/${l.art}.svg" id="pic" alt="${names[l.art]}"><small>AI 辅助绘制</small></div>
 <h3>致 ${l.year} 年的我：</h3><div class="ink" id="letter">${escapeText(l.body)}</div>
 <div class="row signature"><span>${l.date}</span><span>—— 十年前的我</span></div></article>`
}
function letterIssue(text){
 if(!text.trim())return '请先写一点想说的话。';
 if(text.length>freeLimit)return '超出 '+(text.length-freeLimit)+' 字，请删减后再继续。';
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]|\p{Cs}/u.test(text))return '请移除异常控制字符。';
 return ''
}
function addPassage(list,insert){
 popup(`<h2>${list?'添加心愿清单':'自定义问答'}</h2>
 <p class="fine">${list?'一行写一个心愿，车长会按顺序编号。':'可以只写问题留给未来的自己，也可以连同今天的答案一起写下。'}</p>
 <label for="blockTitle">${list?'清单标题（可选）':'问题或小标题'}</label>
 <input id="blockTitle" autocomplete="off" maxlength="120" placeholder="${list?'想和你一起完成的事':'十年以后，你还记得那个夏天吗？'}">
 <label for="blockBody">${list?'心愿':'回答或补充（可选）'}</label>
 <textarea rows="4" id="blockBody" autocomplete="off" spellcheck="false" placeholder="${list?'去北方看一次雪&#10;学会弹那首曲子':'写下你自己的话…'}"></textarea>
 <p class="fine" id="blockError" role="status"></p>
 <div class="row actions"><button id="cancelBlock" class="plain">取消</button><button id="addBlock" class="btn">插入信中 ${icon('arrow')}</button></div>`);
 const title=$('blockTitle'),text=$('blockBody');
 const value=()=>{
  const body=list?text.value.split('\n').map(v=>v.trim()).filter(Boolean).map((v,i)=>(i+1)+'. '+v).join('\n'):text.value.trim();
  return [title.value.trim(),body].filter(Boolean).join('\n')
 };
 const update=()=>{$('blockError').textContent='';$('addBlock').disabled=list?!text.value.trim():!value()};
 title.oninput=text.oninput=update;update();title.focus();
 $('cancelBlock').onclick=()=>$('modal').close();
 $('addBlock').onclick=()=>{$('blockError').textContent=insert(value())}
}
function review(free=false){
 const r=free?{ai:false}:results[2],fieldArt=free?manual.art:artwork;
 let chosen=fieldArt;
 show('review',`<section class="panel double" ${free?'id="freeDesk"':''}>
 <div class="edit">
 ${free?`<div class="row"><b class="smallCap">自由写信　/　直达未来</b>
 <button class="plain" id="freeImport">${icon('import')}导入全文</button></div>
 <h2>有什么想对未来的自己说？</h2>
 <div class="freeTools"><button id="addQuestion" class="chip">＋ 自定义问答</button>
 <button id="addList" class="chip">＋ 心愿清单</button></div>`:`
 <div class="row"><b class="smallCap">记忆车票　3 / 3</b>${watch()}</div>
 <h2>这是你想说的话吗？</h2>
 <div class="sources">${answers.map((s,i)=>`<div><b>0${i+1}</b><span>${myQuestions[i]?.include?'<strong>'+escapeText(myQuestions[i].title)+'</strong><br>':''}${escapeText(s)}</span>${r.ai&&r.focus===i?'<small>AI 重点</small>':''}</div>`).join('')}</div>`}
 <div class="row editLabel"><label for="draft">信件正文</label>
 ${cloudInfo.configured?'<button id="polish" class="plain">'+icon('star')+' AI 整理</button>':''}
 ${free?'<button id="freeClear" class="plain">清空</button>':'<button id="reset" class="plain">恢复原话</button>'}</div>
 <textarea id="draft" ${free?'rows="9" placeholder="写一句话，也可以写一整封信。这里没有必答题。"':'rows="4" maxlength="720"'} aria-label="信件正文" spellcheck="false" autocomplete="off"></textarea>
 ${free?'<div class="freeStatus"><button class="plain" id="undoFree" hidden></button><span id="freeCount"></span></div>':''}
 <p class="fine" id="trace" role="status"></p></div>
 <div class="view">${paper({body:'',year:target,art:fieldArt,date})}
 ${free?'<button class="plain" id="expandPaper" aria-controls="letter" aria-expanded="false" hidden>展开全文 ↓</button>':''}
 <div class="themes">${Object.entries(names).map(([key,label])=>`<button data-art="${key}" aria-pressed="${key===fieldArt}"><img src="/art/${key}.svg" alt="">${label}</button>`).join('')}</div>
 <p class="fine center">${r.ai?(r.provider==='deepseek'?'DeepSeek':'本地 AI')+' 推荐「'+names[r.art]+'」 · ':''}点选插画换景</p></div>
 <div class="sealBox">
 <label class="agree"><input type="checkbox" id="approve">这是我的意思，我确认按此图文私密封存。</label>
 <div class="row actions"><button id="prev" class="plain">${icon('back')} ${free&&manual.returnAt===null?'回车站':'回去聊'}</button><button class="btn red" id="save" disabled>${icon('lock')} 盖章封存</button></div>
 <p class="fine">封存后可以导出信纸、预约邮件、办理纸信寄送。</p></div>
 </section>`,fieldArt);
 const field=$('draft');
 const preview=$('letter');
 const checkHeight=()=>{
  if(free&&preview.isConnected)$('expandPaper').hidden=!preview.classList.contains('full')&&preview.scrollHeight<=preview.clientHeight+1
 };
 field.value=free?manual.body:draft;field.setSelectionRange(field.value.length,field.value.length);
 const validity=()=>{$('save').disabled=!!letterIssue(field.value)||!$('approve').checked};
 const change=()=>{
  const body=field.value;
  $('letter').textContent=body;$('approve').checked=false;
  if(free){
   manual.body=body;manual.art=chosen;
   checkHeight();
   const issue=letterIssue(body);
   $('freeCount').textContent=body.length+' / '+freeLimit;
   $('freeClear').disabled=!body;
   $('undoFree').hidden=!manual.undo;
   if(manual.undo)$('undoFree').textContent='撤销'+manual.undo.label;
   if($('polish'))$('polish').disabled=!!issue;
   $('trace').textContent=issue&&body?issue:manual.undo?.label==='整理'?'已采用 DeepSeek 建议稿，请核对原意。':'正文按原样封存。草稿只在本页保留。';
   $('trace').classList.toggle('issue',!!body&&!!issue)
  }else{
   draft=body;
   $('trace').textContent=draft===combined()?'按原话分行，补足句末标点。':suggested&&draft===suggested?'DeepSeek 建议稿，请核对事实与原意。':'已手动编辑，改动后请再次核对。'
  }
  validity()
 };
 function replace(value,label){
  if(free)manual.undo={body:field.value,label};
  else suggested=value;
  field.value=value;change()
 }
 change();field.oninput=()=>{if(free)manual.undo=null;change()};$('approve').onchange=validity;
 if(free){
  $('expandPaper').onclick=()=>{
   const expanded=preview.classList.toggle('full');
   $('expandPaper').textContent=expanded?'收起全文 ↑':'展开全文 ↓';
   $('expandPaper').setAttribute('aria-expanded',String(expanded));
   if(!expanded){preview.scrollTop=0;preview.scrollIntoView({block:'nearest'});checkHeight()}
  };
  if(window.ResizeObserver){
   const observer=new ResizeObserver(()=>{if(preview.isConnected)checkHeight();else observer.disconnect()});
   observer.observe(preview)
  }
  function insert(text){
   const pos=field.selectionEnd,head=field.value.slice(0,pos),tail=field.value.slice(pos);
   const before=head+(head&&!head.endsWith('\n')?'\n\n':'')+text;
   const next=before+(tail&&!tail.startsWith('\n')?'\n\n':'')+tail;
   const error=letterIssue(next);if(error)return error;
   replace(next,'插入');$('modal').close();
   field.focus();field.setSelectionRange(before.length,before.length);return ''
  }
  $('addQuestion').onclick=()=>addPassage(false,insert);
  $('addList').onclick=()=>addPassage(true,insert);
  $('freeImport').onclick=()=>openMemoryImport({onFree:insert});
  $('freeClear').onclick=()=>{if(confirm('清空这封自由信的正文？'))replace('','清空')};
  $('undoFree').onclick=()=>{field.value=manual.undo.body;manual.undo=null;change()};
  $('prev').onclick=()=>{
   manual.returnAt===null?home():chat(manual.returnAt);
   if(manual.body)say('自由稿已暂留在本页，刷新后会清空。')
  }
 }else{
  $('prev').onclick=()=>chat(2);$('reset').onclick=()=>{field.value=combined();change()}
 }
 app.querySelectorAll('[data-art]').forEach(b=>b.onclick=()=>{
  chosen=b.dataset.art;if(!free)artwork=chosen;Rail.set('review',chosen);Sound.tick();
  $('pic').src='/art/'+chosen+'.svg';$('pic').alt=names[chosen];
  app.querySelectorAll('[data-art]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));change()
 });
 if($('polish'))$('polish').onclick=()=>polishDialog(free,replace);
 $('save').onclick=()=>seal(field.value,chosen)
}
function polishDialog(free,replace){
 const texts=free?[manual.body]:answers.slice();
 popup(`<h2>让车长整理成信</h2><p class="notice">仅将以下${free?'自由信全文':'三站回答（不含自定题目和手改正文）'}发给 DeepSeek V4.1 Flash，按服务商规则计费。先预览，再决定是否采用。</p>
 <p class="versionText" id="rawVersion"></p><div id="proposal"></div>
 <div class="row"><button class="plain" id="keepDraft">保留现稿</button>
 <button class="btn" id="tryPolish">同意发送并整理</button></div>`);
 $('rawVersion').textContent=texts.join('\n');
 $('keepDraft').onclick=()=>$('modal').close();
 const submit=$('tryPolish');
 submit.onclick=async()=>{
  submit.disabled=true;submit.textContent='正在整理…';
  try{
   const data={provider:'deepseek',cloudConsent:true,answers:texts};
   if(free)data.source='custom';
   const r=await request('/api/polish',data,free?60000:24000);
   if(!submit.isConnected||!$('modal').open)return;
   $('proposal').innerHTML='<h3>DeepSeek 建议稿</h3><p class="versionText proposed" id="suggestion"></p><p class="fine">请核对细节与语气。采用后会替换现稿，'+(free?'继续编辑前可撤销整理。':'仍可恢复三站原话。')+'</p>';
   $('suggestion').textContent=r.body;
   submit.id='usePolish';submit.disabled=false;submit.textContent='采用建议稿';
   submit.onclick=()=>{replace(r.body,'整理');$('modal').close()};
   $('proposal').scrollIntoView({block:'nearest'})
  }catch(e){
   if(!submit.isConnected||!$('modal').open)return;
   $('proposal').textContent=e.name==='TimeoutError'?'请求超时，现稿未变。':e.message;
   submit.disabled=false;submit.textContent='重新发送'
  }
 }
}
const encoder=new TextEncoder(), b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const un64=t=>Uint8Array.from(atob(t),s=>s.charCodeAt(0));
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async a=>hex(await crypto.subtle.digest('SHA-256',a));
async function seal(body,art){
 if(!$('approve').checked||letterIssue(body))return;
 if(($('freeDesk')?manual.returnAt===null&&(answers.some(Boolean)||draft):manual.body)&&!confirm('封存这封信后，另一种写作模式里的未封存草稿会被清空。确定继续吗？'))return;
 app.querySelectorAll('button,textarea,input').forEach(e=>e.disabled=true);
 let tripData;
 try{
  const l={body,art,date,year:target};
  const raw=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(l)));
  const token=await sha(raw),owner=await sha(encoder.encode(token));
  const {id,due}=await request('/api/seal',{confirmed:true,iv:b64(iv),box:b64(data),owner});
  duration=elapsed();answers=[];draft=suggested='';results=[];useCloud=false;manual=blankLetter();myQuestions=[];
  tripData={id,secret:hex(raw).toUpperCase().match(/.{4}/g).join('-'),l,token,due}
 }catch{
  app.querySelectorAll('button,textarea,input').forEach(e=>e.disabled=false);
  $('approve').checked=false;$('save').disabled=true;
  if($('freeDesk')&&$('polish'))$('polish').disabled=!!letterIssue(body);
  say('未收到封存确认。请检查服务和浏览器加密支持。');return
 }
 if(Rail.paused){done(tripData);return}
 Sound.horn();
 show('depart',`<section class="farewell"><div class="flying">${icon('mail')}</div><h2>十年后，见。</h2><p>下一站，${target} 年。</p><button id="skip" class="btn">领取车票 ${icon('arrow')}</button></section>`,'night');
 const go=()=>{if(state==='depart')done(tripData)};
 const timer=setTimeout(go,2950);$('skip').onclick=()=>{clearTimeout(timer);go()}
}
function done(t){
 const url=location.origin+'/c/'+t.id;
 show('done',`<section class="panel receipt">
  <div class="row"><b class="smallCap">已私密封存　/　用时 ${duration}</b><span class="stamp">旅程完成</span></div>
  <h2>收好你的时光车票</h2>
  <div class="ticket">
   <div class="row journey"><strong>${year}</strong><span>江岸站 ─── ✦ ─── 未来站</span><strong>${t.l.year}</strong></div>
   <div class="row"><b>取信地址</b><button id="copylink" class="plain">${icon('copy')} 复制地址</button></div>
   <code id="url">${escapeText(url)}</code>
   <div class="row"><button id="reveal" class="plain">查看私人取信码</button><button id="copykey" class="plain">${icon('copy')} 复制取信码</button></div>
   <code id="key" hidden></code>
   <p class="fine">两者请分开保存。取信码离开本页后无法找回。</p>
  </div>
  <div class="row tools"><a class="plain" href="/c/${t.id}" target="_blank" rel="noopener noreferrer" id="open">打开取信页 ↗</a><button class="plain" id="nfc">${icon('card')} NFC 写卡</button></div>
  ${platformBtns()}
  <div class="center"><button class="plain" id="clear">已收好，清空本页并退出</button></div>
 </section>`,'night');
 $('clear').onclick=()=>{if(confirm('已分别保管好链接和取信码吗？离开后无法找回取信码。'))location.replace('/')};
 $('copylink').onclick=()=>copy(url);$('copykey').onclick=()=>copy(t.secret);
 $('reveal').onclick=()=>{
  const hide=!$('key').hidden;$('key').hidden=hide;$('key').textContent=hide?'':t.secret;
  $('reveal').textContent=hide?'查看私人取信码':'收起取信码'
 };
 $('nfc').onclick=()=>nfc(url);
 wirePlatform(t)
}
function reader(){
 show('reader',`<section class="panel vault"><img src="/art/postman.svg" class="host" alt="水豚车长">
 <div class="smallCap">私人信件　/　终点站</div>
 <h2>有一封信在等你。</h2><p>输入当初单独保存的取信码，在浏览器内解密。</p>
 <input type="password" autocomplete="off" id="unlock" aria-label="私人取信码" maxlength="60" placeholder="输入或粘贴私人取信码">
 <button class="btn" id="read">${icon('mail')} 拆开这封信</button><p class="fine" role="status" id="error"></p></section>`,'night');
 $('unlock').onkeydown=e=>{if(e.key==='Enter')$('read').click()};
 $('read').onclick=async()=>{
  const v=$('unlock').value.replace(/[-\s]/g,'');
  if(!/^[\da-f]{32}$/i.test(v)){$('error').textContent='取信码为 32 个数字或英文字母。';return}
  $('read').disabled=true;
  try{
   const raw=Uint8Array.from(v.match(/../g),x=>parseInt(x,16)),token=await sha(raw);
   const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
   const data=await request('/api/box/'+readID);
   const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(data.iv)},key,un64(data.box));
   const l=JSON.parse(new TextDecoder().decode(plain));
   if(!Object.hasOwn(names,l.art)||typeof l.body!=='string'||!Number.isInteger(l.year)||!/^\d{4}\.\d\d\.\d\d$/.test(l.date))throw Error();
   show('opened',`<section class="panel double">
    <section><div class="smallCap">已解密　/　只给你的信</div><h2>好久不见。</h2><p>来自 ${l.date} 的你。</p>
    ${platformBtns()}<button id="relock" class="btn">${icon('lock')} 重新锁好</button></section>
    ${paper(l)}</section>`,l.art);
   $('relock').onclick=reader;wirePlatform({id:readID,token,l})
  }catch(e){$('error').textContent=e.name==='OperationError'?'取信码不匹配或信件已损坏。':'未能读取，请确认服务在线且地址正确。';$('read').disabled=false}
 }
}
window.addEventListener('pagehide',()=>{if($('modal').open)$('modal').close();if(state==='opened')reader();else if(state==='done'||state==='depart')app.replaceChildren()});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&state==='done'&&$('key')&&!$('key').hidden)$('reveal').click();
 if(document.hidden&&state==='opened'){
  // Let the owner briefly switch to their mail app to collect an OTP.
  if($('modal').open&&$('otp')){
   const input=$('otp');setTimeout(()=>{if(document.hidden&&input.isConnected&&state==='opened'){$('modal').close();reader()}},120000);
  }else{if($('modal').open)$('modal').close();reader()}
 }
});
if(readID)reader();else home();
