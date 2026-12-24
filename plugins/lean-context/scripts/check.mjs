#!/usr/bin/env node
// lean-context 结构检查：把规范里能确定性校验的部分交给脚本，模型只处理需要判断的部分。
// 无第三方依赖。复制进项目接 CI 时连同 lib/ 目录一起复制。
//
// 用法：node check.mjs [路径] [--comments] [--json] [--sync-index]
//       node check.mjs [路径] --comment-groups
//       node check.mjs [路径…] --comment-excerpts
//       node check.mjs [路径…] --verify-comments [--base=<提交>]
//   路径        只报告该路径下文件的问题（默认整个仓库）。相对当前目录找不到时，按仓库根起的路径再找一次；
//               路径在别的 git 仓库里、或在当前仓库外面的普通目录里时，检查那个仓库或目录
//   --comments  额外扫描源码里的长注释块和带信号词的注释，作为整理候选（认得出是生成物的文件不扫）
//   --sync-index  只同步仓库根 AGENTS.md 的规则索引（始终包含所有包）
//   --json      输出 JSON
// 下面三个给整理注释用，只读，不跑体检：
//   --comment-groups    把整理候选按路径分组，列出每组的路径、段数和摘录字符数。没进 git 的文件不分组、不摘录，只列出名字
//   --comment-excerpts  输出候选注释的全文和前后几行代码，可以给多个路径
//   --verify-comments   核对改动过的源码和 HEAD 相比只动了可以整理的注释和空行，动了别的时退出码为 1
//   --base=<提交>       --verify-comments 改成和这个提交比，比如 git stash create 给出的快照
// 有「错误」级问题时退出码为 1。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { syncIndex } from './lib/rule-index.mjs';
import { analyzeComments, langFor } from './lib/comments.mjs';
import { excerpt, firstCodeChange, groupByPath } from './lib/comment-review.mjs';
import {
  CLAUDE_MD_RE, LOCAL_MD_RE, NOT_CODE_DIR_RE, RULE_RE, SKILL_MD_RE, SKILL_RE, proseLines, segmentIndex,
} from './lib/markdown.mjs';

const argv = process.argv.slice(2);
if (argv.includes('-h') || argv.includes('--help')) {
  console.log('用法：node check.mjs [路径] [--comments] [--json] [--sync-index]\n      node check.mjs [路径] --comment-groups\n      node check.mjs [路径…] --comment-excerpts\n      node check.mjs [路径…] --verify-comments [--base=<提交>]');
  process.exit(0);
}
const SYNC_INDEX = argv.includes('--sync-index');
const WANT_COMMENTS = argv.includes('--comments');
const WANT_JSON = argv.includes('--json');
const WANT_GROUPS = argv.includes('--comment-groups');
const WANT_EXCERPTS = argv.includes('--comment-excerpts');
const WANT_VERIFY = argv.includes('--verify-comments');
const baseArg = argv.find((a) => /^--base(=|$)/.test(a));
const BASE = baseArg === undefined ? 'HEAD' : baseArg.slice('--base='.length);
// --comment-excerpts 和 --verify-comments 接受多个路径，其余的只看第一个
const targets = argv.filter((a) => !a.startsWith('--')).slice(0, WANT_EXCERPTS || WANT_VERIFY ? undefined : 1);
const [target] = targets;

// ---------- 仓库与文件列表 ----------

function git(args, opts = {}) {
  return spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, ...opts });
}

let ROOT = process.cwd();
// 路径参数在别的 git 仓库里时（比如在插件目录里跑、检查另一个项目），按那个路径所在的仓库检查；
// 在当前仓库（不是 git 仓库时是当前目录）外面、又不在任何 git 仓库里时，把那个目录当作一个不是 git 仓库的项目来查
const toplevel = (cwd) => spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' });
// 只解析所在目录的符号链接，路径本身是软链接时不跟过去：仓库里指向外面的软链接，算仓库里的
const lexicalOf = (abs) => path.join(fs.realpathSync(path.dirname(abs)), path.basename(abs));
const isOutside = (root, p) => {
  const rel = path.relative(root, p);
  return rel.startsWith('..') || path.isAbsolute(rel);
};
let top = toplevel(ROOT);
if (target) {
  const abs = path.resolve(ROOT, target);
  if (fs.existsSync(abs)) {
    const dir = fs.statSync(abs).isDirectory() ? abs : path.dirname(abs);
    const other = toplevel(dir);
    if (other.status === 0) top = other;
    else if (isOutside(top.status === 0 ? top.stdout.trim() : fs.realpathSync(ROOT), lexicalOf(abs))) {
      top = other;
      ROOT = fs.realpathSync(dir);
    }
  }
}
const IS_GIT = top.status === 0;
if (IS_GIT) ROOT = top.stdout.trim();

// 不是 git 仓库时遍历要跳过的目录：没有 .gitignore 可问，构建产物和第三方代码只能按名字认
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.turbo', '.cache', 'coverage', 'target', 'vendor']);
// 进了 git 也不算这个仓库自己的：第三方代码。`build/`、`dist/`、`target/` 这类名字进了 git 的多半是真的包或目录，照常检查
const THIRD_PARTY_DIRS = new Set(['node_modules', 'vendor']);
const isThirdParty = (f) => f.split('/').some((s) => THIRD_PARTY_DIRS.has(s));

// files：仓库里的文件（不含被忽略的）；tracked：其中已经进了 git 索引的，用来判断 CLAUDE.local.md 是没被忽略还是已经提交了
function listFiles() {
  const tracked = new Set();
  if (IS_GIT) {
    // -t 给每个路径加状态前缀：`? ` 是未跟踪的，其余（H、S、M…）都在索引里
    const specs = SYNC_INDEX ? ['--', '.claude/rules/*.md', '*/.claude/rules/*.md'] : [];
    const r = git(['ls-files', '-z', '-t', '--cached', '--others', '--exclude-standard', ...specs]);
    if (r.status !== 0) throw new Error(r.stderr || 'git ls-files 失败');
    const all = new Set();
    for (const e of r.stdout.split('\0')) {
      if (e.length < 3) continue;
      const f = e.slice(2);
      all.add(f);
      if (e[0] !== '?') tracked.add(f);
    }
    return { files: [...all].filter((f) => fs.existsSync(path.join(ROOT, f))), tracked };
  }
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(rel); }
      else if (e.isFile()) out.push(rel);
    }
  };
  walk('');
  return { files: out, tracked };
}

const { files: LISTED, tracked: TRACKED } = listFiles();
const FILES = LISTED.sort();
// 这个仓库自己的文件：所有检查都只看它们。FILES 只在算 rule 的 glob 匹配到哪些文件时用（rule 可以指向第三方目录里的文件）
const OWN = FILES.filter((f) => !isThirdParty(f));

function filterOf(arg) {
  let abs = path.resolve(process.cwd(), arg);
  // 规范里的路径都从仓库根写起：在子目录里跑（比如在包目录里启动的会话）、按当前目录找不到时，再按仓库根解析一次
  if (!fs.existsSync(abs) && !path.isAbsolute(arg) && fs.existsSync(path.join(ROOT, arg))) abs = path.join(ROOT, arg);
  // git 给的仓库根是解析过符号链接的（macOS 的 /tmp → /private/tmp），路径也要解析，否则算出来的相对路径以 .. 开头
  // 先只解析所在目录：路径本身是仓库里的软链接时按链接所在的位置算，不跟到链接指向的地方；
  // 这样算出来在仓库外（路径是指向仓库或仓库里某处的软链接）时，再整条解析
  if (fs.existsSync(abs)) {
    const lexical = lexicalOf(abs);
    abs = isOutside(ROOT, lexical) ? fs.realpathSync(abs) : lexical;
  }
  const rel = path.relative(ROOT, abs).split(path.sep).join('/');
  if (rel.startsWith('..')) { console.error(`路径不在仓库内：${arg}`); process.exit(2); }
  if (!fs.existsSync(path.join(ROOT, rel))) { console.error(`路径不存在：${arg}`); process.exit(2); }
  return rel && fs.statSync(path.join(ROOT, rel)).isDirectory() ? `${rel}/` : rel;
}
const FILTERS = targets.map(filterOf);
const FILTER = FILTERS[0] ?? '';
const inScope = (f) => !FILTERS.length || FILTERS.some((x) => !x || f === x || (x.endsWith('/') && f.startsWith(x)));

// 读文本文件；超过 1MB 或是二进制的返回 null
function readRaw(f) {
  try {
    const full = path.join(ROOT, f);
    if (fs.statSync(full).size > 1 << 20) return null;
    const buf = fs.readFileSync(full);
    return buf.subarray(0, 8000).includes(0) ? null : buf.toString('utf8');
  } catch {
    return null;
  }
}

// 只缓存 rule、skill、CLAUDE.md 这类会被多处检查读到的小文件，源码一律用 readRaw 读、不进缓存
const cache = new Map();
function read(f) {
  if (!cache.has(f)) cache.set(f, readRaw(f));
  return cache.get(f);
}
// read(f) 的正文行（proseLines）：几项检查都要逐行过同一份文件，只解析一次。读不了的返回 null
const proseCache = new Map();
function prose(f) {
  if (!proseCache.has(f)) {
    const text = read(f);
    proseCache.set(f, text === null ? null : proseLines(text));
  }
  return proseCache.get(f);
}

// -z：不加的话非 ASCII 路径会被 git 转义成 "\345\214\205/..." 这种形式
function ignored(paths) {
  if (!IS_GIT || !paths.length) return new Set();
  const r = git(['check-ignore', '-z', '--stdin'], { input: paths.join('\0') });
  return new Set(r.stdout.split('\0').filter(Boolean));
}

// ---------- 结果收集 ----------

const findings = [];
const add = (level, category, file, msg, line) => {
  if (inScope(file)) findings.push({ level, category, file, line, msg });
};

// ---------- 分类 ----------

const RULE_MAX_LINES = 10;
// 一条 rule 的 paths 超过 10 项，基本都是把几组「改 A 同步 B」攒成了一张表：每个文件只需要知道和自己相关的一两行
const RULE_MAX_PATHS = 10;
const EMPHASIS_MAX = 2;
const ruleBodyLines = new Map(); // rule -> 正文行数（不算 frontmatter 和空行），规模汇总用

// rule 正文里 ⚠ 和加粗的处数，代码块和行内代码里的不算。
// 紧贴 `/` 的 `**` 是没包反引号的 glob（`src/**/foo`），不是加粗的标记
function emphasisCount(body) {
  let n = 0;
  for (const [line] of proseLines(body)) {
    const plain = line.replace(/`[^`]*`/g, '').replace(/\/\*\*|\*\*\//g, '/');
    n += (plain.match(/⚠/g) || []).length + (plain.match(/\*\*[^*\n]+?\*\*/g) || []).length;
  }
  return n;
}

const rules = OWN.filter((f) => RULE_RE.test(f));
const pathsFor = (rule) => {
  const file = path.join(ROOT, rule);
  const text = fs.realpathSync(file) === file ? read(rule) : null;
  if (text === null) {
    throw new Error(`无法安全读取规则 ${rule}，请检查文件和符号链接`);
  }
  return (parseFrontmatter(text)?.paths ?? []).flatMap(splitTopLevel);
};
const shared = (f) => path.basename(f) === 'CLAUDE.md' && read(f)?.trim() === '@AGENTS.md';
if (SYNC_INDEX || shared('CLAUDE.md') || read('AGENTS.md')?.includes('<!-- lean-context:rules:')) {
  try {
    const changed = syncIndex(ROOT, rules, pathsFor, SYNC_INDEX);
    if (SYNC_INDEX) {
      console.log(WANT_JSON ? JSON.stringify({ root: ROOT, changed }) : changed ? '已更新 AGENTS.md 规则索引' : '规则索引无变化');
    } else if (changed) {
      add('error', 'rule-index', 'AGENTS.md', '规则索引缺失或过期，运行 check.mjs --sync-index');
    }
  } catch (err) {
    if (SYNC_INDEX) { console.error(err.message); process.exit(1); }
    add('error', 'rule-index', 'AGENTS.md', err.message);
  }
}
if (SYNC_INDEX) process.exit(0);

const isLocalMd = (f) => LOCAL_MD_RE.test(f);
// 被 .gitignore 正确忽略的 CLAUDE.local.md 不在 FILES 里，单独列出来，否则体检时看不到里面只留本机的内容。
// --directory：整个被忽略的目录（dist/、node_modules/、别的 worktree）只给出目录名、不往里走，里面的不算这份 checkout 的
function ignoredLocalMds() {
  if (!IS_GIT) return [];
  const r = git(['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory', '--', '*CLAUDE.local.md']);
  return r.stdout.split('\0').filter((f) => isLocalMd(f) && !isThirdParty(f) && fs.existsSync(path.join(ROOT, f)));
}
const listedLocal = new Set(OWN.filter(isLocalMd));
const claudeMds = [...OWN.filter((f) => CLAUDE_MD_RE.test(f)), ...ignoredLocalMds()].sort();
const agentsMds = new Set(OWN.filter((f) => /(^|\/)AGENTS\.md$/.test(f)));
const instructions = [...claudeMds, ...agentsMds].sort();
const skills = OWN.filter((f) => SKILL_RE.test(f));
const skillMds = OWN.filter((f) => SKILL_MD_RE.test(f));

// marker 作为完整的目录名出现的第一个位置：`.claude/rules/` 前面的部分是作用域
const scopeOf = (f, marker) => f.slice(0, segmentIndex(f, marker));
const scopeFilesCache = new Map();
function scopeFiles(scope) {
  if (!scopeFilesCache.has(scope)) scopeFilesCache.set(scope, FILES.filter((f) => f.startsWith(scope)).map((f) => f.slice(scope.length)));
  return scopeFilesCache.get(scope);
}

// ---------- frontmatter ----------

function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end === -1) return null;
  const fm = lines.slice(1, end);
  const unq = (s) => s.trim().replace(/^['"]|['"]$/g, '');
  // YAML 行内注释：引号包起来的值取到配对的引号为止，否则去掉空白后面的 `#…`
  const noComment = (s) => {
    const t = s.trim();
    const q = t.match(/^(["'])(.*?)\1/);
    return q ? q[0] : t.replace(/\s+#.*$/, '').replace(/^#.*$/, '');
  };
  const res = { paths: null, description: null, name: null, body: lines.slice(end + 1) };
  for (let i = 0; i < fm.length; i++) {
    const m = fm[i].match(/^(paths|description|name)\s*:\s*(.*)$/);
    if (!m) continue;
    const [, key] = m;
    const rest = noComment(m[2]);
    if (key === 'description' || key === 'name') { res[key] = unq(rest); continue; }
    if (rest.startsWith('[')) {
      res.paths = splitTopLevel(rest.replace(/^\[|\]$/g, '')).map(unq).filter(Boolean);
    } else if (rest) {
      res.paths = [unq(rest)];
    } else {
      // 块列表：中间夹的空行和注释行跳过
      res.paths = [];
      while (i + 1 < fm.length) {
        const next = fm[i + 1];
        if (/^\s*(#.*)?$/.test(next)) { i++; continue; }
        if (!/^\s*-\s+/.test(next)) break;
        const item = unq(noComment(next.replace(/^\s*-\s+/, '')));
        if (item) res.paths.push(item);
        i++;
      }
    }
  }
  return res;
}

// ---------- glob ----------
// 对齐 Claude Code 的做法：paths 每项按花括号外的逗号切开、展开花括号、去掉末尾的 `/**`，
// 再按 gitignore 语义匹配作用域根起的相对路径（ignore 包）。全部是 `**` 时视为没有 paths。

function splitTopLevel(s) {
  const out = [];
  let cur = '';
  let depth = 0;
  for (const c of s) {
    if (c === '{') depth++;
    else if (c === '}') depth--;
    if (c === ',' && depth <= 0) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

// 展开第一组花括号（按深度找配对的 `}`，支持嵌套），再递归展开剩下的
function expandBraces(p, budget = { n: 1000 }) {
  const open = p.indexOf('{');
  if (open === -1) return [p];
  let close = -1;
  for (let i = open, depth = 0; i < p.length; i++) {
    if (p[i] === '{') depth++;
    else if (p[i] === '}' && --depth === 0) { close = i; break; }
  }
  if (close === -1) return [p];
  const parts = splitTopLevel(p.slice(open + 1, close));
  if (!parts.length || (budget.n -= parts.length) < 0) return [p];
  const head = p.slice(0, open);
  const tail = p.slice(close + 1);
  return parts.flatMap((x) => expandBraces(head + x + tail, budget));
}

function expandPaths(items) {
  return items
    .flatMap(splitTopLevel)
    .flatMap((p) => expandBraces(p))
    .map((p) => (p.endsWith('/**') ? p.slice(0, -3) : p))
    .filter(Boolean);
}

// gitignore 语义：不含 `/`（末尾的不算）的模式匹配任意深度；含 `/` 的相对作用域根锚定；
// 匹配到某个目录，目录下所有文件都算匹配（所以 `src/*` 等于整个 src/）。正则不合法时抛错。
function gitignoreMatcher(glob) {
  let g = glob;
  const dirOnly = g.endsWith('/');
  g = g.replace(/\/+$/, '');
  const anchored = g.includes('/');
  g = g.replace(/^\//, '');
  const re = new RegExp(`^${anchored ? '' : '(?:[^/]+/)*'}${globBody(g)}$`);
  return (file) => {
    const segs = file.split('/');
    for (let i = 1; i <= segs.length; i++) {
      if (dirOnly && i === segs.length) continue;
      if (re.test(segs.slice(0, i).join('/'))) return true;
    }
    return false;
  };
}

function globBody(g) {
  let re = '';
  let depth = 0;
  for (let i = 0; i < g.length;) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      const prevSlash = i === 0 || g[i - 1] === '/';
      if (prevSlash && g[i + 2] === '/') { re += '(?:[^/]+/)*'; i += 3; continue; }
      if (prevSlash && i + 2 === g.length) { re += '.*'; i += 2; continue; }
      re += '[^/]*'; i += 2; continue;
    }
    if (c === '*') { re += '[^/]*'; i++; continue; }
    if (c === '?') { re += '[^/]'; i++; continue; }
    if (c === '[') {
      const close = g.indexOf(']', i + 1);
      if (close > i) {
        let cls = g.slice(i + 1, close);
        if (cls[0] === '!') cls = '^' + cls.slice(1);
        re += `[${cls.replace(/\\/g, '\\\\')}]`;
        i = close + 1;
        continue;
      }
    }
    if (c === '{') { depth++; re += '(?:'; i++; continue; }
    if (c === '}' && depth) { depth--; re += ')'; i++; continue; }
    if (c === ',' && depth) { re += '|'; i++; continue; }
    re += c.replace(/[.+^$(){}|\\\]]/g, '\\$&');
    i++;
  }
  return re;
}

// 按 glob 造一个它会匹配到的示例路径，用来问 git 这类文件是否被忽略。
// `**/*.pb.go` → `__probe__.pb.go`，`dist/**/*.js` → `dist/__probe__.js`
const sampleOf = (glob) => glob
  .replace(/^\/+|\/+$/g, '')
  .replace(/(^|\/)\*\*\//g, '$1')
  .replace(/\*+/g, '__probe__')
  .replace(/\?/g, '_')
  .replace(/\[([^\]]*)\]/g, (_, cls) => (/^[!^]/.test(cls) || !cls ? '_' : cls[0]))
  .replace(/[{}]/g, '') || '__probe__';

// 一碰就全中的写法：通配整个作用域，或通配 src/、packages/ 这类容器目录（`src/*` 按 gitignore 语义等于整个 src/）。
// `api/**` 这种领域级目录不算，交给下面按匹配比例判断。
const CONTAINER_DIRS = new Set(['src', 'lib', 'libs', 'app', 'apps', 'packages', 'modules', 'services', 'crates', 'pkg', 'internal', 'cmd', 'source', 'sources']);
const isBroadPattern = (g) => {
  const n = g.replace(/^\//, '').replace(/\/+$/, '').replace(/(\/\*\*)*(\/\*)?$/, '');
  return ['', '*', '**', '**/*', '**/*.*'].includes(n) || CONTAINER_DIRS.has(n);
};

// 生成物和 lockfile：按路径认（generated/ 目录、.generated. / .gen. / .pb. / .min. 这类文件名、-lock.yaml），
// 或文件头几行写着 generated / do not edit。认不出来的照常报，由人判断
const GENERATED_PATH_RE = /(^|\/)(generated|__generated__|gen)\/|\.(generated|gen|g|pb|min)\.[a-z0-9]+$|_pb2(_grpc)?\.pyi?$|[-.]lock\.(ya?ml|hcl|json|toml)$/i;
const GENERATED_HEAD_RE = /@generated|auto-?generated|code generated|generated by|do not edit|自动生成|请勿手动修改|不要手改/i;
// text 是调用方已经读好的内容，没传就自己读
function isGenerated(f, text) {
  if (GENERATED_PATH_RE.test(f)) return true;
  const head = text ?? readRaw(f);
  return !!head && GENERATED_HEAD_RE.test(head.split(/\r?\n/, 5).join('\n'));
}

// ---------- 整理注释 ----------

// 能整理注释的源码。生成物里的注释改了也会被工具覆盖，不算
function* commentSources() {
  for (const f of OWN) {
    if (!inScope(f) || !langFor(f) || NOT_CODE_DIR_RE.test(f)) continue;
    const text = readRaw(f);
    if (text && !isGenerated(f, text)) yield [f, text];
  }
}

// 没进 git 的源码不交给子 agent 改：git diff 和快照里都没有它，改错了看不到也找不回来
const isUntracked = (f) => IS_GIT && !TRACKED.has(f);

// 每组摘录的字符上限：约合 5 万 token，一个子 agent 读完还有余量补读源码
const GROUP_MAX_CHARS = 80000;
const shellQuote = (s) => (/^[\w./@+-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);

function commentGroups() {
  const files = [];
  const untracked = [];
  for (const [file, text] of commentSources()) {
    const e = excerpt(text, file);
    if (!e) continue;
    if (isUntracked(file)) untracked.push(file);
    else files.push({ file, chars: e.text.length, segments: e.segments });
  }
  const groups = groupByPath(files, FILTER, GROUP_MAX_CHARS);
  if (WANT_JSON) return `${JSON.stringify({ root: ROOT, files: files.length, groups, untracked }, null, 2)}\n`;
  const total = (key) => files.reduce((n, f) => n + f[key], 0);
  return [
    `候选注释 ${total('segments')} 段，${files.length} 个文件，摘录 ${total('chars')} 字符，分成 ${groups.length} 组`,
    ...groups.map((g, i) => `第 ${i + 1} 组：${g.segments} 段，${g.chars} 字符\n  ${g.paths.map(shellQuote).join(' ')}`),
    ...(untracked.length ? [`有候选但没进 git、不整理的文件：${untracked.join('、')}`] : []),
    '',
  ].join('\n');
}

function commentExcerpts() {
  const out = [];
  for (const [file, text] of commentSources()) {
    const e = isUntracked(file) ? null : excerpt(text, file);
    if (e) out.push(e.text);
  }
  return out.join('\n') || '没有候选注释\n';
}

function verifyComments() {
  // 空值不当成 HEAD：多半是快照的提交号没填上，悄悄换了基线会把别人的改动算进来
  if (!BASE) { console.error('--base 要写成 --base=<提交>'); process.exit(2); }
  const base = git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${BASE}^{commit}`]).stdout.trim();
  if (!base) { console.error(`读不到提交：${BASE}`); process.exit(2); }
  const r = git(['diff', '--name-only', '--no-renames', '-z', base]);
  if (r.status !== 0) { console.error(r.stderr || 'git diff 失败'); process.exit(2); }
  const changed = r.stdout.split('\0').filter((f) => f && inScope(f) && !NOT_CODE_DIR_RE.test(f));
  const sources = changed.filter((f) => langFor(f));
  const others = changed.filter((f) => !langFor(f));
  const problems = [];
  const show = (x) => (x ? `第 ${x.line} 行「${x.text.trim().slice(0, 100)}」` : '（已到文件末尾）');
  for (const f of sources) {
    if (!fs.existsSync(path.join(ROOT, f))) { problems.push(`${f}  文件被删除`); continue; }
    const before = git(['show', `${base}:${f}`]);
    const after = readRaw(f);
    if (before.status !== 0 || after === null) { problems.push(`${f}  读不出改动前后的内容，用 git diff ${BASE} 人工核对`); continue; }
    const diff = firstCodeChange(before.stdout, after, f);
    if (diff) problems.push(`${f}  原${show(diff.before)} → 现${show(diff.after)}`);
  }
  process.exitCode = problems.length ? 1 : 0;
  return [
    `和 ${BASE} 相比，改动的源码 ${sources.length} 个，其中 ${problems.length} 个动了可整理注释以外的内容（每个文件只列第一处）`,
    ...problems.map((p) => `[错误] ${p}`),
    ...(others.length ? [`认不出注释语法、没有核对的改动文件：${others.join('、')}`] : []),
    '',
  ].join('\n');
}

if (WANT_GROUPS || WANT_EXCERPTS || WANT_VERIFY) {
  const out = WANT_GROUPS ? commentGroups() : WANT_EXCERPTS ? commentExcerpts() : verifyComments();
  // 等写完再退出，理由同文件末尾
  await new Promise((done) => { process.stdout.write(out, done); });
  process.exit();
}

// ---------- rules ----------

const unmatched = []; // 匹配不到文件、要问 git 是否指向被忽略路径的 glob，最后一次性查
for (const rule of rules) {
  const text = read(rule);
  if (text === null) continue;
  const scope = scopeOf(rule, '.claude/rules/');
  const scopeLabel = scope || '仓库根';
  const fm = parseFrontmatter(text);
  const body = fm ? fm.body : text.split(/\r?\n/);
  // 规模汇总、正文长度和强调都在任何 continue 之前算：没有 paths、会常驻的 rule 成本最高，不能漏
  const bodyLines = body.filter((l) => l.trim()).length;
  ruleBodyLines.set(rule, bodyLines);
  if (bodyLines > RULE_MAX_LINES) {
    add('warn', 'rule', rule, `正文 ${bodyLines} 行（上限 ${RULE_MAX_LINES}）：命中时整份加载。先删经过、状态、数字表和没过准入门槛的行；还写不下，按「谁需要知道」拆成几条窄 rule 或几处注释，流程写成 skill。不要挪到别的文件里`);
  }
  const emphasis = emphasisCount(body.join('\n'));
  if (emphasis > EMPHASIS_MAX) {
    add('info', 'prune-emphasis', rule, `强调 ${emphasis} 处（⚠ 和加粗，上限 ${EMPHASIS_MAX}）：处处都强调，等于哪处都不突出。只给最容易做错的那一处留着，其余降回普通文字`);
  }
  if (!fm) {
    if (/^paths\s*:/m.test(text)) add('error', 'rule', rule, 'frontmatter 的 `---` 不在第一行，paths 不生效，这条 rule 会常驻');
    else add('warn', 'rule', rule, '没有 paths，会常驻加载：补 paths，或说明它其实是 ALWAYS');
    continue;
  }
  // orig 是 paths 里按逗号切开后的一项，glob 是它展开花括号、去掉末尾 `/**` 后的结果
  const pairs = (fm.paths || []).flatMap(splitTopLevel).flatMap((orig) => expandPaths([orig]).map((glob) => ({ orig, glob })));
  if (!pairs.length) {
    add('warn', 'rule', rule, '没有 paths，会常驻加载：补 paths，或说明它其实是 ALWAYS');
    continue;
  }
  // `!` 开头的是 gitignore 的否定模式，只用来排除，不单独要求匹配到文件
  const positive = pairs.filter((p) => !p.glob.startsWith('!'));
  if (!positive.length) {
    add('error', 'rule', rule, 'paths 只有 `!` 开头的否定模式，匹配不到任何文件，这条 rule 永远不会加载');
    continue;
  }
  if (positive.every((p) => p.glob === '**')) {
    add('warn', 'rule', rule, 'paths 只有 "**"，Claude Code 会当作没有 paths，常驻加载：写窄，或说明它其实是 ALWAYS');
    continue;
  }
  // 按逗号切开、不展开花括号数项数：`*.{ts,tsx}` 是一项
  const pathItems = new Set(positive.map((p) => p.orig)).size;
  if (pathItems > RULE_MAX_PATHS) {
    add('warn', 'prune-wide-rule', rule, `paths 有 ${pathItems} 项（超过 ${RULE_MAX_PATHS}）：碰到其中任何一个文件，整条都跟着进来，大半行和手上的任务无关。按「谁需要知道」拆窄，没过准入门槛的行删掉`);
  }
  const sf = scopeFiles(scope);
  const hitFiles = new Set(); // 所有 glob 一共匹配到的文件，用来认出单文件 rule
  for (const { orig, glob } of positive) {
    const label = orig === glob ? `"${glob}"` : `"${orig}"（展开后的 "${glob}"）`;
    let test;
    try {
      test = gitignoreMatcher(glob);
    } catch {
      add('error', 'rule', rule, `paths ${label} 不是合法的 glob（括号没配对？），Claude Code 会当它匹配不到任何文件`);
      continue;
    }
    const matched = sf.filter(test);
    for (const m of matched) hitFiles.add(m);
    if (!matched.length) {
      if (glob.startsWith('./')) {
        add('error', 'rule', rule, `paths ${label} 以 ./ 开头：Claude Code 按 gitignore 语义匹配，这样写匹配不到文件，去掉 ./`);
      } else if (scope && glob.replace(/^\//, '').startsWith(scope)) {
        add('error', 'rule', rule, `paths ${label} 写成了从仓库根算起的路径；包内 rule 的 glob 相对 ${scope} 写`);
      } else {
        // glob 可能指向文件本身（`*.pb.go`）或整个目录（`dist`），两种都问
        const sample = `${scope}${sampleOf(glob)}`;
        unmatched.push({ rule, label, scopeLabel, probes: [sample, `${sample}/__probe__`] });
      }
      continue;
    }
    if (isBroadPattern(glob)) {
      add('warn', 'rule', rule, `paths ${label} 过宽：一碰这个目录（或整个作用域）就全中，起不到过滤作用`);
    } else if (sf.length >= 20 && matched.length / sf.length >= 0.5) {
      add('warn', 'rule', rule, `paths ${label} 过宽：匹配了作用域里 ${matched.length}/${sf.length} 个文件，起不到过滤作用`);
    }
  }
  // 只匹配一个文件、且它能写注释：碰到文件就整条加载，和写在文件里的注释成本一样，还离代码更远。
  // 生成物和 lockfile 里写了注释也会被工具覆盖，这种单文件 rule 是对的，不报
  if (hitFiles.size === 1) {
    const [only] = hitFiles;
    if (langFor(only) && !isGenerated(`${scope}${only}`)) add('warn', 'rule', rule, `只匹配一个文件 ${scope}${only}：改写成那个文件里紧贴相关代码的注释，再删掉这条 rule（这个文件是生成物、写了注释会被工具覆盖的，保留 rule）`);
  }
}
const ignoredProbes = ignored(unmatched.flatMap((u) => u.probes));
for (const { rule, label, scopeLabel, probes } of unmatched) {
  if (probes.some((p) => ignoredProbes.has(p))) {
    add('warn', 'rule', rule, `paths ${label} 指向被 .gitignore 忽略的路径（以${scopeLabel}为基准），人工核对它与生成脚本的输出一致`);
  } else {
    add('error', 'rule', rule, `paths ${label} 匹配不到任何现存文件（以${scopeLabel}为基准）`);
  }
}

// ---------- skills ----------

for (const s of skills) {
  const text = read(s);
  if (text === null) continue;
  const fm = parseFrontmatter(text);
  if (!fm || !fm.description) add('error', 'skill', s, '缺少 description，Claude 不知道什么时候该用它');
}

// ---------- .claude/ 下的文档 ----------
// 不在 rules/、skills/ 这类 Claude Code 自己的目录里的 Markdown 不会被加载。别的工具也往 .claude/ 放文件，只给提示
const CLAUDE_OWN_RE = /(^|\/)\.claude\/(rules|skills|commands|agents|agent-memory(-local)?|output-styles|hooks|worktrees)\//;
for (const f of OWN) {
  if (!/\.(md|mdx|markdown)$/i.test(f) || CLAUDE_MD_RE.test(f) || segmentIndex(f, '.claude/') === -1 || CLAUDE_OWN_RE.test(f)) continue;
  add('info', 'claude-dir', f, '放在 `.claude/` 下的文档：Claude Code 不会从这里加载它。要 Claude 知道的结论按判据阶梯写到 CLAUDE.md、rule、注释或 skill；别的工具放的文件不动，由用户确认');
}

// ---------- @ import ----------

for (const f of [...instructions, ...rules]) {
  if (shared(f)) {
    const target = path.posix.join(path.posix.dirname(f), 'AGENTS.md');
    if (!agentsMds.has(target)) add('error', 'import', f, `找不到同目录下可提交的 ${target}`);
    continue;
  }
  // 只有被 Claude Code 导入的 AGENTS.md 才会展开 @ 引用。
  if (agentsMds.has(f) && !shared(path.posix.join(path.posix.dirname(f), 'CLAUDE.md'))) continue;
  for (const [line, i] of prose(f) || []) {
    const plain = line.replace(/`[^`]*`/g, '');
    // 只有目标文件真的存在才会被展开；`@types/node` 这类包名找不到文件，不算
    for (const m of plain.matchAll(/(?:^|\s)@([~./\w][^\s'")\]]*)/g)) {
      const ref = m[1].replace(/[.,;:!?，。；：！？、）》]+$/, '');
      if (!/[/.]/.test(ref)) continue;
      const abs = ref.startsWith('~/') ? path.join(os.homedir(), ref.slice(2))
        : path.isAbsolute(ref) ? ref
        : path.join(ROOT, path.dirname(f), ref);
      let isFile = false;
      try { isFile = fs.statSync(abs).isFile(); } catch {}
      if (isFile) add('error', 'import', f, `\`@${ref}\` 是 import，启动时会整份展开进 context；改成自然语言写路径`, i + 1);
    }
  }
}

// ---------- CLAUDE.md ----------

// 两个字的词容易是别的词的一部分，常见的排除掉：「以前缀开头」「以前端为准」「当初始化完成」
const BEFORE = '以前(?![缀置者端])';
const REASON_RE = new RegExp(String.raw`(因为|当初(?!始)|${BEFORE}|原因是|由于|\bbecause\b|\bpreviously\b)`, 'i');
const lineList = (nums) => `第 ${nums.slice(0, 15).join('、')}${nums.length > 15 ? ' …' : ''} 行`;
const claudeMdStats = [];
const reasonLines = new Map(); // CLAUDE.md -> 已报带原因的行（下标），叙述形态不再重复报
for (const f of instructions) {
  const text = read(f);
  if (text === null) continue;
  const lines = text.split(/\r?\n/);
  // 以换行结尾时 split 会多出一个空串，和 wc -l 对齐
  claudeMdStats.push({ file: f, lines: text ? lines.length - (/\n$/.test(text) ? 1 : 0) : 0 });
  // CLAUDE.local.md 是用户选了只留本机的内容，「移进 rule 或注释」等于把它公开，不报
  if (isLocalMd(f)) continue;
  const seen = new Set();
  reasonLines.set(f, seen);
  for (const [line, i] of prose(f)) {
    if (!REASON_RE.test(line)) continue;
    seen.add(i);
    add('warn', 'claude-md', f, `疑似带原因：「${line.trim().slice(0, 60)}」——${path.basename(f)} 一条一行，只写做什么。原因过不了准入门槛的删掉；能挂到代码上的整条移进 rule 或注释`, i + 1);
  }
}

// CLAUDE.local.md 是只留本机的文件（不打算公开的业务方向、个人设置）。没被忽略的未跟踪文件和已经提交的文件都在 ls-files 里：
// 已提交的再加 .gitignore 也没用，要分开提示。已提交的报错误：CI 的 checkout 里只看得到这一种，要能拦下 PR
if (IS_GIT) {
  for (const f of claudeMds.filter((x) => listedLocal.has(x))) {
    const committed = TRACKED.has(f);
    add(committed ? 'error' : 'warn', 'local-not-ignored', f, committed
      ? 'CLAUDE.local.md 已经提交进了仓库：它只该留在本机，里面常有不打算公开的内容（竞品、经营策略）。`git rm --cached` 把它移出仓库（文件留在本机），.gitignore 里还没有 `CLAUDE.local.md` 的补上一行；git 历史里仍看得到，要不要改写历史由用户定'
      : 'CLAUDE.local.md 没被 .gitignore 忽略：它只该留在本机，里面常有不打算公开的内容（竞品、经营策略），一提交就进了仓库。在 .gitignore 里加一行 `CLAUDE.local.md`');
  }
}

// ---------- 修剪候选：叙述形态 ----------
// 带完整日期、状态词、叙述词的行，多半在讲发生过什么，不是一条结论。只标年月的观测日期（「2026-11 实测」）不算。
// 机械匹配，只作候选。叙述词是别的词的一部分的常见情况排除掉（「当时间超过」「统一度量」「修改回调」「还原本地」
// 「登录后来自」），排除不尽的由人判断

const NARRATIVE_RE = new RegExp([
  String.raw`(?<![\d-])20\d{2}-\d{2}-\d{2}(?!\d)`,
  '已上线', '尚未上线', '未部署', '待上线', '已部署', '待办',
  BEFORE, '曾经', '(?<![然之以稍随])后来(?!自)', '(?<![适恰妥])当时(?![间刻钟区])', '(?<![统单同])一度(?!量)',
  '起初', '(?<![还复])原本', '最初', '改回(?![调复车滚退])',
].join('|'));
const narrativeSources = [
  ...instructions.filter((f) => !isLocalMd(f)),
  ...rules,
  ...skillMds,
];
for (const f of narrativeSources) {
  if (!inScope(f)) continue;
  const skip = reasonLines.get(f) || new Set();
  const hits = [];
  for (const [line, i] of prose(f) || []) {
    if (skip.has(i)) continue;
    if (NARRATIVE_RE.test(line.replace(/`[^`]*`/g, ''))) hits.push(i + 1);
  }
  if (hits.length) {
    add('info', 'prune-narrative', f, `叙述形态：${hits.length} 行像是在讲经过或状态（完整日期、「已上线」「以前」「后来」这类词）：${lineList(hits)}。只留结论和最多一句理由，经过和状态删掉`, hits[0]);
  }
}

// ---------- 作用域 ----------
// 仓库根，以及所有有 `.claude/` 的目录。被忽略的文件不在 ls-files 里，另外问一次 git

const scopes = new Set(['']);
if (IS_GIT) {
  const r = git(['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']);
  for (const p of r.stdout.split('\0').filter(Boolean)) {
    const segs = p.replace(/\/$/, '').split('/');
    const c = segs.findIndex((s) => s === '.claude' || s === '.agents');
    if (c !== -1) scopes.add(segs.slice(0, c).map((x) => `${x}/`).join(''));
  }
}
for (const f of OWN) {
  for (const marker of ['.claude/', '.agents/']) {
    const i = segmentIndex(f, marker);
    if (i !== -1) scopes.add(f.slice(0, i));
  }
}

// ---------- .claude/rules/、.claude/skills/ 能否进 git ----------
// `.claude/` 下只探 rules/ 和 skills/：settings.local.json 之类本来就该被忽略。目录级 CLAUDE.md 所在目录不是作用域，不探

const PROBES = [
  { dir: '.claude/rules/', probe: '.claude/rules/__probe__.md', msg: '`.claude/rules/` 被 .gitignore 忽略了：rule 进不了仓库，队友看不到，本脚本也检查不到里面的文件。调整 .gitignore（比如只忽略 `.claude/settings.local.json`）后再往里写' },
  { dir: '.claude/skills/', probe: '.claude/skills/__probe__/SKILL.md', msg: '`.claude/skills/` 被 .gitignore 忽略了：skill 进不了仓库，队友看不到。调整 .gitignore 后再往里写' },
];
if (agentsMds.size || OWN.some((f) => segmentIndex(f, '.agents/') !== -1)) {
  PROBES.push({ dir: '.agents/skills/', probe: '.agents/skills/__probe__/SKILL.md', msg: '`.agents/skills/` 被 .gitignore 忽略了，Codex 项目技能进不了仓库' });
}
for (const { dir, probe, msg } of PROBES) {
  for (const p of ignored([...scopes].map((s) => s + probe))) add('error', 'claude-dir', p.slice(0, -probe.length) + dir, msg);
}

// ---------- 注释候选 ----------

if (WANT_COMMENTS) {
  for (const [f, text] of commentSources()) {
    const { blocks, signals } = analyzeComments(text, f);
    for (const b of blocks) {
      add('info', 'comment-block', f, `${b.lines} 行的注释块（第 ${b.start}–${b.end} 行）`, b.start);
    }
    if (signals.length) {
      const lines = signals.map((s) => s.line);
      add('info', 'comment-signal', f, `带信号词的注释 ${signals.length} 处：${lineList(lines)}`, lines[0]);
    }
  }
}

// ---------- 规模 ----------
// 每个作用域的 rule 条数和正文行数、skill 数：整理前后各跑一次，对比效果。
// 文件归到离它最近的那个作用域

const scopeList = [...scopes].sort((a, b) => b.length - a.length);
const scopeFor = (f) => scopeList.find((s) => f.startsWith(s)) ?? '';
const scaleMap = new Map();
const scaleOf = (s) => {
  if (!scaleMap.has(s)) scaleMap.set(s, { scope: s || null, rules: 0, ruleLines: 0, skills: 0 });
  return scaleMap.get(s);
};
scaleOf('');
for (const [r, n] of ruleBodyLines) { const x = scaleOf(scopeFor(r)); x.rules++; x.ruleLines += n; }
for (const s of skills) scaleOf(scopeFor(s)).skills++;
// 带路径时只列和这个路径有交集的作用域：路径所在的那一个，以及路径下的
const filterScope = FILTER ? scopeFor(FILTER) : '';
// 路径所在的作用域什么都没有时也列出来（全是 0）：整理前的基线要有这一行
scaleOf(filterScope);
const scale = [...scaleMap.values()]
  .filter((x) => !FILTER || (x.scope ?? '') === filterScope || (x.scope ?? '').startsWith(FILTER))
  .sort((a, b) => (a.scope ?? '').localeCompare(b.scope ?? ''));

// ---------- 输出 ----------

const order = { error: 0, warn: 1, info: 2 };
findings.sort((a, b) => order[a.level] - order[b.level] || a.file.localeCompare(b.file) || (a.line || 0) - (b.line || 0));
// 修剪候选单独计数，不影响退出码：删不删要人和模型读内容判断
const isPrune = (f) => f.category.startsWith('prune-');
const counts = { error: 0, warn: 0, info: 0 };
const pruneCounts = { warn: 0, info: 0 };
for (const f of findings) {
  if (isPrune(f)) pruneCounts[f.level]++;
  else counts[f.level]++;
}

if (WANT_JSON) {
  console.log(JSON.stringify({ root: ROOT, filter: FILTER || null, claudeMd: claudeMdStats, scale, findings, counts, pruneCounts }, null, 2));
} else {
  const label = { error: '错误', warn: '警告', info: '提示' };
  console.log(`lean-context check：${ROOT}${FILTER ? `（只看 ${FILTER}）` : ''}`);
  const stats = claudeMdStats.filter((s) => inScope(s.file));
  if (stats.length) console.log(`${agentsMds.size ? '项目指令' : 'CLAUDE.md '}行数：${stats.map((s) => `${s.file} ${s.lines}`).join('；')}`);
  console.log(`规模：${scale.map((x) => `${x.scope ? x.scope.slice(0, -1) : '仓库根'} rule ${x.rules} 条 / 正文 ${x.ruleLines} 行，skill ${x.skills}`).join('；')}`);
  console.log('');
  const print = (f) => console.log(`[${label[f.level]}] ${f.file}${f.line ? `:${f.line}` : ''}  ${f.msg}`);
  const regular = findings.filter((f) => !isPrune(f));
  const prune = findings.filter(isPrune);
  regular.forEach(print);
  if (regular.length) console.log('');
  if (prune.length) {
    console.log('修剪候选（可能该删的，读内容确认；不计入下面的错误、警告、提示）：');
    prune.forEach(print);
    console.log('');
    console.log(`修剪候选：警告 ${pruneCounts.warn}，提示 ${pruneCounts.info}`);
  }
  console.log(`错误 ${counts.error}，警告 ${counts.warn}，提示 ${counts.info}`);
}
// 不用 process.exit：macOS 上 stdout 是管道时写入是异步的，直接退出会截断超过管道缓冲（64KB）的输出
process.exitCode = counts.error ? 1 : 0;
