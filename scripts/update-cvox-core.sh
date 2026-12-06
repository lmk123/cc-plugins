#!/bin/sh
# 把 cvox 插件钉住的 cvox-core 换成指定版本：下载该版本的 checksums.txt，
# 重写 plugins/cvox/scripts/launcher.sh 里 >>> / <<< cvox-core pin 之间的版本号和 6 个 SHA256。
#   scripts/update-cvox-core.sh 0.2.0    （也接受 v0.2.0）
set -eu

usage() {
  echo "用法：$0 <cvox-core 版本号，例如 0.2.0>" >&2
  exit 2
}

[ $# -eq 1 ] || usage
version=${1#v}
printf '%s' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.-]+)?$' || usage

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd) # 清空 CDPATH：否则 cd 会把目录打印到 stdout
launcher=$repo_root/plugins/cvox/scripts/launcher.sh
base=https://github.com/lmk123/cvox-core/releases/download/v$version

[ -f "$launcher" ] || {
  echo "找不到 $launcher" >&2
  exit 1
}
grep -q '^# >>> cvox-core pin' "$launcher" && grep -q '^# <<< cvox-core pin' "$launcher" || {
  echo "$launcher 里没有 cvox-core pin 标记" >&2
  exit 1
}

sums=$(curl -fsSL --proto '=https' "$base/checksums.txt") || {
  echo "下载 $base/checksums.txt 失败（版本 v$version 还没发布？）" >&2
  exit 1
}

block="CVOX_CORE_VERSION=$version"
for target in darwin_amd64 darwin_arm64 linux_amd64 linux_arm64 windows_amd64 windows_arm64; do
  asset=cvox-core_${version}_${target}
  case $target in windows_*) asset=$asset.exe ;; esac
  sum=$(printf '%s\n' "$sums" | awk -v a="$asset" '$2 == a || $2 == "*" a { print $1; n++ } END { if (n != 1) exit 1 }') || {
    echo "checksums.txt 里找不到唯一的 $asset" >&2
    exit 1
  }
  printf '%s' "$sum" | grep -Eq '^[0-9a-f]{64}$' || {
    echo "$asset 的校验和格式不对：$sum" >&2
    exit 1
  }
  curl -fsIL --proto '=https' -o /dev/null "$base/$asset" || {
    echo "$base/$asset 无法下载" >&2
    exit 1
  }
  block="$block\\nSHA256_$target=$sum" # awk -v 会把 \n 转成换行
done

tmp=$(mktemp "$launcher.XXXXXX")
trap 'rm -f "$tmp"' EXIT
awk -v block="$block" '
  /^# >>> cvox-core pin/ { print; print block; skip = 1; next }
  /^# <<< cvox-core pin/ { skip = 0 }
  !skip { print }
' "$launcher" >"$tmp"
cat "$tmp" >"$launcher" # 保留原文件的权限
rm -f "$tmp"
trap - EXIT

echo "已把 $launcher 钉到 cvox-core v$version。"
echo "别忘了：按仓库约定把 plugins/cvox/.claude-plugin/plugin.json 和 .claude-plugin/marketplace.json 里 cvox 的 version 一起升（一个 PR 只升一次），再跑 claude plugin validate。"
