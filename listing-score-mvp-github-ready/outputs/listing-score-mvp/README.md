# Listing 评分诊断系统 MVP

这是第一版本地网页原型，目标是验证流程和评分报告结构。

## 当前支持

- 按素材类型分组上传：主副图、KV/视频封面、PA+ 1-6
- 主副图区域支持 10 个上传位：主图 1 张 + 副图 9 张
- 每个 PA+ 模块展开为 6 个独立上传位；这些都是容量上限，不要求填满
- 批量上传图片或上传文件夹，并根据文件名做初步归类
- 已上传素材可拖动到其他槽位，支持移动/交换位置
- 已上传素材可单独删除，方便传错后清空对应槽位
- 输入产品标题、品牌名、核心关键词、五点描述
- 最多填写 5 个竞品模块；每个模块可填链接，也可上传多张竞品截图，均不强制
- 生成内部标准分、竞品竞争力分和综合分
- 输出模块得分、雷达图、优先修改清单和竞品观察
- 评分后可切换查看概览、详细评分数据、竞品具体差异表
- 评分维度包含：标题、五点、图片素材、图片文案、A+素材、A+文案、整体、预计转化率
- 逐图分析会按单张图片输出素材表现、图片上文案、竞品差距和修改建议
- 后端会尝试直接读取竞品链接；如果 Amazon 阻挡，可用竞品截图或粘贴的竞品 listing 信息做对比
- 有 API Key 时，后端会默认尝试用本机 Chrome 自动截取竞品链接页面，作为竞品截图交给模型读取
- 本地后端 `/api/audit-listing`，可用模型辅助读取图片和文案

## 启动标准+竞品评分版

无 API Key 时可以先启动规则版后端：

```bash
node server.mjs
```

配置 OpenAI API Key 后，模型只作为读取和结构化工具；评分依据仍是你的评分标准和竞品 listing：

```bash
OPENAI_API_KEY="你的 API Key" node server.mjs
```

可选配置：

```bash
OPENAI_MODEL="gpt-5.5" MAX_AI_IMAGES=24 node server.mjs
```

使用 OpenAI 兼容中转站时，如果中转站不支持 `/responses`，可以切到更常见的 `/chat/completions`：

```bash
OPENAI_API_KEY="你的中转站 API Key" OPENAI_BASE_URL="https://huoshenai.com/v1" API_MODE="chat" OPENAI_MODEL="gpt-5.5" PORT=4183 node outputs/listing-score-mvp/server.mjs
```

自动抓取竞品页面截图默认开启，最多抓 3 个竞品链接。可选配置：

```bash
AUTO_CAPTURE_COMPETITORS=0 node server.mjs
MAX_AUTO_COMPETITOR_CAPTURES=5 node server.mjs
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node server.mjs
```

使用 Gemini API Key 时：

```bash
API_PROVIDER="gemini" GEMINI_API_KEY="你的 Gemini API Key" OPENAI_MODEL="gemini-3.5-flash" PORT=4183 node outputs/listing-score-mvp/server.mjs
```

Gemini 会使用官方 OpenAI 兼容接口：

```text
https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
```

打开：

```text
http://127.0.0.1:4174
```

## 局域网共享

同一 Wi-Fi 或同一局域网里的其他电脑也要访问时，用 `HOST=0.0.0.0` 启动：

```bash
OPENAI_API_KEY="你的 API Key" HOST=0.0.0.0 PORT=4178 node outputs/listing-score-mvp/server.mjs
```

查看本机局域网 IP：

```bash
ipconfig getifaddr en0
```

如果返回 `192.168.1.23`，其他电脑访问：

```text
http://192.168.1.23:4178
```

如果使用有线网络，可能需要：

```bash
ipconfig getifaddr en1
```

注意：其他电脑必须和你的 Mac 在同一个网络里；你的终端窗口需要保持运行。

## 当前限制

- 未配置 `OPENAI_API_KEY` 时会自动使用规则评分兜底。
- 竞品模块为可选；链接读取失败时，建议上传竞品截图或粘贴竞品标题、五点、图片结构、A+ 模块或人工观察。
- 竞品页面读取和自动截图都是尽力读取，Amazon 页面可能因反爬、地区限制、验证码或懒加载失败。
- 为控制速度和成本，默认最多发送 24 张图片给模型读取，可通过 `MAX_AI_IMAGES` 调整。

## 建议下一步

1. 增加竞品 ASIN 解析和更稳定的竞品页面读取。
2. 把评分标准和竞品对比 prompt 做成后台可编辑配置。
3. 增加历史报告、版本对比和 PDF 导出。
