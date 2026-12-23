#!/bin/sh
# cvox 的启动脚本：确保 cvox-core 二进制已下载并校验，再把 hook 交给它。
#   launcher.sh notify    从 stdin 读 hook JSON，交给 cvox-core notify
#   launcher.sh prefetch  只确保二进制在位（SessionStart 时提前下载）
# 任何失败都静默以 0 退出：hook 不能报错，宁可不响。

# >>> cvox-core pin（由仓库根的 scripts/update-cvox-core.sh 生成，不要手改）
CVOX_CORE_VERSION=0.1.2
SHA256_darwin_amd64=d03e8982038e2a695216ad8791645aebd114612c97b9d7934d8e0cbc7da91000
SHA256_darwin_arm64=d4090cb20fc61f09cab0f9c00a6ea3d02c158e92c45777ebbfdc63a143a9df31
SHA256_linux_amd64=3b2471f28d9233d064a2e652f35f4da15ee0225aa925f0e9eeb3929868477f4d
SHA256_linux_arm64=f3923f696885e143814240baafa63c7054c7e913089073613247e630631482f0
SHA256_windows_amd64=595a5c459217de4e6bd680caa712016aeee0db8690875924abd1ed276b0dea9c
SHA256_windows_arm64=c5c884f900ba04aff70e43f687883adcc88cd1a1ade27a9e9cbb9bcd81f64ff9
# <<< cvox-core pin

mode=${1:-}
data=${CLAUDE_PLUGIN_DATA:-}

# Codex 同时提供两套变量。只在这里适配选项，事件 JSON 仍从 stdin 原样交给 core。
if [ -n "${PLUGIN_ROOT:-}" ] && [ "$PLUGIN_ROOT" = "${CLAUDE_PLUGIN_ROOT:-}" ]; then
  data=${PLUGIN_DATA:-$data}
  export CLAUDE_PLUGIN_DATA="$data"
  config=${CODEX_HOME:-$HOME/.codex}/cvox.conf
  language=auto
  permission_message=
  stop_message=
  unset CLAUDE_PLUGIN_OPTION_PERMISSION_ENABLED CLAUDE_PLUGIN_OPTION_STOP_ENABLED CLAUDE_PLUGIN_OPTION_DEBUG
  # 只读固定的键，不把用户文案当 shell 脚本执行。
  if [ -f "$config" ] && [ -r "$config" ]; then
    cr=$(printf '\r')
    while IFS= read -r line || [ -n "$line" ]; do
      line=${line%"$cr"}
      value=${line#*=}
      case $line in
        language=*) language=$value ;;
        permission_enabled=*) export CLAUDE_PLUGIN_OPTION_PERMISSION_ENABLED="$value" ;;
        permission_message=*) permission_message=$value ;;
        stop_enabled=*) export CLAUDE_PLUGIN_OPTION_STOP_ENABLED="$value" ;;
        stop_message=*) stop_message=$value ;;
        debug=*) export CLAUDE_PLUGIN_OPTION_DEBUG="$value" ;;
      esac
    done <"$config"
  fi

  if [ "$mode" = notify ]; then
    CLAUDE_PROJECT_DIR=$(git rev-parse --show-toplevel 2>/dev/null) || CLAUDE_PROJECT_DIR=$PWD
    export CLAUDE_PROJECT_DIR
    if [ "$language" = auto ] || [ -z "$language" ]; then
      case $(uname -s) in
        Darwin) language=$(defaults read -g AppleLanguages </dev/null 2>/dev/null | sed -nE 's/^[[:space:]]*"?(zh|ja|ko|en)([-_",].*|$)/\1/p' | head -1) ;;
        MINGW*|MSYS*|CYGWIN*) language=$(powershell -NoProfile -NonInteractive -Command '(Get-UICulture).Name' </dev/null 2>/dev/null) ;;
        *) language= ;;
      esac
      language=${language:-${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}}
    fi
    # core 0.1.2 的内置文案写死了 Claude Code。
    case $language in
      zh*) permission='Codex 需要权限，来自 {project}'; stop='Codex 任务完成，来自 {project}' ;;
      ja*) permission='Codex 権限が必要です、{project} より'; stop='Codex タスクが完了しました、{project} より' ;;
      ko*) permission='Codex 권한이 필요합니다, {project} 에서'; stop='Codex 작업이 완료되었습니다, {project} 에서' ;;
      *) permission='Codex needs permission, from {project}'; stop='Codex task completed, from {project}' ;;
    esac
    case $permission_message in *[![:space:]]*) ;; *) permission_message=$permission ;; esac
    case $stop_message in *[![:space:]]*) ;; *) stop_message=$stop ;; esac
    export CLAUDE_PLUGIN_OPTION_PERMISSION_MESSAGE="$permission_message" CLAUDE_PLUGIN_OPTION_STOP_MESSAGE="$stop_message"
  fi
fi

# 和 cvox-core 一样宽松解析：去掉空白、不分大小写，true / 1 为真
debug_on() {
  v=$(printf '%s' "${CLAUDE_PLUGIN_OPTION_DEBUG:-}" | tr -d ' \t\r\n' | tr 'A-Z' 'a-z')
  [ "$v" = true ] || [ "$v" = 1 ]
}

# debug 开启时按 core 的格式追加一行到 debug.log，然后以 0 退出
fail() {
  if [ -n "$data" ] && debug_on; then
    ts=$(date '+%Y-%m-%dT%H:%M:%S%z' | sed 's/\([0-9][0-9]\)$/:\1/')
    msg=$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')
    { mkdir -p "$data" && printf '%s error="launcher: %s"\n' "$ts" "$msg" >>"$data/debug.log"; } 2>/dev/null
  fi
  exit 0
}

case $mode in
  notify | prefetch) ;;
  *) exit 0 ;;
esac

# 本地开发：直接用 CVOX_BIN 指向的二进制，跳过下载和校验
if [ -n "${CVOX_BIN:-}" ]; then
  [ "$mode" = notify ] || exit 0
  [ -f "$CVOX_BIN" ] && [ -x "$CVOX_BIN" ] || fail "CVOX_BIN is not an executable file: $CVOX_BIN"
  "$CVOX_BIN" notify || fail "cvox-core exited with status $?: $CVOX_BIN"
  exit 0
fi

[ -n "$data" ] || exit 0

case $(uname -s 2>/dev/null) in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  MINGW* | MSYS* | CYGWIN*) os=windows ;;
  *) fail "unsupported OS: $(uname -s 2>/dev/null)" ;;
esac
case $(uname -m 2>/dev/null) in
  x86_64 | amd64) arch=amd64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *) fail "unsupported architecture: $(uname -m 2>/dev/null)" ;;
esac
ext=
[ "$os" = windows ] && ext=.exe

eval "want=\${SHA256_${os}_${arch}}"
asset=cvox-core_${CVOX_CORE_VERSION}_${os}_${arch}${ext}
url=https://github.com/lmk123/cvox-core/releases/download/v${CVOX_CORE_VERSION}/${asset}
root=$data/bin
dir=$root/$CVOX_CORE_VERSION
# 文件名带平台：~/.claude 被几个系统共用（比如挂进容器）时，各自认自己的二进制
bin=$dir/$asset

install_core() {
  mkdir -p "$dir" 2>/dev/null || fail "cannot create $dir"
  tmp=$(mktemp "$dir/.download.XXXXXX" 2>/dev/null) || fail "cannot create a temporary file in $dir"
  trap 'rm -f "$tmp"' EXIT
  trap 'exit 0' HUP INT TERM # 被杀时也走 EXIT，删掉下了一半的临时文件

  # 只用 curl / wget：它们不加 quarantine 属性，未公证的二进制在 macOS 上能直接运行
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --proto '=https' --connect-timeout 30 --max-time 300 --retry 2 -o "$tmp" "$url" </dev/null 2>/dev/null ||
      fail "download failed (curl exit $?): $url"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -T 30 -t 3 -O "$tmp" "$url" </dev/null 2>/dev/null ||
      fail "download failed (wget exit $?): $url"
  else
    fail "neither curl nor wget is available"
  fi

  # 从 stdin 读：Git Bash 的 sha256sum 遇到带反斜杠的文件名会在输出前加 \
  if command -v sha256sum >/dev/null 2>&1; then
    got=$(sha256sum <"$tmp" 2>/dev/null)
  elif command -v shasum >/dev/null 2>&1; then
    got=$(shasum -a 256 <"$tmp" 2>/dev/null)
  else
    fail "neither sha256sum nor shasum is available"
  fi
  got=${got%% *}
  [ "$got" = "$want" ] || fail "checksum mismatch for $asset: got $got"

  chmod +x "$tmp" 2>/dev/null
  # 原子落位；两个 hook 同时下载时后到的可能 mv 失败（Windows 上目标正被运行），目标已在位就算成功
  mv -f "$tmp" "$bin" 2>/dev/null || [ -x "$bin" ] || fail "cannot move the binary into $bin"
  rm -f "$tmp"
  trap - EXIT HUP INT TERM

  # 只删 bin/ 下比当前旧的版本目录：升级后还开着的旧会话会重下旧版，不能反过来删掉新版、来回重下。
  # 删不掉（Windows 上正被运行）就留到下次
  for old in "$root"/*; do
    [ -d "$old" ] || continue
    older_than_pinned "${old##*/}" || continue
    rm -rf "$old" 2>/dev/null
  done
}

# $1 是否比钉住的版本旧：只比 X.Y.Z 三段数字，三段相同（含预发布后缀不同）算不旧
older_than_pinned() {
  awk -v a="$1" -v b="$CVOX_CORE_VERSION" 'BEGIN {
    split(a, x, "."); split(b, y, ".")
    for (i = 1; i <= 3; i++) {
      if (x[i] + 0 < y[i] + 0) exit 0
      if (x[i] + 0 > y[i] + 0) exit 1
    }
    exit 1
  }'
}

[ -f "$bin" ] && [ -x "$bin" ] || install_core

# 不用 exec：二进制跑不起来时 exec 会让 sh 以 126/127 退出。core 总是以 0 退出，非 0 就是没跑起来或被杀
if [ "$mode" = notify ]; then
  "$bin" notify || fail "cvox-core exited with status $?: $bin"
fi
exit 0
