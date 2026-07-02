(() => {
  const root = (globalThis.TOEFLMistakeBank ||= {});

  function attemptsByQuestion(attempts) {
    const grouped = new Map();
    for (const attempt of attempts) {
      const list = grouped.get(attempt.question_id) || [];
      list.push(attempt);
      grouped.set(attempt.question_id, list);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => String(b.collected_at).localeCompare(String(a.collected_at)));
    }
    return grouped;
  }

  function computeStats(data, now = new Date()) {
    const grouped = attemptsByQuestion(data.attempts);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const typeCounts = new Map();
    const subjectCounts = new Map();
    const tagAccumulator = new Map();
    const tagsById = new Map(data.tags.map((tag) => [tag.tag_id, tag]));

    let mistakeQuestions = 0;
    let manualQuestions = 0;
    let recentQuestions = 0;

    for (const question of data.questions) {
      const attempts = grouped.get(question.question_id) || [];
      if (attempts.some((attempt) => !attempt.is_correct)) mistakeQuestions += 1;
      if (attempts.some((attempt) => attempt.collection_reason === "manual")) {
        manualQuestions += 1;
      }
      if (new Date(question.first_seen_at) >= sevenDaysAgo) recentQuestions += 1;
      typeCounts.set(question.question_type, (typeCounts.get(question.question_type) || 0) + 1);
      const subject = question.subject || "unknown";
      subjectCounts.set(subject, (subjectCounts.get(subject) || 0) + 1);
    }

    for (const attempt of data.attempts) {
      for (const tagId of attempt.error_tags || []) {
        const entry = tagAccumulator.get(tagId) || {
          tag_id: tagId,
          name: tagsById.get(tagId)?.name || tagId,
          occurrences: 0,
          questionIds: new Set()
        };
        entry.occurrences += 1;
        entry.questionIds.add(attempt.question_id);
        tagAccumulator.set(tagId, entry);
      }
    }

    return {
      totalQuestions: data.questions.length,
      totalAttempts: data.attempts.length,
      mistakeQuestions,
      manualQuestions,
      recentQuestions,
      byType: [...typeCounts.entries()]
        .map(([question_type, count]) => ({ question_type, count }))
        .sort((a, b) => b.count - a.count || a.question_type.localeCompare(b.question_type)),
      bySubject: [...subjectCounts.entries()]
        .map(([subject, count]) => ({ subject, count }))
        .sort((a, b) => b.count - a.count || a.subject.localeCompare(b.subject)),
      byTag: [...tagAccumulator.values()]
        .map(({ questionIds, ...entry }) => ({
          ...entry,
          questionCount: questionIds.size
        }))
        .sort((a, b) => b.occurrences - a.occurrences || a.name.localeCompare(b.name))
    };
  }

  function filterQuestions(data, filters = {}) {
    const grouped = attemptsByQuestion(data.attempts);
    const contexts = new Map(
      (data.contexts || []).map((context) => [context.context_id, context])
    );
    const search = String(filters.search || "").trim().toLocaleLowerCase("zh-CN");

    return data.questions
      .filter((question) => {
        const attempts = grouped.get(question.question_id) || [];
        if (filters.subject && (question.subject || "unknown") !== filters.subject) return false;
        if (filters.type && question.question_type !== filters.type) return false;

        if (search) {
          const context = contexts.get(question.context_id);
          const haystack = [
            question.prompt,
            question.correct_answer,
            question.context_excerpt,
            context?.content,
            ...(question.options || []).map((option) => `${option.key}. ${option.text}`),
            ...attempts.map((attempt) => attempt.user_answer)
          ]
            .join("\n")
            .toLocaleLowerCase("zh-CN");
          if (!haystack.includes(search)) return false;
        }

        const hasAttemptFilters =
          filters.tag ||
          filters.correctness ||
          filters.reason ||
          filters.dateFrom ||
          filters.dateTo;
        if (!hasAttemptFilters) return true;

        return attempts.some((attempt) => {
          if (filters.tag && !(attempt.error_tags || []).includes(filters.tag)) return false;
          if (
            filters.correctness === "incorrect" &&
            attempt.is_correct
          ) {
            return false;
          }
          if (
            filters.correctness === "correct" &&
            !attempt.is_correct
          ) {
            return false;
          }
          if (filters.reason && attempt.collection_reason !== filters.reason) return false;
          const day = String(attempt.collected_at || "").slice(0, 10);
          if (filters.dateFrom && day < filters.dateFrom) return false;
          if (filters.dateTo && day > filters.dateTo) return false;
          return true;
        });
      })
      .sort((a, b) => String(b.last_seen_at).localeCompare(String(a.last_seen_at)));
  }

  function protectCsvFormula(value) {
    const string = String(value ?? "");
    return /^[\s]*[=+\-@]/.test(string) ? `'${string}` : string;
  }

  function csvCell(value) {
    return `"${protectCsvFormula(value).replace(/"/g, '""')}"`;
  }

  function buildCsv(data) {
    const questions = new Map(
      data.questions.map((question) => [question.question_id, question])
    );
    const headers = [
      "attempt_id",
      "question_id",
      "subject",
      "question_type",
      "context_id",
      "blank_index",
      "context_excerpt",
      "context_text",
      "prompt",
      "options",
      "correct_answer",
      "user_answer",
      "is_correct",
      "error_tags",
      "collection_reason",
      "collection_batch_id",
      "analysis_text",
      "collected_at",
      "source_url"
    ];
    const rows = [headers.map(csvCell).join(",")];
    const contexts = new Map(
      (data.contexts || []).map((context) => [context.context_id, context])
    );

    for (const attempt of data.attempts) {
      const question = questions.get(attempt.question_id) || {};
      const context = contexts.get(question.context_id) || {};
      rows.push(
        [
          attempt.attempt_id,
          attempt.question_id,
          question.subject || "",
          question.question_type || attempt.question_type,
          question.context_id || "",
          question.blank_index ?? "",
          question.context_excerpt || "",
          context.content || "",
          question.prompt,
          JSON.stringify(question.options || []),
          question.correct_answer,
          attempt.user_answer,
          String(Boolean(attempt.is_correct)),
          (attempt.error_tags || []).join("|"),
          attempt.collection_reason,
          attempt.collection_batch_id,
          attempt.analysis_text || "",
          attempt.collected_at,
          attempt.source_url
        ]
          .map(csvCell)
          .join(",")
      );
    }
    return `\ufeff${rows.join("\r\n")}`;
  }

  function buildJson(data) {
    return JSON.stringify(
      {
        schema_version: 3,
        contexts: data.contexts || [],
        exported_at: new Date().toISOString(),
        questions: data.questions,
        attempts: data.attempts,
        tags: data.tags
      },
      null,
      2
    );
  }

  root.dashboardCore = {
    attemptsByQuestion,
    buildCsv,
    buildJson,
    computeStats,
    filterQuestions,
    protectCsvFormula
  };
})();
