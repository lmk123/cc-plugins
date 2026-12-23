import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeRepo, commentHook, check, SCRIPTS } from './helpers.mjs';

const rule = '.claude/rules/api/retry.md';
const local = 'apps/web/.claude/rules/ui.md';
const text = '---\npaths:\n  - "src/api" # 整个目录\n  - "!src/api/old"\n---\n只在规则里的正文\n';
const sync = (t) => check(t, ['--sync-index']);
const agents = (t) => path.join(t.repo, 'AGENTS.md');
const read = (t) => fs.readFileSync(agents(t), 'utf8');
const patch = (t, command, env) => commentHook(t, { tool: 'apply_patch', command: `*** Begin Patch\n${command}\n*** End Patch`, env });

test('生成全仓索引，保留包作用域、花括号和排除模式，不复制正文或被忽略的规则', () => {
  const t = makeRepo({
    'AGENTS.md': '# 项目\r\n', 'CLAUDE.md': '@AGENTS.md\n', [rule]: text,
    [local]: '---\npaths: ["*.{ts,tsx}", "ui/*"]\n---\n包内正文\n',
    '.claude/rules/all.md': '全局正文', 'lib/.claude/rules/global.md': '---\npaths: "**"\n---\n',
    'vendor/pkg/.claude/rules/vendor.md': '', '.claude/rules/ignored.md': '',
    '.gitignore': 'ignored.md\n', 'src/api/a.ts': '', 'apps/web/ui/a.ts': '', 'apps/web/ui/b.tsx': '',
  });
  assert.ok(check(t).findings.some((x) => x.category === 'rule-index'));
  assert.equal(read(t), '# 项目\r\n');
  assert.equal(check(t, ['apps/web', '--sync-index']).changed, true);
  const content = read(t);
  assert.ok(content.startsWith('# 项目\r\n\r\n'));
  assert.ok(content.includes('`src/api`、`!src/api/old` → `' + rule + '`'));
  assert.ok(content.includes('`apps/web/` 内 `*.{ts,tsx}`、`ui/*` → `' + local + '`'));
  assert.ok(content.includes('所有任务 → `.claude/rules/all.md`'));
  assert.ok(content.includes('`lib/` 内 所有任务'));
  assert.doesNotMatch(content, /正文|ignored|vendor|(?<!\r)\n/);
  assert.match(content, /rules:start -->\r\n\r\n## [\s\S]*\r\n\r\n<!-- lean-context:rules:end/);
  assert.equal(check(t).status, 0);
  assert.equal(sync(t).changed, false);
  assert.equal(read(t), content);
});

test('新增、改名、删到零条再新增只替换标记之间的内容', () => {
  const t = makeRepo({ 'AGENTS.md': '手写内容', [rule]: text });
  assert.ok(sync(t).changed);
  fs.appendFileSync(agents(t), '\n手写结尾  ');
  fs.renameSync(path.join(t.repo, rule), path.join(t.repo, '.claude/rules/moved.md'));
  assert.equal(check(t).status, 1);
  assert.match(patch(t, '*** Update File: ' + rule + '\n*** Move to: .claude/rules/moved.md'), /已同步/);
  assert.match(read(t), /moved\.md/);
  assert.doesNotMatch(read(t), /retry\.md/);
  fs.unlinkSync(path.join(t.repo, '.claude/rules/moved.md'));
  assert.match(patch(t, '*** Delete File: .claude/rules/moved.md'), /已同步/);
  assert.doesNotMatch(read(t), /moved\.md|规则索引/);
  fs.writeFileSync(path.join(t.repo, rule), text);
  assert.match(commentHook(t, { file: rule, tool: 'Edit' }), /已同步/);
  assert.match(read(t), /^手写内容\n\n[\s\S]*retry\.md[\s\S]*\n手写结尾  $/);
});

test('Claude Code 单端不自动创建 AGENTS.md，共享入口和 Codex 自动同步，开关各自独立', () => {
  const t = makeRepo({ 'CLAUDE.md': '原有指令\n', [rule]: text });
  assert.equal(commentHook(t, { file: rule }), null);
  assert.equal(fs.existsSync(agents(t)), false);
  assert.equal(patch(t, '*** Add File: ' + rule, { LEAN_CONTEXT_INDEX_HOOK: '0' }), null);
  assert.equal(fs.existsSync(agents(t)), false);
  assert.match(patch(t, '*** Add File: ' + rule, { LEAN_CONTEXT_COMMENT_HOOK: '0' }), /已同步/);
  assert.ok(read(t).includes(rule));
  assert.equal(fs.readFileSync(path.join(t.repo, 'CLAUDE.md'), 'utf8'), '原有指令\n');
  const shared = makeRepo({ 'CLAUDE.md': '@AGENTS.md\n', 'AGENTS.md': '已有指令\n', [rule]: text });
  assert.match(commentHook(shared, { file: rule, tool: 'MultiEdit' }), /已同步/);
});

test('标记损坏或 AGENTS.md 是符号链接时不覆盖原文', () => {
  const start = '<!-- lean-context:rules:start -->';
  const end = '<!-- lean-context:rules:end -->';
  for (const markers of [[start], [end, start], [start, start, end], ['```', start, end, '```']]) {
    const original = markers.join('\n不可覆盖\n');
    const t = makeRepo({ 'AGENTS.md': original, [rule]: text });
    assert.match(patch(t, '*** Update File: ' + rule), /标记/);
    assert.equal(read(t), original);
  }
  const t = makeRepo({ [rule]: text });
  fs.writeFileSync(path.join(t.tmp, 'target'), '保留');
  fs.symlinkSync('../target', agents(t));
  const result = spawnSync('node', [path.join(SCRIPTS, 'check.mjs'), '--sync-index'], { cwd: t.repo });
  assert.equal(result.status, 1);
  assert.equal(read(t), '保留');
  assert.ok(fs.lstatSync(agents(t)).isSymbolicLink());
});

test('只允许同目录独立的共享入口，检查 AGENTS.md 和 Codex 项目技能', () => {
  const t = makeRepo({
    'AGENTS.md': '@other.md\n', 'other.md': '', 'CLAUDE.md': '@AGENTS.md\n',
    'lib/CLAUDE.md': '@AGENTS.md\n', 'pkg/CLAUDE.md': '@AGENTS.md\n额外内容\n', 'pkg/AGENTS.md': '',
    'apps/web/.agents/skills/test/SKILL.md': '# 测试\n',
  });
  const r = check(t);
  assert.deepEqual(r.findings.filter((f) => f.category === 'import').map((f) => f.file),
    ['AGENTS.md', 'lib/CLAUDE.md', 'pkg/CLAUDE.md']);
  assert.ok(r.findings.some((f) => f.category === 'skill' && f.file.startsWith('apps/web/.agents/')));
  assert.equal(r.scale.find((s) => s.scope === 'apps/web/').skills, 1);
});

test('Codex 多文件补丁同时处理注释和规则，已有注释只改一行不提醒', () => {
  const block = '// 一\n// 二\n// 三\n// 四\n';
  const t = makeRepo({ 'src/new.ts': block, 'src/changed.ts': block, 'src/old.ts': block, [rule]: text });
  const msg = patch(t, `*** Add File: src/new.ts
+// 一
+// 二
+// 三
+// 四
*** Update File: src/changed.ts
@@
 // 一
 // 二
+// 三
+// 四
*** Update File: src/old.ts
@@
 // 一
 // 二
 // 三
-// 旧
+// 四
*** Add File: ${rule}`);
  assert.match(msg, /new\.ts/);
  assert.match(msg, /changed\.ts/);
  assert.doesNotMatch(msg, /old\.ts/);
  assert.match(msg, /已同步/);
});

test('会话在主 checkout 里改 worktree 的文件：索引写进 worktree，长注释照常提醒', () => {
  const t = makeRepo({ 'AGENTS.md': '主\n', '.claude/rules/main.md': text, '.gitignore': '.claude/worktrees/\n' });
  const wt = '.claude/worktrees/w';
  const files = {
    'AGENTS.md': '分支\n',
    [rule]: text, 'src/new.ts': '// 一\n// 二\n// 三\n// 四\n',
  };
  const git = (...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: t.repo }).status, 0);
  git('commit', '-q', '--allow-empty', '-m', 'init');
  git('worktree', 'add', '-q', '--detach', wt);
  for (const [f, content] of Object.entries(files)) {
    const file = path.join(t.repo, wt, f);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  const msg = patch(t, `*** Add File: ${wt}/${rule}\n*** Add File: ${wt}/src/new.ts`);
  assert.match(msg, /已同步/);
  assert.match(msg, /new\.ts 里有长注释块/);
  assert.equal(read(t), '主\n');
  assert.ok(fs.readFileSync(path.join(t.repo, wt, 'AGENTS.md'), 'utf8').includes(rule));
});

test('Codex 补丁里没有前导空格的空行当作空的上下文行', () => {
  const block = '// 一\n// 二\n// 三\n// 四\n';
  const t = makeRepo({ 'src/a.ts': `const a = 1;\n\n${block}const b = 2;\n` });
  const added = block.trimEnd().split('\n').map((l) => `+${l}`).join('\n');
  assert.match(patch(t, `*** Update File: src/a.ts\n@@\n const a = 1;\n\n${added}\n const b = 2;`), /长注释块/);
});

test('AGENTS.md 里有行内代码写法的围栏、混用或嵌套的围栏时，索引仍能重复同步', () => {
  for (const block of ['```npm test```', '```sh\n~~~\n```', '````md\n```js\n````', '~~~\n```\n~~~']) {
    const t = makeRepo({ 'AGENTS.md': `# 项目\n\n${block}\n\n文字\n`, [rule]: text });
    assert.equal(sync(t).changed, true, block);
    assert.equal(sync(t).changed, false, block);
  }
});
