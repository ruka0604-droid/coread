# 私人共读室：认证基础（开发版）

这是独立开发分支中的第一阶段，不是可直接上线的完整安全方案。

- 默认 Web 和 MCP 均监听 127.0.0.1。未配置凭证时仅供本机使用；不要通过隧道公开这种模式。
- Web 使用浏览器 HTTP Basic 登录，MCP 使用 Authorization: Bearer <token>。两者独立，且在分发请求前验证，包括备份、静态资源和 MCP 工具发现。
- 非回环地址或 COREAD_REQUIRE_AUTH=1 时，缺少相应凭证会拒绝启动。反向代理即使使用回环地址，也必须启用 COREAD_REQUIRE_AUTH=1。
- Web 密码至少 16 字符，MCP token 至少 32 字符，建议各自使用不同的随机值（例如 openssl rand -hex 32）。生产使用 TLS、受信反向代理、速率限制，并配置准确的 COREAD_WEB_ORIGIN。不要在 URL、Git、聊天或日志中记录密钥。
- Basic 登录没有独立注销按钮，浏览器可能缓存凭证。MCP 不接受带 Origin 的浏览器请求；目标是原生/服务端客户端。
- 原版关门锁保留，不能代替认证；已有 ROOM_OWNER_KEY 的语义没有改变。
- ChatGPT 自定义 MCP 正式认证需要 OAuth；本提交的静态 Bearer token 只是开发测试基础，不能宣称已兼容 ChatGPT 官端。下一阶段需要 OAuth 授权服务、token 验证和实际连接测试。
- 还需完成依赖漏洞检查、请求大小限制、备份及云端持久化、端到端安全测试，完成前不公开服务。

本地测试（使用空白数据目录，不使用私人书籍）：

1. 复制 .env.example 到 .env.local，填写随机密码和 token。
2. 运行 npm install、npm run build（Termux 原生编译仍可按已有方法指定本地 Node 头文件）。
3. node --test test/auth.test.mjs
4. 分别运行 node --env-file=.env.local server.mjs 和 node --env-file=.env.local mcp-sse.mjs。浏览器登录，MCP 客户端添加 Authorization 请求头。确保数据目录指向测试库。
5. 验证无凭证及错误凭证的请求为 401，跨站请求为 403，正确凭证可访问，之后再测备份、批注与关门锁。

参考： https://developers.openai.com/plugins/build/auth
