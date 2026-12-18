# 本地商圈（CYM）

移动 H5、商圈管理后台和独立 API。商圈用户通过邀请码或二维码注册，使用产品券购买商品、查看团队和订单；后台管理用户、商品、产品券充值、订单及到货通知。项目不含原 mskj 的代理、VIP、通证、权益值、贡献值、聊天室和语音模块。

> 订单购买后沿用原商圈的结算状态。后台发送到货通知后，用户可在订单页确认收货；确认时间单独保存，不影响产品券结算和复购收益。手机页面仍需在真实设备上完整验收。

收佣人本人当前复购满 10 次，或买家累计有效消费达到 280（含本单，不含已取消订单），新收益发产品券，否则发佣金券。所有佣金券到账即可购物，普通商圈和同城自提均优先抵扣佣金券，不足部分扣产品券。已有佣金券不自动转换，不能提现、转赠。升级前备份数据库并运行后端 init-db 补充 orders.reward_wallet，历史订单保留原发券方式。

## 同城自提与帮助文档

同城商品由后台统一配货，按城市展示，顾客下单选店后交易完成，凭 8 位提货码线下取货。普通商圈仍沿用原有配送流程。首次开通请在「同城管理」依次设置城市、分店、同城商品。详见[设计方案](docs/同城自提设计方案.md)。

后续操作教程统一收录在后台「帮助文档」。在 `packages/admin/src/HelpCenter.vue` 的 guides 中按主题追加条目，配图放在 `packages/admin/public/help/`，使用演示数据，禁止包含真实客户信息。发布前检查搜索、分类、手机排版和图片放大。

## 本地环境

- Node.js 20 或以上、Corepack / pnpm 10.15.0、MySQL 8。
- 单独创建 `cym` 数据库及数据库账号，不使用原项目的数据库。
- 安装依赖：`corepack pnpm install`。
- 将 `packages/backend/.env.example` 复制为 `packages/backend/.env`，填写数据库配置、随机且至少 32 位的 `JWT_SECRET`。配置文件不应提交。
- 设置 `WITHDRAWAL_ENCRYPTION_KEY` 为随机的 64 位十六进制密钥（可用 `node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"` 生成），用于加密支付宝账号；密钥必须与数据库、上传目录分别安全备份，不能随意更换，否则已有收款账号无法解密。
- 在 `packages/backend` 目录执行 `corepack pnpm init-db` 创建表。
- 商品图片由后台选择本地文件上传，支持 JPG、PNG、GIF、WebP，每张不超过 5MB；详情图最多 9 张。后台可逐条添加款式，不需要填写代码。
- 图片默认保存在后端工作目录的 `uploads` 文件夹，可通过 `UPLOAD_DIR` 指定持久目录。生产环境使用 `/srv/cym/uploads`，该目录必须由服务用户 `cym` 可写，并与数据库一起备份，发布新版本不得清空。启用服务配置前须先创建该目录并设置权限。
- 替换图片或取消编辑不会自动删除已上传文件，以避免误删仍被使用的图片；运营时需监控该目录的磁盘占用，并在备份后谨慎清理未引用文件。
- 已有数据库升级前先备份，再执行相同的 `corepack pnpm init-db`；初始化脚本会为旧订单表补充收货确认时间字段，不删除既有数据。
- 在该目录设置 `ROOT_PASSWORD` 和 `ADMIN_PASSWORD` 环境变量，执行 `corepack pnpm seed` 初始化商圈根账户和管理员；管理员名称可由 `ADMIN_USERNAME` 指定，默认为 `admin`。重复运行不会重置现有密码。
- 后台“用户管理 → 添加用户”可填写手机号、用户名、密码、可选上级手机号和初始产品券；不填上级时创建独立普通用户，充值与账户一起记账。后续用户也可使用邀请码注册。系统根账户不能邀请或购买，也不能被设置为普通用户的上级。

## 启动

在项目根目录分别运行：

```sh
corepack pnpm --filter @cym/backend dev
corepack pnpm --filter @cym/h5 dev
corepack pnpm --filter @cym/admin dev
```

默认 API 为 `http://127.0.0.1:3100`，H5 为 `http://127.0.0.1:3011`，后台为 `http://127.0.0.1:3012`。Vite 将 `/api` 转发给 API。

## Android App

独立安卓工程在 `packages/android`，打开现有 `https://cym.green`；安卓 7.0（API 24）及以上且需支持现代网页能力的系统 WebView。Android Studio 打开该目录，可执行 `gradlew.bat :app:testDebugUnitTest :app:assembleRelease` 构建与测试。安装包位于 `packages/android/app/build/outputs/apk/release/app-release.apk`；需配置本机 Android SDK 和签名信息。

正式签名文件位于 `packages/android/keystore/cym-release.jks`，签名配置位于 `packages/android/signing.properties`，均被 Git 忽略。请将这两个文件分开安全备份；后续覆盖安装必须保持相同包名和签名。不要将签名文件、密码或配置提交仓库或上传至下载服务器。安卓下载页为 `https://cym.green/android-download/`。

## 验证

```sh
corepack pnpm test
corepack pnpm --filter @cym/h5 build
corepack pnpm --filter @cym/admin build
```

真实 MySQL 联调测试仅对已初始化的本地测试数据库运行：在 `packages/backend` 目录设置 `CYM_INTEGRATION=1` 后运行 `node --test test/integration.test.js`。测试创建并清理临时用户、商品和交易；不要对生产数据库运行。

本地预览可在 `packages/backend` 设置 `CYM_ALLOW_TEST_BOTS=1` 后运行 `node src/seed-test-bots.js`，创建十个四层二叉金字塔测试账户，每个账户带 500 测试产品券。手机号和随机密码只记录在该目录的 `.env`；已有记录时脚本不会重复创建。脚本仅允许连接本机且不能在生产环境运行。

## 部署规划

Windows 本机可双击项目根目录的 `deploy.bat`：脚本检查 `main` 分支和 SSH，运行常规测试及前后台构建，提交项目文件并推送 GitHub，然后上传构建产物及后端源码，切换服务器版本并检查服务；服务启动或健康检查失败时回滚。需要本机已配置 Git 提交身份、GitHub 与服务器 SSH。关闭窗口前留意结果；若推送后发布失败，GitHub 不会自动回退。常规测试可能跳过 MySQL 集成测试，涉及账目时需先按下方说明对本地测试库单独验证。

脚本不自动迁移数据库、安装线上依赖、更新 Nginx 或发布安卓安装包；检测到相应受控文件相对 GitHub 发生变更时会停止，须先单独处理。请勿把敏感信息写进源码；`.env`、私钥和签名文件不会随常规构建发布。自动部署保留生产数据库和上传文件。

H5 使用 `cym.green`，后台使用 `admin.cym.green`，分别由独立 Nginx 站点提供静态文件并同源代理 `/api`。API 使用 `deploy/cym-backend.service`；Nginx 参考 `deploy/cym-web.nginx.conf` 和 `deploy/cym-admin.nginx.conf`，证书申请前使用对应的 ACME 临时配置。服务器目录为 `/srv/cym`，独立数据库为 `cym_db`，仅监听本机 3100 端口，敏感环境变量保存在 `/srv/cym/shared/backend.env`。执行前检查域名、端口、已有站点及数据库名称并备份 Nginx 配置；不要导入本地机器人数据。详细范围见 [设计方案](docs/superpowers/specs/2026-11-07-local-commerce-design.md)。

后台用户和订单支持关键词查询，最多显示匹配结果中最近 500 条；用户流水最多显示最近 500 条。运营概览按完整订单数据统计近 30 天成交和商品排行。

## 提现操作

团队页显示累计商圈收益；提现从产品券余额扣除，最低 50 且为 50 的整数倍，手续费 10%，按 1 产品券兑 1 元计算线下到账金额。新用户注册填写支付宝账号，已有用户可在首次提现时填写；支付宝账号加密存储。申请时扣除产品券，待审核申请可以驳回并退券；审核通过后不能直接退券，管理员应核对收款信息并线下转账，上传截图和填写转账记录后标记完成。用户可在提现记录中查看截图缩略图并点击查看原图。截图保存在上传目录的私有子目录，访问时验证账户权限；备份时需保留该目录及加密密钥。
