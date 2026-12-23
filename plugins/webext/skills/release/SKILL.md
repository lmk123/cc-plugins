---
name: release
description: 发布浏览器扩展的新版本：升版本号、跑检查、打包、打 tag 并创建 GitHub release，再通过专用 Chrome profile 把软件包、商品详情、截图和隐私权表单提交到 Chrome 网上应用店审核，提交后下载商店签名的 crx 附到 release；项目特有的信息记在项目的 .claude/webext-release.md
argument-hint: "[可选：版本号，或补充说明，例如只提交商店、不打 tag]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git log:*)
  - Bash(git describe:*)
  - Bash(git tag --list:*)
  - Bash(git grep -n '"version"' -- ':!*package-lock.json')
  - Bash(git diff:*)
  - Bash(git remote -v)
  - Bash(gh release list:*)
  - Bash(gh release view:*)
  - Bash(unzip -l:*)
  - Bash(unzip -p:*)
  - Bash(file:*)
  - Bash(curl -s http://127.0.0.1:9222/json/version)
  - Bash(pgrep -f:*)
  - Bash(claude mcp list)
  - Bash(claude mcp get:*)
  - mcp__plugin_webext_chrome-webstore__list_pages
  - mcp__plugin_webext_chrome-webstore__select_page
  - mcp__plugin_webext_chrome-webstore__take_snapshot
  - mcp__plugin_webext_chrome-webstore__take_screenshot
  - mcp__plugin_webext_chrome-webstore__wait_for
---

# 发布浏览器扩展

整个流程分两段：仓库内（版本号、检查、打包、tag、GitHub release），以及 Chrome 网上应用店开发者后台（上传、更新详情、提交审核、下载签名的 crx）。

调用参数可以为空。Claude Code 取 `$ARGUMENTS`，Codex 取用户本次主动调用 `$webext:release` 时附带的文字。写了版本号就用它；写了只做其中一段的（例如只提交商店），跳过另一段。说了不打 tag 的，第 2 段第 5 步只提交、推送（开 PR 的照样开 PR），第 6 步的 GitHub release 和后面附 crx、改 release notes 的步骤都跳过：`gh release create` 遇到不存在的 tag 会直接在远程建一个。

只做商店那段时也跳过第 1 段，不问版本号：要提交的就是 manifest 里现在的版本。先用 `git describe --exact-match --tags` 确认 HEAD 正是这个版本的 tag、`git status` 确认工作区干净（第 0 段起草、改过或删掉的发布相关文件除外），再照配置重新打包（第 2 段第 3 步），用 `unzip -p <zip> manifest.json | grep '"version"'` 核对是这个版本号。不要直接用已有的 zip：平时开发跑打包命令也会生成同样版本号的 zip，里面可能带着 tag 之后的改动。HEAD 不在这个 tag 上的停下问用户，不要把 tag 之后的改动当成这个版本打包提交。

在 Codex 中，下文的 `/webext:store-assets` 指 `$webext:store-assets`，scratchpad 用仓库外的临时目录。检查命令等到成功退出才继续。按当前权限设置执行，Claude Code 的 `allowed-tools` 不提供授权。推送、发布、上传或提交前，用户尚未明确同意的操作先征求确认。

## 0. 读项目配置

项目特有的信息（版本号所在文件、检查和打包命令、商品 ID、各语言的说明和截图、隐私权答案……）记在项目根目录的 `.claude/webext-release.md`，以它为准；下文说「照配置」的地方都指它。

- 没有这个文件（第一次在这个项目里用），文件里还留着模板的 `<…>` 占位（`/webext:store-assets` 只填商店材料那几项），或者记了说明文件、隐私权答案却没有「商店材料目录」（旧版模板没有这一项）：照模板起草或补全。Claude Code 读 `${CLAUDE_PLUGIN_ROOT}/references/release-config.md`，Codex 从本 SKILL.md 所在目录读 [同一模板](../../references/release-config.md)。
  - 能从仓库里查到的自己填：`git grep -n '"version"' -- ':!*package-lock.json'` 找版本号所在文件（package-lock.json 里每个依赖都有 version，要排除掉），`package.json` 的 `scripts` 和 AGENTS.md、CLAUDE.md 里的检查、打包命令，`git tag --list` 和 `gh release list` 看过去的 tag 和 release 怎么写，仓库里已有的商店文案、截图和隐私权答案，以及它们所在的目录（商店材料目录）。
  - 项目里已有别的发布说明（项目自己的 release skill、AGENTS.md 或 CLAUDE.md 里的发布一节）：从那里搬，搬完问用户要不要删掉原来那份，避免两份不一致。
  - 查不到的（发版提交直接推到默认分支还是开 PR、隐私权答案在哪）列出来问用户。仓库里没有商店说明、截图或隐私权答案的，告诉用户可以先用 `/webext:store-assets` 生成。发布者 ID 和商品 ID 可以先空着，等第 3 段「打开专用 profile」第 6 步打开后台时再定、写回配置。
  - 起草好给用户过目，随这次的发版提交一起提交。
- 配置里有、仓库里已经对不上的（文件改了名、多了语言），先改配置再往下走。
- 配置里写了「Chrome profile 目录」的（旧版模板有这一项），删掉这一行：所有项目共用同一个 profile，见第 3 段。写的不是共用的那个目录的，告诉用户原来的目录以后不用了，第一次要在共用 profile 里重新登录。
- 这次要做第 3 段的，读完配置就先把后台打开、查一遍，再动仓库：照第 3 段「打开专用 profile」的 1 到 6 步选定 chrome-devtools-mcp 服务器、打开后台、确认账号和商品，再照第 6 步的地址模板打开 `edit/status` 看状态（见那一节最后一段）。MCP 不可用、第 6 步停下的、上一版还在待审核或通过了还没发布的，都在这里停下（仓库还没动），不要等打完 tag、建完 release 才发现。顺便记下商店里现在的版本号，第 1 段选的版本号要比它大。

## 1. 检查仓库、问版本号

先确认仓库状态，参数里已经给了版本号的也要做：`git status` 工作区干净（第 0 段起草、改过或删掉的发布相关文件除外，它们随发版提交一起提交），当前在配置写的默认分支上。有没提交的改动会被打进包里，和 tag 对不上。不满足就停下问用户。

- **版本号**：看 `git log <上一个 tag>..HEAD`。有新功能升次版本号，只有修复升修订号，把建议列出来让用户选。Chrome 的 `version` 只能是 1 到 4 段用点分隔的整数（不能带 `-beta` 这类后缀），而且必须比商店里现在的版本大，否则上传会被拒。

## 2. 仓库内

1. **版本号**：照配置把列出的文件一起改（manifest 里有 `version_name` 的也改，下面的 grep 查不到它），再用 `git grep -n '"version"' -- ':!*package-lock.json'` 核对没有漏的。有 package-lock.json 的，根包的版本也跟着改，顶层的 `version` 和 `packages[""].version` 两处都要改。
2. **检查**：跑配置里的检查命令，要跑两分钟以上的放后台。有失败就停下告诉用户，不带着失败往下发。
3. **打包**：先删掉上一次的商店图片输出目录（防止旧截图混进来），再跑配置里的打包命令；商店图片另有生成命令的，接着跑它。
   - `unzip -l <zip>` 确认 `manifest.json` 在 zip 根目录，`unzip -p <zip> manifest.json | grep '"version"'` 确认是新版本号。
   - 同一份 `unzip -l` 里也不能有配置里「商店材料目录」下的文件。zip 里的路径从被打包的目录算起，例如材料目录 `extension/store/` 在打包 `extension/` 时是 zip 里的 `store/…`。有的话停下告诉用户：它们会随包传到商店，补救办法见 `/webext:store-assets` 第 0 段「材料放哪」（把材料目录挪到被打包的目录外面，或在打包命令里排除它）。照用户定的改好后重新打包，再从这一步查起。
4. **其他浏览器的包**（配置里有的）：照配置打包，作为 release 附件。
5. **提交、打 tag、推送**：照配置的提交信息和 tag 格式提交，`git tag -a <tag> -m "<tag 说明>"`，再 `git push --atomic <远程> <分支> <tag>`（分支被拒时 tag 也不推上去）；被拒（多半是本地默认分支落后于远程）就停下告诉用户，不要强推：tag 还只在本地，可以 `git tag -d <tag>` 删掉，更新分支后从第 1 段重来。配置写的是开 PR 的，从默认分支切一个新分支提交、推送并开 PR。等用户合并后切回默认分支、`git pull --ff-only`（只 fetch 的话本地默认分支还停在发版前），在合并进来的那个提交上打 tag，再 `git push <远程> <tag>`。合并前默认分支又多了别的提交时，tag 会比已打好的包多出那些改动，自用仓库罕见，有意不再重新打包。
6. **GitHub release**（项目用 GitHub release 的）：先在 scratchpad 里写好 release notes，再 `gh release create <tag> --title "<标题>" --notes-file <notes> <附件>`。格式照配置，配置没写就照上一个 release（`gh release view <上一个 tag>`）。
   - 新增权限要专门说明：更新时浏览器会要求用户确认新权限。
   - 写上商店链接 `https://chromewebstore.google.com/detail/<商品 ID>`。这时还没提交审核，先不写「正在审核」，第 3 段提交成功后在第 4 段补上。

## 3. Chrome 网上应用店

### 打开专用 profile

后台要登录 Google 账号，内置浏览器里打不开；Chrome 也不允许给默认 profile 开远程调试端口。所以用一个专用 profile 开远程调试，再通过 chrome-devtools-mcp 操作。下文的 `list_pages`、`select_page`、`new_page`、`click`、`fill`、`upload_file`、`evaluate_script`、`take_snapshot` 都是第 1 步选定的那个服务器的工具。

1. 选定 MCP 服务器。优先用插件自带的 `chrome-webstore`，它连 `http://127.0.0.1:9222`。按客户端找工具，选定后全程只用同一台服务器。
   - **Codex**：在当前会话的 MCP 工具里按服务器和操作名查找（如 `chrome-webstore` 的 `list_pages`），使用实际暴露的工具名。用 `codex mcp get chrome-webstore --json` 核对启用状态和 `transport.args`。同名配置可能来自项目，仍须核对以下连接条件。插件这份不可用时，用 `codex mcp list --json` 找其他已启用的 chrome-devtools-mcp，确认本会话也能调用。只看服务器名、命令和参数，不输出环境变量。不用 Claude 的 ToolSearch 或 `claude mcp`。
   - **Claude Code**：在 `/mcp` 里叫 `plugin:webext:chrome-webstore`，工具名是 `mcp__plugin_webext_chrome-webstore__<工具>`。会话刚开始时服务器可能还在连接，先用 ToolSearch 搜 `mcp__plugin_webext_chrome-webstore__list_pages` 等它连上。一直等不到的（关掉了、连不上、被当成重复），用 `claude mcp list`、`claude mcp get <服务器名>` 找其他 chrome-devtools-mcp，工具名是 `mcp__<服务器名>__<工具>`，同样先用 ToolSearch 等它连上。
   - **两端都要核对连接**：
     - 只有带 `--browser-url`（也写作 `--browserUrl`、`-u`）、地址是本机（`127.0.0.1` 或 `localhost`）的能用：它连本机已经开着调试端口的 Chrome。从地址里读出端口，下文的 `<端口>` 都指它。这样的有多个，优先端口上已经跑着共用 profile 的（第 3 步的第一条 pgrep），否则问用户用哪个。
     - 没带 `--browser-url` 的不能用，`--userDataDir` 指向共用 profile 的也不行：它自己启动的 Chrome 带 puppeteer 的默认参数 `--use-mock-keychain`，读不出共用 profile 里的登录，还会把它清掉，各项目都得重新登录。
   - 一个能用的都没有：在第 0 段停下，不提交、不打 tag，已起草的配置留到下次。Claude Code 提示在 `/mcp` 里打开 `plugin:webext:chrome-webstore`，Codex 提示检查 webext 插件和 `chrome-webstore` 的启动错误，修好后新开会话再调用。

2. profile 目录固定用 `$HOME/.cache/chrome-web-store-profile`，所有项目共用，用户登录一次各项目都能用，不要按项目另开。下面的命令都把它放在双引号里，写成 `$HOME` 不要写成 `~`：引号里的 `~` 不会展开，Chrome 会拿到字面上的 `~` 路径。
3. 看端口有没有被占：`curl -s http://127.0.0.1:<端口>/json/version` 有输出，再用 `pgrep -f -- "--remote-debugging-port=<端口> --user-data-dir=<profile 目录>"`（参数顺序和第 4 步的启动命令一致；不要用 `ps | grep`，grep 会匹配到它自己）看是不是之前照本 skill 启动的专用 profile：是就跳过第 4 步直接用；不是就请用户关掉占着端口的那个 Chrome，再往下走。
4. 用这个 profile 目录启动 Chrome：

   ```bash
   open -na "Google Chrome" --args --remote-debugging-port=<端口> --user-data-dir="<profile 目录>" https://chrome.google.com/webstore/devconsole
   ```

5. 用 `curl -s http://127.0.0.1:<端口>/json/version` 等它起来（一直起不来，多半是这个 profile 已经被一个没开这个端口的 Chrome 窗口打开着，新进程把参数交给它就退出了：请用户关掉那个窗口再启动一次），再用 `list_pages` 列出页面、`select_page` 选中后台那一页（没有就用 `new_page` 打开）。页面跳到了 `accounts.google.com` 的，**让用户自己在那个窗口里登录**，绝不代填账号、密码或验证码，用户说登录好了再继续。profile 会记住登录状态。
6. **确认账号和商品**。后台有没有这个商品只在这一步判断，下文不再另判。profile 是各项目共用的，登录着的可能是别的项目的 Google 账号。
   - 打开商品列表：配置里有发布者 ID 的打开 `https://chrome.google.com/webstore/devconsole/<发布者 ID>`，还没有的就看第 5 步那一页。在列表里找配置里的商品 ID；商品 ID 空着的，按扩展的名称（manifest 的 `name`；写成 `__MSG_xxx__` 的，到 `_locales/<default_locale>/messages.json` 里查）找，找到后给用户确认是它。配置里空着的 ID，点进这个商品后从地址栏读出来写回配置（列表页的地址里只有发布者 ID）。
   - 列表里没有的（提示没有权限、跳到了别的发布者也算），一律先当成账号不对：把当前登录的账号告诉用户，请用户**自己在那个窗口里**切换或添加账号（同一个账号下有多个发布者的，也可能要在后台切换发布者）。切好后就在用户切过去的那一页上再找一次；要重新打开列表的，带上这时地址栏里标识账号的参数（见下一条），不然又按默认账号打开。用户确认账号和发布者都没错、还是没有的（从没上架过），停下请用户先在后台新建商品：本 skill 只发布已有商品的新版本。
   - 找到后从地址栏读一次标识账号的参数（例如 `authuser=1`），没有就留空。下文自己拼的后台地址（编辑页、下载 crx 的链接）一律照这个模板：`https://chrome.google.com/webstore/<路径>`，账号参数不空的接在末尾（`<路径>` 里已经有 `?` 的用 `&` 接，没有的用 `?`；已经带着它的不重复加）。不带的话，登录了多个账号时会按默认账号打开。第一次照模板打开编辑页又提示没有权限、跳到别的发布者的，说明账号参数没读对：停下把这时的地址和找到商品时的地址栏给用户看，不要换着写法猜。

后台的编辑页是 `devconsole/<发布者 ID>/<商品 ID>/edit/{package,listing,privacy,distribution,status}`，完整地址照上面第 6 步的模板拼。同一个账号下可能还有别的扩展，只动配置里的那个商品。

第 0 段先看一次 `edit/status`，上传前再看一次：上一个版本还在「待审核」的，要先取消那次审核才能上传新的软件包。停下把状态告诉用户，由用户决定要不要取消，不要自己点「取消审核」。上一个版本已通过审核、还没发布的（设成手动发布时会出现），也停下告诉用户，问要不要先发布那一版。

### 操作要点

- 后台的文字跟着账号语言走。下面引号里写的是中文界面的文字，其他语言的照 `take_snapshot` 里对应的 role 和 aria-label 找。
- 按钮多数是 `div[role=button]`，不是 `<button>`。用 JS 点击时，先派发 `mousedown`、`mouseup` 再调 `.click()`，否则不起作用。用 `click` 点 snapshot 里的 uid 总是可靠的。
- 大段文字用 `fill` 填写，再用 `evaluate_script` 读 `textarea.value.length` 和结尾核对。
- 每改完一页（以及切换语言之前），都点“保存草稿”。看 `[aria-live]` 里出现“已成功保存内容”，或者等“保存草稿”按钮变灰。
- `take_snapshot`、`evaluate_script` 的 `filePath` 只能写在当前工作目录（仓库）里，写到 scratchpad 等外面的目录会被拒绝。写到被 gitignore 的构建输出目录下，用完删掉。

### 步骤

1. **文件包**（`edit/package`）：点“上传新的软件包”，对弹窗里“选择文件”的 uid 调用 `upload_file`，传入给 Chrome 的 zip。处理完成后会自动跳到商品详情页。回到这页确认草稿的版本号已经是新版本。
2. **商品详情**（`edit/listing`）：照配置里的语言逐个处理。语言下拉框默认显示默认语言。
   - 说明：填配置里该语言的说明文件，原样粘贴（商店不渲染 Markdown），然后保存草稿，再切下一个语言。配置里有、下拉框里还没有的语言，先在下拉框里添加。
   - 截图：默认语言的截图放“全球通用的屏幕截图”，其他语言的放该语言下的“以当地语言显示的屏幕截图”。
     - 删除截图：点 `[role=button][aria-label^="移除图片 屏幕截图"]`，会弹出确认框，点框里的“移除”。全球通用的截图在 `[data-is-global="true"]` 里，本地化的没有这个标记；只删要换的那一组。
     - 上传截图：对“全球通用的屏幕截图 * 将图片拖放到此处”或“以当地语言显示的屏幕截图 * 将图片拖放到此处”的 uid 调用 `upload_file`，**每次一张**，按编号顺序传。报 “could not accept the file” 通常是上一张还在处理：等这一组的“移除图片 屏幕截图”按钮数量到位再重传。
     - 传完截屏核对一遍顺序，然后保存草稿。
   - 宣传图块是全球通用的，只有图上的内容变了才需要换。
   - 隐私权答案文件里记了类别、官方网址、首页网址、支持网址的，和这页上的对不上就照着改，再保存草稿。
3. **隐私权**（`edit/privacy`）：对照配置里的隐私权答案逐项核对：单一用途、每个权限的理由、主机权限的理由、是否使用远程代码、数据使用的勾选和三条声明、隐私权政策网址。可以把页面上所有 textarea 的值用 `evaluate_script` 存成 json，再在本地逐条比对。
   - 这次 manifest 新增了权限的，后台会多出对应的理由栏：起草理由给用户确认，填好后写回项目里的答案文件。
   - 数据使用的勾选和声明是对商店的承诺，以项目里记的为准；没记的问用户，不要自己判断。
   - 改完保存草稿。
4. **提交**：点“提请审核”。这个按钮只在商品详情、隐私权等页的顶部，“文件包”页没有。
   - 确认框里“通过审核后自动发布”默认是勾选的。配置没写或写的是自动发布，就保持勾选；写了审核通过后手动发布的，取消勾选。再点“提交审核”。
   - 又弹出“发布将被推迟……深入审核”的（宽泛的主机权限等会触发）：配置里写明了这是预期的，就直接点“提请审核”；没写的把提示原文给用户看，问要不要继续。
   - 最后状态应显示“待审核”。
5. **下载商店签名的 crx**（提交后马上就能下，不用等审核通过）：
   - “文件包”页“草稿”一栏的“CRX 文件 → main.crx”链接（路径是 `download/<商品 ID>/revision/<修订号>/package/main/crx/3`，修订号从这个链接读）就是商店为这次提交签好的安装包，比上传的 zip 多出 `_metadata/`。链接要登录，所以照「打开专用 profile」第 6 步的模板拼出地址，在后台页里用 `evaluate_script` 带 `credentials: 'include'` 去 `fetch`，用 `FileReader.readAsDataURL` 把字节转成 base64（`String.fromCharCode(...bytes)` 遇到几百 KB 以上的文件会栈溢出），去掉结果开头到逗号为止的 `data:…;base64,` 前缀再返回，`filePath` 写到构建输出目录下的临时 json，再在本地解码成配置里写的 crx 文件名（没写就把 zip 文件名的 `.zip` 换成 `-chromewebstore.crx`，放在 zip 旁边），删掉临时 json。
   - 核对：文件头是 `Cr24`，`unzip -p <crx> manifest.json | grep '"version"'` 是新版本号（unzip 会警告开头有多余字节，不影响）。
   - 不要用公开下载地址 `clients2.google.com/service/update2/crx?...`：它不用登录，但只给已发布的版本，审核通过前拿到的还是旧版。
   - 项目用 GitHub release 的，`gh release upload <tag> <crx>` 附到 release；第 4 段改 release notes 时在安装一节加一句：这是经 Chrome 网上应用店签名的安装包。

### 常见卡点

- **“我为何无法提交？”提示无法访问首页网址或隐私权政策链接、连接超时**：托管这些页面的站点偶尔很慢或返回 5xx，可以用 `curl -s -o /dev/null -w '%{http_code} %{time_total}' <网址>` 确认。等一会儿，把网址原样重新填一遍，再保存草稿；重新加载商品详情页后，“提请审核”通常就能点了。

## 4. 收尾

- 项目用 GitHub release 的，更新 release notes：`--notes-file` 会整段替换，所以先用 `gh release view <tag> --json body --jq .body` 取出现在的内容写进 notes 文件，在它上面改，再 `gh release edit <tag> --notes-file <notes>`。提交审核成功的，注明这个版本正在 Chrome 网上应用店审核；附了商店签名 crx 的，在安装一节说明；还没有商店链接的一起补上。
- 过程中改了仓库文件（截图脚本、隐私权答案、`.claude/webext-release.md`），按项目规范检查后提交，再照配置推送（直接推到默认分支，或切分支开 PR）。这次发现配置缺了或过时的（新的深入审核原因、新加的语言），同一次提交里改掉。
- 告诉用户：商店状态（待审核、是否走深入审核）、release 地址和附件，以及这次没做的事（其他浏览器的商店没有自动上架，要手动上传）。
