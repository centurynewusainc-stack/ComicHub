// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { parseScript } = require('../src/episode-parser.js');

const root = path.resolve(__dirname, '..');
const example = path.join(root, 'examples', 'repair-shop.txt');
const sample = readFileSync(example, 'utf8');
const cli = path.join(root, 'cli.js');

test('the included story is identical in the browser and CLI', () => {
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.equal(html.match(/<textarea[^>]*>\n([\s\S]+)<\/textarea>/)[1], sample);
  const { episodes, cast, warnings } = parseScript(sample);
  assert.equal(episodes.length, 2);
  assert.deepEqual(episodes.map(e => e.scenes.length), [2, 1]);
  assert.equal(episodes[0].season, '夏');
  assert.equal(episodes[0].scenes[0].weather, '小雨');
  assert.equal(episodes[1].scenes[0].interior, '内/外');
  assert.deepEqual(cast, [
    { character: '阿禾', scenes: 2, lines: 2 },
    { character: '店主', scenes: 3, lines: 3 }
  ]);
  assert.deepEqual(warnings, []);
});

test('untitled episodes keep the next heading, including with bold text and CRLF', () => {
  const report = parseScript('**第十一集**\r\n**11-1夜 内 店里**\r\n白：第二集在哪里？');
  assert.equal(report.episodes.length, 1);
  const [episode] = report.episodes;
  assert.equal(episode.episodeIndex, 11);
  assert.equal(episode.title, '第11集');
  assert.equal(episode.scenes[0].sceneHeader, '11-1 夜 内 店里');
  assert.equal(episode.scenes[0].sourceLine, 2);
  assert.equal(episode.scenes[0].dialogues[0].character, '白');
  assert.deepEqual(report.warnings, []);
});

test('standard and alternative headings can be mixed without invented times', () => {
  const report = parseScript('第一百零三集\n103-1 日 外 街角\n103-2 修伞铺，黄昏\n场景 3\n【场景：门口】\n103-5 小院');
  const scenes = report.episodes[0].scenes;
  assert.equal(scenes.length, 5);
  assert.equal(scenes[1].timeOfDay, '黄昏');
  assert.equal(scenes[1].location, '修伞铺');
  assert.equal(scenes[4].timeOfDay, undefined);
  assert.equal(report.warnings.filter(w => w.message.includes('没有正文')).length, 5);
});

test('the cast includes silent roles and each undeclared speaker gets one warning per scene', () => {
  const report = parseScript('第1集\n1-1 清晨 内 门房\n角色: 甲、甲，乙\n白师傅: (笑) 请进。\n白师傅：坐吧。');
  const scene = report.episodes[0].scenes[0];
  assert.deepEqual(scene.characters, ['甲', '乙', '白师傅']);
  assert.equal(scene.dialogues[0].parenthetical, '笑');
  assert.equal(scene.dialogues[0].line, '请进。');
  assert.equal(report.cast[0].lines, 0);
  assert.equal(report.warnings.length, 1);
  assert.equal(report.warnings[0].line, 4);
});

test('missing headings preserve unclassified lines and flag their position', () => {
  const report = parseScript('  甲：去哪里？\n\n旁白：清晨。\n【字幕：冬】【闪回】\n△往前走。');
  const scene = report.episodes[0].scenes[0];
  assert.match(scene.content, /旁白：清晨。/);
  assert.deepEqual(scene.subtitles, ['字幕：冬', '闪回']);
  assert.deepEqual(scene.actions, ['往前走。']);
  assert.deepEqual(report.warnings.map(w => w.line), [1, 1, 3]);
  assert.deepEqual(scene.characters, ['甲']);
});

test('warn for duplicate, mismatched and empty episode headings without dropping them', () => {
  const report = parseScript('第一集\n2-1 日 内 店里\n甲：好。\n2-1 夜 内 店里\n甲：好。\n第1集');
  assert.equal(report.episodes.length, 2);
  assert.deepEqual(report.warnings.map(w => w.line), [2, 4, 4, 6, 6]);
  assert.match(report.warnings[2].message, /场号重复/);
  assert.match(report.warnings[3].message, /集号重复/);
});

test('empty input is distinct from a script without numbered headings', () => {
  assert.deepEqual(parseScript('\t\r\n  '), { episodes: [], cast: [], warnings: [] });
  assert.throws(() => parseScript(null), TypeError);
  assert.equal(parseScript('甲：下雨了吗？').episodes[0].scenes[0].weather, undefined);
});

test('CLI file and stdin JSON reports match the library', () => {
  const file = execFileSync(process.execPath, [cli, example], { encoding: 'utf8' });
  const stdin = execFileSync(process.execPath, [cli, '-'], { input: sample, encoding: 'utf8' });
  assert.equal(stdin, file);
  assert.deepEqual(JSON.parse(file), JSON.parse(JSON.stringify(parseScript(sample))));
});

test('CLI reports input errors separately from JSON', () => {
  for (const args of [[], ['-'], [path.join(root, 'missing-script')]]) {
    const result = spawnSync(process.execPath, [cli, ...args], { input: '', encoding: 'utf8' });
    assert(result.status > 0);
    assert.equal(result.stdout, '');
    assert(result.stderr.length > 0);
  }
});

test('each scene checks its own cast and counts silent appearances', () => {
  const { cast, warnings } = parseScript(`第一集
1-1 日 内 钟楼
人物：禾、小灯
禾：我到了。
1-2 夜 外 巷口
人物：小灯
禾：等等。`);
  assert.deepEqual(cast.find(c => c.character === '小灯'), { character: '小灯', scenes: 2, lines: 0 });
  assert.deepEqual(cast.find(c => c.character === '禾'), { character: '禾', scenes: 2, lines: 2 });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].line, 7);
  assert.match(warnings[0].message, /禾.*未列入/);
});
