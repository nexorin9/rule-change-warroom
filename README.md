# 规则变更多部门演练沙盘

## 产品定位

面向医务科、医保办、药剂科、信息科，用多角色演练引擎 + 规则执行器 + 会签状态机，让各科室在模拟环境中预审规则变更影响，输出演练报告与会签记录。

## 目标岗位

- **医务科科长**：演练概览、科室拦截明细、演练报告查看与导出
- **医保办主任**：费用影响维度、自费项目对账、会签意见提交
- **药剂科临床药师**：用药合理性拦截统计、会签意见提交
- **信息科工程师**：规则包上传、演练发起、状态监控、会签归档

## 触发场景

当医保局或医院质控部门下发新规则包（或规则变更征求意见稿）时，信息科将规则包导入系统，各科室在演练沙盘中以脱敏历史数据回放验证影响面，生成变更影响摘要后会签确认，最终导出演练报告归档。

## 技术栈

- **前端**：React 18 + Vite + TypeScript
- **后端**：Node.js + Express + TypeScript
- **存储**：SQLite（本地持久化）

## 核心差异化

- **规则执行器**：边界异常覆盖（空规则集、字段缺失、循环引用检测）
- **演练引擎**：脱敏数据回放，支持科室 × 时间 × 规则三维交叉切片
- **会签流程状态机**：五态转换（待演练 → 演练中 → 待会签 → 已签署 → 待部署）

## 快速演示路径

```bash
# 安装依赖
npm install

# 启动后端
npm run server

# 启动前端（另一个终端）
npm run dev

# 访问 http://localhost:5173
```

## 鉴权扩展说明

本系统的 API 鉴权当前为 **stub 状态**，默认允许所有请求通过以方便开发测试。生产环境部署时请按以下方式扩展：

### API Key 方式

在请求头中添加 `X-API-Key: your-api-key`，在 `src/server/middleware/auth.ts` 的 `validateApiKey()` 函数中实现真实密钥校验逻辑（可对接数据库、Redis 或专用的密钥管理服务）。

### JWT 方式

在请求头中添加 `Authorization: Bearer <token>`，在 `src/server/middleware/auth.ts` 的 `validateJwt()` 函数中使用 `jsonwebtoken` 包进行真实 JWT 验证（需配置密钥和算法）。

### 角色权限说明

| 角色 | 可访问路径 |
|------|------------|
| medical_affairs（医务科） | /api/v1/reports |
| insurance（医保办） | /api/v1/simulations, /api/v1/signatures |
| pharmacy（药剂科） | /api/v1/rules |
| info_tech（信息科） | 所有路径 |
| admin | /api/v1/* |

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
