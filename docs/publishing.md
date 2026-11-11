# 发布到 npm

本文是 `cattca` 这个包的**完整发布手册**，从本地校验到自动化发布。命令均在仓库根目录执行。

> 当前包名：`cattca`（无 scope）。发布前请再确认一次这个名字没有被别人占用。

## 0. 发布前检查清单

- [ ] `git status` 干净，改动已提交
- [ ] `CHANGELOG.md` 写好本次版本内容
- [ ] `npm run verify` 通过（构建 + 测试 + 打包内容检查）
- [ ] `package.json` 的 `version` 已更新
- [ ] README / docs 与代码行为一致

## 1. 确认包名可用

```bash
npm view cattca version
```

- 返回 `404 Not Found` → 名字可用。
- 如果返回了版本号，说明已被占用，需要改名（例如 `@your-scope/cattca` 或 `cattca-js`）。

查看包名是否在 npm 上存在、以及是否还能注册：

```bash
npm view cattca
npm view @your-scope/cattca
```

## 2. 登录 npm

```bash
npm login
npm whoami        # 应输出你的 npm 用户名
```

- 如果账号开了 2FA，`npm publish` 会要求输入一次性验证码。
- CI 环境请使用 **Granular Access Token**（权限：Read and write，勾选 Bypass two-factor authentication），配置到仓库 Secrets 的 `NPM_TOKEN`。

## 3. 更新版本号

```bash
npm version patch    # 0.1.0 -> 0.1.1（修 bug）
npm version minor    # 0.1.0 -> 0.2.0（新增功能，兼容）
npm version major    # 0.1.0 -> 1.0.0（不兼容改动）
```

`npm version` 会自动修改 `package.json`、创建一个 commit 和一个 `v0.1.1` 形式的 tag。
如果不想自动提交：

```bash
npm version 0.1.1 --no-git-tag-version
```

> 版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)；0.x 阶段 API 仍可能变动。

## 4. 本地打包检查（强烈建议）

```bash
npm run verify          # build + test + npm pack --dry-run
npm pack --dry-run      # 只列出将要发布进 tarball 的文件
npm pack                # 生成 cattca-0.1.0.tgz，可实际检查
```

检查要点：

- `dist/index.mjs`、`dist/index.cjs`、`dist/index.d.ts` 都在包里
- `bin/cattca.js` 在包里，并且有可执行权限（Linux/macOS）
- 不包含 `node_modules/`、测试文件、`*.tgz`、开发脚本
- 包体积合理（本包约数十 KB）

`package.json` 里的 `files` 白名单决定哪些文件会进 tarball；`README.md`、`LICENSE`、`package.json` 会自动包含。

## 5. 发布

```bash
npm publish
```

- `package.json` 已设置 `publishConfig.access = "public"`，无 scope 包默认就是 public。
- 开启 2FA 的账号会提示输入 OTP。
- 如果使用 scope（`@your-scope/cattca`），必须显式指定公开：

```bash
npm publish --access public
```

发布成功后，在输出里可以看到 tarball 信息与 `+ cattca@0.1.0`。

## 6. 发布后验证

```bash
npm view cattca version          # 应等于你刚发布的版本
npm view cattca dist-tags         # latest 指向新版本
npx cattca@latest --version       # 直接用 CLI 验证
```

浏览器 CDN 验证（jsDelivr 会缓存几分钟）：

```text
https://cdn.jsdelivr.net/npm/cattca@0.1.0/dist/index.mjs
https://unpkg.com/cattca@0.1.0/dist/index.mjs
```

在干净的临时目录里安装验证：

```bash
mkdir /tmp/cattca-smoke && cd /tmp/cattca-smoke
npm init -y
npm install cattca
node -e "const {run}=require('cattca'); run('</apply 1+1/>').then(r=>console.log(r.output))"
```

## 7. 后续更新

```bash
# 1) 改代码、补测试、更新 CHANGELOG
npm run verify
# 2) 升版本（会自动建 tag）
npm version patch
# 3) 推送 commit 与 tag
git push && git push --tags
# 4) 发布
npm publish
```

## 8. 撤销 / 弃用

- 发布后 **72 小时内**可以撤回：

```bash
npm unpublish cattca@0.1.0
```

- 超过 72 小时不能 unpublish，只能弃用：

```bash
npm deprecate cattca@0.1.0 "此版本有严重 bug，请升级到 0.1.1"
```

- 撤回/弃用会影响所有下载该版本的消费者，慎用；更推荐发一个修复版本。

## 9. 用 GitHub Actions 自动发布（可选）

仓库已包含 `.github/workflows/release.yml`：推送 `v*` 形式的 tag 时自动测试、构建并发布。

一次性配置：

1. 在 npm 生成 **Granular Access Token**（Read and write packages，Bypass 2FA）
2. 在 GitHub 仓库 `Settings → Secrets and variables → Actions` 新建 `NPM_TOKEN`
3. 发布流程：

```bash
npm version patch
git push && git push --tags
```

工作流会执行 `npm ci && npm test && npm run build && npm publish --provenance --access public`。

`--provenance` 会生成可验证的构建来源（需要工作流有 `id-token: write` 权限，已在工作流中配置；仓库需为公开仓库）。

## 10. 常见错误

| 错误码 / 信息 | 原因 | 解决 |
| --- | --- | --- |
| `E403` / `You do not have permission` | 包名被占用，或 scope 不属于你 | 换名字；确认 `npm whoami` 账号与 scope 一致 |
| `E404` | 包名可用（查询时正常）或 scope 不存在 | 正常现象；发布时确保 token 有权限 |
| `EOTP` / `one-time password` | 账号开了 2FA | 输入 OTP；CI 用 Automation / Granular Token |
| `ENEEDAUTH` / `This command requires you to be logged in` | 未登录 | `npm login` 或检查 `NODE_AUTH_TOKEN` |
| `EPUBLISHCONFLICT` | 该版本号已发布过 | 升版本号，不能覆盖已发布版本 |
| `EUSAGE` / `package.json` 缺字段 | 元数据不完整 | 检查 `name`、`version`、`description`、`license` |
| `prepublishOnly` / `prepack` 失败 | 测试或构建失败 | 先本地 `npm run verify` 排查 |
| 发布包缺文件 | `files` 白名单没包含 | 修改 `files` 或改用 `.npmignore`，用 `npm pack --dry-run` 验证 |

## 11. 用 scope 的情况

如果 `cattca` 名字不可用，可以改成 scope 包：

```bash
npm init --scope=@raricycms   # 生成 @raricycms/cattca
npm publish --access public
```

注意：

- scope 包默认私有，**必须**加 `--access public`（或写入 `publishConfig.access`）才能公开安装。
- 用户安装命令变为 `npm install @raricycms/cattca`。
- 仓库里的 `README`、`docs/http` 示例需同步修改包名。
