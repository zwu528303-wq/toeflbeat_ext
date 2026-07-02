function resultCard(data, status = "incorrect", analysis = "") {
  return `
    <div class="result-card ${status}">
      <span class="q-status status-${status}">${status}</span>
      <div class="q-content">${data.question || ""}</div>
      <div class="ans-box your"><div class="ans-text">${data.user_ans || ""}</div></div>
      <div class="ans-box correct"><div class="ans-text">${data.correct}</div></div>
      <script type="application/json" id="ai-data-${data.qid}">${JSON.stringify(data)}</script>
      ${analysis}
    </div>
  `;
}

export const dailyLifeCard = resultCard({
  qid: "daily-1",
  subject: "reading",
  item_type: "DailyLife",
  passage: "<p>Use the library app to renew books.</p>",
  question: "How should readers renew books?",
  options: "A.By phone; B.In person; C.With the app; D.By mail",
  user_ans: "A. By phone",
  correct: "C. With the app"
});

export const academicCard = resultCard(
  {
    qid: "academic-1",
    subject: "reading",
    item_type: "AcademicPassage",
    passage: "<p>Cleaner fish can recognize themselves in mirrors.</p>",
    question: "What is the passage mainly about?",
    options: "A.Fish diets; B.Animal cognition; C.Ocean habitats; D.Mirror production",
    user_ans: "B. Animal cognition",
    correct: "B. Animal cognition"
  },
  "correct"
);

const ctwAnalysis = `
  <div class="ai-explain-panel open">
    <div class="ai-section-label">📄 填空原文</div>
    <div class="ai-section-text">A ca[t] estab[lishes] route[s].</div>
    <div class="ai-section-label">❌ 错因分析</div>
    <div class="ai-section-text">【第2空】主语是单数，需要一般现在时。</div>
    <div class="ai-section-label">💡 三步提分方法</div>
    <div class="ai-section-text">【第2空】先找主语，再判断时态。</div>
  </div>
`;

export const completeWordsCard = resultCard(
  {
    qid: "ctw-1",
    subject: "reading",
    item_type: "CompleteTheWords",
    passage:
      "<p>A ca<span class=\"fill-blank-visual\"></span> estab<span class=\"fill-blank-visual\"></span> route<span class=\"fill-blank-visual\"></span>.</p>",
    question: "完形填空 (Complete The Words)",
    options: "",
    user_ans:
      "<span>1. t</span><br><span>2. lished</span><br><span>3. (空)</span>",
    correct: "1. t<br>2. lishes<br>3. s"
  },
  "incorrect",
  ctwAnalysis
);

export { resultCard };
