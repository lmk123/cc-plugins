import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const payload = '{"hook_event_name":"Stop","last_assistant_message":"测试"}';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cvox test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, 'sub');
  mkdirSync(cwd);
  const init = spawnSync('git', ['init', '-q'], { cwd: dir });
  assert.equal(init.status, 0);
  const core = join(dir, 'core');
  writeFileSync(core, `#!/bin/sh
printf '%s\\n' "$1" "$CLAUDE_PROJECT_DIR" "$CLAUDE_PLUGIN_DATA" "$CLAUDE_PLUGIN_OPTION_PERMISSION_MESSAGE" "$CLAUDE_PLUGIN_OPTION_STOP_MESSAGE" "$CLAUDE_PLUGIN_OPTION_PERMISSION_ENABLED" "$CLAUDE_PLUGIN_OPTION_STOP_ENABLED" "$CLAUDE_PLUGIN_OPTION_DEBUG"
cat
`, { mode: 0o755 });
  const env = {
    PATH: process.env.PATH, HOME: dir, CODEX_HOME: dir, CVOX_BIN: core,
    PLUGIN_ROOT: root, CLAUDE_PLUGIN_ROOT: root, PLUGIN_DATA: join(dir, 'data'),
  };
  function run(mode = 'notify') {
    const result = spawnSync('sh', [join(root, 'scripts/launcher.sh'), mode],
      { cwd, env, encoding: 'utf8', input: payload });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  function configure(contents) {
    writeFileSync(join(dir, 'cvox.conf'), contents);
  }
  return { dir, env, configure, run };
}

test('Claude Code 保留原来的配置和主检出路径，即使启动时继承了 CODEX_HOME', t => {
  const { env, configure, run } = fixture(t);
  delete env.PLUGIN_ROOT;
  delete env.PLUGIN_DATA;
  env.CLAUDE_PROJECT_DIR = '/main';
  env.CLAUDE_PLUGIN_DATA = '/data';
  env.CLAUDE_PLUGIN_OPTION_STOP_MESSAGE = '原文';
  configure('stop_message=不应使用');
  assert.deepEqual(run().split('\n'), ['notify', '/main', '/data', '', '原文', '', '', '', payload]);
});

test('Codex 保留 hook 的 stdin，按当前检出读取项目名，配置不执行命令', t => {
  const { dir, env, configure, run } = fixture(t);
  const msg = '项目={project} $(touch unexpected)';
  configure(['language=zh-cn', 'permission_enabled=false', 'stop_enabled=1', 'debug=true',
    'permission_message=  ', 'stop_message=' + msg].join('\r\n'));
  assert.equal(run('prefetch'), '');
  const [mode, project, ...rest] = run().split('\n');
  assert.equal(mode, 'notify');
  assert.equal(realpathSync(project), realpathSync(dir));
  assert.deepEqual(rest, [env.PLUGIN_DATA, 'Codex 需要权限，来自 {project}', msg, 'false', '1', 'true', payload]);
  assert.equal(existsSync(join(dir, 'sub', 'unexpected')), false);
});

test('Codex 四种语言的默认文案都带客户端名和项目占位符', t => {
  const { configure, run } = fixture(t);
  for (const lang of ['en', 'zh-cn', 'ja', 'ko']) {
    configure('language=' + lang);
    for (const message of run().split('\n').slice(3, 5)) assert.match(message, /^Codex .*\{project\}/);
  }
});
