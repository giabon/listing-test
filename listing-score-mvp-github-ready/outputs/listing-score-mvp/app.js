const assetGroups = [
  {
    title: "主副图",
    note: "用于判断主图合规、副图完整度、场景、尺寸、安装、对比等信息。",
    type: "single",
    slots: [
      ["main", "主图", "白底、单一产品、高清合规"],
      ["sub1", "副图 1", "核心卖点或产品角度"],
      ["sub2", "副图 2", "场景/生活方式"],
      ["sub3", "副图 3", "功能展示"],
      ["sub4", "副图 4", "尺寸/配件"],
      ["sub5", "副图 5", "安装/使用流程"],
      ["sub6", "副图 6", "对比/信任理由"],
      ["sub7", "副图 7", "补充卖点"],
      ["sub8", "副图 8", "补充场景"],
      ["sub9", "副图 9", "补充信息"],
    ],
  },
  {
    title: "KV/视频封面",
    note: "可放品牌 KV、视频封面或产品演示封面。",
    type: "single",
    slots: [["video", "KV/视频封面", "可选：产品演示视频"]],
  },
  {
    title: "PA+",
    note: "PA+ 1 到 PA+ 6 是可用模块上限；按实际 listing 结构上传即可，不要求填满。",
    type: "paMatrix",
    slots: [
      ["ap1", "PA+ 1"],
      ["ap2", "PA+ 2"],
      ["ap3", "PA+ 3"],
      ["ap4", "PA+ 4"],
      ["ap5", "PA+ 5"],
      ["ap6", "PA+ 6"],
    ],
  },
];

const singleSlots = assetGroups.flatMap((group) =>
  group.type === "single" ? group.slots.map((slot) => ({ groupType: group.type, slot })) : [],
);

const state = {
  files: {},
  competitorFiles: Array.from({ length: 5 }, () => []),
  draggingSlotId: null,
};

const slotGrid = document.querySelector("#slotGrid");
const template = document.querySelector("#slotTemplate");
const bulkUpload = document.querySelector("#bulkUpload");
const folderUpload = document.querySelector("#folderUpload");
const competitors = document.querySelector("#competitors");
const scoreBtn = document.querySelector("#scoreBtn");
const bulletInputs = document.querySelector("#bulletInputs");
const openReportBtn = document.querySelector("#openReportBtn");
const closeReportBtn = document.querySelector("#closeReportBtn");
const exportPdfBtn = document.querySelector("#exportPdfBtn");
const reportOverlay = document.querySelector("#reportOverlay");

function initSlots() {
  assetGroups.forEach((group) => {
    const section = document.createElement("section");
    section.className = `asset-group ${group.type === "paMatrix" ? "pa-group" : ""}`;
    section.innerHTML = `
      <div class="asset-group-head">
        <h3>${group.title}</h3>
        <p>${group.note}</p>
      </div>
      <div class="asset-grid"></div>
    `;
    const grid = section.querySelector(".asset-grid");
    if (group.type === "paMatrix") {
      grid.className = "pa-module-list";
      group.slots.forEach(([moduleId, title]) => {
        const module = document.createElement("section");
        module.className = "pa-module";
        module.innerHTML = `<h4>${title}</h4><div class="pa-cell-grid"></div>`;
        const cellGrid = module.querySelector(".pa-cell-grid");
        for (let index = 1; index <= 6; index += 1) {
          const cellId = `${moduleId}_${index}`;
          const node = createSlotNode(cellId, `${title}-${index}`, "上传图片", "paImage");
          node.classList.add("pa-cell");
          cellGrid.appendChild(node);
        }
        grid.appendChild(module);
      });
      slotGrid.appendChild(section);
      return;
    }
    group.slots.forEach(([id, title, hint]) => {
      const node = createSlotNode(id, title, hint, group.type);
      grid.appendChild(node);
    });
    slotGrid.appendChild(section);
  });
}

function createSlotNode(id, title, hint, type) {
  const node = template.content.firstElementChild.cloneNode(true);
  node.dataset.slot = id;
  node.dataset.type = type;
  node.querySelector("strong").textContent = title;
  node.querySelector("small").textContent = hint;
  node.querySelector(".slot-remove").addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearSlotFile(id);
  });
  node.querySelector("input").addEventListener("change", (event) => {
    const [file] = Array.from(event.target.files).filter((item) => item.type.startsWith("image/"));
    if (file) assignFile(id, file);
  });
  node.addEventListener("dragstart", (event) => {
    if (!state.files[id]) {
      event.preventDefault();
      return;
    }
    state.draggingSlotId = id;
    node.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  });
  node.addEventListener("dragend", () => {
    state.draggingSlotId = null;
    node.classList.remove("dragging");
    document.querySelectorAll(".slot.drag-over").forEach((slot) => slot.classList.remove("drag-over"));
  });
  node.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = state.draggingSlotId ? "move" : "copy";
    node.classList.add("drag-over");
  });
  node.addEventListener("dragleave", () => node.classList.remove("drag-over"));
  node.addEventListener("drop", (event) => {
    event.preventDefault();
    node.classList.remove("drag-over");
    const sourceSlotId = state.draggingSlotId || event.dataTransfer.getData("text/plain");
    if (sourceSlotId && sourceSlotId !== id && state.files[sourceSlotId]) {
      swapSlotFiles(sourceSlotId, id);
      state.draggingSlotId = null;
      return;
    }
    const [file] = Array.from(event.dataTransfer.files).filter((item) => item.type.startsWith("image/"));
    if (file) assignFile(id, file);
  });
  return node;
}

function initCompetitors() {
  for (let index = 0; index < 5; index += 1) {
    const card = document.createElement("article");
    card.className = "competitor-card";
    card.innerHTML = `
      <div class="competitor-card-head">
        <h3>竞品 ${index + 1}</h3>
        <span>可选</span>
      </div>
      <input class="competitor-input" data-competitor-index="${index}" placeholder="粘贴竞品链接" />
      <label class="competitor-upload">
        上传该竞品截图
        <input class="competitor-shot-input" data-competitor-index="${index}" type="file" accept="image/*" multiple />
      </label>
      <div class="competitor-shots" data-competitor-shots="${index}"></div>
    `;
    card.querySelector(".competitor-shot-input").addEventListener("change", (event) => {
      const files = Array.from(event.target.files).filter((item) => item.type.startsWith("image/"));
      if (files.length) addCompetitorScreenshots(index, files);
      event.target.value = "";
    });
    competitors.appendChild(card);
  }
}

function initBulletInputs() {
  if (!bulletInputs) return;
  for (let index = 0; index < 10; index += 1) {
    const label = document.createElement("label");
    label.className = "field bullet-field";
    label.innerHTML = `
      <span>Bullet ${index + 1}${index < 5 ? "（建议填写）" : "（可选）"}</span>
      <textarea class="bullet-input" data-bullet-index="${index}" rows="3" placeholder="${index < 5 ? "填写一个核心卖点" : "可选补充卖点，空着不扣分"}"></textarea>
    `;
    bulletInputs.appendChild(label);
  }
}

function addCompetitorScreenshots(index, files) {
  state.competitorFiles[index] = [...state.competitorFiles[index], ...files].slice(0, 12);
  renderCompetitorScreenshots(index);
}

function removeCompetitorScreenshot(index, fileIndex) {
  state.competitorFiles[index].splice(fileIndex, 1);
  renderCompetitorScreenshots(index);
}

function renderCompetitorScreenshots(index) {
  const container = document.querySelector(`[data-competitor-shots="${index}"]`);
  if (!container) return;
  container.innerHTML = "";
  state.competitorFiles[index].forEach((file, fileIndex) => {
    const item = document.createElement("div");
    item.className = "competitor-shot";
    item.innerHTML = `
      <img alt="${file.name}" />
      <button type="button" aria-label="删除竞品截图">×</button>
      <span>${file.name}</span>
    `;
    item.querySelector("img").src = URL.createObjectURL(file);
    item.querySelector("button").addEventListener("click", () => removeCompetitorScreenshot(index, fileIndex));
    container.appendChild(item);
  });
}

function initResultTabs() {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;
      document.querySelectorAll(".tab-button").forEach((item) => item.classList.toggle("active", item === button));
      document.querySelectorAll(".result-view").forEach((panel) => {
        panel.classList.toggle("active", panel.dataset.panel === tab);
      });
    });
  });
}

function initReportOverlay() {
  if (!openReportBtn || !closeReportBtn || !reportOverlay) return;
  openReportBtn.addEventListener("click", openReport);
  closeReportBtn.addEventListener("click", closeReport);
  exportPdfBtn?.addEventListener("click", exportReportPdf);
  reportOverlay.addEventListener("click", (event) => {
    if (event.target === reportOverlay) closeReport();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeReport();
  });
}

function openReport() {
  document.body.classList.add("report-opened");
  reportOverlay.setAttribute("aria-hidden", "false");
  closeReportBtn.focus();
}

function closeReport() {
  document.body.classList.remove("report-opened");
  reportOverlay.setAttribute("aria-hidden", "true");
  openReportBtn?.focus();
}

function exportReportPdf() {
  openReport();
  document.body.classList.add("printing-report");
  window.requestAnimationFrame(() => window.print());
}

window.addEventListener("afterprint", () => {
  document.body.classList.remove("printing-report");
});

function assignFile(slotId, file) {
  state.files[slotId] = file;
  renderSlotFile(slotId, file);
}

function renderSlotFile(slotId, file) {
  const node = document.querySelector(`[data-slot="${slotId}"]`);
  if (!node) return;
  const img = node.querySelector("img");
  const small = node.querySelector("small");
  if (!file) {
    img.removeAttribute("src");
    img.alt = "";
    node.classList.remove("has-image");
    small.textContent = defaultSlotHint(slotId);
    return;
  }
  img.src = URL.createObjectURL(file);
  img.alt = file.name;
  node.classList.add("has-image");
  small.textContent = file.name;
}

function swapSlotFiles(sourceSlotId, targetSlotId) {
  const sourceFile = state.files[sourceSlotId];
  const targetFile = state.files[targetSlotId];
  if (targetFile) state.files[sourceSlotId] = targetFile;
  else delete state.files[sourceSlotId];
  state.files[targetSlotId] = sourceFile;
  renderSlotFile(sourceSlotId, targetFile);
  renderSlotFile(targetSlotId, sourceFile);
}

function clearSlotFile(slotId) {
  delete state.files[slotId];
  renderSlotFile(slotId, null);
}

function defaultSlotHint(slotId) {
  for (const group of assetGroups) {
    if (group.type === "paMatrix") {
      for (const [moduleId] of group.slots) {
        if (slotId.startsWith(`${moduleId}_`)) return "上传图片";
      }
    }
    const slot = group.slots.find(([id]) => id === slotId);
    if (slot) return slot[2] || "上传图片";
  }
  return "上传图片";
}

function autoSlotForFile(fileName, used) {
  const name = fileName.toLowerCase();
  const pairs = [
    ["main", ["main", "hero", "主图", "white"]],
    ["sub2", ["scene", "life", "lifestyle", "场景"]],
    ["sub4", ["size", "dimension", "尺寸"]],
    ["sub5", ["install", "setup", "安装"]],
    ["sub6", ["compare", "comparison", "对比"]],
  ];
  for (const [slotId, keys] of pairs) {
    if (!used.has(slotId) && keys.some((key) => name.includes(key))) return slotId;
  }
  return singleSlots.find(({ slot: [slotId] }) => !used.has(slotId))?.slot[0];
}

function handleImageList(fileList) {
  const used = new Set(Object.keys(state.files));
  Array.from(fileList)
    .filter((file) => file.type.startsWith("image/"))
    .forEach((file) => {
      const slotId = autoSlotForFile(file.name, used);
      if (slotId) {
        used.add(slotId);
        assignFile(slotId, file);
      }
    });
}

bulkUpload.addEventListener("change", (event) => {
  handleImageList(event.target.files);
});

if (folderUpload) {
  folderUpload.addEventListener("change", (event) => {
    handleImageList(event.target.files);
  });
}

function getTextInputs() {
  const title = document.querySelector("#titleInput").value.trim();
  const bullets = Array.from(document.querySelectorAll(".bullet-input"))
    .map((item) => item.value.trim())
    .filter(Boolean);
  const brand = inferBrand(title);
  const keywords = inferKeywords(title, bullets);
  const competitorLinks = Array.from(document.querySelectorAll(".competitor-input"))
    .map((input) => input.value.trim())
    .filter(Boolean);
  const competitorItems = Array.from(document.querySelectorAll(".competitor-input")).map((input, index) => ({
    index: index + 1,
    link: input.value.trim(),
    screenshotCount: state.competitorFiles[index]?.length || 0,
  }));
  const competitorNotes = document.querySelector("#competitorNotesInput")?.value.trim() || "";
  return { title, brand, keywords, bullets, competitorLinks, competitorItems, competitorNotes };
}

function inferBrand(title) {
  const [firstWord] = title.trim().split(/\s+/);
  return firstWord && /^[A-Z0-9-]{2,}$/.test(firstWord) ? firstWord : "";
}

function inferKeywords(title, bullets) {
  const text = [title, ...bullets].join(" ").toLowerCase();
  const candidates = [
    "smart lock",
    "door lock",
    "fingerprint",
    "keyless entry",
    "keypad",
    "wifi",
    "app control",
    "auto lock",
    "door knob",
    "deadbolt",
  ];
  return candidates.filter((word) => text.includes(word));
}

function clamp(value, min = 1, max = 5) {
  return Math.max(min, Math.min(max, value));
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

function scoreImages() {
  const hasMain = Boolean(state.files.main);
  const subIds = ["sub1", "sub2", "sub3", "sub4", "sub5", "sub6", "sub7", "sub8", "sub9"];
  const subCount = subIds.filter((id) => state.files[id]).length;
  const apIds = ["ap1", "ap2", "ap3", "ap4", "ap5", "ap6"];
  const apModuleCounts = apIds.map((id) => {
    return Array.from({ length: 6 }, (_, index) => `${id}_${index + 1}`).filter((slotId) => state.files[slotId]).length;
  });
  const apCount = apModuleCounts.filter((count) => count > 0).length;
  const apImageCount = apModuleCounts.reduce((sum, count) => sum + count, 0);
  const completeApModules = apModuleCounts.filter((count) => count >= 5).length;
  const hasVideo = Boolean(state.files.video);
  const main = hasMain ? 4 : 1;
  const secondary = subCount > 0 ? 3 : 2;
  const scene = subCount > 0 ? 3 : 2;
  const design = subCount > 0 ? 3 : 2;
  const video = hasVideo ? 3 : 3;
  const apStructure = apCount > 0 ? 3 : 3;
  return {
    score: average([main, secondary, scene, design, video]),
    apScore: average([apStructure, 3, 3, 3]),
    details: { main, secondary, scene, design, video, apStructure },
    counts: { subCount, apCount, apImageCount, completeApModules, apModuleCounts, hasMain, hasVideo },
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

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function toPercent(scoreOutOfFive) {
  return Math.round((scoreOutOfFive / 5) * 100);
}

function buildActions(inputs, imageScore, titleScore, bulletScore) {
  const actions = [];
  if (!imageScore.counts.hasMain) actions.push(["P0", "补齐主图位；主图是点击和合规判断的第一入口。"]);
  if (titleScore.details.character < 4) actions.push(["P1", "标题长度或格式未达到理想区间，建议控制在 155-200 字符并避免特殊符号。"]);
  if (titleScore.details.keyword < 4) actions.push(["P1", "核心关键词覆盖不足，建议把主关键词放到标题前段。"]);
  if (bulletScore.details.structure < 5) actions.push(["P1", "五点描述建议整理为 5 条，每条聚焦一个核心卖点。"]);
  if (bulletScore.details.reason < 4) actions.push(["P2", "五点里可增加消费者关心的信任理由，例如质保、安装难度、使用安全感。"]);
  return actions.slice(0, 6);
}

function renderScores(result) {
  openReportBtn.disabled = false;
  const isRuleFallback = result.source === "rules";
  document.querySelector("#totalScore").textContent = result.total;
  document.querySelector("#internalScore").textContent = result.internal;
  document.querySelector("#competitiveScore").textContent = result.competitive;
  document.querySelector("#scoreRing").style.background =
    `radial-gradient(circle at center, #fff 0 58%, transparent 59%), conic-gradient(${result.total >= 80 ? "#15803d" : result.total >= 65 ? "#b45309" : "#b91c1c"} ${result.total * 3.6}deg, #e2e8e7 0deg)`;

  const verdict = document.querySelector("#verdict");
  const verdictText = document.querySelector("#verdictText");
  const sourceText =
    result.source === "ai"
      ? "模型已读取上传素材并结合评分表生成结果。"
      : result.note || "当前为本地规则兜底评分，逐图内容需要模型读图后生成。";
  if (isRuleFallback) {
    verdict.textContent = "等待模型读取";
    verdictText.textContent = `当前显示的是规则参考分，不代表模型已完成读图评分。${sourceText}`;
  } else if (result.total >= 85) {
    verdict.textContent = "推荐上线";
    verdictText.textContent = `整体达到优秀标准，可以作为内部优秀模板归档。${sourceText}`;
  } else if (result.total >= 70) {
    verdict.textContent = "优化后上线";
    verdictText.textContent = `基础结构已经可用，但仍有影响转化的短板，建议先处理 P0/P1 项。${sourceText}`;
  } else {
    verdict.textContent = "暂不建议上线";
    verdictText.textContent = `当前素材或文案信息覆盖不足，建议结合评分表补强后再评估。${sourceText}`;
  }
  renderFullReportSummary(result, verdict.textContent, verdictText.textContent);

  renderBars(result.modules);
  renderRadar(result.modules);
  renderActions(result.actions);
  renderInsights(result);
  renderScoreReasons(result);
  renderDetailScores(result);
  renderComparisonTable(result);
  renderImageReviews(result);
}

function renderFullReportSummary(result, verdict, verdictText) {
  const suffix = result.source === "rules" ? "（规则参考）" : "";
  document.querySelector("#fullTotalScore").textContent = result.total;
  document.querySelector("#fullInternalScore").textContent = result.internal;
  document.querySelector("#fullCompetitiveScore").textContent = result.competitive;
  document.querySelector("#fullVerdict").textContent = `${verdict}${suffix}`;
  document.querySelector("#fullVerdictText").textContent = verdictText;
}

function renderBars(modules) {
  const container = document.querySelector("#moduleBars");
  container.innerHTML = "";
  modules.forEach((item) => {
    const row = document.createElement("div");
    row.className = "bar-row";
    row.innerHTML = `
      <div class="bar-label"><span>${item.label}</span><span>${item.value}/100</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${item.value}%"></div></div>
    `;
    container.appendChild(row);
  });
}

function renderActions(actions) {
  const container = document.querySelector("#actions");
  container.className = "actions";
  container.innerHTML = "";
  if (!actions.length) {
    container.className = "actions empty";
    container.textContent = "没有明显短板，可以进入人工复核。";
    return;
  }
  actions.forEach((action) => {
    const priority = Array.isArray(action) ? action[0] : action.priority;
    const text = Array.isArray(action) ? action[1] : action.text;
    const item = document.createElement("div");
    item.className = "action";
    item.innerHTML = `<strong>${priority}</strong> ${text}`;
    container.appendChild(item);
  });
}

function renderInsights(result) {
  const container = document.querySelector("#compInsights");
  container.className = "insights";
  container.innerHTML = "";
  const visualModule =
    result.modules.find((item) => item.key === "image_assets") ||
    result.modules.find((item) => item.key === "overall") ||
    result.modules[0] ||
    { value: 0 };
  const lines = result.competitorInsights || [
    `已提供 ${result.competitorCount} 个竞品样本。评分会结合你提供的竞品链接、截图或 Listing 信息做对比。`,
    result.competitorCount >= 3
      ? "竞品维度已满足基础对比条件，可继续沉淀该品类的高频卖点和素材模块。"
      : "竞品模块不强制填写；样本不足时系统会明确标注竞品信息不足。",
    visualModule.value < 75
      ? "从素材完整度看，当前和头部竞品对比可能会输在信息覆盖。"
      : "素材框架较完整，后续重点可放在视觉质量、卖点表达和差异化上。",
  ];
  lines.forEach((line) => {
    const item = document.createElement("div");
    item.className = "insight";
    item.textContent = line;
    container.appendChild(item);
  });
}

function renderDetailScores(result) {
  const container = document.querySelector("#detailScores");
  const details = result.detailScores || buildDetailScores(result);
  container.className = "detail-scores";
  container.innerHTML = "";
  details.forEach((detail) => {
    const card = document.createElement("article");
    card.className = "detail-card";
    card.innerHTML = `
      <div class="detail-card-head">
        <span>${detail.title}</span>
        <span class="detail-score">${detail.score}/100</span>
      </div>
      <div class="detail-grid">
        ${detail.metrics
          .map(
            (metric) => `
              <div class="detail-metric">
                <span>${metric.label}</span>
                <strong>${metric.value}</strong>
              </div>
            `,
          )
          .join("")}
      </div>
      <ul class="detail-list">
        ${detail.notes.map((note) => `<li>${note}</li>`).join("")}
      </ul>
    `;
    container.appendChild(card);
  });
}

function renderScoreReasons(result) {
  const container = document.querySelector("#scoreReasons");
  if (!container) return;
  container.className = "score-reasons";
  container.innerHTML = "";
  if (result.source === "rules") {
    const notice = document.createElement("article");
    notice.className = "score-reason";
    notice.innerHTML = `
      <div class="detail-card-head">
        <span>模型读取状态</span>
        <span class="detail-score">规则参考</span>
      </div>
      <ul class="detail-list">
        <li>模型没有成功返回可用读图结果，以下模块分只作为结构化参考。</li>
        <li>逐图内容不会代表 AI 已经看过图片，建议修复模型调用后重新评分。</li>
      </ul>
    `;
    container.appendChild(notice);
  }
  result.modules.forEach((module) => {
    const issues = module.issues?.length ? module.issues : defaultModuleIssues(module);
    const suggestions = module.suggestions?.length ? module.suggestions : defaultModuleSuggestions(module);
    const card = document.createElement("article");
    card.className = "score-reason";
    card.innerHTML = `
      <div class="detail-card-head">
        <span>${module.label}</span>
        <span class="detail-score">${module.value}/100</span>
      </div>
      <div class="score-reason-body">
        <div>
          <strong>为什么是这个分</strong>
          <ul class="detail-list">${issues.map((item) => `<li>${item}</li>`).join("")}</ul>
        </div>
        <div>
          <strong>怎么提升</strong>
          <ul class="detail-list">${suggestions.map((item) => `<li>${item}</li>`).join("")}</ul>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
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

function renderComparisonTable(result) {
  const container = document.querySelector("#comparisonTable");
  const rows = result.comparisonRows || buildComparisonRows(result);
  container.className = "comparison-table";
  container.innerHTML = "";
  rows.forEach((row) => {
    const item = document.createElement("article");
    item.className = "comparison-row";
    item.innerHTML = `
      <div class="comparison-head">
        <span>${row.dimension}</span>
        <span class="detail-score">${row.gap}</span>
      </div>
      <div class="comparison-columns">
        <div class="comparison-column">
          <span class="comparison-label">当前 Listing</span>
          <strong>${row.current}</strong>
        </div>
        <div class="comparison-column">
          <span class="comparison-label">竞品表现</span>
          <strong>${row.competitor}</strong>
        </div>
      </div>
      <ul class="comparison-list">
        <li>${row.suggestion}</li>
      </ul>
    `;
    container.appendChild(item);
  });
}

function renderImageReviews(result) {
  const container = document.querySelector("#imageReviews");
  const rows = result.imageReviews || buildImageReviews();
  const isRuleFallback = result.source === "rules";
  container.className = rows.length ? "image-reviews" : "image-reviews empty";
  container.innerHTML = "";
  if (!rows.length) {
    container.textContent = "当前没有上传图片。上传素材后，这里会显示逐图分析。";
    return;
  }
  rows.forEach((row) => {
    const item = document.createElement("article");
    item.className = "image-review";
    const hasScore = Number(row.assetScore) > 0 || Number(row.copyScore) > 0;
    const staleWaitingText = /待模型读图|waiting/i.test(row.statusText || "");
    const scoreText = isRuleFallback
      ? "AI 未读取"
      : staleWaitingText && hasScore
        ? `素材 ${row.assetScore}/100 · 文案 ${row.copyScore}/100`
        : row.statusText || (row.needsVision ? "模型未返回，按表补充" : `素材 ${row.assetScore}/100 · 文案 ${row.copyScore}/100`);
    item.innerHTML = `
      <div class="detail-card-head">
        <span>${row.label}</span>
        <span class="detail-score">${scoreText}</span>
      </div>
      <div class="image-review-scores">
        <div class="detail-metric"><span>竞品差异</span><strong>${row.competitorGap}</strong></div>
        <div class="detail-metric"><span>槽位</span><strong>${row.slotId}</strong></div>
      </div>
      <ul class="detail-list">
        ${(row.observations || []).map((note) => `<li>${note}</li>`).join("")}
        ${(row.copyIssues || []).map((note) => `<li>${note}</li>`).join("")}
        ${(row.suggestions || []).map((note) => `<li>${note}</li>`).join("")}
      </ul>
    `;
    container.appendChild(item);
  });
}

function buildImageReviews() {
  return Object.entries(state.files).map(([slotId, file]) => {
    const isAplus = slotId.startsWith("ap");
    const isMain = slotId === "main";
    const label = document.querySelector(`[data-slot="${slotId}"] strong`)?.textContent || slotId;
    return {
      slotId,
      label: `${label} · ${file.name}`,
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
      competitorGap: "未提供可对照竞品素材时，先按内部评估表打分",
    };
  });
}

function buildDetailScores(result) {
  const byKey = Object.fromEntries(result.modules.map((item) => [item.key, item]));
  const inputs = getTextInputs();
  const imageScore = scoreImages();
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
      notes: [
        "标题应兼顾品牌、核心关键词、功能点和适用范围。",
        "核心关键词建议放在标题前段，避免重复堆砌。",
      ],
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
      notes: [
        "每条 Bullet 建议只聚焦一个核心卖点。",
        "需要把功能点翻译成用户收益，而不只是堆参数。",
      ],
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
        { label: "竞品样本", value: `${result.competitorCount || 0}/5` },
        { label: "竞品信息", value: inputs.competitorNotes ? "已粘贴" : "未粘贴" },
        { label: "对比维度", value: "素材/文案/A+" },
        { label: "转化判断", value: (byKey.conversion?.value || 0) >= 75 ? "具备基础竞争力" : "需要补样本或补素材" },
      ],
      notes: [
        "竞品链接本身不能代表页面内容，建议粘贴竞品 listing 要点或上传竞品截图。",
        "对比重点是头部竞品是否普遍具备某些模块，而当前 listing 是否缺失。",
      ],
    },
  ];
}

function buildComparisonRows(result) {
  const byKey = Object.fromEntries(result.modules.map((item) => [item.key, item]));
  const inputs = getTextInputs();
  const imageScore = scoreImages();
  return [
    {
      dimension: "副图信息覆盖",
      gap: imageScore.counts.subCount >= 4 ? "差距较小" : "可能不足",
      current: `已上传 ${imageScore.counts.subCount} 张副图，最多支持 9 张`,
      competitor: inputs.competitorNotes ? "按已粘贴竞品信息对比" : "待补充竞品图片结构",
      suggestion: "不是必须填满 9 张；优先补竞品常见但当前缺失的场景、尺寸、安装、对比或信任理由图。",
    },
    {
      dimension: "PA+ 页面深度",
      gap: imageScore.counts.apCount >= 2 ? "有基础结构" : "可能不足",
      current: `已使用 PA+ 模块 ${imageScore.counts.apCount}/6 上限，总图片 ${imageScore.counts.apImageCount}/36 上限`,
      competitor: inputs.competitorNotes ? "根据竞品 A+ 模块描述进行参考" : "建议补充竞品 A+ 模块结构",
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
      competitor: inputs.competitorNotes ? "可从已粘贴竞品卖点中提取差异" : "待补充竞品标题/五点",
      suggestion: "把竞品反复强调的功能点列出来，再判断当前 listing 是否缺失或表达弱。",
    },
  ];
}

function renderRadar(modules) {
  const canvas = document.querySelector("#radar");
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const center = { x: width / 2, y: height / 2 + 6 };
  const radius = 74;
  ctx.clearRect(0, 0, width, height);
  ctx.font = "12px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let level = 1; level <= 4; level += 1) {
    drawPolygon(ctx, modules.length, center, (radius * level) / 4, "rgba(102,115,127,.22)", false);
  }

  const points = modules.map((item, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / modules.length;
    const valueRadius = radius * (item.value / 100);
    const labelRadius = radius + 28;
    ctx.fillStyle = "#66737f";
    ctx.fillText(item.short, center.x + Math.cos(angle) * labelRadius, center.y + Math.sin(angle) * labelRadius);
    return {
      x: center.x + Math.cos(angle) * valueRadius,
      y: center.y + Math.sin(angle) * valueRadius,
    };
  });

  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(15,118,110,.18)";
  ctx.fill();
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawPolygon(ctx, sides, center, radius, strokeStyle) {
  ctx.beginPath();
  for (let index = 0; index < sides; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / sides;
    const x = center.x + Math.cos(angle) * radius;
    const y = center.y + Math.sin(angle) * radius;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function buildLocalResult() {
  const inputs = getTextInputs();
  const titleScore = scoreTitle(inputs);
  const imageScore = scoreImages();
  const bulletScore = scoreBullets(inputs);
  const competitive = scoreCompetitive(inputs, imageScore, titleScore, bulletScore);
  const titleValue = toPercent(titleScore.score);
  const bulletValue = toPercent(bulletScore.score);
  const imageValue = toPercent(imageScore.score);
  const aplusValue = toPercent(imageScore.apScore);
  const competitorValue = toPercent(competitive);
  const competitorCount = countCompetitorSamples(inputs);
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
  return {
    total,
    internal,
    competitive: competitiveScore,
    modules,
    actions: buildActions(inputs, imageScore, titleScore, bulletScore),
    competitorCount,
  };
}

function addModuleReasons(modules) {
  return modules.map((module) => ({
    ...module,
    issues: defaultModuleIssues(module),
    suggestions: defaultModuleSuggestions(module),
  }));
}

async function collectAuditPayload() {
  const inputs = getTextInputs();
  const assets = [];
  const competitorScreenshots = [];
  const nodes = Array.from(document.querySelectorAll(".slot"));
  for (const node of nodes) {
    const slotId = node.dataset.slot;
    const file = state.files[slotId];
    if (!file) continue;
    assets.push({
      slotId,
      type: node.dataset.type,
      label: node.querySelector("strong")?.textContent || slotId,
      name: file.name,
      mimeType: file.type,
      dataUrl: await fileToCompressedDataUrl(file),
    });
  }
  for (const [competitorIndex, files] of state.competitorFiles.entries()) {
    for (const [screenshotIndex, file] of files.entries()) {
      competitorScreenshots.push({
        competitorIndex: competitorIndex + 1,
        screenshotIndex: screenshotIndex + 1,
        name: file.name,
        mimeType: file.type,
        dataUrl: await fileToCompressedDataUrl(file),
      });
    }
  }
  return { ...inputs, assets, competitorScreenshots, localResult: buildLocalResult() };
}

async function fileToCompressedDataUrl(file) {
  const image = await loadImage(file);
  const maxSide = 1200;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`图片读取失败：${file.name}`));
    image.src = URL.createObjectURL(file);
  });
}

function normalizeServerResult(result, fallback) {
  if (!result || typeof result !== "object" || result.error) return fallback;
  const modules = Array.isArray(result.modules) && result.modules.length ? result.modules : fallback.modules;
  return {
    total: normalizePercentScore(result.total, fallback.total),
    internal: normalizePercentScore(result.internal, fallback.internal),
    competitive: normalizePercentScore(result.competitive, fallback.competitive),
    modules: modules.map((item, index) => ({
      ...fallback.modules[index],
      ...item,
      value: normalizePercentScore(item.value, fallback.modules[index]?.value || 0),
    })),
    actions: Array.isArray(result.actions) && result.actions.length ? result.actions : fallback.actions,
    competitorCount: Number.isFinite(Number(result.competitorCount)) ? Number(result.competitorCount) : fallback.competitorCount,
    competitorInsights: Array.isArray(result.competitorInsights) ? result.competitorInsights : undefined,
    detailScores: normalizeDetailScores(mergeDetailScores(Array.isArray(result.detailScores) ? result.detailScores : undefined, fallback.detailScores)),
    comparisonRows: Array.isArray(result.comparisonRows) ? result.comparisonRows : undefined,
    imageReviews: mergeImageReviews(Array.isArray(result.imageReviews) ? result.imageReviews : undefined, fallback.imageReviews),
    source: result.source,
    note: result.note,
  };
}

function mergeDetailScores(resultDetails, fallbackDetails) {
  const details = Array.isArray(resultDetails) && resultDetails.length ? [...resultDetails] : [];
  ["视觉呈现力", "标题与关键词", "五点描述", "A+页面", "竞品竞争力"].forEach((title) => {
    if (!details.some((item) => item.title === title)) {
      const fallbackItem = fallbackDetails?.find((item) => item.title === title);
      if (fallbackItem) details.push(fallbackItem);
    }
  });
  return details.length ? details : fallbackDetails;
}

function normalizePercentScore(value, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  if (number > 0 && number <= 5) return Math.round(number * 20);
  return Math.max(0, Math.min(100, number));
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

scoreBtn.addEventListener("click", async () => {
  const fallback = buildLocalResult();
  scoreBtn.disabled = true;
  scoreBtn.textContent = "评分中...";
  try {
    const payload = await collectAuditPayload();
    const response = await fetch("/api/audit-listing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    renderScores(normalizeServerResult(result, fallback));
  } catch (error) {
    console.warn(error);
    renderScores({
      ...fallback,
      competitorInsights: ["后端暂不可用，已显示本地规则评分。", "启动标准+竞品评分服务后，这里会显示素材和竞品对比结果。"],
    });
  } finally {
    scoreBtn.disabled = false;
    scoreBtn.textContent = "生成评分";
  }
});

initSlots();
initBulletInputs();
initCompetitors();
initResultTabs();
initReportOverlay();
renderRadar([
  { short: "标题", value: 0 },
  { short: "图片", value: 0 },
  { short: "五点", value: 0 },
  { short: "A+", value: 0 },
  { short: "竞品", value: 0 },
]);
