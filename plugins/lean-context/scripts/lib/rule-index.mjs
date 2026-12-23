import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { proseLines, segmentIndex } from './markdown.mjs';

const START = '<!-- lean-context:rules:start -->';
const END = '<!-- lean-context:rules:end -->';

function code(value) {
  if (/[\r\n`]/.test(value)) throw new Error('规则路径或 paths 含换行或反引号，无法生成索引');
  return '`' + value + '`';
}

function entry(file, patterns) {
  const scope = file.slice(0, segmentIndex(file, '.claude/rules/'));
  const prefix = scope ? code(scope) + ' 内 ' : '';
  const match = patterns.every((p) => p === '**') ? '所有任务' : patterns.map(code).join('、');
  return `- ${prefix}${match} → ${code(file)}`;
}

// 只认独占一行的一对标记，保留两端原文（包括换行和末尾空白）。
function withIndex(text, rules, pathsFor) {
  const markers = [...text.matchAll(/^<!-- lean-context:rules:(start|end) -->$/gm)];
  const proseMarkers = proseLines(text).filter(([line]) => line === START || line === END);
  if (markers.length !== proseMarkers.length) throw new Error('AGENTS.md 的代码块里有规则索引标记，请先移出代码块');
  if (markers.length && (markers.length !== 2 || markers[0][0] !== START || markers[1][0] !== END)) {
    throw new Error('AGENTS.md 里的 lean-context 规则索引标记缺失、重复或顺序错误，请先修复');
  }
  if (!rules.length && !markers.length) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = [START];
  if (rules.length) {
    // 标记内侧留空行：Prettier 之类会补上，不留的话格式化后检查一直报过期
    lines.push('', '## Codex 规则索引（自动生成）', '',
      '仅 Codex 使用。读写文件前先读所有匹配的规则。路径相对仓库根或注明的包目录，按 gitignore 语义匹配，目录包含子目录。', '');
    for (const rule of rules) lines.push(entry(rule, pathsFor(rule)));
    lines.push('');
  }
  lines.push(END);
  const block = lines.join(eol);
  if (markers.length) return text.slice(0, markers[0].index) + block + text.slice(markers[1].index + END.length);
  const gap = !text || /\n\r?\n$/.test(text) ? '' : text.endsWith('\n') ? eol : eol.repeat(2);
  return text + gap + block + eol;
}

export function syncIndex(root, rules, pathsFor, write) {
  const file = path.join(root, 'AGENTS.md');
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error('AGENTS.md 不是普通文件，无法同步索引');
  const before = stat ? fs.readFileSync(file, 'utf8') : '';
  const after = withIndex(before, rules, pathsFor);
  if (after === before) return false;
  if (write) {
    const tmp = `${file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(tmp, after, { flag: 'wx', mode: stat?.mode });
      if (stat ? fs.readFileSync(file, 'utf8') !== before : fs.existsSync(file)) {
        throw new Error('AGENTS.md 在同步期间有改动，请重试');
      }
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  return true;
}
