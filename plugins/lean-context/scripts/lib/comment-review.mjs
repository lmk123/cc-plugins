// 整理注释时给模型用的三件事：摘出候选（excerpt）、按路径分组（groupByPath）、核对只动了注释（firstCodeChange）。

import { codeLines, commentSegments } from './comments.mjs';

const BEFORE = 2;
const AFTER = 3;
// 上下文只用来看注释挂在什么代码上，压缩过的长行截断；候选注释本身不截
const CONTEXT_MAX_CHARS = 200;

// 一份文件的候选摘录，没有候选时返回 null。`*` 标候选行，`…` 表示中间略去了代码
export function excerpt(text, file) {
  const segments = commentSegments(text, file);
  if (!segments.length) return null;
  const lines = text.split(/\r?\n/);
  const marked = new Set();
  const shown = new Set();
  for (const { start, end } of segments) {
    for (let n = start; n <= end; n++) marked.add(n);
    for (let n = Math.max(1, start - BEFORE); n <= Math.min(lines.length, end + AFTER); n++) shown.add(n);
  }
  const out = [`## ${file}（${segments.length} 段）`];
  let prev = 0;
  for (const n of [...shown].sort((a, b) => a - b)) {
    if (n !== prev + 1) out.push('…');
    const l = lines[n - 1];
    out.push(marked.has(n) ? `*${n}| ${l}` : ` ${n}| ${l.length > CONTEXT_MAX_CHARS ? `${l.slice(0, CONTEXT_MAX_CHARS)}…` : l}`);
    prev = n;
  }
  return { segments: segments.length, text: `${out.join('\n')}\n` };
}

const sum = (xs, key) => xs.reduce((n, x) => n + x[key], 0);

// 目录装得下就整个目录算一项，装不下再往下一层拆。base 是目录前缀（空串或以 / 结尾）
function splitDir(files, base, limit) {
  const total = sum(files, 'chars');
  if (total <= limit) return [{ path: base || '.', chars: total, segments: sum(files, 'segments') }];
  const children = new Map();
  for (const f of files) {
    const rest = f.file.slice(base.length);
    const slash = rest.indexOf('/');
    const key = slash === -1 ? f.file : base + rest.slice(0, slash + 1);
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(f);
  }
  return [...children].flatMap(([key, fs]) => (key.endsWith('/')
    ? splitDir(fs, key, limit)
    : [{ path: key, chars: fs[0].chars, segments: fs[0].segments }]));
}

// files: [{ file, chars, segments }]。返回 [{ paths, chars, segments }]，各组的路径互不包含。
// 按路径而不是按序号分组：一组改了文件，别组再取摘录时范围不变。单个文件超过 limit 时自成一组
export function groupByPath(files, base, limit) {
  if (!files.length) return [];
  const groups = [];
  for (const item of splitDir(files, base, limit)) {
    const last = groups[groups.length - 1];
    if (last && last.chars + item.chars <= limit) {
      last.paths.push(item.path);
      last.chars += item.chars;
      last.segments += item.segments;
    } else {
      groups.push({ paths: [item.path], chars: item.chars, segments: item.segments });
    }
  }
  return groups;
}

// 除了可以整理的注释和空行，第一处不同在哪。完全一致时返回 null，某一边已经到文件末尾时那一边是 undefined
export function firstCodeChange(before, after, file) {
  const a = codeLines(before, file);
  const b = codeLines(after, file);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]?.text !== b[i]?.text) return { before: a[i], after: b[i] };
  }
  return null;
}
