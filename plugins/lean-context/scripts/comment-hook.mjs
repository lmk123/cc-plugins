#!/usr/bin/env node
// PostToolUse hook：Write / Edit / MultiEdit / apply_patch 新写入了长注释块时，提醒助手注释只留一条结论和最多一句理由，经过留给 commit 和 PR。
// 改 rule 后同步索引。LEAN_CONTEXT_COMMENT_HOOK=0 只关闭长注释提醒。
//
// 做法：对写入后的整个文件找注释块，块里至少一半的行是这次新写的才提醒。
// "新写的行"优先取 tool_response.structuredPatch 里的 `+` 行；改个别词、整段挪位置或改缩进都不算新写。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findCommentBlocks } from './lib/comments.mjs';
import { patchFiles } from './lib/patch.mjs';
import { NOT_CODE_DIR_RE, RULE_RE } from './lib/markdown.mjs';

let input;
try {
  input = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const tool = input.tool_name;
const ti = input.tool_input || {};
const resp = input.tool_response && typeof input.tool_response === 'object' ? input.tool_response : {};
const cwd = input.cwd || process.cwd();
const codex = tool === 'apply_patch';
const files = codex ? patchFiles(ti.command || '')
  : ti.file_path && ['Write', 'Edit', 'MultiEdit'].includes(tool) ? [{ name: ti.file_path }] : [];

// 项目根取离文件最近的 .git（worktree 里是 .git 文件），不能从 cwd 找：会话在主 checkout 里也会改 .claude/worktrees/ 下的文件。
// 找不到 .git 时用 cwd，cwd 外面的文件只留文件名
function locate(name) {
  const abs = path.resolve(cwd, name);
  let root = path.dirname(abs);
  while (!fs.existsSync(path.join(root, '.git'))) {
    if (path.dirname(root) === root) { root = cwd; break; }
    root = path.dirname(root);
  }
  const rel = path.relative(root, abs);
  const outside = rel.startsWith('..') || path.isAbsolute(rel);
  return { root, rel: outside ? path.basename(abs) : rel.split(path.sep).join('/') };
}
const messages = [];
const ruleRoots = new Set(); // 改过规则的 checkout，各自同步自己的索引
for (const { name, from, kind, edits } of files) {
  const { root, rel } = locate(name);
  if (RULE_RE.test(rel)) ruleRoots.add(root);
  if (from) {
    const source = locate(from);
    if (RULE_RE.test(source.rel)) ruleRoots.add(source.root);
  }
  if (kind === 'Delete' || NOT_CODE_DIR_RE.test(rel) || process.env.LEAN_CONTEXT_COMMENT_HOOK === '0') continue;
  const msg = commentMessage(path.resolve(cwd, name), kind, edits);
  if (msg) messages.push(msg);
}
if (process.env.LEAN_CONTEXT_INDEX_HOOK !== '0') for (const root of ruleRoots) syncRuleIndex(root);
if (messages.length) process.stdout.write(JSON.stringify({
  hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: messages.join('\n') },
}));

function syncRuleIndex(root) {
  try {
    // 只用 Claude Code 的项目保留原状。已有索引或共享入口的项目，两端都同步。
    const read = (name) => {
      const file = path.join(root, name);
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    };
    if (!codex && !read('AGENTS.md').includes('<!-- lean-context:rules:') && read('CLAUDE.md').trim() !== '@AGENTS.md') return;
    const script = fileURLToPath(new URL('./check.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [script, '--sync-index', '--json'], { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr || r.error?.message || '请运行 check.mjs --sync-index');
    if (JSON.parse(r.stdout).changed) messages.push(`[lean-context] 已同步 ${path.join(root, 'AGENTS.md')} 的规则索引。`);
  } catch (error) {
    messages.push(`[lean-context] 规则索引同步失败（${root}）：${error.message}`);
  }
}

function commentMessage(file, kind, hunks) {
  // 统一成 \n，CRLF 文件里行号才对得上
  const lf = (s) => s.replace(/\r\n?/g, '\n');
  let current;
  try {
    if (fs.statSync(file).size > 1 << 20) return;
    current = lf(fs.readFileSync(file, 'utf8'));
  } catch {
    return;
  }
  const fileLines = current.split('\n');

  // 本次新写的行号（1 起）。和删掉的某行只差空白的不算：那是挪位置或改缩进
  const squash = (s) => s.replace(/\s+/g, ' ').trim();
  const added = new Set();
  const patch = Array.isArray(resp.structuredPatch) ? resp.structuredPatch : null;
  if (patch && patch.length) {
    const removed = new Set();
    for (const h of patch) for (const l of h.lines || []) if (l[0] === '-') removed.add(squash(l.slice(1)));
    for (const h of patch) {
      let n = h.newStart;
      for (const l of h.lines || []) {
        if (l[0] === '-' || l[0] === '\\') continue; // `\ No newline at end of file` 不占行
        if (l[0] === '+' && !removed.has(squash(l.slice(1)))) added.add(n);
        n++;
      }
    }
  } else if (kind === 'Add' || (tool === 'Write' && resp.type === 'create')) {
    // 明确是新建文件：整份都是新写的。type 缺失时分不清新建还是覆盖，宁可不提醒，免得把原有注释当成新写的
    fileLines.forEach((_, i) => added.add(i + 1));
  } else if (!patch) {
    // Codex 和没有 structuredPatch 的旧版 Claude Code 按写入后文本定位。
    // 出现多处时分不清是哪一处（replace_all 时本来就是每一处），全部算上
    const edits = hunks ? hunks.map((h) => ({ old_string: h.old.join('\n'), new_string: h.next.join('\n') }))
      : tool === 'MultiEdit' ? ti.edits || [] : tool === 'Edit' ? [ti] : [];
    for (const e of edits) {
      const next = lf(e.new_string || '');
      if (!next) continue;
      const removed = new Set(lf(e.old_string || '').split('\n').map(squash));
      const fresh = next.split('\n').map((l, k) => (removed.has(squash(l)) ? -1 : k)).filter((k) => k !== -1);
      if (!fresh.length) continue;
      let line = 1;
      let from = 0;
      for (let base = current.indexOf(next); base !== -1; base = current.indexOf(next, base + next.length)) {
        for (; from < base; from++) if (current.charCodeAt(from) === 10) line++;
        for (const k of fresh) added.add(line + k);
      }
    }
  }
  if (!added.size) return;

  const hits = [];
  for (const b of findCommentBlocks(current, file)) {
    let total = 0;
    let fresh = 0;
    for (let n = b.start; n <= b.end; n++) {
      if (!fileLines[n - 1].trim()) continue;
      total++;
      if (added.has(n)) fresh++;
    }
    if (fresh && fresh * 2 >= total) hits.push(`第 ${b.start}–${b.end} 行（${b.lines} 行）`);
  }
  if (!hits.length) return;

  return [
    `[lean-context] 刚写入的 ${file} 里有长注释块：${hits.join('、')}。`,
    '如果其中讲的是为什么这么做、以前的方案、实测数字、踩坑经过这类背景，按 lean-context 规范（用 lean-context:record）处理：',
    '注释只留一条结论（做什么、别做什么、改这里要同步哪里）和最多一句理由，1–3 行；',
    '经过、时间线、状态、实测流水、被否掉方案的论证直接删掉，写进 commit message 或 PR 描述，不另建文档，也不留指针；',
    '读代码就看得出来、或者测试和 lint 拦得住的，整段删掉。',
    '同样的内容也适用于其他文件时，写成 rule 而不是注释。注释只是在说明这段代码做什么、怎么用的，忽略本提示。',
  ].join('');
}
