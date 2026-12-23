// Codex 的 apply_patch 一次可改多个文件。保留上下文行，供 hook 在写入后的文件里定位新增行。
export function patchFiles(command) {
  const files = [];
  let file;
  let hunk;
  for (const line of command.split(/\r?\n/)) {
    const header = line.match(/^\*\*\* (Add|Delete|Update) File: (.+)$/);
    if (header) {
      file = { name: header[2], kind: header[1], edits: [] };
      files.push(file);
      hunk = null;
    } else if (line === '*** End Patch') break;
    else if (!file) continue;
    else if (line.startsWith('*** Move to: ')) {
      file.from = file.name;
      file.name = line.slice('*** Move to: '.length);
    } else if (line.startsWith('@@')) hunk = null;
    else if (file.kind === 'Update' && /^([ +\-]|$)/.test(line)) { // Codex 把空行当作空的上下文行
      if (!hunk) {
        hunk = { old: [], next: [] };
        file.edits.push(hunk);
      }
      if (line[0] !== '+') hunk.old.push(line.slice(1));
      if (line[0] !== '-') hunk.next.push(line.slice(1));
    }
  }
  return files;
}
