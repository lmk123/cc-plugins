// check.mjs 和 comment-hook.mjs 共用的文件分类与文本工具。
// 这个文件会随 check.mjs 复制进项目。

// ---------- 文件分类 ----------

export const RULE_RE = /(^|\/)\.claude\/rules\/.+\.md$/;
export const CLAUDE_MD_RE = /(^|\/)(\.claude\/)?CLAUDE(\.local)?\.md$/;
// 只留本机的那份：不进仓库，要靠 .gitignore 挡住
export const LOCAL_MD_RE = /(^|\/)CLAUDE\.local\.md$/;
export const SKILL_RE = /(^|\/)\.(?:claude|agents)\/skills\/[^/]+\/SKILL\.md$/;
// skill 目录下的 Markdown（SKILL.md 和它的参考文件）：用到 skill 时才读，同样只该写结论
export const SKILL_MD_RE = /(^|\/)\.(?:claude|agents)\/skills\/.+\.(md|mdx|markdown)$/i;
// 注释扫描和 comment-hook 都不管的目录：.claude/、.agents/、node_modules/。分隔符两种都认（hook 拿到的可能是 Windows 路径）
export const NOT_CODE_DIR_RE = /(^|[\\/])(\.claude|\.agents|node_modules)[\\/]/;

// ---------- Markdown 正文 ----------

// Markdown 代码块外的行，返回 [[line, i]]，i 为 0 起的行下标，围栏行本身不返回。
// 缩进代码块也不返回：缩进 4 格以上（在列表项里从列表项内容的缩进算起）的行，到缩进不够的行为止。
// 缩进代码块不能打断段落：只在空行、标题、分隔线、围栏结束之后（或文件开头）才算开始。
// 列表项里缩进的续行不算代码块。列表可以嵌套，按层记每一层内容的缩进：
// 空行之后缩进不够某一层的、新的列表项、标题、引言、围栏和分隔线都退出到够得着的那一层；
// 不空行接着写的普通文字是上一段的续行，层次不变。`- - -`、`* * *` 是分隔线，不是列表项
const LIST_MARK_RE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;
const HR_LINE_RE = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const HEADING_RE = /^[ \t]*#{1,6}(?:[ \t]|$)/;
// 反引号围栏的开头行后面不能再有反引号，否则是行内代码（```npm test```）
const FENCE_RE = /^\s*(`{3,}(?=[^`]*$)|~{3,})(.*)$/;
const BLOCK_START_RE = /^[ \t]*(?:>|```|~~~)/;
const widthOf = (s) => s.replace(/\t/g, '    ').length;
export function proseLines(text) {
  const out = [];
  let fence = ''; // 开头行的围栏，结尾行要用同一种字符、不短于它、后面没有别的文字
  const lists = [];
  let blank = true;
  let codeOk = true;
  text.split(/\r?\n/).forEach((line, i) => {
    if (!fence) {
      if (!line.trim()) { blank = codeOk = true; out.push([line, i]); return; }
      const indent = widthOf(line.match(/^[ \t]*/)[0]);
      const hr = HR_LINE_RE.test(line);
      const heading = HEADING_RE.test(line);
      const m = hr ? null : line.match(LIST_MARK_RE);
      if (blank || m || hr || heading || BLOCK_START_RE.test(line)) while (lists.length && lists[lists.length - 1] > indent) lists.pop();
      blank = false;
      if (codeOk && indent >= (lists[lists.length - 1] ?? 0) + 4) return;
      if (m) lists.push(widthOf(m[0]));
      codeOk = hr || heading;
    }
    const mark = line.match(FENCE_RE);
    if (mark && !fence) { fence = mark[1]; return; }
    if (mark && mark[1].startsWith(fence) && !mark[2].trim()) { fence = ''; codeOk = true; return; }
    if (!fence) out.push([line, i]);
  });
  return out;
}

// ---------- 路径段 ----------

// marker 在路径 s 里作为一个完整路径段的开头第一次出现的位置（前一个字符是 `/` 或 s 的开头），没有返回 -1。
// 不认 `my.claude/` 这种名字中间的那一截
export function segmentIndex(s, marker) {
  for (let i = s.indexOf(marker); i !== -1; i = s.indexOf(marker, i + 1)) {
    if (i === 0 || s[i - 1] === '/') return i;
  }
  return -1;
}
