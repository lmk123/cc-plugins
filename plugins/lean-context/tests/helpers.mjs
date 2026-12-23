// 测试共用：建临时仓库、跑 comment-hook 和检查脚本。跑法：node --test plugins/lean-context/tests/*.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { LEAN_CONTEXT_COMMENT_HOOK, LEAN_CONTEXT_INDEX_HOOK, ...HOOK_FREE_ENV } = process.env;

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts');

// files: { 仓库内相对路径: 内容 }。返回 { repo, tmp }：tmp 是仓库的上一级，测试需要仓库外的目录时用它
export function makeRepo(files) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ck-test-')));
  const repo = path.join(tmp, 'repo');
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), text);
  }
  spawnSync('git', ['init', '-q'], { cwd: repo });
  return { repo, tmp };
}

// 模拟 Write / Edit 之后触发 comment-hook。返回提醒文字，没提醒时返回 null。
// 开关 hook 的环境变量不从外面继承：本机关了 hook 的人跑测试也要照常提醒；env 传进来的才生效
export function commentHook(t, { file, tool = 'Write', command, response, env = {} }) {
  const input = {
    cwd: t.repo,
    tool_name: tool,
    tool_input: command ? { command } : { file_path: path.join(t.repo, file) },
    tool_response: response,
  };
  const r = spawnSync('node', [path.join(SCRIPTS, 'comment-hook.mjs')], { input: JSON.stringify(input), encoding: 'utf8', env: { ...HOOK_FREE_ENV, ...env } });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : null;
}

export function check(t, args = []) {
  const r = spawnSync('node', [path.join(SCRIPTS, 'check.mjs'), ...args, '--json'], { cwd: t.repo, encoding: 'utf8' });
  return { status: r.status, ...JSON.parse(r.stdout) };
}
