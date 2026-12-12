# 云端部署选型记录 — 2026-12-12

状态：候选方案已调查，未注册账户、未部署、未验收。只在开发分支工作。

## 约束
个人非商业项目、免费且不绑卡优先；手机和电脑无需常驻；保留 SQLite、图片、关门锁和备份；不向公网暴露私人数据；不在 GitHub 存储密钥或书籍。

## 主机首选候选：alwaysdata Free
官方文档列出 1 GB 总磁盘、256 MB RAM、1/4 CPU、3 天滚动备份、个人免费、Node.js 24 支持及 HTTPS。无卡账户处于 restricted mode，HTTP 过滤更严；域名仅限账户提供的 alwaysdata.net 地址。需实测 MCP POST 是否通过 WAF，空间及内存是否够用。
- https://www.alwaysdata.com/en/
- https://help.alwaysdata.com/en/docs/admin-billing/billing/public-cloud-prices/
- https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/
- https://help.alwaysdata.com/en/docs/admin-billing/profile/restricted-mode/

推荐单 Node HTTP 入口：/mcp 与受保护资源元数据由 OAuth handler 处理，其余路径由已有网页认证和路由处理；绑定平台指定 IP/PORT；同一绝对 COREAD_DB 和 ROOM_LOCK_PATH；强制 Web 认证，正确配置 HTTPS origin。禁止在配置缺失时退回无认证模式。需另行实现并测试，不能直接部署现有两个进程。先使用空白测试库，部署前审计依赖。真实书籍仅在安全与重启持久性验收后迁移。

Vercel Functions 的临时文件系统不适合现有 SQLite，Render 免费 Web 不支持持久磁盘。备选为 Vercel + Turso 等远端数据库，但原版同步 SQLite 调用、事务、图片/备份需重构，因此暂不采用。
- https://vercel.com/docs/functions/runtimes
- https://render.com/docs/free
- https://turso.tech/pricing

## 身份服务首选候选：Auth0 Free
官方免费注册无需卡，普通租户域名即可；自定义认证域名需要信用卡，不采用。Auth0 支持 MCP resource 参数兼容配置，预注册 OAuth 客户端 + S256 PKCE 是优先验证路径（不假定 CIMD 或其他收费功能免费）。实际 ChatGPT 回调地址和 client 配置以插件页面及免费租户实际能力为准。配置 API identifier 为公开 HTTPS /mcp 完整 URL，允许 coread:read/coread:annotate，限定 owner sub，禁止公开注册。免费租户功能、授权/刷新流程仍须实测，不能承诺长期免费兼容。
- https://auth0.com/pricing
- https://support.auth0.com/center/s/article/mcp-audience-error-with-auth0
- https://auth0.com/blog/registering-mcp-clients-with-cimd-in-auth0/
- https://developers.openai.com/plugins/build/auth

Auth0 API access token 通常为 JWT；当前开发分支仅有 RFC 7662 introspection 适配器，不能直接用于 Auth0。下一步采用成熟 JOSE 库实现可选 JWT/JWKS 验证，固定 issuer、resource audience、签名算法、exp/nbf、owner sub 和 scope，必要时验证客户端标识。不要自行实现 JWT 签名算法。保留原 introspection 模式，不把 JWT 验证等同于即时撤销；用短期 token，研究撤销机制。Logto 的生产 Free 价目表未包含第三方 OAuth 应用和 RBAC，故不作为默认免费选项；ZITADEL DCR 文档称 resource 参数不收窄 aud，故不直接采用。
- https://logto.io/pricing
- https://zitadel.com/docs/guides/integrate/dynamic-client-registration

## 验收顺序
1. 确认主机免费账号、域名、Node 版本、实际磁盘和 SSH 权限。
2. 完成 JWT 适配、单入口、依赖审计、测试及拒绝未认证请求；检查是否有真实自动化测试记录。
3. 配置 Auth0 免费租户、预注册客户端和 API；用空白书库检查 HTTPS 元数据与 OAuth 授权。
4. ChatGPT 实测工具读取与批注（不允许删除/导入/覆盖共享进度）。陌生用户、错误 audience、过期、缺权限必须失败。
5. 重启后确认数据、封面、批注和关门锁持久化；验证备份恢复后才迁移私人书籍。
6. 仍保留 Termux 稳定版本；不使用 Work/Codex，不开付费服务，未获用户同意不变更方案。
