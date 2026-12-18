// node --test tests/importer_test.js  (Node 18+，无需启动服务)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {parse, issue, template} = require('../web/importer.js');

test('按行或空行分站，超过三段也完整保留', () => {
  assert.deepEqual(parse('只写一句。还想说两句。'), ['只写一句。还想说两句。', '', '']);
  assert.deepEqual(parse('一\r\n二\r\n三\r\n四'), ['一', '二', '三\n四']);
  assert.deepEqual(parse('一\n二\n\n三\n \n四\n\n五'), ['一\n二', '三', '四\n\n五']);
  assert.deepEqual(parse('[早上] 一袋面包', 'text'), ['[早上] 一袋面包', '', '']);
});

test('模板、Markdown 小标题、已有信纸 TXT 与站名重排', () => {
  assert.throws(() => parse(template), /没有读到/);
  assert.deepEqual(parse(template.replace('此刻站：', '此刻站：月亮')), ['月亮', '', '']);
  assert.deepEqual(parse('## 未来站\n等我\n## 此刻站\n起风\n下雨'), ['起风\n下雨', '', '等我']);
  assert.deepEqual(parse('回忆站: 书架\n此刻站：窗台'), ['窗台', '书架', '']);
  assert.deepEqual(parse('\uFEFF致 2036 年的我：\n\n猫\n船\n灯\n\n—— 十年前的我\n2026 年 1 月 2 日\n'), ['猫', '船', '灯']);
  assert.throws(() => parse('此刻站：1\n此刻站：2'), /两次/);
});

test('JSON 自动识别，拒绝重复、未知字段和非文字值', () => {
  assert.deepEqual(parse('["<script>","🌿"]'), ['<script>', '🌿', '']);
  assert.deepEqual(parse('{"answers":["明天","今天","昨天"]}'), ['明天', '今天', '昨天']);
  assert.deepEqual(parse('{"未来站":"你","此刻站":"\\"天气\\":晴"}'), ['"天气":晴', '', '你']);
  assert.throws(() => parse('{"此刻站":"风","此刻站":"雨"}'), /重复/);
  assert.throws(() => parse('{"__proto__":"x"}'), /站名/);
  assert.throws(() => parse('[1]'), /普通文字/);
  assert.throws(() => parse('["a","b","c","d"]'), /三站/);
  assert.throws(() => parse('["\\ud800"]'), /普通文字/);
  assert.throws(() => parse('["x",]'), /JSON/);
});

test('CSV 双引号、逗号、换行、稀疏站名及错误', () => {
  assert.deepEqual(parse('\uFEFF未来站,此刻站,回忆站\r\n"别急,别急","桥上\n桥下","听见""再见"""'),
    ['桥上\n桥下', '听见"再见"', '别急,别急']);
  assert.deepEqual(parse('站点,内容\n此刻站,甲\n未来站,丙'), ['甲', '', '丙']);
  assert.deepEqual(parse('=2+2,,丙', 'csv'), ['=2+2', '', '丙']);
  assert.throws(() => parse('站点,内容\n回忆站,我,你'), /两列/);
  assert.throws(() => parse('a,"oops', 'csv'), /引号/);
  assert.throws(() => parse('此刻站,回忆站\n甲,乙\n丙,丁'), /一行/);
});

test('限额按 UTF-8 字节和 JS 字符串长度分别检查，预览不裁剪', () => {
  assert.throws(() => parse('  '), /还没有/);
  assert.throws(() => parse('a\u0000b'), /非文本/);
  assert.throws(() => parse('字'.repeat(22000)), /64 KB/);
  assert.equal(parse('a'.repeat(65536))[0].length, 65536);
  const text = '🌿'.repeat(91);
  assert.equal(parse(text)[0], text);
  assert.match(issue(text, 1), /超出 2/);
  assert.equal(issue('🌿'.repeat(90), 1), '');
  assert.match(issue(' ', 0), /此刻站/);
  assert.equal(issue('', 2), '');
});
