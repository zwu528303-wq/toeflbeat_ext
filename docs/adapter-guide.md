# Adapter 开发指南

每种题型必须注册独立 adapter，并在 `manifest.json` 中于 Collector 之前加载。

```js
TOEFLMistakeBank.core.registerAdapter({
  id: "question_type",
  cardSelectors: [".result-card"],
  detect(card) {},
  extract(card) {},
  analyze(question, attempt) {}
});
```

## extract 输出

`extract(card)` 可以返回一个 ParsedItem，也可以返回 ParsedItem 数组。数组用于
“一张页面题卡包含多个可独立收集单元”的题型，例如完形填空。

```js
{
  unit_key: "adapter:site-question-id:unit-index",
  selection_label: "手动选择时显示的文字",
  context: {
    subject: "reading",
    context_type: "reading_passage",
    content: "纯文本材料",
    content_html: "<p>原始材料</p>",
    raw_text: "纯文本材料",
    raw_html_snapshot: "<p>原始材料</p>"
  },
  question: {
    subject: "reading",
    question_type: "question_type",
    prompt: "题干",
    correct_answer: "正确答案",
    options: [{ key: "A", text: "选项" }]
  },
  attempt: {
    user_answer: "用户答案",
    is_correct: false,
    analysis_text: "",
    analysis_raw_text: ""
  },
  raw_text: "题卡原始文本",
  raw_html_snapshot: "<div>题卡快照</div>"
}
```

没有共享材料的题型可以省略 `context`。`unit_key` 只需要在当前结果页稳定，用于
手动选择后重新解析；长期去重使用 question_id。

## 约束

- Adapter 只负责识别、提取和分析，不能决定是否收集。
- 新阅读题型应优先使用页面内结构化 JSON；字段损坏时停止解析，不能猜测答案。
- 使用 `core.snapshotElement(card)` 生成快照，避免保存插件注入的选择控件。
- 不得主动点击网站按钮、调用付费接口或请求 AI 解析。
- 用户内容和 raw HTML 在 Dashboard 中必须通过 `textContent` 展示。
- 新 adapter 必须提供真实 DOM fixture、正确/错误/未作答和损坏数据测试。
