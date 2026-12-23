# Prompthon Content Studio

面向 Prompthon 团队的 Next.js 写作与分发工具。公开仓库仅保存应用、迁移工具和虚构测试数据。

## 写作与分发

- 用 Prompthon 登录。每次访问数据时，服务端都会核对账号、团队和成员资格。团队所有者和有效成员使用同一套编辑与发布权限。
- 文章列表按来源标识合并官网 editorial 文章与团队草稿。选择文章后读取正文。编辑和插图保存在当前浏览器的 IndexedDB，按团队和账号隔离。重载后可继续编辑，重新登录需要联网。清除站点数据会删除未同步稿件。共用设备请使用独立浏览器配置，退出登录会保留本机副本。
- 点击「同步」提交当前单篇内容、插图和渠道笔记，在专用 PostgreSQL 中生成团队版本。相同内容重复提交会复用版本。并发编辑或官网另行改稿时先导出本机副本，核对后再继续。
- 草稿列表可按团队创建人和最近修改人的姓名搜索。首次同步建立团队草稿，最后修改人对应最新版本的提交账号。导入本机、尚未同步的修改和官网原稿单独标示。公开署名由文章的 `authorName` 决定。
- 在稿件顶部打开「版本历史」可查看各团队版本的提交人和时间。选择版本即可只读预览正文及渠道笔记，关闭后继续编辑当前草稿。时间使用设备时区，姓名使用成员当前的团队昵称或显示名。无法读取姓名时显示成员标识的前八位。
- 「发布管理」中可在审阅中英葡三语后同步并发布到 Blog。只将正文引用的本地图片写入 S3，渠道笔记留在团队稿里。官网接口执行校验、创建版本、记录审核、检查当前公开版本并发布。主稿仍可编辑。S3、官网和工作室分属不同系统，发生超时请先核实官网版本和回执，再决定是否重试。已上传的图片可能保留。
- 其余渠道通过现有工具发送，回到工作室登记公开链接。每个团队版本的每个渠道保留一条回执。登记链接不会向社交平台发文。

## 渠道管理

从工作室侧栏或文章的「渠道安排」进入 `/channels`。选择渠道类型，查看适合的内容和登录发布步骤。点击「添加账号」可为同一平台保存多个账号。每个账号可配置主页、发布入口、负责人、操作说明、常用时间、默认备注和检查清单。入口仅作链接，不能修改官网发布目标。不要保存密码、登录链接或令牌。负责人是分工提示，不影响权限。

选择「保存设置」将该渠道的配置保存为新的团队版本，不会提交稿件。其他成员刷新后可见。新增安排或再次安排时按设备时区预填下一次常用时间和备注，留空可手动安排。暂停渠道后不能新增安排、发布或登记链接，原有计划和历史回执会保留。启用 Blog 仍然需要服务端开启发布并通过审核。

原有的平台名保留为默认账号标识，历史排期和回执仍归属该账号。新增账号使用平台名与 UUID 组成的独立标识，改名保留历史。运营其他账号时请添加新账号，避免把原有名称直接改作另一账号。每篇文章可同时安排到同平台的多个账号。只有内置 Blog 连接官网审核接口，其他站点与社交账号使用手动发布和回执。

## 渠道统计

在 `/stats` 搜索平台、账号、负责人或文章，展开「如何登录和发布」或「文章与链接」。统计按来源标识去重，同一篇文章在相同账号的多个版本及多种语言只算一次。一个平台有多个账号时，分别给出平台和账号数字。历史发布记录与新排期可以同时存在。统计只反映已知的官网公开版、回执、归档和排期，不读取第三方平台实时总数。没有可核对数据时显示「暂无记录」。

点击「导入发布记录」选择本地 JSON 数组，每行包含账号标识 `channel`、稳定来源标识 `source`、标题 `title`、公开 HTTPS 链接 `url`、核对时间 `verified`（ISO 8601）。使用与稿件一致的来源标识，多语链接每种语言一行。重复导入按账号、来源和链接合并，仅在当前浏览器按团队及用户保存，不写入草稿、团队库或发布回执。只导入已核实的公开地址，避免带入会话信息。

## 预览与手动排期

打开文章默认显示预览，可切换桌面或手机宽度，检查各语言的标题、摘要、正文和配图。受信任的 Blog S3 媒体按清单加载，其他远端图片显示占位。手机宽度用于检查排版，各平台最终效果以平台预览为准。

在「渠道安排」中选择一个或多个渠道。每个渠道可分别设置时间和内部备注，也可以暂不定时。设备按本地时区显示，保存时转换为 UTC。计划随草稿保存在本机，手动同步后团队可见。对外发布的 Blog 内容不含排期或内部备注。取消选择会移除该项计划，保留历史回执。

「发布安排」汇总尚未完成的任务，按时间从早到晚列出，未定时间的排在最后。到点不会自动发文。按对应渠道手动发布或登记链接后，该计划完成。要再次投放，选择「再次安排」创建新计划。发布记录仍关联具体稿件版本。

## 本机运行

使用 Node.js 24、npm 和本机 PostgreSQL。执行 `npm ci`，从 `.env.example` 复制一份 `.env.local`。迁移命令只读取进程环境，按以下方式显式加载配置。

```sh
node --env-file=.env.local --import tsx scripts/migrate.ts --apply
npm run dev -- --port 3213
```

迁移只创建独立 Studio 数据库的 studio.versions、studio.releases 和 studio.channel_settings。已有环境升级时需要先运行同一迁移。请使用专用迁移角色。运行时角色只需对该 schema 使用 USAGE、SELECT、INSERT。开发时连接本机测试库，官网发布默认关闭。

| 变量                                    | 用途                                                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| STUDIO_ORIGIN                           | 固定访问地址，无尾斜线。部署使用 HTTPS，可用稳定的 vercel.app 地址                                                                                                  |
| STUDIO_CLIENT_ID / STUDIO_CLIENT_SECRET | 为本应用登记的 Prompthon OIDC 机密客户端，回调为 STUDIO_ORIGIN 加 /api/session/callback。使用 Authorization Code、PKCE、client_secret_basic，sub 对应 Clerk 用户 ID |
| STUDIO_COOKIE_SECRET                    | 每个环境独立，至少 40 字符的高熵随机值，可用 openssl rand -hex 32 生成                                                                                              |
| STUDIO_TEAM_ID                          | Community 中获准使用此工作室的团队 UUID                                                                                                                             |
| STUDIO_DATABASE_URL                     | 独立的 Studio PostgreSQL                                                                                                                                            |
| STUDIO_TEAM_READER_URL                  | 只读访问 user、actor、team、team_member_role 的必要字段                                                                                                             |
| STUDIO_BLOG_READER_URL                  | 只读访问 community_team_profiles、community_team_membership_roles、community_blog_articles、community_blog_article_revisions 的必要字段                             |
| STUDIO_ENABLE_RELEASE                   | 默认 false。仅在已验收且受控的正式环境启用                                                                                                                          |
| STUDIO_BLOG_TOKEN                       | 官网 Blog 接口专用凭据，仅供服务端发布                                                                                                                              |
| STUDIO_BUCKET / STUDIO_REGION           | 既有 Blog S3 桶与区域，AWS 凭据链只授予 media/community-profile/blog/editorial/ 前缀的必要写权限                                                                    |

显示团队昵称和头像时，`STUDIO_BLOG_READER_URL` 所用角色需可调用 Community 的 `public.community_team_actor_display_name(uuid, uuid)` 并读取该函数所需的资料字段，以及 `community_actor_profiles.actor_id` 和 `avatar_url`。头像使用 Community 已保存的 Clerk 图片地址，缺少头像时显示姓名首字。资料查询仅使用当前登录人和当前团队版本中的账号，沿用现有成员权限。

登录 Cookie 使用 HttpOnly、SameSite=Lax，HTTPS 下使用 Secure 与 __Host- 前缀。有效期一小时。不要在公开仓库、客户端变量、外部贡献者的预览环境或不受信任的构建中配置生产凭据。部署前确认团队、套餐用途及环境隔离，保持发布开关关闭，先验证真实登录与成员撤销。

## 导入本机归档

```sh
mkdir -p private
npm run import:articles -- ../output private/articles.json
```

读取 articles/_/article.md、wechat/_/*/article.md 和一级子目录的 _\_article_updated.md。存在 revisions/v2/article-final.md 时采用该终稿。按标题匹配 website/_/bundles 下的官网来源标识，压缩本机图片为 WebP，将视频号段落分入笔记。不会覆盖已存在的输出文件或向网络发送内容。

用「导入」选择生成的 JSON。已存在相同来源标识的条目会跳过，请保留原始归档以便人工核对其他版本。导入包仅用于本机，不要提交。单篇同步请求上限 3.5 MB。

## 验证

`npm run check`、`npm test`、`npm run build`。默认跳过集成测试。对全新空白本机数据库 studio_test 设置 STUDIO_TEST_URL 后运行 `npm test` 可验证成员、版本、渠道回执与模拟发布。测试会创建虚构的公共表，请使用一次性实例。真实 OIDC、S3 和官网发布需要独立上线验收。
