/* Delivery desk. Paper exports and card addresses stay on the client. */
async function copy(text){
 try{await navigator.clipboard.writeText(text);say('已复制，请妥善保管')}
 catch{say('请选中文字，手动复制')}
}
function nfc(link){
 const local=location.protocol!=='https:'||['localhost','127.0.0.1'].includes(location.hostname);
 popup(`<h2>NFC 时光车票</h2><p>只在卡片上写入取信网址。取信码永远单独保管。</p>
 <code>${escapeText(link)}</code>
 <p class="notice">${local?'当前为本机地址。可导出测试数据，手机实卡需在可访问的 HTTPS 站点重新封存。':'可以复制网址用写卡工具写入。下方仅在浏览器支持时显示直接写卡按钮。'}</p>
 <div class="flex"><button class="btn" id="export">导出 NDEF</button>${!local&&'NDEFReader' in window?'<button id="write" class="btn">写入空白 NFC 卡</button>':''}</div><p id="nfcResult" role="status"></p>`);
 $('export').onclick=()=>{
  const bytes=new TextEncoder().encode(link);
  if(bytes.length>254){$('nfcResult').textContent='地址太长，请使用更短域名。';return}
  Letter.download(new Blob([new Uint8Array([209,1,bytes.length+1,85,0,...bytes])],{type:'application/octet-stream'}),local?'本机预览.ndef':'十年见.ndef')
 };
 if($('write'))$('write').onclick=async()=>{
  if(!confirm('写入会覆盖标签现有内容，请只使用你自己的空白卡。继续？'))return;
  const feedback=$('nfcResult');
  try{
   await new NDEFReader().write({records:[{recordType:'url',data:link}]},{signal:AbortSignal.timeout(30000)});
   feedback.textContent='已写入，请碰卡检查。'
  }catch{feedback.textContent='写入未完成，请检查权限和卡片。'}
 }
}
function platformBtns(){
 return `<div class="desk">
  <button id="printDesk">${icon('pen')}<strong>导出信纸</strong><small>PDF / TXT</small></button>
  <button id="postDesk">${icon('mail')}<strong>纸信邮寄</strong><small>信封贴 / 寄件</small></button>
  <button id="mailDesk">${icon('timer')}<strong>十年邮件</strong><small id="booking">查看与预约</small></button>
 </div>`
}
const dueLabel=t=>t?'北京时间 '+t.slice(0,19).replace('T',' '):'封存十周年当天';
function eventFile(t){
 const parts=t.l.date.split('.');
 let day=parts[2];if(parts[1]==='02'&&day==='29')day='28';
 const dateString=t.due?t.due.slice(0,10).replaceAll('-',''):String(t.l.year)+parts[1]+day;
 const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
 const content=['BEGIN:VCALENDAR','PRODID:-//Mark33//Rail Letter//ZH','VERSION:2.0','BEGIN:VEVENT',
 'UID:'+crypto.randomUUID()+'@mark33.local','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+dateString,
 'SUMMARY:十年见 · 今天拆信','DESCRIPTION:取出当年的纸信或查收预约邮件。',
 'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:PT9H','DESCRIPTION:今天是启封日','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
 Letter.download(new Blob([content],{type:'text/calendar;charset=utf-8'}),'十年后拆信.ics')
}
async function exportFile(b,fn,title){
 b.disabled=true;const text=b.textContent;b.textContent='排版中…';
 try{const blob=await fn();Letter.download(blob,title);if($('report'))$('report').textContent='文件已生成，请在下载目录查看。'}
 catch(e){if($('report'))$('report').textContent=e.message||'导出失败，请重试'}
 finally{b.disabled=false;b.textContent=text}
}
function downloadDesk(t){
 popup(`<h2>把信带走</h2><p>信纸上有你选的风景、完整正文、日期和署名。打印时选择 A4 和实际大小。</p>
 <div class="notice">以下文件在本机生成，下载后是明文。请保存在私人设备上。</div>
 <div class="flex"><button class="btn" id="pdf">下载 A4 信纸 PDF</button><button class="btn light" id="txt">下载文字 TXT</button></div>
 <p id="report" role="status"></p><button class="plain" id="paperLink">准备信封与寄件 →</button>`);
 $('pdf').onclick=e=>exportFile(e.currentTarget,()=>Letter.pdf(t.l),'致'+t.l.year+'年的我.pdf');
 $('txt').onclick=e=>exportFile(e.currentTarget,()=>Letter.txt(t.l),'致'+t.l.year+'年的我.txt');
 $('paperLink').onclick=()=>postDesk(t)
}
function postDesk(t){
 popup(`<h2>纸信邮寄</h2>
 <div class="notice">现在寄出，十年后启封。普通快递不会代存十年，若要到期再寄，请自行保管并在那时核对住址。</div>
 <h3>01　打印信纸，贴上十年封条</h3><p>地址可留空手写。只在本页排版，不向服务器或快递公司发送。下载后为明文。</p>
 <div class="addresses">
 <input id="recipient" maxlength="22" autocomplete="off" aria-label="收件人" placeholder="收件人（选填）">
 <input id="postZip" maxlength="6" inputmode="numeric" autocomplete="off" aria-label="邮政编码" placeholder="邮编（选填）">
 </div>
 <input id="address" maxlength="80" autocomplete="off" aria-label="收件地址" placeholder="收件地址（选填）">
 <div class="flex"><button class="btn light" id="pdf">下载信纸</button><button class="btn" id="label">下载信封贴和封条</button></div>
 <p id="report" role="status"></p>
 <h3>02　自行下单或交给邮局</h3>
 <p>可向邮政网点交寄，或到顺丰官网核实是否收寄信件、填写地址并确认费用。信封贴不是运单，本页不会自动下单或扣款。</p>
 <div class="flex"><a id="sf" href="https://www.sf-express.com/chn/sc/ship" rel="noopener noreferrer" target="_blank" class="btn red">去顺丰官网寄件 ↗</a>
 <button class="plain" id="calendar">下载十年启封日历</button></div>
 <details><summary>没有打印机？</summary><p>微信搜索广州邮政「微邮筒」，查看当地是否有可用的代印、封装寄信服务。使用外部代印会向该服务披露信文，私密信件建议自行打印。</p></details>`);
 $('pdf').onclick=e=>exportFile(e.currentTarget,()=>Letter.pdf(t.l),'时光列车-信纸.pdf');
 $('label').onclick=e=>{
  const zip=$('postZip').value.trim();
  if(zip&&!/^\d{6}$/.test(zip)){$('report').textContent='请输入 6 位邮编，或者留空手写。';return}
  const address={name:$('recipient').value.trim(),address:$('address').value.trim(),zip};
  exportFile(e.currentTarget,()=>Letter.label(t.l,address),'时光列车-信封贴.pdf')
 };
 $('calendar').onclick=()=>eventFile(t)
}
async function mailCall(t,kind,extra={}){
 return request('/api/mail/'+kind,{id:t.id,token:t.token,...extra},35000)
}
const MAIL_STATES={none:'尚未预约',scheduled:'已预约',cancelled:'已取消',sending:'正在发送',retry:'等待重试',sent:'已交给邮件服务器'};
function setReceipt(t,s){
 if(s.due)t.due=s.due;
 if($('booking'))$('booking').textContent=MAIL_STATES[s.state]||'查看预约'
}
function showBooking(t,s){
 setReceipt(t,s);
 if(!['none','cancelled'].includes(s.state)){
  popup(`<h2>十年邮件 · ${MAIL_STATES[s.state]}</h2>
   <div class="notice">${dueLabel(s.due)}<br>${escapeText(s.masked||'')}</div>
   <p>正文会写在邮件中，并附上纯文本信件。请长期保留取信链接和取信码，重新解密后可在这里管理。发件服务器必须持续维护，最终送达取决于邮箱和网络状态。</p>
   ${['scheduled','retry'].includes(s.state)?'<button class="btn light" id="cancelMail">撤销预约</button>':''}
   <button class="plain" id="refreshMail">刷新状态</button>
   <p id="feedback" role="status"></p>`);
  $('refreshMail').onclick=()=>mailDesk(t);
  if($('cancelMail'))$('cancelMail').onclick=async e=>{
   if(!confirm('撤销后将清除本次预约的收件地址和托管正文，保留原加密信件。确定？'))return;
   const f=$('feedback'),button=e.currentTarget;button.disabled=true;
   try{const s=await mailCall(t,'cancel');setReceipt(t,s);if(f.isConnected)showBooking(t,s)}
   catch(err){f.textContent=err.message;button.disabled=false}
  };return
 }
 popup(`<h2>十年后发到我的邮箱</h2>
  <p class="notice">${s.state==='cancelled'?'已取消原预约。':''}计划投递：${dueLabel(s.due)}<br>届时发送信件正文和 TXT 附件，不含取信码。</p>
  <label for="email">本人的长期收信邮箱</label>
  <input type="email" id="email" placeholder="yourname@example.com" maxlength="254" autocomplete="off">
  <label class="agree"><input type="checkbox" id="mailConsent">我同意交由服务端加密托管收件邮箱和最终信件正文，并在封存十周年自动发送到此邮箱。</label>
  <div class="addresses"><input id="otp" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="6 位验证码" aria-label="邮箱验证码">
  <button id="code" class="btn light" disabled>发送验证码</button></div>
  <p role="status" id="feedback"></p>
  <button class="btn red" disabled id="schedule">确认十年后自动发送</button>
  <p class="fine">需长期在线维护，非送达保证。发送前可用取信码解锁后撤销。仅获取验证码不会创建预约。</p>`);
 const email=$('email'),otp=$('otp'),consent=$('mailConsent'),code=$('code'),submit=$('schedule'),feedback=$('feedback');
 let issued='',busy=false;
 const check=()=>{
  const legal=consent.checked&&email.value.trim()&&email.checkValidity();
  code.disabled=busy||!legal;
  submit.disabled=busy||!legal||issued!==email.value.trim()||!/^\d{6}$/.test(otp.value);
  email.disabled=consent.disabled=otp.disabled=busy
 };
 email.oninput=()=>{issued='';otp.value='';feedback.textContent='';check()};
 otp.oninput=consent.onchange=check;check();
 async function process(action){
  busy=true;check();const isCode=action==='code';
  feedback.textContent=isCode?'正在发送验证码…':'正在确认预约…';
  const data={consent:true,email:email.value.trim()};
  if(!isCode)Object.assign(data,{code:otp.value,body:t.l.body});
  try{
   const r=await mailCall(t,action,data);
   if(!isCode){setReceipt(t,r);if(feedback.isConnected)showBooking(t,r)}
   else{issued=data.email;feedback.textContent='请查收验证码，10 分钟内有效。'}
  }catch(err){feedback.textContent=err.name==='TimeoutError'?'请求超时，请重新打开预约页核实。':err.message}
  finally{busy=false;check()}
 }
 code.onclick=()=>process('code');submit.onclick=()=>process('schedule')
}
async function mailDesk(t){
 popup('<h2>十年邮件</h2><p id="loading">正在核实预约状态…</p>');
 const el=$('loading');
 try{
  await status();
  const s=await mailCall(t,'status');
  if(!el.isConnected)return;
  if(!mailInfo.enabled&&['none','cancelled'].includes(s.state))throw Error(mailInfo.reason);
  showBooking(t,s)
 }catch(e){
  if(!el.isConnected)return;
  popup(`<h2>十年邮件</h2><div class="notice">${escapeText(e.message)}</div>
  <p>本次未创建新预约。纸信和加密取信仍可使用，日历文件只是提醒，不会自动发信。</p>
  <h3>开通后再预约</h3>
  <p>请由站点管理人配置发件邮箱和独立托管密钥。Windows 版在项目目录双击「开通邮件.cmd」，完成后重启服务，再用原取信链接和取信码打开信件，验证本人邮箱。</p>
  <div class="flex"><button id="retry" class="btn">重新检测</button><button class="plain" id="calendar">下载十年启封日历</button></div>`);
  $('retry').onclick=()=>mailDesk(t);$('calendar').onclick=()=>eventFile(t)
 }
}
function wirePlatform(t){
 $('printDesk').onclick=()=>downloadDesk(t);
 $('postDesk').onclick=()=>postDesk(t);
 $('mailDesk').onclick=()=>mailDesk(t);
 $('booking').textContent=mailInfo.enabled?'查看与预约':'开通与查询';
 if(mailInfo.enabled)mailCall(t,'status').then(s=>setReceipt(t,s)).catch(()=>{})
}
