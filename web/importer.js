/* 只在本页读取文件；预览和编辑均不碰旅程中的回答。 */
(() => {
  'use strict';
  const stops = ['此刻站', '回忆站', '未来站'];
  const limit = 180, maxBytes = 64 * 1024;
  const invalid = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\p{Cs}/u;
  const large = '内容超过 64 KB，请只选取想带上车的文字。';
  const template = '\uFEFF此刻站：\r\n\r\n回忆站：\r\n\r\n未来站：\r\n';

  function checkSource(raw) {
    if (raw.length > maxBytes || new TextEncoder().encode(raw).length > maxBytes) throw Error(large);
    if (invalid.test(raw)) throw Error('含有非文本字符，请另存为 UTF-8 文本后重试。');
    if (!raw.trim()) throw Error('还没有文字，请选择文件或粘贴内容。');
  }

  function byStation(pairs) {
    const values = Array(3).fill('');
    const seen = new Set();
    for (const [key, value] of pairs) {
      const n = stops.indexOf(key.trim());
      if (n < 0) throw Error('请用「此刻站」「回忆站」「未来站」作为站名。');
      if (seen.has(n)) throw Error(stops[n] + '出现了两次，请合并后再预览。');
      seen.add(n);
      values[n] = value;
    }
    return values;
  }

  function readJSON(raw) {
    let data;
    try { data = JSON.parse(raw); }
    catch { throw Error('JSON 格式有误，请检查双引号、逗号和括号。若是普通文字，请选「纯文本」。'); }
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') {
      // JSON.parse 遇到同名字段会只保留最后一个。仅接受单层对象，先核对字段数。
      const keys = Object.keys(data);
      let count = 0;
      for (const token of raw.matchAll(/"(?:\\.|[^"\\])*"(\s*:)?/g)) if (token[1]) count++;
      if (count !== keys.length) throw Error('JSON 字段重复或存在嵌套对象，请每站只填写一次。');
      if (keys.length === 1 && Array.isArray(data.answers)) return data.answers;
      return byStation(Object.entries(data));
    }
    throw Error('JSON 请用文字数组或按站名填写的对象。');
  }

  // 支持带逗号、换行和双引号的 CSV 单元格，不解释公式。
  function readCSV(raw) {
    const rows = [];
    let row = [], field = '', quoted = false, closed = false;
    const badQuote = 'CSV 引号不匹配，请用英文双引号包住含逗号或换行的内容。';
    for (const c of raw + '\n') {
      if (quoted) {
        if (c === '"') { quoted = false; closed = true; }
        else field += c;
      } else if (c === ',' || c === '\n') {
        row.push(field.trim());
        field = ''; closed = false;
        if (c === '\n') {
          if (row.length > 1 || row[0]) rows.push(row);
          row = [];
        }
      } else if (c === '"') {
        if (closed) field += '"';
        else if (field) throw Error(badQuote);
        quoted = true; closed = false;
      } else if (closed) throw Error(badQuote);
      else field += c;
    }
    if (quoted) throw Error(badQuote);
    const [head, ...rest] = rows;
    if (head.length === 2 && head[0] === '站点' && head[1] === '内容') {
      if (rest.some(r => r.length !== 2)) throw Error('CSV 每行应有两列：站点、内容。');
      return byStation(rest);
    }
    if (head.every(s => stops.includes(s))) {
      if (rest.length !== 1 || rest[0].length !== head.length)
        throw Error('请在 CSV 站名下只填一行，列数要和表头一致。');
      return byStation(head.map((key, i) => [key, rest[0][i]]));
    }
    if (rows.length === 1) return head;
    throw Error('CSV 请用「此刻站,回忆站,未来站」或「站点,内容」作表头。');
  }

  function readText(raw) {
    // 识别本站导出的 TXT 信纸，仅在首尾格式完整时去掉称呼、署名和日期。
    const letter = raw.match(/^致 \d{4} 年的我：\n\n([\s\S]+)\n\n—— 十年前的我\n\d{4} 年 \d{1,2} 月 \d{1,2} 日$/);
    if (letter) raw = letter[1];
    const pairs = [];
    for (const line of raw.split('\n')) {
      const label = line.trim().match(/^(?:#{1,6}\s*)?(此刻站|回忆站|未来站)(?:\s*[:：]\s*(.*))?$/);
      if (label) pairs.push([label[1], label[2] || '']);
      else if (pairs.length) pairs[pairs.length - 1][1] += '\n' + line;
      else break;
    }
    if (pairs.length) return byStation(pairs);

    // 空行优先；只切前两个分隔符，第三段以后的原文也留在预览里。
    const breaks = /\n[ \t　]*\n/.test(raw) ? /\n(?:[ \t　]*\n)+/g : /\n/g;
    const parts = [];
    let start = 0, match;
    while (parts.length < 2 && (match = breaks.exec(raw))) {
      parts.push(raw.slice(start, match.index));
      start = breaks.lastIndex;
    }
    parts.push(raw.slice(start));
    return parts;
  }

  function parse(raw, format = 'auto') {
    checkSource(raw);
    raw = raw.trim().replace(/\r\n?/g, '\n');
    if (format === 'auto') {
      if (/^[{\[]/.test(raw)) format = 'json';
      else if (/^"?(?:此刻站|回忆站|未来站|站点)"?\s*,/.test(raw)) format = 'csv';
    }
    const data = format === 'json' ? readJSON(raw) : format === 'csv' ? readCSV(raw) : readText(raw);
    if (data.length > 3) throw Error('只有三站，请把内容合并到三项以内。');
    if (data.some(v => typeof v !== 'string' || invalid.test(v)))
      throw Error('每站应为普通文字，留空请用空字符串 ""。');
    const values = stops.map((_, i) => (data[i] || '').replace(/\r\n?/g, '\n').trim());
    if (!values.some(Boolean)) throw Error('没有读到内容，请先填写至少一站。');
    return values;
  }

  function issue(value, n) {
    if (!n && !value.trim()) return '请先填写此刻站。';
    if (invalid.test(value)) return stops[n] + '含有非文本字符，请重新填写。';
    if (value.length > limit) return stops[n] + '超出 ' + (value.length - limit) + ' 字，请删减或分到其他站。';
    return '';
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {parse, issue, template};
    return;
  }

  window.openMemoryImport = function ({answers = [], onApply, onFree}) {
    const onlyFree = !onApply;
    const replacing = answers.some(answer => answer.trim());
    const stageFields = stops.map((stop, n) => `
      <div class="import-stop">
        <div class="row">
          <label for="importStage${n}"><b>0${n+1}</b>${escapeText(stop)}</label>
          <span class="import-count" id="importCount${n}"></span>
        </div>
        <textarea id="importStage${n}" rows="2" autocomplete="off" spellcheck="false"
          aria-describedby="importCount${n} importStatus" ${n ? 'placeholder="可留到上车后再写"' : 'required'}></textarea>
      </div>`).join('');
    popup(`<div id="memoryImport">
      <h2 id="importTitle" tabindex="-1">${onlyFree?'导入全文':'导入信息'} <span id="importStep" ${onlyFree?'hidden':''}>01 / 02</span></h2>
      <div id="importSource">
        <p>${onlyFree?'只在本机预览。确认后，全文按纯文字插入光标处，保留已有正文。':'文件只在浏览器里读取。可以整篇自由写，也可以分成三站。'}</p>
        <div class="import-ticket">
          <div class="row">
            <input type="file" id="importFile" accept=".txt,.md,.json,.csv" aria-label="选择文件" hidden>
            <button class="btn light" id="importChoose">${icon('import')}选择文件</button>
            <button class="plain" id="importTemplate" ${onlyFree?'hidden':''}>下载 TXT 模板 ↓</button>
          </div>
          <p class="fine">TXT、MD、JSON、CSV · UTF-8 · 最大 64 KB</p>
        </div>
        <div class="row import-label">
          <label for="importText" id="importLabel">或粘贴文字</label>
          <select id="importFormat" aria-label="原文格式" ${onlyFree?'hidden':''}>
            <option value="auto">自动识别</option><option value="text">纯文本</option>
            <option value="json">JSON</option><option value="csv">CSV</option>
          </select>
        </div>
        <textarea id="importText" rows="5" spellcheck="false" autocomplete="off"
          placeholder="此刻站：今天，我在江边等船。&#10;回忆站：汽笛响了两声。&#10;未来站：记得偶尔绕点远路。"></textarea>
        <details ${onlyFree?'hidden':''}>
          <summary>怎样把文字分到三站？</summary>
          <p class="fine">每行一站。想保留换行，就用空行分段，或像模板一样标明站名。第三段起的文字都放在未来站。</p>
          <p class="fine">Markdown 可用「## 此刻站」等标题。JSON 可填文字数组、带 answers 数组的对象，或按站名填写的对象。</p>
          <code>["今天的事","一段回忆","未来的心愿"]</code>
          <p class="fine">CSV 用英文逗号分列，站名下填一行。也可用「站点,内容」作表头，每行一站。</p>
          <code>此刻站,回忆站,未来站<br>今天的事,一段回忆,未来的心愿</code>
        </details>
      </div>
      <div id="importReview" hidden>
        <p>请核对三站原话，每站最多 180 字。后两站可留空。</p>
        <div class="import-route">${stageFields}</div>
        ${replacing ? `<label class="agree import-replace"><input id="importOverwrite" type="checkbox">
          我同意用这三站替换原有回答和未封存的信稿，留空的站也会清空。</label>` : ''}
      </div>
      <p id="importStatus" role="status" aria-atomic="true"></p>
      <p class="fine" id="freeHint" ${onFree?'':'hidden'}>全文按纯文字导入，不分站。信件正文最多 2000 字。</p>
      <div class="row import-actions">
        <button class="plain" id="importBack" hidden>${icon('back')}返回</button>
        <button class="plain" id="importClear" disabled>清空</button>
        <button class="${onlyFree?'btn':'plain'}" id="importFree" ${onFree?'':'hidden'} disabled>${onlyFree?'插入全文':'整篇自由写'}</button>
        <button class="btn" id="importPreview" ${onlyFree?'hidden':''} disabled>预览三站${icon('arrow')}</button>
        <button class="btn" id="importApply" hidden disabled>确认导入${icon('check')}</button>
      </div>
    </div>`);

    const modal = $('modal'), root = $('memoryImport'), title = $('importTitle');
    const source = $('importText'), format = $('importFormat'), file = $('importFile');
    const choose = $('importChoose'), preview = $('importPreview'), clear = $('importClear');
    const apply = $('importApply'), back = $('importBack'), overwrite = $('importOverwrite');
    const asText = $('importFree');
    if (onlyFree) source.placeholder = '在这里粘贴信件、日记或一段回忆…';
    asText.onclick = () => {
      if (!onFree || !modal.open || asText.disabled) return;
      try {
        checkSource(source.value);
        const text = source.value;
        if (text.length > 2000) throw Error('全文超出 '+(text.length - 2000)+' 字，请在上方删减后再导入。');
        const result = onFree(text);
        if (typeof result === 'string' && result) { status.textContent = result; return; }
        if (result !== false && modal.open) modal.close();
      } catch (err) { status.textContent = err.message; }
    };
    const status = $('importStatus'), fields = stops.map((_, n) => $('importStage' + n));
    let staged = false, revision = 0;
    modal.setAttribute('aria-labelledby', title.id);
    modal.addEventListener('close', () => modal.removeAttribute('aria-labelledby'), {once: true});
    title.focus();

    function showReview(review) {
      $('importSource').hidden = review;
      preview.hidden = onlyFree || review;
      asText.hidden = $('freeHint').hidden = !onFree || review;
      $('importReview').hidden = back.hidden = apply.hidden = !review;
      $('importStep').textContent = review ? '02 / 02' : '01 / 02';
      status.textContent = '';
      if (overwrite) overwrite.checked = false;
      title.focus();
      modal.scrollTop = 0;
    }
    function refreshSource() {
      staged = false;
      status.textContent = '';
      clear.disabled = !source.value;
      asText.disabled = preview.disabled = !source.value.trim();
    }
    function validate() {
      const errors = fields.map((field, n) => {
        const error = issue(field.value, n);
        $('importCount' + n).textContent = field.value.length + ' / ' + limit;
        field.setAttribute('aria-invalid', String(Boolean(error)));
        return error;
      });
      status.textContent = errors.find(Boolean) || '';
      apply.disabled = !!status.textContent || (replacing && !overwrite.checked);
    }
    function reading(busy) {
      choose.disabled = format.disabled = source.readOnly = busy;
      asText.disabled = preview.disabled = busy || !source.value.trim();
      clear.disabled = !busy && !source.value;
    }
    choose.onclick = () => file.click();
    $('importTemplate').onclick = () => Letter.download(
      new Blob([template], {type: 'text/plain;charset=utf-8'}), '时光列车-三站模板.txt');
    file.onchange = async () => {
      const selected = file.files[0];
      file.value = '';
      if (!selected) return;
      const id = ++revision;
      reading(true);
      status.textContent = '正在本机读取…';
      try {
        const ext = selected.name.match(/\.(txt|md|json|csv)$/i)?.[1].toLowerCase();
        if (!ext) throw Error('请选择 TXT、MD、JSON 或 CSV 文件。');
        if (selected.size > maxBytes) throw Error(large);
        const bytes = await selected.arrayBuffer();
        if (id !== revision || !root.isConnected || !modal.open) return;
        const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
        checkSource(text);
        format.value = ext === 'json' || ext === 'csv' ? ext : 'text';
        source.value = text;
        $('importLabel').textContent = selected.name;
        refreshSource();
      } catch (err) {
        if (id === revision) status.textContent = err instanceof TypeError ?
          '请将文件另存为 UTF-8 后重试。' : err.message;
      } finally {
        if (id === revision) reading(false);
      }
    };
    source.oninput = format.onchange = refreshSource;
    preview.onclick = () => {
      if (!staged) {
        let values;
        try { values = parse(source.value, format.value); }
        catch (err) { status.textContent = err.message; return; }
        fields.forEach((field, n) => { field.value = values[n]; });
        staged = true;
      }
      showReview(true);
      validate();
    };
    fields.forEach(field => { field.oninput = validate; });
    if (overwrite) overwrite.onchange = validate;
    back.onclick = () => showReview(false);
    clear.onclick = () => {
      revision++;
      source.value = '';
      format.value = 'auto';
      $('importLabel').textContent = '或粘贴文字';
      fields.forEach(field => { field.value = ''; });
      reading(false);
      refreshSource();
      showReview(false);
      source.focus();
    };
    apply.onclick = () => {
      validate();
      if (apply.disabled || apply.hidden || !modal.open) return;
      const values = fields.map(field => field.value.trim());
      modal.close();
      onApply(values);
    };
  };
})();
