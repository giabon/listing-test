import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const rootDir = fileURLToPath(new URL(".", import.meta.url));
loadEnvFiles([join(process.cwd(), ".env"), join(rootDir, ".env")]);
const port = Number(process.env.PORT || 4174);
const host = process.env.HOST || "127.0.0.1";
const apiProvider = (process.env.API_PROVIDER || "openai").toLowerCase();
const apiMode = (process.env.API_MODE || (apiProvider === "gemini" ? "chat" : "responses")).toLowerCase();
const model = process.env.OPENAI_MODEL || (apiProvider === "gemini" ? "gemini-3.5-flash" : "gpt-5.5");
const openaiBaseUrl =
  process.env.OPENAI_BASE_URL ||
  (apiProvider === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai" : "https://api.openai.com/v1");
const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
const maxAiImages = Number(process.env.MAX_AI_IMAGES || 60);
const autoCaptureCompetitors = process.env.AUTO_CAPTURE_COMPETITORS !== "0";
const maxAutoCompetitorCaptures = Number(process.env.MAX_AUTO_COMPETITOR_CAPTURES || 3);
const chromePath = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function loadEnvFiles(paths) {
  paths.forEach((path) => {
    if (!existsSync(path)) return;
    const lines = readFileSync(path, "utf8").split(/\r?\n/);
    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (!match || process.env[match[1]] !== undefined) return;
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    });
  });
}

const assessmentStandards = [
  {
    module: "产品标题（品牌 + 核心关键词 + 功能 + 尺寸/适用范围）",
    items: [
      {
        category: "字符",
        point: "长度控制在200字符以内（含空格和标点符号），无特殊符号（如“~”“!”）或全部大写",
        scoring: "155-200字符 = 4-5分；120-155字符 = 2-3分；<120或>200，含特殊字符或全部大写 = 1分",
      },
      {
        category: "关键词",
        point: "包含核心关键词及二级功能关键词，核心关键词前置，不出现过度重复关键词或无关词",
        scoring: "明确核心词 = 4-5分；有但位置不优 = 2-3分；缺失或不相关 = 1分",
      },
      {
        category: "结构",
        point: "布局合理，至少包含品牌、型号、主关键词、主要功能点；可加材质/颜色、适用范围/对象等",
        scoring: "结构专业清晰 = 4-5分；基本合理 = 2-3分；乱序冗长 = 1分",
      },
      {
        category: "语义",
        point: "简洁明了不堆砌，语意流畅",
        scoring: "简明、专业、流畅、不堆砌 = 4-5分；基本流畅、合理 = 2-3分；冗长堆砌 = 1分",
      },
    ],
  },
  {
    module: "主图与附图（决定点击与初步了解产品）",
    items: [
      {
        category: "主图",
        point: "白底，单一产品正面清晰图像；长边>1000像素，支持放大查看；无logo、无文字、水印、压边或边框",
        scoring: "完全合规、高清 = 4-5分；略显模糊或构图偏差 = 2-3分；不符合规范 = 1分",
      },
      {
        category: "副图",
        point: "图片信息层次完整。包括其他产品角度、场景图、功能展示图、尺寸与配件图、视频",
        scoring: "信息完整、多图展示多场景 = 4-5分；有基础图片但缺失关键场景 = 2-3分；内容重复或核心信息不足 = 1分",
      },
      {
        category: "场景/生活方式图片",
        point: "是否有真实使用场景图，增强代入感",
        scoring: "多图展示多场景 = 4-5分；仅1-2张 = 2-3分；无场景图 = 1分",
      },
      {
        category: "图片设计质量",
        point: "图文高效传达功能，简洁明了，非拥挤、冗杂",
        scoring: "图文结合清晰美观 = 4-5分；信息偏多或排版差 = 2-3分；无图文或表达无效 = 1分",
      },
      {
        category: "视频呈现",
        point: "是否有产品演示视频，节奏清晰、展示功能",
        scoring: "1分钟内清晰演示 = 4-5分；视频一般或无剪辑节奏 = 2-3分；无视频或不专业 = 1分",
      },
    ],
  },
  {
    module: "五点描述（传达核心卖点与功能性信息）",
    items: [
      {
        category: "关键词",
        point: "包含核心关键词及主功能，不出现过度重复关键词或无关词",
        scoring: "核心关键词全覆盖、自然融合无堆砌 = 4-5分；有但略显重复 = 2-3分；无关键词策略 = 1分",
      },
      {
        category: "功能点",
        point: "每点聚焦1个核心功能点，无遗漏，非堆砌参数",
        scoring: "核心功能全覆盖、每点聚焦一个、无堆砌 = 4-5分；有遗漏或每点含多个功能点 = 2-3分；核心功能遗漏多 = 1分",
      },
      {
        category: "结构",
        point: "包含安全/便捷/安装/App体验/售后等信息，分Bullet Points，小标题突出核心功能点 + 解释性正文",
        scoring: "5点结构清晰、有突出显示、卖点明确不重复 = 4-5分；5点结构清晰但未突出显示 = 2-3分；结构不清晰且卖点空泛 = 1分",
      },
      {
        category: "语义",
        point: "卖点提炼精准、语言流畅、关键词融入好，非堆砌式描述",
        scoring: "语言流畅、关键词融入自然、无堆砌 = 4-5分；略显刻意或空洞 = 2-3分；堆砌、冗杂、无关键词策略 = 1分",
      },
      {
        category: "其他",
        point: "包含用户视角的消费者关心问题或 Reason to believe，例如 Why choose us、消费痛点贴合/解决",
        scoring: "有针对性、描述精炼、对消费者有价值 = 4-5分；有针对性但略空泛 = 2-3分；完全无 = 1分",
      },
    ],
  },
  {
    module: "A+页面内容（提升转化率与品牌形象）",
    items: [
      {
        category: "模块结构",
        point: "结构完整、布局合理，包含品牌介绍、产品功能卖点展示、功能演示、安装图解、产品对比表、Q&A等",
        scoring: "结构完整、清晰、节奏明快 = 4-5分；部分模块不优 = 2-3分；结构散乱 = 1分",
      },
      {
        category: "卖点呈现",
        point: "进一步强调功能卖点、优势、创新点",
        scoring: "功能、卖点展示完全、简洁明了、有深度 = 5分；重复Bullet内容 = 3分；无延展信息 = 1分",
      },
      {
        category: "视觉设计",
        point: "是否符合品牌VI，图片/排版是否统一、高清、具有吸引力",
        scoring: "设计专业、美观，排版清晰，符合品牌VI = 4-5分；设计传统、普通 = 2-3分；视觉混乱 = 1分",
      },
      {
        category: "图片质量",
        point: "高分辨率图文内容模块，构图专业，符合Amazon图片规范，无水印、无边框",
        scoring: "设计专业、美观，排版清晰，符合品牌VI = 4-5分；设计传统、普通 = 2-3分；视觉混乱 = 1分",
      },
      {
        category: "品牌感与专业度",
        point: "有品牌感体现和情感融入/LOGO/VI延续内容",
        scoring: "品牌调性强/有情绪引导 = 4-5分；有但不清晰 = 2-3分；无品牌痕迹 = 1分",
      },
      {
        category: "展示形式",
        point: "图片/视频/动图等丰富展示形式，兼容PC、移动端且展示良好、图文不变形或错位",
        scoring: "展示形式丰富 = 4-5分；只有图片但PC、移动端展示良好 = 2-3分；只有图片且变形或错位 = 1分",
      },
    ],
  },
];

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const auditSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "total",
    "internal",
    "competitive",
    "modules",
    "actions",
    "competitorCount",
    "competitorInsights",
    "detailScores",
    "comparisonRows",
    "imageReviews",
  ],
  properties: {
    total: { type: "integer", minimum: 0, maximum: 100 },
    internal: { type: "integer", minimum: 0, maximum: 100 },
    competitive: { type: "integer", minimum: 0, maximum: 100 },
    competitorCount: { type: "integer", minimum: 0, maximum: 5 },
    modules: {
      type: "array",
      minItems: 8,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "label", "short", "value", "issues", "suggestions"],
        properties: {
          key: {
            type: "string",
            enum: [
              "title",
              "bullets",
              "image_assets",
              "image_copy",
              "aplus_assets",
              "aplus_copy",
              "overall",
              "conversion",
            ],
          },
          label: { type: "string" },
          short: { type: "string" },
          value: { type: "integer", minimum: 0, maximum: 100 },
          issues: { type: "array", items: { type: "string" }, maxItems: 6 },
          suggestions: { type: "array", items: { type: "string" }, maxItems: 6 },
        },
      },
    },
    actions: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["priority", "text"],
        properties: {
          priority: { type: "string", enum: ["P0", "P1", "P2"] },
          text: { type: "string" },
        },
      },
    },
    competitorInsights: {
      type: "array",
      maxItems: 5,
      items: { type: "string" },
    },
    detailScores: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "score", "metrics", "notes"],
        properties: {
          title: { type: "string" },
          score: { type: "integer", minimum: 0, maximum: 100 },
          metrics: {
            type: "array",
            maxItems: 6,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["label", "value"],
              properties: {
                label: { type: "string" },
                value: { type: "string" },
              },
            },
          },
          notes: { type: "array", maxItems: 5, items: { type: "string" } },
        },
      },
    },
    comparisonRows: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["dimension", "gap", "current", "competitor", "suggestion"],
        properties: {
          dimension: { type: "string" },
          gap: { type: "string" },
          current: { type: "string" },
          competitor: { type: "string" },
          suggestion: { type: "string" },
        },
      },
    },
    imageReviews: {
      type: "array",
      maxItems: 80,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slotId", "label", "assetScore", "copyScore", "observations", "copyIssues", "suggestions", "competitorGap", "statusText"],
        properties: {
          slotId: { type: "string" },
          label: { type: "string" },
          assetScore: { type: "integer", minimum: 0, maximum: 100 },
          copyScore: { type: "integer", minimum: 0, maximum: 100 },
          observations: { type: "array", maxItems: 4, items: { type: "string" } },
          copyIssues: { type: "array", maxItems: 4, items: { type: "string" } },
          suggestions: { type: "array", maxItems: 4, items: { type: "string" } },
          competitorGap: { type: "string" },
          statusText: { type: "string" },
        },
      },
    },
  },
};

createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/audit-listing") {
      const payload = await readJsonBody(req);
      const result = await auditListing(payload);
      sendJson(res, 200, result);
      return;
    }

    if (req.method !== "GET") {
      sendText(res, 405, "Method not allowed");
      return;
    }

    await serveStatic(req, res);
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { error: "服务出错了，请稍后重试。", detail: error.message });
  }
}).listen(port, host, () => {
  const displayHost = host === "0.0.0.0" ? "你的局域网IP" : host;
  console.log(`Listing audit server: http://${displayHost}:${port}`);
  if (host === "0.0.0.0") {
    console.log("LAN mode enabled. Other devices on the same network can use your Mac's local IP address.");
  }
  console.log(`AI provider: ${apiProvider}; mode: ${apiMode}; model: ${model}`);
  if (!apiKey) {
    console.log("API key is not set. Using rule-based fallback scoring.");
  }
});

async function auditListing(payload) {
  payload.competitorFetches = await fetchCompetitorPages(payload.competitorLinks || []);
  if (apiKey && autoCaptureCompetitors) {
    const autoScreenshots = await captureCompetitorPages(payload.competitorLinks || []);
    payload.competitorScreenshots = [...(payload.competitorScreenshots || []), ...autoScreenshots];
  }
  const fallback = buildRuleResult(payload);
  if (!apiKey) {
    return {
      ...fallback,
      competitorInsights: [...fallback.competitorInsights, ...buildFetchInsights(payload.competitorFetches)].slice(0, 5),
      source: "rules",
      note: "未配置 API Key，当前为规则评分。",
    };
  }

  try {
    return { ...(await callOpenAI(payload, fallback)), source: "ai" };
  } catch (error) {
    console.error("AI scoring failed:", error);
    return {
      ...fallback,
      source: "rules",
      note: `模型读取失败，已切回规则评分：${formatModelError(error)}`,
    };
  }
}

async function callOpenAI(payload, fallback) {
  if (apiProvider === "gemini") return callGeminiChat(payload, fallback);
  if (apiMode === "chat") return callOpenAIChat(payload, fallback);

  const selectedAssets = selectAssetsForAi(payload.assets || []);
  const selectedCompetitorScreenshots = selectCompetitorScreenshotsForAi(payload.competitorScreenshots || [], selectedAssets.length);
  const content = [
    {
      type: "input_text",
      text: buildAuditPrompt(payload, fallback, selectedAssets, selectedCompetitorScreenshots),
    },
  ];

  selectedAssets.forEach((asset) => {
    content.push({
      type: "input_text",
      text: `图片位置：${asset.label}；文件名：${asset.name}`,
    });
    content.push({
      type: "input_image",
      image_url: asset.dataUrl,
    });
  });

  selectedCompetitorScreenshots.forEach((asset) => {
    content.push({
      type: "input_text",
      text: `竞品 ${asset.competitorIndex} 截图 ${asset.screenshotIndex}；文件名：${asset.name}`,
    });
    content.push({
      type: "input_image",
      image_url: asset.dataUrl,
    });
  });

  const response = await fetch(openaiEndpoint("/responses"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "user",
          content,
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "listing_audit_result",
          strict: true,
          schema: auditSchema,
        },
      },
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || `OpenAI API ${response.status}`);
  }

  const outputText = extractOutputText(data);
  const parsed = JSON.parse(outputText);
  return normalizeAiResult(parsed, fallback);
}

async function callOpenAIChat(payload, fallback) {
  const selectedAssets = selectAssetsForAi(payload.assets || []);
  const selectedCompetitorScreenshots = selectCompetitorScreenshotsForAi(payload.competitorScreenshots || [], selectedAssets.length);
  const content = [
    {
      type: "text",
      text: `${buildAuditPrompt(payload, fallback, selectedAssets, selectedCompetitorScreenshots)}

OpenAI compatible chat mode output requirements:
- Output exactly one JSON object.
- Do not wrap the JSON in Markdown.
- Do not add any explanation before or after the JSON.`,
    },
  ];

  selectedAssets.forEach((asset) => {
    content.push({
      type: "text",
      text: `图片位置：${asset.label}；文件名：${asset.name}`,
    });
    content.push({
      type: "image_url",
      image_url: { url: asset.dataUrl },
    });
  });

  selectedCompetitorScreenshots.forEach((asset) => {
    content.push({
      type: "text",
      text: `竞品 ${asset.competitorIndex} 截图 ${asset.screenshotIndex}；文件名：${asset.name}`,
    });
    content.push({
      type: "image_url",
      image_url: { url: asset.dataUrl },
    });
  });

  const response = await fetch(openaiEndpoint("/chat/completions"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content,
        },
      ],
      response_format: { type: "json_object" },
    }),
  });

  const data = await safeReadJson(response);
  if (!response.ok) {
    throw new Error(data.error?.message || data.error || `OpenAI chat API ${response.status}`);
  }

  const outputText = extractChatOutputText(data);
  const parsed = JSON.parse(extractJsonObjectText(outputText));
  return normalizeAiResult(parsed, fallback);
}

async function callGeminiChat(payload, fallback) {
  const selectedAssets = selectAssetsForAi(payload.assets || []);
  const selectedCompetitorScreenshots = selectCompetitorScreenshotsForAi(payload.competitorScreenshots || [], selectedAssets.length);
  const content = [
    {
      type: "text",
      text: `${buildAuditPrompt(payload, fallback, selectedAssets, selectedCompetitorScreenshots)}

Gemini 兼容模式输出要求：
- 只输出一个 JSON 对象。
- 不要输出 Markdown 代码块。
- 不要在 JSON 前后添加解释文字。`,
    },
  ];

  selectedAssets.forEach((asset) => {
    content.push({
      type: "text",
      text: `图片位置：${asset.label}；文件名：${asset.name}`,
    });
    content.push({
      type: "image_url",
      image_url: { url: asset.dataUrl },
    });
  });

  selectedCompetitorScreenshots.forEach((asset) => {
    content.push({
      type: "text",
      text: `竞品 ${asset.competitorIndex} 截图 ${asset.screenshotIndex}；文件名：${asset.name}`,
    });
    content.push({
      type: "image_url",
      image_url: { url: asset.dataUrl },
    });
  });

  const response = await fetch(openaiEndpoint("/chat/completions"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content,
        },
      ],
      response_format: { type: "json_object" },
    }),
  });

  const data = await safeReadJson(response);
  if (!response.ok) {
    throw new Error(data.error?.message || data.error || `Gemini API ${response.status}`);
  }

  const outputText = extractChatOutputText(data);
  const parsed = JSON.parse(extractJsonObjectText(outputText));
  return normalizeAiResult(parsed, fallback);
}

function openaiEndpoint(path) {
  const base = openaiBaseUrl.replace(/\/+$/, "");
  if (base.endsWith(path)) return base;
  return `${base}${path}`;
}

async function safeReadJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: text || `HTTP ${response.status}` };
  }
}

function formatModelError(error) {
  const parts = [error?.message, error?.cause?.code, error?.cause?.message].filter(Boolean);
  const message = [...new Set(parts)].join(" / ");
  if (!message) return "未知错误";
  if (message.includes("UND_ERR_CONNECT_TIMEOUT") || message.includes("Connect Timeout")) {
    return `${message}。终端连接中转 API 超时，请检查代理/VPN或中转域名是否可从终端访问。`;
  }
  if (message.includes("Incorrect API key")) {
    return `${message}。API Key 不正确或不是该中转平台的 Key。`;
  }
  if (message.includes("model") || message.includes("Model")) {
    return `${message}。请确认中转平台支持当前 OPENAI_MODEL。`;
  }
  return message;
}

function buildAuditPrompt(payload, fallback, selectedAssets, selectedCompetitorScreenshots) {
  return `
你是 Amazon listing 审核执行器。你的任务不是创造新的评分标准，而是严格根据“用户内部评分标准”和“用户提供的竞品 listing 信息”对这套 listing 进行结构化评分。

评分依据只有两层：
1. 用户内部评分标准：标题、主图/副图、五点、PA+ 页面等评分规则。
2. 竞品 listing 对比：用户输入的竞品链接、竞品标题/五点/图片结构/卖点观察等信息。

你可以读取图片和文案，但只能把它们映射到上述评分标准和竞品对比维度。不要使用泛泛的“AI觉得好不好看”作为评分依据。

用户内部评分标准原文结构如下。评分时必须逐项使用每个 item 的“评估点”和“评分”，不要自行发明新的评分标准：
${JSON.stringify(assessmentStandards, null, 2)}

重要规则：
- 上传槽位是 listing 素材容量上限，不是必须填满的要求。
- 主副图最多支持 1 张主图 + 9 张副图，但不因为未填满 9 张直接扣分。
- PA+ 最多支持 6 个模块、每模块 6 张图，但不因为未填满 6 个模块或 36 张图直接扣分。
- 是否需要补图/补模块，要看信息覆盖、评分标准、以及竞品 listing 是否普遍具备该模块。
- 如果表格“评分”里出现图片数量描述，只把它理解为信息覆盖程度的参考，不能把上传槽位未填满直接当作扣分原因。
- 视觉呈现力不能按图片数量评分，必须按评估表里的品牌VI、视觉统一、高清规范、排版专业度、图文可读性、品牌感与专业度判断。
- 如果无法读取或没有提供竞品素材，逐图分析仍然必须根据内部评估表的评估点和评分规则打分，不要写成“待结合竞品后才能判断”。
- 80 分以下不建议上线，85 分以上可作为优秀模板。

已上传图片会按位置提供。注意：只基于可见图片和用户输入判断，不要编造看不到的信息。

用户输入：
${JSON.stringify(
  {
    title: payload.title,
    brand: payload.brand,
    keywords: payload.keywords,
    bullets: payload.bullets,
    competitorLinks: payload.competitorLinks,
    competitorItems: payload.competitorItems,
    competitorNotes: payload.competitorNotes,
    competitorFetches: payload.competitorFetches,
    competitorScreenshotSummary: summarizeCompetitorScreenshots(payload.competitorScreenshots || []),
    assetSummary: summarizeAssets(payload.assets || []),
    hardRuleResult: fallback,
    aiImageCount: selectedAssets.length,
    competitorAiImageCount: selectedCompetitorScreenshots.length,
  },
  null,
  2,
)}

输出要求：
- 严格按 JSON Schema 输出。
- 所有 value、score、assetScore、copyScore、total、internal、competitive 都必须是 0-100 的百分制分数，不允许输出 1-5 分制。
- 如果评分表里写 4-5 分，你需要换算为 80-100；2-3 分换算为 40-60；1 分换算为 20 左右。
- 分数和文字评价必须一致：低于 20/100 必须代表严重不合格，不能同时写“优秀、可发布、无需修改”；如果评价正面，分数应进入相应高分区间。
- modules 必须使用 8 个评分维度，且 key 必须为：title、bullets、image_assets、image_copy、aplus_assets、aplus_copy、overall、conversion。
- detailScores 要围绕表格里的模块和评估点展开，至少覆盖标题、五点、图片素材/图片文案、A+/A+文案、整体转化判断。
- comparisonRows 必须写出当前 listing 与竞品 listing 的具体差异；竞品信息不足时要明确写“竞品信息不足”。
- imageReviews 必须逐张分析上传图片，包括图片素材本身、图片上文案、对应表格评估点、与竞品同类图片的差距和具体修改建议。
- imageReviews 必须覆盖所有当前 listing 上传图片，包括 main、sub、video，以及所有 slotId 以 ap 开头的 A+ 图片；不能因为已经分析了主副图就省略 A+ 图片。
- imageReviews 的数量必须等于 aiImageCount；每一条都必须保留对应的 slotId。若某张图看不清，也要返回该 slotId 并说明“图片可读性不足”，不能省略。
- 竞品截图只用于竞品对比和差异判断，不要把竞品截图当作当前 listing 的上传素材来评分。
- imageReviews 在竞品信息不足时，competitorGap 写“竞品信息不足，当前按内部评估表判断”，同时仍要给出 assetScore、copyScore 和可执行建议。
- actions 用 P0/P1/P2 表示优先级。
- 建议要可执行，适合直接发给运营或设计师。
- 如果竞品信息不足，必须明确说明“不足以完成完整竞品对比”，不要假装已经读取了竞品页面。
`.trim();
}

async function fetchCompetitorPages(links) {
  const targets = links.slice(0, 5).filter(Boolean);
  const results = [];
  for (const url of targets) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 ListingAuditBot/0.1",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      clearTimeout(timeout);
      const html = await response.text();
      const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() || "";
      const text = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 3000);
      results.push({
        url,
        ok: response.ok,
        status: response.status,
        title,
        textSnippet: text,
      });
    } catch (error) {
      results.push({
        url,
        ok: false,
        status: 0,
        title: "",
        textSnippet: "",
        error: error.name === "AbortError" ? "读取超时" : error.message,
      });
    }
  }
  return results;
}

async function captureCompetitorPages(links) {
  const targets = links.slice(0, maxAutoCompetitorCaptures).filter(Boolean);
  const captures = [];
  for (const [index, url] of targets.entries()) {
    try {
      const capture = await captureCompetitorPage(url, index + 1);
      if (capture) captures.push(capture);
    } catch (error) {
      console.warn(`Competitor screenshot failed for ${url}:`, formatModelError(error));
    }
  }
  return captures;
}

async function captureCompetitorPage(url, competitorIndex) {
  const dir = await mkdtemp(join(tmpdir(), "listing-competitor-"));
  const outputPath = join(dir, `competitor-${competitorIndex}.png`);
  const userDataDir = join(dir, "chrome-profile");
  try {
    await execFileAsync(
      chromePath,
      [
        "--headless=new",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--no-sandbox",
        "--hide-scrollbars",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${userDataDir}`,
        "--window-size=1440,2200",
        `--screenshot=${outputPath}`,
        url,
      ],
      { timeout: 25000, maxBuffer: 1024 * 1024 },
    );
    const buffer = await readFile(outputPath);
    return {
      competitorIndex,
      screenshotIndex: 1,
      name: `自动抓取竞品页面-${competitorIndex}.png`,
      dataUrl: `data:image/png;base64,${buffer.toString("base64")}`,
      sourceUrl: url,
      autoCaptured: true,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function buildFetchInsights(fetches = []) {
  if (!fetches.length) return [];
  const okCount = fetches.filter((item) => item.ok && item.textSnippet).length;
  return [
    okCount
      ? `已尝试读取 ${fetches.length} 个竞品链接，其中 ${okCount} 个返回了可分析页面文本。`
      : `已尝试读取 ${fetches.length} 个竞品链接，但页面可能被 Amazon 阻挡；建议上传竞品截图或粘贴竞品信息。`,
  ];
}

function selectAssetsForAi(assets) {
  const withImages = assets.filter((asset) => asset.dataUrl);
  const priority = [
    "main",
    "sub1",
    "sub2",
    "sub3",
    "sub4",
    "sub5",
    "sub6",
    "sub7",
    "sub8",
    "sub9",
    "video",
  ];
  const selected = [];
  priority.forEach((slotId) => {
    const asset = withImages.find((item) => item.slotId === slotId);
    if (asset) selected.push(asset);
  });
  withImages
    .filter((asset) => asset.slotId.startsWith("ap"))
    .forEach((asset) => {
      if (selected.length < maxAiImages) selected.push(asset);
    });
  withImages.forEach((asset) => {
    if (selected.length < maxAiImages && !selected.some((item) => item.slotId === asset.slotId)) selected.push(asset);
  });
  return selected.slice(0, maxAiImages);
}

function selectCompetitorScreenshotsForAi(screenshots, usedImageCount = 0) {
  return screenshots.filter((asset) => asset.dataUrl).slice(0, Math.max(0, maxAiImages - usedImageCount));
}

function summarizeAssets(assets) {
  const subCount = assets.filter((asset) => /^sub\d+$/.test(asset.slotId)).length;
  const paCounts = Array.from({ length: 6 }, (_, index) => {
    const moduleId = `ap${index + 1}`;
    return assets.filter((asset) => asset.slotId.startsWith(`${moduleId}_`)).length;
  });
  return {
    hasMain: assets.some((asset) => asset.slotId === "main"),
    subCount,
    hasVideoOrKv: assets.some((asset) => asset.slotId === "video"),
    paCounts,
    totalImages: assets.length,
  };
}

function summarizeCompetitorScreenshots(screenshots) {
  return Array.from({ length: 5 }, (_, index) => {
    const competitorIndex = index + 1;
    const items = screenshots.filter((asset) => asset.competitorIndex === competitorIndex);
    return {
      competitorIndex,
      screenshotCount: items.length,
      autoCapturedCount: items.filter((asset) => asset.autoCaptured).length,
    };
  });
}

function buildRuleResult(payload) {
  const inputs = {
    title: payload.title || "",
    brand: payload.brand || "",
    keywords: payload.keywords || [],
    bullets: payload.bullets || [],
    competitorLinks: payload.competitorLinks || [],
    competitorItems: payload.competitorItems || [],
    competitorNotes: payload.competitorNotes || "",
    competitorScreenshotCount: (payload.competitorScreenshots || []).length,
  };
  const titleScore = scoreTitle(inputs);
  const imageScore = scoreImages(payload.assets || []);
  const bulletScore = scoreBullets(inputs);
  const competitive = scoreCompetitive(inputs, imageScore, titleScore, bulletScore);
  const titleValue = toPercent(titleScore.score);
  const bulletValue = toPercent(bulletScore.score);
  const imageValue = toPercent(imageScore.score);
  const aplusValue = toPercent(imageScore.apScore);
  const competitorValue = toPercent(competitive);
  const imageCopyValue = imageScore.counts.subCount > 0 ? 60 : 50;
  const aplusCopyValue = imageScore.counts.apImageCount > 0 ? 60 : 50;
  const overallValue = Math.round(average([titleValue, bulletValue, imageValue, imageCopyValue, aplusValue, aplusCopyValue]));
  const conversionValue = Math.round(overallValue * 0.7 + competitorValue * 0.3);
  const modules = addModuleReasons([
    { key: "title", label: "标题评分", short: "标题", value: titleValue },
    { key: "bullets", label: "五点评分", short: "五点", value: bulletValue },
    { key: "image_assets", label: "图片素材评分", short: "素材", value: imageValue },
    { key: "image_copy", label: "图片文案评分", short: "图文案", value: imageCopyValue },
    { key: "aplus_assets", label: "A+评分", short: "A+", value: aplusValue },
    { key: "aplus_copy", label: "A+文案评分", short: "A+文案", value: aplusCopyValue },
    { key: "overall", label: "整体评分", short: "整体", value: overallValue },
    { key: "conversion", label: "预计转化率评分", short: "转化", value: conversionValue },
  ]);
  const internal = Math.round(average(modules.slice(0, 7).map((item) => item.value)));
  const competitiveScore = competitorValue;
  const total = Math.round(internal * 0.65 + competitiveScore * 0.35);
  const competitorCount = countCompetitorSamples(inputs);
  return {
    total,
    internal,
    competitive: competitiveScore,
    modules,
    actions: buildActions(inputs, imageScore, titleScore, bulletScore).map(([priority, text]) => ({ priority, text })),
    competitorCount,
    competitorInsights: buildCompetitorInsights(inputs, imageScore),
    detailScores: buildDetailScores(inputs, modules, imageScore),
    comparisonRows: buildComparisonRows(inputs, modules, imageScore),
    imageReviews: buildImageReviews(payload.assets || [], imageScore),
  };
}

function scoreImages(assets) {
  const slotIds = new Set(assets.map((asset) => asset.slotId));
  const hasMain = slotIds.has("main");
  const subIds = ["sub1", "sub2", "sub3", "sub4", "sub5", "sub6", "sub7", "sub8", "sub9"];
  const subCount = subIds.filter((id) => slotIds.has(id)).length;
  const apIds = ["ap1", "ap2", "ap3", "ap4", "ap5", "ap6"];
  const apModuleCounts = apIds.map((id) => {
    return Array.from({ length: 6 }, (_, index) => `${id}_${index + 1}`).filter((slotId) => slotIds.has(slotId)).length;
  });
  const apCount = apModuleCounts.filter((count) => count > 0).length;
  const apImageCount = apModuleCounts.reduce((sum, count) => sum + count, 0);
  const completeApModules = apModuleCounts.filter((count) => count >= 5).length;
  const hasVideo = slotIds.has("video");
  const main = hasMain ? 4 : 1;
  const secondary = subCount > 0 ? 3 : 2;
  const scene = subCount > 0 ? 3 : 2;
  const design = subCount > 0 ? 3 : 2;
  const video = hasVideo ? 3 : 3;
  const apStructure = apCount > 0 ? 3 : 3;
  return {
    score: average([main, secondary, scene, design, video]),
    apScore: average([
      apStructure,
      3,
      3,
      3,
    ]),
    details: { main, secondary, scene, design, video, apStructure },
    counts: { subCount, apCount, apImageCount, completeApModules, apModuleCounts, hasMain, hasVideo },
  };
}

function scoreTitle({ title, brand, keywords }) {
  const length = title.length;
  let character = 1;
  if (length >= 155 && length <= 200) character = 5;
  else if (length >= 120 && length < 155) character = 3;
  else if (length > 0 && length <= 220) character = 2;
  if (/[~!！]/.test(title) || (title && title === title.toUpperCase())) character = Math.min(character, 1);
  const lowerTitle = title.toLowerCase();
  const hitKeywords = keywords.filter((word) => lowerTitle.includes(word)).length;
  const keyword = keywords.length ? clamp(Math.round((hitKeywords / keywords.length) * 5)) : title ? 3 : 1;
  const structure =
    (brand && lowerTitle.includes(brand.toLowerCase()) ? 1 : 0) +
    (keywords.length && hitKeywords > 0 ? 1 : 0) +
    (/,/.test(title) ? 1 : 0) +
    (/\d/.test(title) ? 1 : 0);
  const semantic = title ? (title.split(/[,，]/).length <= 6 ? 4 : 2) : 1;
  return {
    score: average([character, keyword, clamp(structure + 1), semantic]),
    details: { character, keyword, structure: clamp(structure + 1), semantic },
  };
}

function scoreBullets({ bullets, keywords }) {
  const joined = bullets.join(" ").toLowerCase();
  const hitKeywords = keywords.filter((word) => joined.includes(word)).length;
  const keyword = keywords.length ? clamp(Math.round((hitKeywords / keywords.length) * 5)) : bullets.length ? 3 : 1;
  const structure = bullets.length >= 5 ? 5 : bullets.length >= 3 ? 3 : bullets.length ? 2 : 1;
  const focus = bullets.length && bullets.every((item) => item.length < 280) ? 4 : bullets.length ? 2 : 1;
  const semantic = bullets.length ? (joined.length / Math.max(bullets.length, 1) > 60 ? 4 : 2) : 1;
  const reason =
    /why|reason|trust|warranty|guarantee|support|choose|安心|质保|售后|安全|信任/i.test(joined) ? 4 : 2;
  return {
    score: average([keyword, focus, structure, semantic, reason]),
    details: { keyword, focus, structure, semantic, reason },
  };
}

function scoreCompetitive(inputs, imageScore, titleScore, bulletScore) {
  const sampleCount = countCompetitorSamples(inputs);
  const linkScore = sampleCount >= 3 ? 5 : sampleCount >= 1 ? 3 : 1;
  const copyCompleteness = titleScore.score >= 3.5 && bulletScore.score >= 3.5 ? 4 : 2;
  return average([linkScore, copyCompleteness]);
}

function countCompetitorSamples(inputs) {
  if (Array.isArray(inputs.competitorItems)) {
    return inputs.competitorItems.filter((item) => item.link || item.screenshotCount > 0).length;
  }
  return inputs.competitorLinks?.length || 0;
}

function buildActions(inputs, imageScore, titleScore, bulletScore) {
  const actions = [];
  if (!imageScore.counts.hasMain) actions.push(["P0", "补齐主图位；主图是点击和合规判断的第一入口。"]);
  if (titleScore.details.character < 4) actions.push(["P1", "标题长度或格式未达到理想区间，建议控制在 155-200 字符并避免特殊符号。"]);
  if (titleScore.details.keyword < 4) actions.push(["P1", "核心关键词覆盖不足，建议把主关键词放到标题前段。"]);
  if (bulletScore.details.structure < 5) actions.push(["P1", "五点描述建议整理为 5 条，每条聚焦一个核心卖点。"]);
  if (bulletScore.details.reason < 4) actions.push(["P2", "五点里可增加消费者关心的信任理由，例如质保、安装难度、使用安全感。"]);
  return actions.slice(0, 8);
}

function buildCompetitorInsights(inputs, imageScore) {
  const hasNotes = Boolean(inputs.competitorNotes?.trim());
  const sampleCount = countCompetitorSamples(inputs);
  return [
    `当前提供 ${sampleCount} 个竞品样本，其中 ${inputs.competitorLinks.length} 个包含链接，${inputs.competitorScreenshotCount || 0} 张竞品截图。`,
    sampleCount ? "系统会基于已提供的链接、截图或文字信息做横向对比。" : "竞品模块为可选项；未填写时只输出内部标准评分，并标注竞品信息不足。",
    hasNotes ? "当前可基于你粘贴的竞品信息做对比。" : "如需更具体的竞品差异，可粘贴竞品标题、五点、图片结构或上传竞品截图。",
    imageScore.counts.apCount >= 2 ? "PA+ 已有基础结构，可进一步比较卖点深度。" : "PA+ 卖点延展需要复核；是否补充模块应看品牌表达和竞品常见内容，而不是看槽位是否填满。",
  ];
}

function buildDetailScores(inputs, modules, imageScore) {
  const byKey = Object.fromEntries(modules.map((item) => [item.key, item]));
  const visualScore = Math.round(average([byKey.image_assets?.value || 0, byKey.image_copy?.value || 0, byKey.aplus_assets?.value || 0]));
  return [
    {
      title: "视觉呈现力",
      score: visualScore,
      metrics: [
        { label: "品牌调性", value: visualScore >= 80 ? "统一清晰" : visualScore >= 60 ? "需要复核" : "不清晰" },
        { label: "视觉设计", value: visualScore >= 80 ? "专业美观" : visualScore >= 60 ? "可优化" : "偏弱" },
        { label: "图文表达", value: visualScore >= 80 ? "清晰克制" : visualScore >= 60 ? "需精简" : "不够清晰" },
        { label: "规范质量", value: imageScore.counts.hasMain ? "主图已上传，需按规范复核" : "缺少主图，无法判断主图规范" },
      ],
      notes: [
        "视觉呈现力按评估表里的品牌VI、排版统一、高清规范、图文可读性和专业度判断，不按上传数量打分。",
        "没有竞品素材时，逐图分析优先回到内部评估表；有竞品截图时，再补充横向差异。",
      ],
    },
    {
      title: "标题与关键词",
      score: byKey.title?.value || 0,
      metrics: [
        { label: "标题字符", value: `${inputs.title.length} 字符` },
        { label: "识别关键词", value: `${inputs.keywords.length} 个` },
        { label: "推断品牌", value: inputs.brand || "未识别" },
        { label: "结构", value: (byKey.title?.value || 0) >= 80 ? "较清晰" : "待优化" },
      ],
      notes: ["标题应兼顾品牌、核心关键词、功能点和适用范围。", "核心关键词建议放在标题前段，避免重复堆砌。"],
    },
    {
      title: "五点描述",
      score: byKey.bullets?.value || 0,
      metrics: [
        { label: "五点数量", value: `${inputs.bullets.length}/5` },
        { label: "关键词融入", value: inputs.keywords.length ? "已提供关键词" : "未提供关键词" },
        { label: "消费者理由", value: /why|reason|trust|warranty|guarantee|support|choose|安心|质保|售后|安全|信任/i.test(inputs.bullets.join(" ")) ? "有体现" : "不足" },
        { label: "表达状态", value: (byKey.bullets?.value || 0) >= 80 ? "较完整" : "需补强" },
      ],
      notes: ["每条 Bullet 建议只聚焦一个核心卖点。", "需要把功能点翻译成用户收益，而不只是堆参数。"],
    },
    {
      title: "A+页面",
      score: Math.round(average([byKey.aplus_assets?.value || 0, byKey.aplus_copy?.value || 0])),
      metrics: [
        { label: "A+素材", value: `${byKey.aplus_assets?.value || 0}/100` },
        { label: "A+文案", value: `${byKey.aplus_copy?.value || 0}/100` },
        { label: "模块结构", value: imageScore.counts.apCount > 0 ? "已提供，按质量复核" : "未上传 A+ 素材" },
        { label: "评估重点", value: "品牌VI/卖点延展/视觉统一" },
      ],
      notes: [
        "A+评分按评估表里的模块结构、卖点呈现、视觉设计、图片质量、品牌感与展示形式判断。",
        "A+不按槽位是否填满扣分；未上传时会标注无法进行图像质量判断。",
      ],
    },
    {
      title: "竞品竞争力",
      score: byKey.conversion?.value || 0,
      metrics: [
        { label: "竞品样本", value: `${countCompetitorSamples(inputs)}/5` },
        { label: "竞品信息", value: inputs.competitorNotes ? "已粘贴" : "未粘贴" },
        { label: "对比维度", value: "素材/文案/A+" },
        { label: "转化判断", value: (byKey.conversion?.value || 0) >= 75 ? "具备基础竞争力" : "需要补样本或补素材" },
      ],
      notes: ["竞品链接本身不能代表页面内容，建议粘贴竞品 listing 要点或上传竞品截图。", "对比重点是头部竞品是否普遍具备某些模块，而当前 listing 是否缺失。"],
    },
  ];
}

function buildComparisonRows(inputs, modules, imageScore) {
  const byKey = Object.fromEntries(modules.map((item) => [item.key, item]));
  return [
    {
      dimension: "副图信息覆盖",
      gap: imageScore.counts.subCount >= 4 ? "差距较小" : "可能不足",
      current: `已上传 ${imageScore.counts.subCount} 张副图，最多支持 9 张`,
      competitor: inputs.competitorNotes ? "按已粘贴竞品信息对比" : "竞品信息不足",
      suggestion: "不是必须填满 9 张；优先补竞品常见但当前缺失的场景、尺寸、安装、对比或信任理由图。",
    },
    {
      dimension: "PA+ 页面深度",
      gap: imageScore.counts.apCount >= 2 ? "有基础结构" : "可能不足",
      current: `已使用 PA+ 模块 ${imageScore.counts.apCount}/6 上限，总图片 ${imageScore.counts.apImageCount}/36 上限`,
      competitor: inputs.competitorNotes ? "根据竞品 A+ 模块描述进行参考" : "竞品信息不足",
      suggestion: "PA+ 不要求填满；只需保证已使用模块能覆盖品牌、卖点延展、安装/对比/场景等必要信息。",
    },
    {
      dimension: "视觉呈现力",
      gap: average([byKey.image_assets?.value || 0, byKey.image_copy?.value || 0, byKey.aplus_assets?.value || 0]) >= 75 ? "基本达标" : "需要提升",
      current: "当前按品牌调性、视觉统一、排版专业度、图文可读性和 Amazon 规范判断",
      competitor: inputs.competitorNotes ? "可结合已提供竞品信息判断视觉表达差异" : "竞品信息不足",
      suggestion: "即使没有竞品素材，也先按内部评估表复核品牌VI、高清质量、排版和图文表达。",
    },
    {
      dimension: "文案卖点差异",
      gap: (byKey.bullets?.value || 0) >= 75 ? "基础可用" : "表达偏弱",
      current: `五点 ${inputs.bullets.length}/5，关键词 ${inputs.keywords.length} 个`,
      competitor: inputs.competitorNotes ? "可从已粘贴竞品卖点中提取差异" : "竞品信息不足",
      suggestion: "把竞品反复强调的功能点列出来，再判断当前 listing 是否缺失或表达弱。",
    },
  ];
}

function buildImageReviews(assets) {
  return assets.slice(0, 30).map((asset) => {
    const isAplus = asset.slotId?.startsWith("ap");
    const isMain = asset.slotId === "main";
    return {
      slotId: asset.slotId || "",
      label: `${asset.label || asset.slotId || "图片"} · ${asset.name || "未命名"}`,
      assetScore: 0,
      copyScore: 0,
      needsVision: true,
      statusText: "待模型读图",
      observations: [
        isMain
          ? "按评估表主图标准检查：白底、单一产品、正面清晰、长边可支持放大，无 logo/文字/水印/边框。"
          : isAplus
            ? "按评估表 A+ 标准检查：是否符合品牌VI、排版统一、高清、品牌感和专业度是否清晰。"
            : "按评估表副图标准检查：是否清晰表达场景、功能、尺寸/配件、安装/使用、对比或信任理由。",
      ],
      copyIssues: [
        isMain
          ? "主图通常不应出现营销文案；如有文字、logo、水印或边框，应按主图合规项扣分。"
          : "图片文案按评估表的图片设计质量判断：是否简洁明了、图文对应、可读、不拥挤、不冗杂。",
      ],
      suggestions: [
        isAplus
          ? "优先检查品牌调性、视觉统一、卖点延展和模块节奏，而不是看是否填满所有 A+ 槽位。"
          : "优先检查画面是否帮助消费者快速理解卖点，而不是看该组图片数量是否填满。",
      ],
      competitorGap: "竞品信息不足，当前按内部评估表判断",
    };
  });
}

function normalizeAiResult(result, fallback) {
  const resultModules = normalizeModuleList(result.modules);
  const modulesByKey = new Map(resultModules.map((item) => [item.key, item]));
  const modules = fallback.modules.map((item) => {
    const aiItem = modulesByKey.get(item.key);
    const merged = {
      ...item,
      ...aiItem,
      value: normalizePercentScore(aiItem?.value ?? item.value, item.value),
    };
    return {
      ...merged,
      issues: merged.issues?.length ? merged.issues : defaultModuleIssues(merged),
      suggestions: merged.suggestions?.length ? merged.suggestions : defaultModuleSuggestions(merged),
    };
  });
  const internal = normalizePercentScore(result.internal, fallback.internal);
  const competitive = normalizePercentScore(result.competitive, fallback.competitive);
  const total = normalizePercentScore(result.total, fallback.total);
  return {
    total,
    internal,
    competitive,
    modules,
    actions: (Array.isArray(result.actions) ? result.actions : fallback.actions).slice(0, 8),
    competitorCount: Number(result.competitorCount ?? fallback.competitorCount),
    competitorInsights: Array.isArray(result.competitorInsights) && result.competitorInsights.length ? result.competitorInsights : fallback.competitorInsights,
    detailScores: normalizeDetailScores(mergeDetailScores(result.detailScores, fallback.detailScores)),
    comparisonRows: Array.isArray(result.comparisonRows) && result.comparisonRows.length ? result.comparisonRows : fallback.comparisonRows,
    imageReviews: mergeImageReviews(result.imageReviews, fallback.imageReviews),
  };
}

function normalizeModuleList(modules) {
  if (Array.isArray(modules)) return modules.filter((item) => item && typeof item === "object");
  if (!modules || typeof modules !== "object") return [];
  return Object.entries(modules)
    .map(([key, value]) => {
      if (value && typeof value === "object") return { key: value.key || key, ...value };
      return { key, value };
    })
    .filter((item) => item.key);
}

function normalizePercentScore(value, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  if (number > 0 && number <= 5) return Math.round(number * 20);
  return clamp(number, 0, 100, fallback);
}

function normalizeDetailScores(details = []) {
  return details.map((item) => ({
    ...item,
    score: normalizePercentScore(item.score, 0),
  }));
}

function normalizeImageReviews(reviews = []) {
  return reviews.map((item) => {
    const assetScore = normalizePercentScore(item.assetScore, 0);
    const copyScore = normalizePercentScore(item.copyScore, 0);
    const hasAnalysis =
      [item.observations, item.copyIssues, item.suggestions].some((list) => Array.isArray(list) && list.length) ||
      assetScore > 0 ||
      copyScore > 0;
    const staleWaitingText = /待模型读图|waiting/i.test(item.statusText || "");
    return {
      ...item,
      assetScore,
      copyScore,
      needsVision: hasAnalysis ? false : item.needsVision,
      statusText: staleWaitingText && hasAnalysis ? "" : item.statusText,
    };
  });
}

function mergeImageReviews(resultReviews, fallbackReviews) {
  const reviews = normalizeImageReviews(Array.isArray(resultReviews) && resultReviews.length ? resultReviews : []);
  const existing = new Set(reviews.map((item) => item.slotId).filter(Boolean));
  normalizeImageReviews(fallbackReviews || []).forEach((fallbackItem) => {
    if (!existing.has(fallbackItem.slotId)) {
      reviews.push({
        ...fallbackItem,
        statusText: fallbackItem.slotId?.startsWith("ap") ? "模型漏回，按表补充" : "模型漏回",
        competitorGap: fallbackItem.slotId?.startsWith("ap")
          ? "模型未返回该 A+ 图片逐图分析，已按内部评估表补充"
          : fallbackItem.competitorGap,
      });
      existing.add(fallbackItem.slotId);
    }
  });
  return reviews.length ? reviews : fallbackReviews;
}

function mergeDetailScores(resultDetails, fallbackDetails) {
  const details = Array.isArray(resultDetails) && resultDetails.length ? [...resultDetails] : [];
  const requiredTitles = ["视觉呈现力", "标题与关键词", "五点描述", "A+页面", "竞品竞争力"];
  requiredTitles.forEach((title) => {
    if (!details.some((item) => item.title === title)) {
      const fallbackItem = fallbackDetails.find((item) => item.title === title);
      if (fallbackItem) details.push(fallbackItem);
    }
  });
  return details.length ? details : fallbackDetails;
}

function addModuleReasons(modules) {
  return modules.map((module) => ({
    ...module,
    issues: defaultModuleIssues(module),
    suggestions: defaultModuleSuggestions(module),
  }));
}

function defaultModuleIssues(module) {
  const level = scoreLevel(module.value);
  const issuesByKey = {
    title: {
      high: ["标题已基本覆盖字符长度、关键词、结构和语义流畅度，接近评分表 4-5 分标准。"],
      mid: ["标题基础可用，但可能存在核心关键词不够前置、品牌/型号/功能结构不够清晰，或语义略显堆砌。"],
      low: ["标题在字符长度、核心关键词覆盖、结构完整度或语义流畅度上有明显短板，按评分表只能落在较低区间。"],
    },
    bullets: {
      high: ["五点结构和卖点表达较完整，基本符合关键词自然融入、每点聚焦一个功能、消费者理由清晰的要求。"],
      mid: ["五点有基础卖点，但可能存在功能点混在一起、信任理由不足、关键词融入不自然或小标题不够清晰。"],
      low: ["五点数量或结构不足，核心功能、用户痛点、Reason to believe 覆盖不完整。"],
    },
    image_assets: {
      high: ["图片素材整体较符合主图合规、副图场景/功能/尺寸/安装/对比信息表达和视觉专业度要求。"],
      mid: ["图片素材有基础展示，但在主图规范、场景代入、功能图示、尺寸/安装/对比信息或视觉统一上仍有缺口。"],
      low: ["图片素材未充分证明产品卖点，主图合规或副图信息层级、场景、功能、尺寸、安装、对比表达不足。"],
    },
    image_copy: {
      high: ["图片文案基本做到图文对应、卖点聚焦、可读性和排版清晰。"],
      mid: ["图片文案有卖点表达，但可能存在字太多、层级不清、与画面对应弱或阅读成本偏高。"],
      low: ["图片文案没有有效帮助理解卖点，可能出现表达空泛、拥挤、不可读或与画面不对应。"],
    },
    aplus_assets: {
      high: ["A+ 素材在品牌VI、模块结构、视觉统一、高清质量和专业度上表现较完整。"],
      mid: ["A+ 有基础框架，但品牌感、模块节奏、视觉统一、高清质量或卖点延展还不够强。"],
      low: ["A+ 素材结构散乱或品牌感不足，未形成清晰的品牌介绍、功能演示、安装图解、对比表等内容承接。"],
    },
    aplus_copy: {
      high: ["A+ 文案能进一步延展卖点，和图片模块配合较好。"],
      mid: ["A+ 文案有基础说明，但可能偏重复五点，缺少品牌故事、优势解释或场景化说服。"],
      low: ["A+ 文案延展不足，未有效解释功能优势、创新点、品牌信任感或用户痛点。"],
    },
    overall: {
      high: ["标题、五点、图片和 A+ 的主要评估点整体较均衡，没有明显拖后腿模块。"],
      mid: ["整体已有基础，但至少一个关键模块没有达到 4-5 分标准，影响最终上线质量。"],
      low: ["多个核心模块仍停留在基础或缺失状态，整体 listing 还不足以支撑稳定转化。"],
    },
    conversion: {
      high: ["从内部标准和现有竞品信息看，转化基础较完整，差异化表达较清楚。"],
      mid: ["预计转化率受素材说服力、卖点清晰度或竞品信息不足影响，仍需补强关键证据。"],
      low: ["当前 listing 的点击理由、信任理由或竞品差异化不足，预计转化支撑偏弱。"],
    },
  };
  return issuesByKey[module.key]?.[level] || ["该模块需要按评分表逐项复核。"];
}

function scoreLevel(value) {
  if (value >= 85) return "high";
  if (value >= 60) return "mid";
  return "low";
}

function defaultModuleSuggestions(module) {
  const suggestionsByKey = {
    title: ["按评分表复核标题字符、核心关键词前置、品牌/型号/功能结构和语义流畅度。"],
    bullets: ["按评分表把五点拆成清晰 Bullet，每点聚焦一个功能，并补充消费者信任理由。"],
    image_assets: ["按评分表复核主图合规、副图场景/功能/尺寸/安装/对比表达，以及整体视觉专业度。"],
    image_copy: ["检查图片文案是否聚焦单一卖点、可读、和画面对应，并避免信息拥挤。"],
    aplus_assets: ["按评分表复核 A+ 模块结构、品牌VI、排版统一、高清质量和品牌专业度。"],
    aplus_copy: ["让 A+ 文案承担卖点延展，不要只是重复标题或五点。"],
    overall: ["优先处理低于 70 分的模块，避免单项短板拖低整体转化。"],
    conversion: ["补充竞品截图或竞品信息后，可进一步判断差异化卖点和预计转化竞争力。"],
  };
  return suggestionsByKey[module.key] || ["按评分表逐项复核低分评估点。"];
}

function extractOutputText(data) {
  if (data.output_text) return data.output_text;
  const texts = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.text) texts.push(content.text);
    }
  }
  if (!texts.length) throw new Error("AI 没有返回可解析文本。");
  return texts.join("\n");
}

function extractChatOutputText(data) {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const text = content
      .map((item) => item.text || item.content || "")
      .filter(Boolean)
      .join("\n");
    if (text) return text;
  }
  throw new Error("Gemini 没有返回可解析文本。");
}

function extractJsonObjectText(text) {
  const trimmed = text.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  throw new Error("模型返回内容不是 JSON。");
}

async function readJsonBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 70 * 1024 * 1024) throw new Error("上传内容过大，请减少图片后重试。");
  }
  return JSON.parse(body || "{}");
}

async function serveStatic(req, res) {
  const requestPath = decodeURIComponent(new URL(req.url, `http://127.0.0.1:${port}`).pathname);
  const cleanPath = normalize(requestPath === "/" ? "/index.html" : requestPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(rootDir, cleanPath);
  if (!filePath.startsWith(rootDir)) {
    sendText(res, 403, "Forbidden");
    return;
  }
  try {
    const file = await readFile(filePath);
    res.writeHead(200, { "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream" });
    res.end(file);
  } catch {
    sendText(res, 404, "Not found");
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function toPercent(scoreOutOfFive) {
  return Math.round((scoreOutOfFive / 5) * 100);
}

function clamp(value, min = 1, max = 5, fallback = min) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}
