/* 时光列车信笺。只在浏览器中排版，不请求打印服务，也不将正文放进 URL。 */
(() => {
  'use strict';
  const W = 1240, H = 1754, scale = 2; // 2480 × 3508 px, A4 at 300 dpi
  const PTW = 595.2756, PTH = 841.8898;
  const ink = '#173f3f', red = '#ad442c', light = '#879789', rule = '#c1c8b9';
  const hand = '"Kaiti SC", KaiTi, STKaiti, "FangSong", "Songti SC", SimSun, serif';
  const song = '"Songti SC", STSong, SimSun, serif';
  const sans = '"PingFang SC", "Microsoft YaHei", sans-serif';
  const arts = { river: '江上落日', night: '夜里一盏灯', field: '回家的小路' };
  const pad = n => String(n).padStart(2, '0');

  function normalize(l) {
    if (!l || typeof l.body !== 'string' || !l.body.trim() || l.body.length > 8192)
      throw new Error('信件内容为空或过长');
    if (!/^\d{4}\.\d{2}\.\d{2}$/.test(l.date) || !/^\d{4}$/.test(String(l.year)))
      throw new Error('请检查信件日期');
    const [y,m,d] = l.date.split('.').map(Number);
    return {
      content: l.body.replace(/\r\n?/g, '\n'),
      art: Object.hasOwn(arts, l.art) ? l.art : 'river',
      from: String(y), to: String(l.year), date: l.date,
      heading: '致 ' + l.year + ' 年的我：',
      signed: '—— 十年前的我',
      written: y + ' 年 ' + m + ' 月 ' + d + ' 日'
    };
  }

  function txt(letter) {
    const l = normalize(letter);
    const value = [l.heading, '', l.content, '', l.signed, l.written, ''].join('\n');
    return new Blob(['\uFEFF',value.replace(/\n/g, '\r\n')],{type:'text/plain;charset=utf-8'});
  }

  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.hidden = true;
    document.body.appendChild(a);
    try { a.click(); }
    finally {
      const url = a.href;
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }

  // 按字素、书写方向和中文行首行尾禁则折行。合并过长的连续空行仅用于纸面排版。
  function layout(ctx, body, fontSize) {
    ctx.font = fontSize + 'px ' + hand;
    const cutter = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('zh', {granularity: 'grapheme'}) : null;
    const rows = [], width = 978;
    for (const [i,p] of body.replace(/\t/g,'    ').replace(/\n{4,}/g,'\n\n\n').split('\n').entries()) {
      if (!p) { rows.push({line:'',indent:0,i}); continue; }
      const parts = cutter ? Array.from(cutter.segment(p), v => v.segment) : Array.from(p);
      let start = 0;
      while (start < parts.length) {
        const indent = start === 0 && !/^[\s　]/.test(p) ? fontSize * 2 : 0;
        const limit = width - indent;
        let end = start + 1;
        while (end < parts.length && ctx.measureText(parts.slice(start,end+1).join('')).width <= limit) end++;
        if (end < parts.length && end - start > 2) {
          if (/^[a-zA-Z0-9]$/.test(parts[end]) && /^[a-zA-Z0-9]$/.test(parts[end-1])) {
            let w = end;
            while (w > start && /^[a-zA-Z0-9]$/.test(parts[w-1])) w--;
            if (w > start + 1) end = w;
          }
          while (end-start > 1 && (/^[，。！？、：；）》」』】”’％,.!?:;)\]]/.test(parts[end]) ||
                  /^[（《「『【“‘(\[]/.test(parts[end-1]))) end--;
        }
        rows.push({line:parts.slice(start,end).join(''),indent,i});
        start = end;
      }
    }
    return rows;
  }

  function paginate(ctx,body) {
    let size = 39, gap = 79, rows = layout(ctx, body, size), limit = 10;
    if (rows.length > limit) {
      size = 32; gap = 61; limit = 13;
      rows = layout(ctx, body, size);
    }
    // 最后一页至少保留两行；短笺段落之间留一行空白，便于手写补充。
    const pages = [];
    while (rows.length) {
      const count = rows.length === limit+1 ? limit-1 : Math.min(limit, rows.length);
      const slice = rows.splice(0,count);
      const breaks = slice.filter((r,i) => i > 0 && r.i !== slice[i-1].i).length;
      const open = pages.length === 0 && !rows.length && count + breaks <= limit &&
                   slice.every(r => r.line !== '');
      let index = 0;
      for (const [j,r] of slice.entries()) {
        if (open && j && r.i !== slice[j-1].i) index++;
        r.y = 495 + gap * index++;
      }
      pages.push({ rows:slice, size, gap, limit });
    }
    return pages;
  }

  function stationery(c,l,page,current,total,img) {
    // 本页的可搜索文字用于 PDF 辅助文本层；不写入任何地址、取信码或内部标识符。
    const logical = [];
    function label(s,x,y,font,color=ink,align='left',maxWidth=W) {
      c.font=font; c.textAlign=align; c.textBaseline='alphabetic'; c.fillStyle=color;
      c.fillText(s,x,y,maxWidth);
    }
    function line(x,y,x1,y1,color=ink,weight=1.5) {
      c.beginPath(); c.moveTo(x,y); c.lineTo(x1,y1);
      c.lineWidth=weight; c.strokeStyle=color; c.stroke();
    }
    function circle(x,y,r,color=ink,weight=2,fill=false) {
      c.beginPath(); c.arc(x,y,r,0,Math.PI*2);
      c.lineWidth=weight; c.strokeStyle=color; c.fillStyle=color;
      if (fill) c.fill(); else c.stroke();
    }
    function block(x,y,w,h,color) {c.fillStyle=color;c.fillRect(x,y,w,h);}
    function diamond(x,y,r,color) {
      c.save(); c.translate(x,y); c.rotate(Math.PI/4);
      block(-r,-r,r*2,r*2,color); c.restore();
    }
    function logo(x,y) {
      c.save(); c.translate(x,y); c.lineJoin='round'; c.lineCap='round';
      c.strokeStyle=red; c.lineWidth=4;
      c.beginPath(); c.moveTo(4,37); c.lineTo(4,12); c.quadraticCurveTo(4,3,14,3);
      c.lineTo(40,3); c.quadraticCurveTo(50,3,50,12); c.lineTo(50,37);
      c.quadraticCurveTo(50,46,41,46); c.lineTo(13,46); c.quadraticCurveTo(4,46,4,37);
      c.closePath();c.stroke();
      line(5,13,27,25,red,3.5);line(27,25,49,13,red,3.5);
      circle(14,35,3,red,2,true);circle(40,35,3,red,2,true);
      line(12,47,4,57,red,4);line(42,47,50,57,red,4);line(10,53,44,53,red,3);
      c.restore();
    }
    function stamp() {
      c.save(); c.translate(810,104); c.rotate(.053);
      c.shadowColor='rgba(44,41,21,.16)'; c.shadowBlur=9;
      block(0,0,300,216,'#fffdf6'); c.shadowColor='transparent';
      for(let x=0;x<=300;x+=12){ circle(x,0,3.3,'#e5dfce',1,true); circle(x,216,3.3,'#e5dfce',1,true); }
      for(let y=12;y<216;y+=12){ circle(0,y,3.3,'#e5dfce',1,true); circle(300,y,3.3,'#e5dfce',1,true); }
      c.drawImage(img,13,13,274,157);
      label(arts[l.art],15,197,'bold 19px '+song,ink);
      label('AI 辅助绘制',284,197,'15px '+sans,'#556762','right');
      c.restore();
      c.save(); c.translate(724,232); c.rotate(-.24); c.globalAlpha=.92;
      circle(0,0,79,red,3.9);circle(0,0,72,red,1.5);
      line(-68,-21,68,-21,red,2);line(-68,21,68,21,red,2);
      label('十 年 见',0,-34,'bold 19px '+song,red,'center');
      label(l.date,0,8,'bold 23px Georgia,serif',red,'center');
      label('私 人 信 笺',0,46,'16px '+sans,red,'center');
      for (const y of [-22,-11,0,11,22]) {
        c.beginPath(); c.moveTo(78,y); c.bezierCurveTo(118,y+20,140,y-20,182,y);
        c.lineWidth=2.6; c.strokeStyle=red; c.stroke();
      }
      c.restore();
    }
    function journey() {
      const y = 1490;
      c.save(); c.strokeStyle=ink; c.lineWidth=1.5;
      const mid=620;
      label(l.from,143,y+27,'bold 49px Georgia,serif');
      label(l.to,1096,y+27,'bold 49px Georgia,serif',ink,'right');
      line(288,y+10,952,y+10,ink,2.5);
      circle(284,y+10,7,red,2,true);circle(956,y+10,7,red,2,true);
      for (let j=-4;j<=4;j++) circle(mid+66*j,y+10,2.5,ink,2,true);
      // 独立绘制的短列车，沿时间轴驶向终点。
      for (let k=0;k<3;k++) {
        const x=mid-117+79*k;
        block(x,y-32,76,31,ink); block(x+1,y-28,74,21,'#fbf8ee');
        block(x+2,y-10,72,4,red);
        if (k<2) {
          for(let i=0;i<6;i++)block(x+5+i*11,y-24,8,10,ink);
        } else {
          for(let i=0;i<4;i++)block(x+5+i*11,y-24,8,10,ink);
          block(x+53,y-25,18,13,ink);
          block(x+58,y-35,9,3,red);
          block(x+75,y-22,4,18,ink);block(x+78,y-11,4,4,red);
        }
        for(const i of [11,24,52,65]) circle(x+i,y,4.4,ink,2,true);
      }
      line(138,1560,1102,1560,light,1.1);
      label('时 光 列 车    /    TIME EXPRESS',138,1609,'17px '+sans,ink);
      diamond(mid,1602,4,red);
      label('第  '+pad(current)+'  页     /     共  '+pad(total)+'  页',1102,1609,'18px '+sans,ink,'right');
      c.restore();
    }
    c.save(); c.setTransform(scale,0,0,scale,0,0);
    block(0,0,W,H,'#fffdf7');
    c.strokeStyle='#8a9e8e'; c.lineWidth=1.6;c.strokeRect(68,68,W-136,H-136);
    for(const x of [68,W-68])for(const y of [68,H-68])diamond(x,y,5.8,red);
    logo(126,133);
    label('十年见',203,179,'bold 47px '+song,ink);
    line(368,141,368,184,light,1.5);
    label('时光列车',396,174,'26px '+song,ink);
    label('T I M E    E X P R E S S     /     私 人 信 笺',130,237,'18px '+sans,'#5d7369');
    stamp();
    const title=current===1 ? l.heading : l.heading.slice(0,-1) + '（续）';
    label(title,133,387,'bold 46px '+hand,red);logical.push([title,133,387,46]);
    for(let j=0;j<page.limit;j++) line(130,517+j*page.gap,1110,517+j*page.gap,rule,1.4);
    for(const row of page.rows) {
      const x=131+row.indent;
      label(row.line,x,row.y,page.size+'px '+hand,'#172f36','left',1109-x);
      if(row.line)logical.push([row.line,x,row.y,page.size]);
    }
    if(current===total) {
      label(l.signed,1095,1328,'39px '+hand,ink,'right');
      label(l.written,1095,1392,'30px '+hand,ink,'right');
      logical.push([l.signed,790,1328,39],[l.written,790,1392,30]);
    } else label('接 下 页   →',1095,1360,'23px '+song,light,'right');
    journey();
    c.restore();
    return logical;
  }
// 图像确保跨平台字形一致；无字形轮廓的 Type 3 辅助层为正文保留可复制的 Unicode。
  // 每组最多 200 个字，绝不把信文插进 PDF 指令或元数据。
  function compose(pages) {
    const encoder=new TextEncoder();
    const ascii=s=>encoder.encode(s);
    const hex=n=>n.toString(16).padStart(2,'0').toUpperCase();
    function utf16(s) {
      let t='';
      for (let i=0;i<s.length;i++) t+=s.charCodeAt(i).toString(16).padStart(4,'0');
      return t.toUpperCase();
    }
    const objects=[null,null,null];
    function add(...data){objects.push(data);return objects.length-1;}
    function stream(content,options='') {
      const bytes=typeof content==='string'?ascii(content):content;
      return add('<< '+options+' /Length '+(bytes.length??bytes.size)+' >>\nstream\n',bytes,'\nendstream');
    }
    const glyph = stream('1000 0 d0\n');
    const chars=[...new Set(pages.flatMap(p=>p.logical.flatMap(row=>Array.from(row[0]))))];
    const table=new Map(), refs=[];
    for(let base=0;base<chars.length;base+=200) {
      const list=chars.slice(base,base+200),font='T'+refs.length;
      const pairs=list.map((ch,k)=>{
        table.set(ch,[font,hex(k+1)]);
        return '<'+hex(k+1)+'> <'+utf16(ch)+'>';
      });
      let cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'+
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n'+
        '/CMapName /Time-'+font+' def\n/CMapType 2 def\n1 begincodespacerange\n<01> <C8>\nendcodespacerange\n';
      for(let i=0;i<pairs.length;i+=100) {
        const chunk=pairs.slice(i,i+100);
        cmap+=chunk.length+' beginbfchar\n'+chunk.join('\n')+'\nendbfchar\n';
      }
      const map=stream(cmap+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n');
      const id=add('<< /Type /Font /Subtype /Type3 /FontBBox [0 0 1000 1000] '+
          '/FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /sp '+glyph+' 0 R >> '+
          '/Encoding << /Type /Encoding /Differences [1 '+('/sp '.repeat(list.length))+'] >> '+
          '/Resources << >> /FirstChar 1 /LastChar '+list.length+' /Widths ['+
          '1000 '.repeat(list.length)+'] /ToUnicode '+map+' 0 R >>');
      refs.push('/'+font+' '+id+' 0 R');
    }
    const kids=[];
    for(const p of pages) {
      const image=stream(p.jpg,'/Type /XObject /Subtype /Image /Width '+W*scale+' /Height '+H*scale+
           ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode');
      let commands='q\n'+PTW+' 0 0 '+PTH+' 0 0 cm\n/Photo Do\nQ\nBT\n3 Tr\n';
      for(const [text,x,y,size] of p.logical) {
        const chars=Array.from(text);
        const spacing=Math.min(1,(W-130-x)/(size*chars.length));
        commands+=spacing.toFixed(5)+' 0 0 1 '+(x*PTW/W).toFixed(3)+' '+((H-y)*PTH/H).toFixed(3)+' Tm\n';
        let font='', codes='';
        for (const ch of chars) {
          const [f,b]=table.get(ch);
          if(f!==font) {
            if(codes)commands+='<'+codes+'> Tj\n';
            font=f; codes='';
            commands+='/'+font+' '+(size*PTW/W).toFixed(3)+' Tf\n';
          }
          codes+=b;
        }
        if(codes)commands+='<'+codes+'> Tj\n';
      }
      const content=stream(commands+'ET\n');
      const id=add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+PTW+' '+PTH+'] '+
        '/Resources << /XObject << /Photo '+image+' 0 R >> /Font << '+refs.join(' ')+
        ' >> >> /Contents '+content+' 0 R >>');
      kids.push(id+' 0 R');
    }
    objects[1]=['<< /Type /Catalog /Pages 2 0 R /Lang (zh-CN) >>'];
    objects[2]=['<< /Type /Pages /Count '+pages.length+' /Kids ['+kids.join(' ')+'] >>'];
    const chunks=[], offsets=[];
    let pos=0;
    function emit(chunk) {
      const bytes=typeof chunk==='string'?ascii(chunk):chunk;
      chunks.push(bytes);pos+=bytes.length??bytes.size;
    }
    emit('%PDF-1.7\n%');emit(new Uint8Array([226,227,207,211,10]));
    for(let i=1;i<objects.length;i++) {
      offsets.push(pos);emit(i+' 0 obj\n');objects[i].forEach(emit);emit('\nendobj\n');
    }
    const xref=pos;
    emit('xref\n0 '+objects.length+'\n0000000000 65535 f \n');
    offsets.forEach(n=>emit(String(n).padStart(10,'0')+' 00000 n \n'));
    emit('trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
    return new Blob(chunks,{type:'application/pdf'});
  }

  async function pdf(letter) {
    const l=normalize(letter);
    const img=new Image();
    await new Promise((resolve,reject)=>{
      img.onload=resolve;
      img.onerror=()=>reject(new Error('插画未载入，请检查本站资源后重试'));
      img.src='/art/'+l.art+'.svg';
    });
    if(document.fonts)await document.fonts.ready;
    const canvas=document.createElement('canvas');
    canvas.width=W*scale; canvas.height=H*scale;
    try {
      const c=canvas.getContext('2d',{alpha:false});
      if(!c)throw new Error('浏览器内存不足，请关闭多余标签后重试');
      const pages=paginate(c,l.content);
      for(const [i,p] of pages.entries()) {
        p.logical=stationery(c,l,p,i+1,pages.length,img);
        p.jpg=await new Promise((resolve,reject)=>{
          canvas.toBlob(blob=>blob?.type==='image/jpeg'?resolve(blob):
            reject(new Error('浏览器未能生成信纸，请尝试纯文本导出')),'image/jpeg',.96);
        });
      }
      return compose(pages);
    } finally {canvas.width=canvas.height=1;}
  }

  // 只接触日期与三项手填资料，不读取正文、插图、取信码；完全离线的可剪裁信封贴。
  async function label(letter,fields={}) {
    const clean=(s)=>String(s??'').replace(/[\x00-\x1f\x7f]/g,' ').trim();
    const name=clean(fields.name),address=clean(fields.address),zip=clean(fields.zip);
    if(Array.from(name).length>22)throw new Error('收件人请填写 22 字以内');
    if(Array.from(address).length>80)throw new Error('收件地址请填写 80 字以内');
    if(zip&&!/^[0-9]{6}$/.test(zip))throw new Error('邮编应为 6 位数字，也可以留空');
    if(!/^\d{4}\.\d\d\.\d\d$/.test(letter.date)||!/^\d{4}$/.test(String(letter.year)))
      throw new Error('请检查信件日期');
    const [,m,d]=letter.date.split('.').map(Number);
    const last=new Date(Date.UTC(Number(letter.year),m,0)).getUTCDate();
    const openDate=letter.year+'.'+pad(m)+'.'+pad(Math.min(d,last));
    if(document.fonts)await document.fonts.ready;
    const canvas=document.createElement('canvas');
    canvas.width=W*scale;canvas.height=H*scale;
    const logical=[];
    try {
      const c=canvas.getContext('2d',{alpha:false});
      if(!c)throw new Error('浏览器内存不足，请关闭多余标签后重试');
      c.scale(scale,scale);
      const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
      const stroke=(x,y,x2,y2,color=rule,w=1.5)=>{
        c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.lineWidth=w;c.strokeStyle=color;c.stroke();
      };
      const circle=(x,y,r,color,w=1.5,fill=false)=>{
        c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.lineWidth=w;
        c.strokeStyle=c.fillStyle=color;fill?c.fill():c.stroke();
      };
      function text(s,x,y,sz,f=sans,color=ink,max=W,bold=false,record=true) {
        if(!s)return;
        c.font=(bold?'bold ':'')+sz+'px '+f;c.fillStyle=color;c.fillText(s,x,y,max);
        if(record)logical.push([s,x,y,sz]);
      }
      function cut(x,y,w,h,title) {
        text(title,x,y-19,19,sans,'#526961');
        rect(x,y,w,h,'#fffdf6');
        c.save(); c.strokeStyle='#546961';c.lineWidth=1.4;c.setLineDash([8,6]);c.strokeRect(x,y,w,h); c.restore();
        // 剪刀与虚线位于可剪裁区之外。
        circle(x-36,y-8,6,light,2);circle(x-36,y+8,6,light,2);
        stroke(x-30,y-6,x-6,y+5,light,2);stroke(x-30,y+6,x-6,y-5,light,2);
        rect(x+13,y+13,w-26,2,ink);rect(x+13,y+h-15,w-26,2,ink);
      }
      function wax(x,y,r) {
        c.save();c.translate(x,y);c.rotate(-.095);
        const wax=c.createRadialGradient(-24,-34,10,0,0,r);
        wax.addColorStop(0,'#cb5033');wax.addColorStop(.7,'#b83c2a');wax.addColorStop(.84,'#8e2c21');wax.addColorStop(.94,'#cc5937');wax.addColorStop(1,'#8c291f');
        c.fillStyle=wax;c.beginPath();
        for(let j=0;j<128;j++){
          const a=Math.PI*j/64,rad=r*(1+.024*Math.cos(a*8)+.021*Math.sin(a*5));
          c.lineTo(rad*Math.cos(a),rad*Math.sin(a));
        }
        c.closePath();c.fill();
        circle(0,0,.8*r,'#ffb287',1.8);
        c.textAlign='center';
        text('十年后',0,-8,22,song,'#ffe3bb',2*r,true,false);
        stroke(-32,0,32,0,'#ffd1a8',1.4);
        text('请启封',0,28,22,song,'#ffe3bb',2*r,true,false);
        c.restore();
      }
      rect(0,0,W,H,'#ffffff');
      text('十年见',120,134,52,song,ink,W,true);
      text('时光列车   /   私人信封贴',315,131,25,sans);
      text('A4    100%    实际尺寸',874,131,21,sans,red);
      stroke(120,166,1120,166,ink,2);
      text('沿虚线剪下三张纸贴，分别贴于信封正面、背面与封口。空栏可手写。',120,210,21);
      cut(160,288,920,554,'01    收件贴    /    信封正面');
      for(let i=0;i<6;i++){
        const x=205+i*57;
        c.strokeStyle=red;c.lineWidth=2.6;c.strokeRect(x,337,46,51);
        if(zip)text(zip[i],x+12,375,34,'Georgia,serif',red,34,true,false);
      }
      if(zip)logical.push([zip,216,375,34]);
      text('收件邮编',565,372,22,sans,red);
      text('私人信笺',805,355,23,song,red,W,true);
      text(openDate,787,389,22,'Georgia,serif',red);
      wax(982,379,63);
      stroke(204,431,892,431,rule);
      text('收件人',205,489,25,sans,ink,W,true);
      text(name,345,490,30,sans,'#172f36',677);
      stroke(335,504,1035,504,light);
      text('收件地址',205,566,25,sans,ink,W,true);
      // 每行最多 20 个 Unicode 码点，宽度可容纳全角字。优先保留单一字素。
      const units=typeof Intl.Segmenter==='function'
        ? Array.from(new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(address),v=>v.segment)
        : Array.from(address);
      for(let i=0;i<4;i++) {
        const y=566+i*69;
        text(units.slice(i*20,i*20+20).join(''),345,y,30,sans,'#172f36',677);
        stroke(335,y+14,1035,y+14,light);
      }
      cut(160,922,920,277,'02    寄件贴    /    信封背面');
      text('寄件人',205,993,24,sans,ink,W,true);
      stroke(326,1005,674,1005,light);
      text('邮编',706,993,24,sans);
      stroke(781,1005,1035,1005,light);
      text('寄件地址',205,1068,24,sans,ink,W,true);
      stroke(326,1080,1035,1080,light);stroke(326,1152,1035,1152,light);
      cut(249,1293,742,177,'03    封口条    /    贴在封口接缝');
      text('十 年 见',302,1368,34,song,ink,W,true);
      text('时 光 列 车',302,1417,20,sans,ink);
      stroke(469,1381,524,1381,red,2);stroke(716,1381,771,1381,red,2);
      wax(620,1381,69);
      text('请 于 此 日 启 封',792,1363,19,sans,red);
      text(openDate,785,1412,29,'Georgia,serif',ink,W,true);
      stroke(120,1553,1120,1553,rule);
      text('这不是快递面单。请另行办理寄件、支付运费，并按承运方要求填写信息。',120,1607,22,sans,ink);
      text('启封日只是给收件人的提示，不代表快递公司会保管或延迟投递。',120,1650,21,sans,'#526961');
      const jpg=await new Promise((resolve,reject)=>canvas.toBlob(b=>
        b?.type==='image/jpeg'?resolve(b):reject(new Error('浏览器未能生成信封贴，请重试')),
        'image/jpeg',.96));
      return compose([{jpg,logical}]);
    } finally {canvas.width=canvas.height=1;}
  }
  window.Letter=Object.freeze({pdf,txt,download,label});
})();
