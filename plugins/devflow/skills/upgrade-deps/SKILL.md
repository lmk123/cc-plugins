---
name: upgrade-deps
description: 把 pnpm 项目里 package.json 的依赖全部升级到最新版本，连同全局 pnpm、项目里钉的 pnpm 版本，以及依赖用到的浏览器一起升级
argument-hint: "[可选：补充说明，例如跳过某些包、只升级某个子包]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git diff:*)
  - Bash(git log:*)
  - Bash(git ls-files:*)
  - Bash(git grep:*)
  - Bash(ls:*)
  - Bash(which -a pnpm)
  - Bash(command -v:*)
  - Bash(realpath:*)
  - Bash(printenv:*)
  - Bash(cd /tmp)
  - Bash(pnpm --version)
  - Bash(pnpm outdated:*)
  - Bash(pnpm view:*)
  - Bash(pnpm list:*)
  - Bash(pnpm why:*)
  - Bash(pnpm update:*)
  - Bash(pnpm install:*)
  - Bash(pnpm self-update)
  - Bash(pnpm exec playwright install:*)
  - Bash(pnpm exec puppeteer browsers install:*)
  - Bash(pnpm exec cypress install)
  - Bash(pnpm exec cypress verify)
  - Bash(pnpm --filter * exec playwright install:*)
  - Bash(pnpm --filter * exec puppeteer browsers install:*)
  - Bash(pnpm --filter * exec cypress install)
  - Bash(pnpm --filter * exec cypress verify)
  - Bash(pnpm dlx playwright@* install:*)
  - Bash(npm view:*)
  - Bash(npm root -g)
  - Bash(npm install -g pnpm@latest)
  - Bash(npm install -g corepack@latest)
  - Bash(corepack install -g pnpm@latest)
  - Bash(volta install pnpm@latest)
  - Bash(printf:*)
  - Bash(base64 -d)
  - Bash(base64 -D)
  - Bash(od -An -v -tx1)
  - Bash(tr -d:*)
  - Bash(brew --prefix)
  - Bash(brew list:*)
  - Bash(brew info:*)
  - Bash(brew upgrade pnpm)
  - Bash(brew upgrade --cask --greedy:*)
  - Bash(defaults read:*)
  - Bash(curl -s https://versionhistory.googleapis.com/v1/chrome/platforms/mac/channels/stable/versions)
  - Bash(curl -s https://product-details.mozilla.org/1.0/firefox_versions.json)
---

# 升级依赖、pnpm 和浏览器

用户输入 `/devflow:upgrade-deps` 就是同意：全局 pnpm 升级到最新、项目里钉的 pnpm 版本跟着改、`package.json` 里的依赖全部升到最新（包括跨大版本）、依赖用到的浏览器升到最新。这些都不用再问。**不提交、不推送**，改动留在工作区给用户看。

调用参数：`$ARGUMENTS`（可能为空）。里面要求跳过某些包、只升级某个子包、或者别的特别要求，以它为准。

顺序固定：先 pnpm，再依赖，再浏览器，最后验证。pnpm 放在最前面，是为了让锁文件由新版 pnpm 生成；浏览器放在依赖后面，是因为 Playwright 这类包的浏览器版本由包的版本决定。

## 1. 摸清现状

```bash
git status --short --branch
git ls-files 'package.json' '*/package.json' 'pnpm-workspace.yaml' 'pnpm-lock.yaml' 'package-lock.json' 'npm-shrinkwrap.json' 'yarn.lock' 'bun.lock' 'bun.lockb'
```

- 不是 git 仓库：照常做，汇报时说明没法用 git 对比改动。下文所有用 `git ls-files` / `git grep` 找文件的地方，改用 `find . -name node_modules -prune -o -name <文件名> -print` 这类写法（要排除 `node_modules`），不能因为 git 命令失败就当作没有这些文件。`find` 能带 `-delete`、`-exec`，所以没放进 `allowed-tools`，这时弹权限确认是有意的。
- 任何一个 `package.json`（根目录和 workspace 里每个子包的都算）、`pnpm-lock.yaml`、`pnpm-workspace.yaml` 有未提交的改动：告诉用户升级会和这些改动混在一起，问要不要继续。第 2.2 步还可能改 CI 配置、Dockerfile 这些文件，到时候改之前再单独看；别的文件有改动不用管。
- 没有 `pnpm-lock.yaml`，`packageManager` 也不是 `pnpm@…`，而是有别的包管理器的锁文件（`package-lock.json`、`npm-shrinkwrap.json`、`yarn.lock`、`bun.lock`、`bun.lockb`）：告诉用户这个 skill 只管 pnpm 项目，停下。
- 没有 `pnpm-lock.yaml`，`packageManager` 也不是 `pnpm@…`，`git ls-files` 里也看不到任何锁文件：先用 `ls -a` 看根目录有没有没被 git 跟踪的锁文件（有些项目把锁文件写进了 `.gitignore`），有别的包管理器的就按上一条停下；什么锁文件都没有，就问用户这是不是 pnpm 项目，确认了再继续，否则后面的 `pnpm update` 会新建一个 `pnpm-lock.yaml`，等于悄悄换了包管理器。
- 有 `pnpm-workspace.yaml` 就是 workspace（monorepo）。记下它的 `packages`，以及有没有 `catalog:` / `catalogs:`，后面要用。

在项目根目录记下升级前的状态，汇报时要对比：

```bash
pnpm outdated -r
```

（非 workspace 去掉 `-r`。有过期的包时这条命令退出码不为 0，不是出错。）

pnpm 的参数随版本变化，下面写到的参数不确定时先看 `pnpm <命令> --help`，以帮助为准。

## 2. 升级 pnpm

### 2.1 全局 pnpm

最新版本以 npm registry 的 `latest` 为准：

```bash
npm view pnpm version
```

（没装 npm 就用 `pnpm view pnpm version`。）

找出正在用的 pnpm 是怎么装的：

```bash
which -a pnpm
command -v pnpm
```

再把 `command -v pnpm` 输出的路径原样写进 `realpath <路径>` 单独跑，不要写成 `realpath "$(command -v pnpm)"`：`$(…)` 匹配不上 `allowed-tools`，会弹权限确认。没有 `realpath` 命令（macOS 13 之前）就用 `ls -l <路径>` 顺着符号链接一层层看到最终文件。

`command -v pnpm` 什么都没输出时，先看官方脚本装的 pnpm 在不在。目录是 `$PNPM_HOME`，没设就用默认的 `~/Library/pnpm`（Linux 是 `~/.local/share/pnpm`）；可执行文件不同版本放的位置不一样，`<目录>/pnpm` 和 `<目录>/bin/pnpm` 都要用 `ls` 看。在的话说明 shell 的 `PATH` 没跟上（比如用户刚换了安装方式），后面用这个完整路径代替 `pnpm`，汇报时提醒用户重开终端；也不在就告诉用户没找到 pnpm，停下。

在项目里跑 `pnpm --version`，看到的可能是 `packageManager` 钉的版本（pnpm 会自动切到那个版本），不是全局装的那个。要看全局版本，到项目外面跑：`cd /tmp && pnpm --version`。下面所有全局升级命令也都这样在项目外跑（`cd /tmp && <命令>`），免得 pnpm 顺手改了项目的 `packageManager`。不要写成 `(cd "$(mktemp -d)" && …)`：括号和 `$(…)` 匹配不上 `allowed-tools`，每次都会弹权限确认。

按 `realpath` 的结果判断安装方式，用对应的方式升级：

| 判断依据 | 安装方式 | 升级命令 |
| --- | --- | --- |
| 路径在 `$(brew --prefix)/Cellar/pnpm/` 下，`brew list --formula pnpm` 成功 | Homebrew | `brew upgrade pnpm` |
| 路径里有 `corepack` | Corepack | `corepack install -g pnpm@latest` |
| 路径在 `$(npm root -g)` 下 | npm 全局包 | `npm install -g pnpm@latest` |
| 路径在 `$PNPM_HOME` 下（macOS 默认 `~/Library/pnpm`，Linux 默认 `~/.local/share/pnpm`） | 官方安装脚本 | `pnpm self-update` |
| `which -a` 给出的原始路径（不解析符号链接）在 `~/.volta/bin` 下。Volta 的 shim 是符号链接，`realpath` 可能指到 brew 装的 `volta-shim`，所以这一行不看 `realpath` | Volta | `volta install pnpm@latest`，直接在用户现有的环境里跑，**不要**临时加 `VOLTA_FEATURE_PNPM=1`。Volta 按这个变量决定把 pnpm 当专用工具管还是当普通全局包管，用户 shell 里设没设（`printenv VOLTA_FEATURE_PNPM`）决定了实际跑的是哪一份；临时加上会装进用户平时用不到的那一份，升级等于没做 |

- 对不上上面任何一种（mise、asdf、nix 等）：告诉用户识别到的路径和你打算用的命令，问过再升级。
- `which -a` 列出不止一个、而且 `realpath` 指向不同的安装：只升级排在第一个、正在生效的那个，汇报时提醒用户还有哪些被遮住的旧安装。
- Corepack 报 `Cannot find matching keyid` 之类的签名校验错误：是 Node 自带的旧版 Corepack（0.31 之前）不认 npm registry 轮换后的签名密钥。先 `cd /tmp && npm install -g corepack@latest` 把 Corepack 升上去，再重跑 `corepack install -g pnpm@latest`。**不要**用 `COREPACK_INTEGRITY_KEYS=0` 之类的办法关掉签名校验。升级 Corepack 也失败（比如没装 npm），照实汇报，停在这一步不要换别的方式装 pnpm，第 2.2 步也先不改 `packageManager`，问用户怎么办。
- Homebrew 的 formula 可能比 npm 晚几天：`brew upgrade pnpm` 之后版本仍低于 `npm view` 的结果，照实汇报「brew 还没跟上」，**不要**换别的方式装，用户要的就是用 brew 管。

升级完再在项目外跑一次 `pnpm --version` 确认。

### 2.2 项目里钉的 pnpm 版本

把所有被 git 跟踪的 `package.json`（workspace 里每个子包都看）里写了 pnpm 版本的地方升级到 2.1 查到的最新版本。只改原本就写了的，没写的不要加：

- `packageManager`：`pnpm@<版本>` 改成新版本。原来带 `+sha512.<hex>` 哈希的，要换成新版本的哈希，不能留旧哈希：

  ```bash
  npm view pnpm@<新版本> dist.integrity
  ```

  得到 `sha512-<base64>`，转成十六进制：`printf '%s' '<base64>' | base64 -d | od -An -v -tx1 | tr -d ' \n'`（`<base64>` 不含 `sha512-` 前缀；`od` 是 POSIX 自带的，精简 Linux 容器里也有，不用依赖随 vim 发的 `xxd`；`-v` 不能省，否则连续重复的字节会被折叠成 `*`；macOS 13 之前自带的 `base64` 不认 `-d`，报 invalid option 时换成 `base64 -D`），结果应是 128 个十六进制字符，不是就说明没转对，不要写进去，写成 `pnpm@<新版本>+sha512.<hex>`。原来带的是别的算法（`sha256.`、`sha1.` 等）就换成同样的写法，算不出来就去掉哈希，汇报时说明。
- `devEngines.packageManager`（`name` 是 `pnpm` 的那项）的 `version`。
- `volta.pnpm`。Volta 在项目里会强制用这里钉的版本，不改的话项目里跑的还是旧 pnpm，锁文件也由它生成。`volta` 里有 `extends` 的，顺着它指向的 JSON 文件找 `volta.pnpm`，一起改。
- `engines.pnpm`。它是对正在运行的 pnpm 的要求，pnpm 不会因为它自动换版本，所以版本号不能高于实际会运行的 pnpm：项目里有 `packageManager` / `devEngines.packageManager` / `volta.pnpm` 时会切到那个版本，按它们的新版本算；都没有时按 2.1 升级后全局 pnpm 的实际版本算（brew 没跟上时就是 brew 的版本，不是 `npm view` 的最新版）。否则后面的 `pnpm update` / `pnpm install` 会报 `ERR_PNPM_UNSUPPORTED_ENGINE`。

精确版本直接换成新版本；`^`、`~` 保留原来的写法，只换版本号，例如 `^9.15.0` → `^<新版本>`。`>=9` 这类只写了下限的范围不改：它声明的是最低支持版本，抬高会把还在用旧 pnpm 的协作者和 CI 挡在外面，在汇报里列出来让用户决定。

pnpm 版本还常钉在别处，和 `packageManager` 不一致时 CI 会报错（`pnpm/action-setup` 同时给了 `version` 和 `packageManager` 且不相同就会失败）。用 `git grep -n pnpm -- <pathspec…>` 找下面这些，写了具体 pnpm 版本的一起改。monorepo 里这些文件常放在子目录（比如 `apps/api/Dockerfile`），pathspec 要照下面的写法以 `*` 开头：git 默认的 pathspec 里 `*` 能跨过 `/`，`'*Dockerfile*'` 同时匹配根目录和子目录；只写 `'Dockerfile*'` 只匹配根目录，写成 `'**/Dockerfile*'` 又会漏掉根目录的。

- `'.github/workflows/*.yml'`、`'.github/workflows/*.yaml'`，以及 composite action `'.github/actions/*action.yml'`、`'.github/actions/*action.yaml'`：`pnpm/action-setup` 的 `version`
- `'*.tool-versions'`、`'*mise.toml'`（也匹配 `.mise.toml`）里的 `pnpm`
- `'*Dockerfile*'`、`'*.dockerfile'` 里的 `corepack prepare pnpm@…`、`corepack install -g pnpm@…`、`npm i -g pnpm@…`

这些文件改之前先 `git status --short -- <文件>` 看一眼，有未提交的改动就和第 1 步一样，先告诉用户会混在一起，问要不要继续。

改完在项目里跑 `pnpm --version`，应当显示新版本。

## 3. 升级依赖

在项目根目录：

```bash
pnpm update --latest -r
```

（非 workspace 去掉 `-r`。参数里要求跳过某些包，用 `pnpm update --latest -r '!<包名>'` 这类排除写法，或者只列要升级的包，具体写法以 `pnpm update --help` 为准。）

`--latest` 会把 `dependencies`、`devDependencies`、`optionalDependencies` 都升到最新，并按原来的写法（`^`、`~`、精确版本）改写 `package.json`。跑完逐项核对：

- **workspace 依赖**：`workspace:` 开头的版本必须原样不变。被改成了 registry 上的版本号就改回去。
- **catalog**：子包 `package.json` 里 `catalog:` / `catalog:<名字>` 开头的版本也必须原样不变。有的 pnpm 版本会把它改写成具体版本号，这样子包就脱离了 catalog 管理：改回原来的 `catalog:` 写法，新版本写进 catalog。然后看 `pnpm-workspace.yaml` 里 catalog 的版本有没有跟着升。没升就用 `pnpm view <包> version` 查到最新版，按原写法改进 `pnpm-workspace.yaml`，再 `pnpm install`。参数里要求跳过的包不改；catalog 里的 `@types/node` 按下一条处理，不要直接改成最新。
- **`@types/node`**：它要跟项目实际运行的 Node 大版本走，升到这个大版本里的最新版，不要越过它。按这个顺序找 Node 版本：
  1. 写了具体版本的：`.nvmrc`、`.node-version`、`.tool-versions` / `mise.toml` 里的 `node`、`volta.node`、CI 里 `setup-node` 的 `node-version`、`Dockerfile` 的 `FROM node:<版本>`。这几处大版本不一致（比如 CI 跑一组矩阵）时取最低的那个，类型才不会用到低版本没有的 API。
  2. 只有 `engines.node`：取它允许的最低大版本，例如 `>=18` 取 18、`^20.10 || >=22` 取 20。
  3. 都没有：才升到最新。

  汇报时说明按哪个文件定的大版本。
- **不升的**：`peerDependencies` 是兼容范围声明，不改；git、`file:`、`link:`、tarball URL 这类依赖不改；`pnpm.overrides`、`overrides`、`resolutions` 不改。这些都在汇报里列出来，让用户自己决定。

然后再查一遍：

```bash
pnpm outdated -r
```

除了上面说的不升的那几类、停在 Node 大版本里的 `@types/node`、参数里要求跳过的包，应当没有剩下的。还有剩的，看是什么原因（比如 catalog 漏了），能补就补上；补的时候同样跳过上面这几类。

留意 `pnpm install` / `pnpm update` 输出里的：

- **peer dependency 警告**：新冒出来的记下，汇报时列出（常见于一个包升了大版本，但依赖它的插件还没跟上）。
- **被忽略的构建脚本**（`Ignored build scripts` 之类）：新加进来的包需要跑 postinstall 时 pnpm 默认不跑。列给用户，不要自己去改 `onlyBuiltDependencies` / `allowBuilds` 之类的配置；第 4 步要用的浏览器下载会单独跑命令，不靠 postinstall。

## 4. 升级依赖用到的浏览器

先找出哪些依赖要用浏览器。逐个看 workspace 里各个 `package.json` 的依赖，对照下面的表；表里没有、但看名字或 README 像是要启动浏览器的（测试运行器、截图、爬虫、浏览器扩展开发工具），用 `pnpm view <包> readme` 或包 CLI 的 `--help` 确认。

浏览器有两种来源，升级方式不同：

**包自己下载、版本跟着包走的**：包升级后，跑它的安装命令下载配套版本。在依赖它的那个子包目录里跑（workspace 用 `pnpm --filter <子包> exec …`）。

| 包 | 命令 |
| --- | --- |
| `playwright`、`@playwright/test`、`@vitest/browser-playwright`，以及用 playwright 做 provider 的 `@vitest/browser`（Vitest 3 及更早） | `pnpm exec playwright install <浏览器…>`，浏览器按 `playwright.config.*` 里 `projects` 用到的写（`chromium`、`firefox`、`webkit`；Vitest 看 `vitest.config.*` 里 `browser.instances` 的 `browser`），看不出来就不写，装默认全套。**不要**加 `--with-deps`：它会调用 `sudo` 装系统依赖，这里输不了密码。Linux 上缺系统依赖时，把 `sudo pnpm exec playwright install-deps <浏览器…>` 交给用户自己跑（当前已经是 root，比如在容器里，才自己加 `--with-deps`）。`pnpm exec` 只找得到这个子包**直接**依赖的命令：`playwright` 只是间接依赖（比如只装了 `@vitest/browser-playwright`）时会报找不到 `playwright`，这时用 `pnpm why -r playwright` 查出它在这个子包里实际装的版本（不带 `-r` 在 workspace 根目录只看根目录自己的依赖，子包里的间接依赖查不到；输出里有多个版本时取这个子包对应的那个），改跑 `pnpm dlx playwright@<这个版本> install <浏览器…>`；版本必须和项目里的一致，浏览器才配得上，不要为此往 `package.json` 里加依赖 |
| `puppeteer` | `pnpm exec puppeteer browsers install chrome`；代码里用了 `headless: 'shell'` 的再装 `chrome-headless-shell` |
| `cypress` | `pnpm exec cypress install`，再 `pnpm exec cypress verify` |

**用系统里装的浏览器的**：比如 `extension`（Extension.js，启动 Chrome / Edge / Firefox）、`web-ext`（Firefox）、`selenium-webdriver`、`webdriverio` / `@wdio/*`、`@vitest/browser-webdriverio`、`karma-*-launcher`、`chrome-launcher`、`lighthouse`、`testcafe`。先确认用到的是哪几个浏览器：看 `scripts` 里的 `--browser` 之类参数和工具的配置文件（例如 `extension.config.*`），没指定就是工具的默认浏览器（通常是 Chrome）。如果工具的 `--help` 里有自己下载浏览器的命令，按上一种处理。

系统浏览器在 macOS 上这样升级：

1. 看是不是 Homebrew 装的：`brew list --cask <cask>`（`google-chrome`、`microsoft-edge`、`firefox`，用 beta / dev 版的对应 `google-chrome@beta` 等）。
2. 是的话 `brew upgrade --cask --greedy <cask>`。这几个浏览器会自动更新，brew 默认跳过它们，所以要带 `--greedy`。浏览器正开着也能升级，**不要**替用户关掉浏览器，汇报时提醒重启浏览器才会生效。
3. 不是 brew 装的（直接拖进「应用程序」的）：没法在命令行里升级。读出当前版本（`defaults read "/Applications/Google Chrome.app/Contents/Info" CFBundleShortVersionString`，其他浏览器换应用名），和最新稳定版比较：
   - Chrome：`curl -s https://versionhistory.googleapis.com/v1/chrome/platforms/mac/channels/stable/versions` 的第一个 `version`
   - Firefox：`curl -s https://product-details.mozilla.org/1.0/firefox_versions.json` 的 `LATEST_FIREFOX_VERSION`
   - Edge：`brew info --cask microsoft-edge` 里的版本（装了 brew 的话）

   落后了就告诉用户去浏览器的「关于」页面更新。不要用 `brew install --cask --force` 去覆盖用户自己装的浏览器。

不是 macOS 的话，按系统的包管理器升级（Linux 上通常是 `apt` / `dnf`，要 sudo 的命令交给用户自己跑）。

项目里没有任何依赖要用浏览器，就跳过这一步，汇报时说一句。

## 5. 验证

看根目录和各子包 `package.json` 的 `scripts`，跑类型检查、lint、单元测试、构建这几类（名字通常是 `typecheck` / `type-check` / `tsc`、`lint`、`test`、`build`、`check`）。workspace 用 `pnpm -r run <script>` 跑子包，或者项目用 turbo / nx 时用它们的命令。`pnpm -r run` 默认不包含 workspace 根目录，根目录 `package.json` 里的同类脚本要在根目录单独 `pnpm run <script>`；根目录脚本本身就是 `pnpm -r …` 这种转发到子包的，跑它就够了，不要再重复跑子包。不要跑 `dev`、`start`、`deploy`、`release`、`publish` 这类会起服务或往外发东西的脚本。脚本名因项目而异，所以 `pnpm run` 没放进 `allowed-tools`，跑的时候弹权限确认是有意的，正好让用户看一眼要跑什么。耗时长的放到后台跑。

e2e 测试（Playwright、Cypress 等）如果就在上面这些脚本里，照跑，正好验证新浏览器；单独的 e2e 脚本要起服务、耗时长，不跑，汇报时告诉用户可以自己跑哪条命令。

有失败的：

- 从报错判断是不是升级引起的（报错指向升级了大版本的包、API 改名、类型变了等），对应到具体的包，查它的 changelog / release notes 里的 breaking changes（`pnpm view <包> repository.url` 找仓库）。
- 把失败的脚本、关键报错、你判断的原因包和它的版本变化列给用户，问要修代码适配新版本，还是把那个包退回原来的大版本（`pnpm update <包>@<原大版本> -r`）。用户决定后再动手，不要自己改业务代码，也不要自己回退。
- 看不出是升级引起的（比如报错和升级的包毫无关系），照实说可能是升级前就有的问题。

## 6. 汇报

不提交。几句话加几张表说清：

- **pnpm**：安装方式、全局版本从几升到几（brew 没跟上最新的照实说）；项目里改了哪些地方的版本号（`packageManager`、CI 等）。
- **依赖**：跨大版本升级的逐个列出（包名、旧版本 → 新版本、在哪些子包）；小版本和补丁升级只给个数，不用逐个列。
- **浏览器**：哪些包用了什么浏览器、怎么升级的、升到几；没法自动升级的、需要重启浏览器的提醒用户。
- **没升的和要注意的**：`peerDependencies`、overrides、git 依赖等没动的；`@types/node` 停在哪个大版本；新的 peer 警告；被忽略的构建脚本。
- **验证结果**：跑了哪些脚本、通过还是失败；没跑的 e2e 给出命令。

最后提醒用户改动都在工作区里，看过 `git diff` 没问题再自己提交。
