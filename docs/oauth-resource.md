# OAuth 2.1 接入：资源服务器开发版

本次仅实现资源端，不自建授权服务，也没有选择或注册真实身份服务。不要在真实数据上直接公开。

## 配置约束
- 使用支持 OAuth 2.1 / S256 PKCE、预注册客户端或 CIMD/DCR、RFC 8707 resource 参数和 RFC 7662 introspection 的成熟授权服务。
- 内省端点必须通过受认证的 HTTPS POST 返回 active、iss、aud、sub、exp、scope；nbf 和 token_type 如有也验证。此适配器不兼容仅提供 JWT/JWKS、没有内省接口的供应商，需另行适配。提供商能否满足这些条件及免费额度需实际核实。
- OAuth 模式需明确配置 .env.local 中全部 COREAD_OAUTH_* 参数；资源为实际公开 HTTPS /mcp URL，issuer 精确匹配，owner sub 为唯一允许账户的稳定主体 ID，不是邮箱或显示名。禁止把凭证提交到仓库。
- 授权服务负责授权码、PKCE、回调 URI 验证、刷新与撤销；ChatGPT 的实际回调地址以创建界面为准。启用 offline_access 需依据供应商的支持与用户许可。
- OAuth 模式仅接受 Streamable HTTP；不会退回到原版 SSE 或静态 token 模式。公开的发现接口只提供工具定义和授权元数据，不提供书籍数据。工具调用逐次内省；错误、网络失败、陌生账户、过期及错误资源均拒绝。
- 分离 coread:read 和 coread:annotate；读取书籍可能附带原版 AI 阅读统计写入。暂不暴露删除批注、导入书籍和修改共享阅读位置，避免误删和覆盖人类位置。原版关门锁仍由工具内部执行。
- 网页服务沿用独立的 Basic 登录。生产必须使用 HTTPS、可信反向代理、请求限流，并在公开前完成漏洞审计、集成测试和持久化方案。
- 此适配器仅为兼容性原型，尚未与真实提供商、ChatGPT 或 Termux 开发版联调。未授权的工具调用按 OpenAI 工具级授权挑战格式返回 JSON-RPC 错误内容。

## 验证
node --test test/oauth-resource.test.mjs

使用测试空库并配置真实身份服务后，再验证 ChatGPT 连接、陌生用户、过期、撤销、读取、批注和关门锁。不要用现有私人书籍做首次公网测试。

参考：
- https://developers.openai.com/plugins/build/auth
- https://www.rfc-editor.org/rfc/rfc7662
