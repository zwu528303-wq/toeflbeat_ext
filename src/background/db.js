export const DB_NAME = "toefl_mistake_bank";
export const DB_VERSION = 3;

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener("error", () => reject(request.error), { once: true });
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", resolve, { once: true });
    transaction.addEventListener("abort", () => reject(transaction.error), { once: true });
    transaction.addEventListener("error", () => reject(transaction.error), { once: true });
  });
}

function createV1Stores(db) {
  const questions = db.createObjectStore("questions", { keyPath: "question_id" });
  questions.createIndex("question_type", "question_type");
  questions.createIndex("first_seen_at", "first_seen_at");
  questions.createIndex("last_seen_at", "last_seen_at");

  const attempts = db.createObjectStore("attempts", {
    keyPath: "attempt_id",
    autoIncrement: true
  });
  attempts.createIndex("question_id", "question_id");
  attempts.createIndex("question_type", "question_type");
  attempts.createIndex("collected_at", "collected_at");
  attempts.createIndex("error_tags", "error_tags", { multiEntry: true });

  const tags = db.createObjectStore("tags", { keyPath: "tag_id" });
  tags.createIndex("name", "name", { unique: true });
}

function migrateToV2(transaction) {
  const attempts = transaction.objectStore("attempts");
  if (!attempts.indexNames.contains("collection_reason")) {
    attempts.createIndex("collection_reason", "collection_reason");
  }
  if (!attempts.indexNames.contains("collection_batch_id")) {
    attempts.createIndex("collection_batch_id", "collection_batch_id");
  }
  if (!attempts.indexNames.contains("is_correct")) {
    attempts.createIndex("is_correct", "is_correct");
  }

  const cursorRequest = attempts.openCursor();
  cursorRequest.addEventListener("success", () => {
    const cursor = cursorRequest.result;
    if (!cursor) return;
    const attempt = cursor.value;
    let changed = false;
    if (!attempt.collection_reason) {
      attempt.collection_reason = "mistake";
      changed = true;
    }
    if (!attempt.collection_batch_id) {
      attempt.collection_batch_id = `legacy-${attempt.attempt_id}`;
      changed = true;
    }
    if (changed) cursor.update(attempt);
    cursor.continue();
  });
}

function migrateToV3(db) {
  if (db.objectStoreNames.contains("contexts")) return;
  const contexts = db.createObjectStore("contexts", { keyPath: "context_id" });
  contexts.createIndex("subject", "subject");
  contexts.createIndex("context_type", "context_type");
  contexts.createIndex("last_seen_at", "last_seen_at");
}

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.addEventListener("upgradeneeded", (event) => {
      const db = request.result;
      if (event.oldVersion < 1) createV1Stores(db);
      if (event.oldVersion < 2) migrateToV2(request.transaction);
      if (event.oldVersion < 3) migrateToV3(db);
    });

    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener("error", () => reject(request.error), { once: true });
    request.addEventListener("blocked", () => reject(new Error("数据库升级被其他页面阻塞")), {
      once: true
    });
  });
}

function validatePayload(payload) {
  if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error("没有可保存的题目");
  }
  if (!["mistake", "manual", "collect_all"].includes(payload.collection_reason)) {
    throw new Error("无效的收集模式");
  }
  if (!payload.collection_batch_id) throw new Error("缺少 collection_batch_id");
}

export async function saveScan(payload) {
  validatePayload(payload);
  const db = await openDatabase();
  const transaction = db.transaction(
    ["contexts", "questions", "attempts", "tags"],
    "readwrite"
  );
  const done = transactionDone(transaction);
  const contextsStore = transaction.objectStore("contexts");
  const questionsStore = transaction.objectStore("questions");
  const attemptsStore = transaction.objectStore("attempts");
  const tagsStore = transaction.objectStore("tags");
  const now = new Date().toISOString();
  let insertedQuestions = 0;

  try {
    for (const item of payload.items) {
      if (!item.question?.question_id || !item.question?.question_type) {
        throw new Error("题目数据不完整");
      }
      const existingQuestion = await requestToPromise(
        questionsStore.get(item.question.question_id)
      );
      const source = {
        source_url: payload.source_url,
        source_title: payload.source_title
      };

      if (item.context) {
        if (!item.context.context_id) throw new Error("材料数据缺少 context_id");
        const existingContext = await requestToPromise(
          contextsStore.get(item.context.context_id)
        );
        if (existingContext) {
          contextsStore.put({
            ...existingContext,
            last_seen_at: now,
            latest_source_url: payload.source_url,
            latest_source_title: payload.source_title,
            latest_raw_text: item.context.raw_text,
            latest_raw_html_snapshot: item.context.raw_html_snapshot
          });
        } else {
          contextsStore.add({
            ...item.context,
            ...source,
            first_seen_at: now,
            last_seen_at: now,
            latest_source_url: payload.source_url,
            latest_source_title: payload.source_title,
            latest_raw_text: item.context.raw_text,
            latest_raw_html_snapshot: item.context.raw_html_snapshot
          });
        }
      }

      if (existingQuestion) {
        questionsStore.put({
          ...existingQuestion,
          ...item.question,
          raw_text: existingQuestion.raw_text,
          raw_html_snapshot: existingQuestion.raw_html_snapshot,
          first_seen_at: existingQuestion.first_seen_at,
          source_url: existingQuestion.source_url,
          source_title: existingQuestion.source_title,
          last_seen_at: now,
          latest_source_url: payload.source_url,
          latest_source_title: payload.source_title,
          latest_raw_text: item.question.raw_text,
          latest_raw_html_snapshot: item.question.raw_html_snapshot
        });
      } else {
        insertedQuestions += 1;
        questionsStore.add({
          ...item.question,
          ...source,
          first_seen_at: now,
          last_seen_at: now,
          latest_source_url: payload.source_url,
          latest_source_title: payload.source_title,
          latest_raw_text: item.question.raw_text,
          latest_raw_html_snapshot: item.question.raw_html_snapshot
        });
      }

      for (const tag of item.tags || []) {
        const existingTag = await requestToPromise(tagsStore.get(tag.tag_id));
        tagsStore.put({
          ...existingTag,
          ...tag,
          tag_type: tag.tag_type || existingTag?.tag_type || "system",
          created_at: existingTag?.created_at || now,
          updated_at: now
        });
      }

      attemptsStore.add({
        ...item.attempt,
        question_id: item.question.question_id,
        question_type: item.question.question_type,
        collection_reason: payload.collection_reason,
        collection_batch_id: payload.collection_batch_id,
        ...source,
        collected_at: now
      });
    }

    await done;
    return {
      ok: true,
      insertedQuestions,
      insertedAttempts: payload.items.length,
      collectionBatchId: payload.collection_batch_id
    };
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // Transaction may already have aborted due to an IndexedDB constraint.
    }
    try {
      await done;
    } catch {
      // Preserve the original, more useful error.
    }
    throw error;
  } finally {
    db.close();
  }
}

export async function getAllData() {
  const db = await openDatabase();
  const transaction = db.transaction(
    ["contexts", "questions", "attempts", "tags"],
    "readonly"
  );
  const done = transactionDone(transaction);
  try {
    const [contexts, questions, attempts, tags] = await Promise.all([
      requestToPromise(transaction.objectStore("contexts").getAll()),
      requestToPromise(transaction.objectStore("questions").getAll()),
      requestToPromise(transaction.objectStore("attempts").getAll()),
      requestToPromise(transaction.objectStore("tags").getAll())
    ]);
    await done;
    return { contexts, questions, attempts, tags };
  } finally {
    db.close();
  }
}
