// 整理注释用的分组、摘录和核对
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeRepo, SCRIPTS } from './helpers.mjs';
import { excerpt, firstCodeChange, groupByPath } from '../scripts/lib/comment-review.mjs';

const run = (t, ...args) => spawnSync('node', [path.join(SCRIPTS, 'check.mjs'), ...args], { cwd: t.repo, encoding: 'utf8' });
const LONG = '// 一\n// 二\n// 三\n// 四\n';

test('摘录：信号词给出所在的整段注释，标出候选行，带前 2 行后 3 行代码，中间略去的用 … 隔开', () => {
  const text = 'a0\na1\na2\n// 第一行\n// 以前是 5 次\nb1\nb2\nb3\nb4\nb5\nb6\nb7\nb8\n// 普通说明\nc1\n';
  const e = excerpt(text, 'x.ts');
  assert.equal(e.segments, 1);
  assert.equal(e.text, '## x.ts（1 段）\n…\n 2| a1\n 3| a2\n*4| // 第一行\n*5| // 以前是 5 次\n 6| b1\n 7| b2\n 8| b3\n');
  assert.equal(excerpt('// 普通说明\nconst a = 1;\n', 'x.ts'), null);
});

test('分组：不超过上限、不重叠、不遗漏；装得下的目录整个给出，超限的文件自成一组', () => {
  const f = (file, chars) => ({ file, chars, segments: 1 });
  const groups = groupByPath([f('a/1.ts', 40), f('a/2.ts', 40), f('b/x/1.ts', 60), f('b/x/2.ts', 60), f('b/y.ts', 300), f('c.ts', 10)], '', 100);
  assert.deepEqual(groups.map((g) => g.paths), [['a/'], ['b/x/1.ts'], ['b/x/2.ts'], ['b/y.ts'], ['c.ts']]);
  assert.equal(groups.reduce((n, g) => n + g.segments, 0), 6);
  assert.deepEqual(groupByPath([f('a/1.ts', 10)], '', 100).map((g) => g.paths), [['.']]);
  assert.deepEqual(groupByPath([], '', 100), []);
});

test('--comment-groups 给出的路径能直接交给 --comment-excerpts，特殊字符加引号，不带上同名前缀的文件', () => {
  const t = makeRepo({ 'src/[id]/a.ts': LONG, 'src/[id]/a.tsx': LONG, 'src/gen.ts': `// @generated\n${LONG}`, 'src/plain.ts': 'const a = 1;\n' });
  spawnSync('git', ['add', '-A'], { cwd: t.repo });
  const { files, groups } = JSON.parse(run(t, '--comment-groups', '--json').stdout);
  assert.equal(files, 2);
  assert.deepEqual(groups.map((g) => g.paths), [['.']]);
  assert.match(run(t, 'src/[id]/a.ts', '--comment-groups').stdout, /'src\/\[id\]\/a\.ts'/);

  const heads = (...args) => run(t, '--comment-excerpts', ...args).stdout.match(/^## \S+?(?=（)/gm);
  assert.deepEqual(heads('.'), ['## src/[id]/a.ts', '## src/[id]/a.tsx']);
  assert.deepEqual(heads('src/[id]/a.ts'), ['## src/[id]/a.ts']);
  assert.deepEqual(heads('src/[id]/a.ts', 'src/[id]/a.tsx'), ['## src/[id]/a.ts', '## src/[id]/a.tsx']);
  assert.equal(run(t, '--comment-excerpts', 'src/plain.ts').stdout, '没有候选注释\n');
  assert.equal(run(t, '--comment-excerpts', 'src', 'nope').status, 2);
});

test('没进 git 的源码不分组、不摘录，只列出名字；不是 git 仓库时照常处理', () => {
  const t = makeRepo({ 'a.ts': LONG });
  spawnSync('git', ['add', '-A'], { cwd: t.repo });
  fs.writeFileSync(path.join(t.repo, 'new.ts'), LONG);
  const { files, untracked } = JSON.parse(run(t, '--comment-groups', '--json').stdout);
  assert.equal(files, 1);
  assert.deepEqual(untracked, ['new.ts']);
  assert.match(run(t, '--comment-groups').stdout, /不整理的文件：new\.ts/);
  assert.doesNotMatch(run(t, '--comment-excerpts').stdout, /new\.ts/);

  fs.rmSync(path.join(t.repo, '.git'), { recursive: true });
  assert.match(run(t, '--comment-excerpts').stdout, /## new\.ts/);
});

test('核对：增删改普通独立注释和空行不算改动', () => {
  const before = `${LONG}\n\nconst a = 1;\n/* 说明\n * 以前 */\nconst b = 2;\n`;
  assert.equal(firstCodeChange(before, '// 一句结论\nconst a = 1;\nconst b = 2;\n', 'x.ts'), null);
});

test('核对：以工具名、包名开头的普通说明可以整理，同名的指令要报', () => {
  const changed = (body) => firstCodeChange(`// ${body}\na();\n`, 'a();\n', 'x.ts') !== null;
  for (const body of ['webpack 5 以前会打进主包', 'eslint 会误报', 'eslint 9 的配置', 'ruff 会误报', 'shellcheck 误报', 'stylelint 不认', '@types/chrome 没有这个类型']) assert.equal(changed(body), false, body);
  for (const body of ['webpackIgnore: true', 'eslint semi: 2', 'eslint-disable-line', 'ruff: noqa', 'shellcheck disable=SC2034', 'stylelint-disable', 'tslint:disable', 'dprint-ignore', 'rubocop:disable all', '@vitest-environment jsdom', '@ts-ignore']) assert.equal(changed(body), true, body);
});

test('核对：代码、行尾注释、文档注释、license、功能性注释、字符串里的行变了都要报', () => {
  const changed = (before, after, file = 'x.ts') => assert.ok(firstCodeChange(before, after, file), before);
  changed('const a = 1;\n', 'const a = 2;\n');
  changed('  a();\n', 'a();\n');
  changed('a(); // 说明\n', 'a();\n');
  changed('/** 文档 */\na();\n', 'a();\n');
  changed('/* Copyright 2026 */\na();\n', 'a();\n');
  changed('// eslint-disable-next-line\na();\n', 'a();\n');
  changed('/* global chrome */\na();\n', 'a();\n');
  changed('// swift-tools-version:5.9\nimport X\n', 'import X\n', 'Package.swift');
  changed('# hadolint ignore=DL3008\nRUN x\n', 'RUN x\n', 'Dockerfile');
  changed('a();\n//# sourceMappingURL=a.js.map\n', 'a();\n');
  changed('a {}\n/*# sourceMappingURL=a.css.map */\n', 'a {}\n', 'a.css');
  changed('# encoding: utf-8\nx\n', 'x\n', 'a.rb');
  changed('// clang-format off\nx;\n', 'x;\n', 'a.c');
  changed('-- +goose Up\nx;\n', 'x;\n', 'a.sql');
  changed('a;\n--> statement-breakpoint\nb;\n', 'a;\nb;\n', 'a.sql');
  changed('import(\n  /* webpackChunkName: "x" */\n  "./x");\n', 'import(\n  "./x");\n');
  changed('/* 说明 */ a();\n', '');
  changed('const s = `\n// 不是注释\n\n`;\n', 'const s = `\n`;\n');
  changed('// Foo 做什么\nfunc Foo() {}\n', 'func Foo() {}\n', 'x.go');
  changed('cat > a.md <<EOF\n# 标题\nEOF\n', 'cat > a.md <<EOF\nEOF\n', 'x.sh');
});

test('--verify-comments：只动注释时退出码 0，动了代码或删了源码时为 1，认不出语法的文件单独列出', () => {
  const t = makeRepo({ 'a.ts': `${LONG}const a = 1;\n`, 'b.ts': 'const b = 1;\n', 'c.json': '{}\n', 'AGENTS.md': '# 项目\n' });
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: t.repo, encoding: 'utf8' });
  git('add', '-A');
  assert.equal(git('commit', '-qm', 'x').status, 0);
  const write = (f, text) => fs.writeFileSync(path.join(t.repo, f), text);

  write('a.ts', '// 结论\nconst a = 1;\n');
  write('c.json', '{"a":1}\n');
  let r = run(t, '--verify-comments');
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /改动的源码 1 个，其中 0 个/);
  assert.match(r.stdout, /没有核对的改动文件：c\.json/);

  write('a.ts', '// 结论\nconst a = 2;\n');
  fs.rmSync(path.join(t.repo, 'b.ts'));
  r = run(t, '--verify-comments');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /a\.ts {2}原第 5 行「const a = 1;」 → 现第 2 行「const a = 2;」/);
  assert.match(r.stdout, /b\.ts {2}文件被删除/);
});

test('--verify-comments --base：和快照比时只看快照之后的改动，提交读不到或没填时退出码 2', () => {
  const t = makeRepo({ 'a.ts': `/** 文档 */\n${LONG}const a = 1;\n`, 'b.ts': 'const b = 1;\n' });
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: t.repo, encoding: 'utf8' });
  git('add', '-A');
  assert.equal(git('commit', '-qm', 'x').status, 0);
  const write = (f, text) => fs.writeFileSync(path.join(t.repo, f), text);

  // 快照之前：结论搬进文档注释
  write('a.ts', `/** 文档。搬进来的结论 */\n${LONG}const a = 1;\n`);
  const base = `--base=${git('stash', 'create').stdout.trim()}`;
  assert.match(base, /=[0-9a-f]{40,}$/);
  assert.equal(run(t, '--verify-comments').status, 1);
  let r = run(t, '--verify-comments', base);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /改动的源码 0 个/);

  // 快照之后：只动普通注释时通过，丢了搬进来的结论或动了代码要报
  write('a.ts', '/** 文档。搬进来的结论 */\n// 结论\nconst a = 1;\n');
  r = run(t, 'a.ts', '--verify-comments', base);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /改动的源码 1 个，其中 0 个/);
  write('a.ts', '/** 文档 */\n// 结论\nconst a = 1;\n');
  write('b.ts', 'const b = 2;\n');
  r = run(t, '--verify-comments', base);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /a\.ts {2}原第 1 行「\/\*\* 文档。搬进来的结论 \*\/」 → 现第 1 行「\/\*\* 文档 \*\/」/);
  assert.match(r.stdout, /b\.ts {2}原第 1 行/);

  for (const bad of ['--base=nope', '--base=', '--base']) assert.equal(run(t, '--verify-comments', bad).status, 2, bad);
});
