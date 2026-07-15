# Listing 评分诊断系统

这是一个本地运行的 Listing 评分工具，用于上传主副图、KV/视频封面、PA+ 素材、标题、五点描述和竞品资料，并按内置评分标准生成评分报告。

## 功能

- 主副图最多 10 张，支持拖动调整位置和删除
- KV/视频封面单独上传
- PA+ 1-6 模块，每个模块最多 6 张图，上传位只是容量上限，不强制填满
- 标题 + 10 条五点描述输入，其中前 5 条建议填写，后 5 条可选
- 5 个竞品模块，每个模块可填链接，也可上传多张截图，均不强制
- 评分维度包含标题、五点、图片素材、图片文案、A+素材、A+文案、整体、预计转化率
- 支持完整报告、详细逐图分析和 PDF 导出
- 有 API Key 时会调用模型读图；没有 API Key 时会使用本地规则兜底

## 第一次在电脑上运行

先安装 Node.js，建议使用 Node.js 20 或更高版本。

进入项目目录：

```bash
cd listing-listing
```

复制环境变量示例文件：

```bash
cp .env.example .env
```

打开 `.env`，填入你的 API Key、中转域名和模型名：

```bash
OPENAI_API_KEY=你的APIKey
OPENAI_BASE_URL=https://startapi.top/v1
OPENAI_MODEL=你的模型名
PORT=4183
MAX_AI_IMAGES=60
```

启动系统：

```bash
npm start
```

看到下面这行就代表启动成功：

```text
Listing audit server: http://127.0.0.1:4183
```

然后打开：

```text
http://127.0.0.1:4183
```

## 不使用 .env 的启动方式

也可以直接在终端里临时填写配置：

```bash
OPENAI_API_KEY="你的APIKey" \
OPENAI_BASE_URL="https://startapi.top/v1" \
OPENAI_MODEL="你的模型名" \
MAX_AI_IMAGES=60 \
PORT=4183 \
node outputs/listing-score-mvp/server.mjs
```

## 局域网共享

如果想让同一个 Wi-Fi 下的其他电脑访问，把 `.env` 里的 `HOST` 改成：

```bash
HOST=0.0.0.0
```

启动后查看本机局域网 IP：

```bash
ipconfig getifaddr en0
```

假设返回 `192.168.1.23`，其他电脑访问：

```text
http://192.168.1.23:4183
```

## 上传 GitHub 注意事项

- 可以上传整个 `listing-listing` 文件夹
- 不要上传 `.env`，里面有真实 API Key
- `.env.example` 可以上传，它只是示例
- 不需要上传 `node_modules`

推荐上传的核心文件：

```text
README.md
.gitignore
.env.example
package.json
outputs/listing-score-mvp/index.html
outputs/listing-score-mvp/styles.css
outputs/listing-score-mvp/app.js
outputs/listing-score-mvp/server.mjs
outputs/listing-score-mvp/README.md
```

## 常见问题

如果看到 `Cannot find module ... server.mjs`，通常是终端没有进入正确目录。先执行：

```bash
cd listing-listing
```

如果评分提示模型读取失败，优先检查：

- API Key 是否正确
- `OPENAI_BASE_URL` 是否能访问
- `OPENAI_MODEL` 是否是平台支持的模型名
- 终端后台是否还在运行

