const core = globalThis.TOEFLMistakeBank.dashboardCore;
const PAGE_SIZE = 50;
const state = {
  data: null,
  filteredQuestions: [],
  page: 1
};

const nodes = {
  status: document.querySelector("#status-panel"),
  content: document.querySelector("#dashboard-content"),
  metrics: document.querySelector("#metrics"),
  typeChart: document.querySelector("#type-chart"),
  tagChart: document.querySelector("#tag-chart"),
  resultCount: document.querySelector("#result-count"),
  questionList: document.querySelector("#question-list"),
  pagination: document.querySelector("#pagination"),
  search: document.querySelector("#filter-search"),
  subject: document.querySelector("#filter-subject"),
  type: document.querySelector("#filter-type"),
  tag: document.querySelector("#filter-tag"),
  correctness: document.querySelector("#filter-correctness"),
  reason: document.querySelector("#filter-reason"),
  dateFrom: document.querySelector("#filter-date-from"),
  dateTo: document.querySelector("#filter-date-to")
};

const TYPE_LABELS = {
  short_answer_sentence: "写作 · 造句填空",
  reading_complete_word_blank: "阅读 · 完形填空（单空）",
  reading_daily_life: "阅读 · 日常阅读",
  reading_academic_passage: "阅读 · 学术阅读"
};

const SUBJECT_LABELS = {
  reading: "阅读",
  writing: "写作",
  unknown: "旧数据"
};

const REASON_LABELS = {
  mistake: "仅错题",
  manual: "手动选择",
  collect_all: "收集全部"
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatDate(value) {
  if (!value) return "未知时间";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function makeBadge(text, tone = "") {
  return element("span", `badge ${tone}`.trim(), text);
}

function renderMetrics(stats) {
  nodes.metrics.replaceChildren();
  const values = [
    [stats.mistakeQuestions, "总错题数"],
    [stats.totalQuestions, "全部收录"],
    [stats.manualQuestions, "手动收藏"],
    [stats.recentQuestions, "最近 7 天新增"],
    [stats.totalAttempts, "总作答记录"]
  ];
  for (const [value, label] of values) {
    const card = element("article", "metric");
    card.append(element("strong", "", String(value)), element("span", "", label));
    nodes.metrics.append(card);
  }
}

function renderBarChart(container, entries, getLabel, getValue, getDetail) {
  container.replaceChildren();
  if (entries.length === 0) {
    container.append(element("div", "chart-empty", "暂无数据"));
    return;
  }
  const max = Math.max(...entries.map(getValue), 1);
  for (const entry of entries) {
    const row = element("div", "bar-row");
    const label = element("span", "bar-label", getLabel(entry));
    label.title = getLabel(entry);
    const track = element("div", "bar-track");
    const fill = element("div", "bar-fill");
    fill.style.width = `${Math.max((getValue(entry) / max) * 100, 3)}%`;
    track.append(fill);
    row.append(label, track, element("span", "bar-value", getDetail(entry)));
    container.append(row);
  }
}

function populateFilters(stats) {
  for (const entry of stats.bySubject) {
    const option = element("option", "", SUBJECT_LABELS[entry.subject] || entry.subject);
    option.value = entry.subject;
    nodes.subject.append(option);
  }
  for (const entry of stats.byType) {
    const option = element(
      "option",
      "",
      TYPE_LABELS[entry.question_type] || entry.question_type
    );
    option.value = entry.question_type;
    nodes.type.append(option);
  }
  for (const entry of stats.byTag) {
    const option = element("option", "", entry.name);
    option.value = entry.tag_id;
    nodes.tag.append(option);
  }
}

function getFilters() {
  return {
    search: nodes.search.value,
    subject: nodes.subject.value,
    type: nodes.type.value,
    tag: nodes.tag.value,
    correctness: nodes.correctness.value,
    reason: nodes.reason.value,
    dateFrom: nodes.dateFrom.value,
    dateTo: nodes.dateTo.value
  };
}

function safeSourceLink(url) {
  try {
    const parsed = new URL(url);
    if (!["https:", "http:"].includes(parsed.protocol)) return null;
    const link = element("a", "", "打开来源");
    link.href = parsed.href;
    link.target = "_blank";
    link.rel = "noreferrer";
    return link;
  } catch {
    return null;
  }
}

function renderRawDetails(attempt) {
  const details = element("details", "raw-details");
  details.append(element("summary", "", "查看原始快照"));
  const textTitle = element("div", "answer-label", "RAW TEXT");
  const text = element("pre", "", attempt.raw_text || "（无）");
  const htmlTitle = element("div", "answer-label", "RAW HTML SNAPSHOT");
  const html = element("pre", "", attempt.raw_html_snapshot || "（无）");
  details.append(textTitle, text, htmlTitle, html);
  if (attempt.analysis_raw_text) {
    details.append(
      element("div", "answer-label", "ANALYSIS RAW TEXT"),
      element("pre", "", attempt.analysis_raw_text)
    );
  }
  return details;
}

function renderAttempt(attempt, tagsById) {
  const card = element("article", "attempt");
  const meta = element("div", "attempt-meta");
  const left = element("div", "badges");
  left.append(
    makeBadge(attempt.is_correct ? "正确" : "错误", attempt.is_correct ? "success" : "error"),
    makeBadge(REASON_LABELS[attempt.collection_reason] || attempt.collection_reason || "旧记录")
  );
  for (const tagId of attempt.error_tags || []) {
    left.append(makeBadge(tagsById.get(tagId)?.name || tagId));
  }
  const right = element("div", "", formatDate(attempt.collected_at));
  meta.append(left, right);
  card.append(meta);
  card.append(
    element(
      "div",
      "attempt-answer",
      `你的答案：${attempt.user_answer || "（未作答）"}`
    )
  );
  if (attempt.analysis_text) {
    card.append(element("div", "attempt-analysis", attempt.analysis_text));
  }
  const source = safeSourceLink(attempt.source_url);
  if (source) card.append(source);
  card.append(renderRawDetails(attempt));
  return card;
}

function renderQuestion(question, attempts, tagsById, context) {
  const card = element("article", "question-card");
  const main = element("div", "question-main");
  const meta = element("div", "question-meta");
  const hasMistake = attempts.some((attempt) => !attempt.is_correct);
  const hasManual = attempts.some((attempt) => attempt.collection_reason === "manual");
  meta.append(makeBadge(TYPE_LABELS[question.question_type] || question.question_type));
  if (Number.isInteger(question.blank_index)) {
    meta.append(makeBadge(`第 ${question.blank_index} 空`));
  }
  if (hasMistake) meta.append(makeBadge("错题", "error"));
  if (hasManual) meta.append(makeBadge("手动收藏", "manual"));
  main.append(meta);
  main.append(element("div", "question-prompt", question.prompt));

  const latest = attempts[0];
  const answers = element("div", "answer-grid");
  const userBox = element("div", "answer-box");
  userBox.append(
    element("span", "answer-label", "最近一次你的答案"),
    element("div", "answer-value", latest?.user_answer || "（未作答）")
  );
  const correctBox = element("div", "answer-box correct");
  correctBox.append(
    element("span", "answer-label", "正确答案"),
    element("div", "answer-value", question.correct_answer)
  );
  answers.append(userBox, correctBox);
  main.append(answers);

  if ((question.options || []).length) {
    const options = element("div", "options-list");
    for (const option of question.options) {
      options.append(element("div", "option-item", `${option.key}. ${option.text}`));
    }
    main.append(options);
  }

  if (context?.content) {
    const details = element("details", "context-details");
    details.append(
      element(
        "summary",
        "",
        question.question_type === "reading_complete_word_blank"
          ? "查看完整填空原文"
          : "查看阅读原文"
      ),
      element("div", "context-text", context.content)
    );
    main.append(details);
  }

  const footer = element("div", "card-footer");
  footer.append(
    element("span", "", `收集 ${attempts.length} 次`),
    element("span", "", `最近：${formatDate(question.last_seen_at)}`)
  );
  main.append(footer);
  card.append(main);

  const history = element("details", "history");
  history.append(element("summary", "", `查看 ${attempts.length} 次历史作答`));
  const list = element("div", "history-list");
  for (const attempt of attempts) list.append(renderAttempt(attempt, tagsById));
  history.append(list);
  card.append(history);
  return card;
}

function renderQuestionPage() {
  const grouped = core.attemptsByQuestion(state.data.attempts);
  const tagsById = new Map(state.data.tags.map((tag) => [tag.tag_id, tag]));
  const contextsById = new Map(
    (state.data.contexts || []).map((context) => [context.context_id, context])
  );
  const totalPages = Math.max(Math.ceil(state.filteredQuestions.length / PAGE_SIZE), 1);
  state.page = Math.min(Math.max(state.page, 1), totalPages);
  const start = (state.page - 1) * PAGE_SIZE;
  const pageQuestions = state.filteredQuestions.slice(start, start + PAGE_SIZE);

  nodes.resultCount.textContent = `找到 ${state.filteredQuestions.length} 道题`;
  nodes.questionList.replaceChildren();
  if (pageQuestions.length === 0) {
    nodes.questionList.append(element("div", "empty-list", "没有符合筛选条件的题目。"));
  } else {
    for (const question of pageQuestions) {
      nodes.questionList.append(
        renderQuestion(
          question,
          grouped.get(question.question_id) || [],
          tagsById,
          contextsById.get(question.context_id)
        )
      );
    }
  }

  nodes.pagination.replaceChildren();
  if (state.filteredQuestions.length <= PAGE_SIZE) return;
  const previous = element("button", "", "上一页");
  previous.type = "button";
  previous.disabled = state.page === 1;
  previous.addEventListener("click", () => {
    state.page -= 1;
    renderQuestionPage();
    document.querySelector(".library-section").scrollIntoView({ behavior: "smooth" });
  });
  const next = element("button", "", "下一页");
  next.type = "button";
  next.disabled = state.page === totalPages;
  next.addEventListener("click", () => {
    state.page += 1;
    renderQuestionPage();
    document.querySelector(".library-section").scrollIntoView({ behavior: "smooth" });
  });
  nodes.pagination.append(
    previous,
    element("span", "", `第 ${state.page} / ${totalPages} 页`),
    next
  );
}

function applyFilters() {
  state.page = 1;
  state.filteredQuestions = core.filterQuestions(state.data, getFilters());
  renderQuestionPage();
}

function downloadFile(contents, mimeType, filename) {
  const url = URL.createObjectURL(new Blob([contents], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

async function loadDashboard() {
  try {
    const response = await chrome.runtime.sendMessage({ type: "GET_ALL_DATA" });
    if (!response?.ok) throw new Error(response?.message || "读取数据库失败");
    state.data = response.data;
    const stats = core.computeStats(state.data);
    renderMetrics(stats);
    renderBarChart(
      nodes.typeChart,
      stats.byType,
      (entry) => TYPE_LABELS[entry.question_type] || entry.question_type,
      (entry) => entry.count,
      (entry) => `${entry.count} 题`
    );
    renderBarChart(
      nodes.tagChart,
      stats.byTag,
      (entry) => entry.name,
      (entry) => entry.occurrences,
      (entry) => `${entry.questionCount} 题 · ${entry.occurrences} 次`
    );
    populateFilters(stats);
    state.filteredQuestions = core.filterQuestions(state.data);
    renderQuestionPage();
    nodes.status.hidden = true;
    nodes.content.hidden = false;
  } catch (error) {
    nodes.status.dataset.tone = "error";
    nodes.status.textContent = `无法读取本地题库：${error.message}`;
  }
}

for (const input of [
  nodes.search,
  nodes.subject,
  nodes.type,
  nodes.tag,
  nodes.correctness,
  nodes.reason,
  nodes.dateFrom,
  nodes.dateTo
]) {
  input.addEventListener(input === nodes.search ? "input" : "change", applyFilters);
}

document.querySelector("#clear-filters").addEventListener("click", () => {
  for (const input of [
    nodes.search,
    nodes.subject,
    nodes.type,
    nodes.tag,
    nodes.correctness,
    nodes.reason,
    nodes.dateFrom,
    nodes.dateTo
  ]) {
    input.value = "";
  }
  applyFilters();
});

document.querySelector("#export-json").addEventListener("click", () => {
  if (!state.data) return;
  downloadFile(
    core.buildJson(state.data),
    "application/json;charset=utf-8",
    `toefl-mistake-bank-${dateStamp()}.json`
  );
});

document.querySelector("#export-csv").addEventListener("click", () => {
  if (!state.data) return;
  downloadFile(
    core.buildCsv(state.data),
    "text/csv;charset=utf-8",
    `toefl-mistake-bank-${dateStamp()}.csv`
  );
});

loadDashboard();
