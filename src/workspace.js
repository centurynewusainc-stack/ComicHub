// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

const input = document.querySelector('#script');
const position = document.querySelector('#position');
const output = document.querySelector('#report');
const download = document.querySelector('#export');
const example = input.defaultValue;
let report;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function jumpButton(line, title, className) {
  const button = element('button', title, className);
  button.title = '定位原文第 ' + line + ' 行';
  button.addEventListener('click', () => {
    const rows = input.value.split('\n');
    let start = 0;
    for (let i = 0; i < line - 1; i++) start += rows[i].length + 1;
    input.focus();
    input.setSelectionRange(start, start + rows[line - 1].length);
    // Measure wrapped rows at the editor's inner width without changing its value or undo history.
    const measure = element('textarea', undefined, 'line-measure');
    measure.style.width = input.clientWidth + 'px';
    measure.value = input.value.slice(0, start);
    input.after(measure);
    input.scrollTop = measure.scrollHeight - input.clientHeight / 2;
    measure.remove();
    input.scrollIntoView({ block: 'nearest' });
    position.textContent = '已定位到第 ' + line + ' 行';
  });
  return button;
}

function sceneCard(scene) {
  const block = element('article');
  const top = element('div', undefined, 'row');
  top.append(element('h4', scene.sceneHeader), jumpButton(scene.sourceLine, '第 ' + scene.sourceLine + ' 行'));
  block.append(top);
  if (scene.characters.length) block.append(element('p', scene.characters.join('、'), 'roles'));
  if (scene.weather) block.append(element('small', '天气推测 · ' + scene.weather));
  for (const cue of scene.subtitles) block.append(element('p', '【' + cue + '】', 'cue'));
  for (const action of scene.actions) block.append(element('p', '△ ' + action, 'cue'));
  for (const speech of scene.dialogues) {
    const line = element('p');
    const aside = speech.parenthetical ? '（' + speech.parenthetical + '）' : '';
    line.append(element('b', speech.character + '　'), aside + speech.line);
    block.append(line);
  }
  const details = element('details');
  details.append(element('summary', '查看正文顺序'), element('pre', scene.content || '（空）'));
  block.append(details);
  return block;
}

function refresh() {
  position.textContent = '';
  report = ComicHub.parseScript(input.value);
  const { episodes, cast, warnings } = report;
  const scenes = episodes.reduce((total, episode) => total + episode.scenes.length, 0);
  const lines = cast.reduce((total, role) => total + role.lines, 0);
  document.querySelector('#count').textContent = input.value.trim().length + ' 个字符';
  document.querySelector('#summary').textContent =
    episodes.length + ' 集 · ' + scenes + ' 场 · ' + cast.length + ' 人 · ' + lines + ' 句台词 · ' + warnings.length + ' 条提示';
  download.disabled = !episodes.length;
  output.replaceChildren();
  if (!episodes.length) {
    output.append(element('p', '输入剧本后，这里会显示场景和台词。'));
    return;
  }
  if (warnings.length) {
    const panel = element('div', undefined, 'warnings');
    for (const { line, message } of warnings) {
      panel.append(jumpButton(line, '第 ' + line + ' 行　' + message));
    }
    output.append(panel);
  }
  if (cast.length) {
    const castList = element('div', undefined, 'cast');
    for (const role of cast) {
      castList.append(element('span', role.character + '　' + role.scenes + ' 场 / ' + role.lines + ' 句'));
    }
    output.append(castList);
  }
  for (const episode of episodes) {
    const season = episode.season ? '　·　' + episode.season + '季（推测）' : '';
    output.append(element('h3', episode.title + season));
    for (const scene of episode.scenes) output.append(sceneCard(scene));
  }
}

input.addEventListener('input', refresh);
document.querySelector('#restore').addEventListener('click', () => {
  if (input.value.trim() && input.value !== example && !confirm('用示例替换当前文字？请先保存原稿。')) return;
  input.value = example;
  refresh();
});

download.addEventListener('click', () => {
  const file = new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' });
  const link = element('a');
  link.href = URL.createObjectURL(file);
  link.download = 'comichub-script.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
});

refresh();
