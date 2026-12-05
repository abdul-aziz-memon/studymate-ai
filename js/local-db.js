export const DB_NAME = "StudyMateOfflineDB";
export const DB_VERSION = 1;
export const PROFILE_ID = "current_user";

const STORE_NAMES = ["profile", "chats", "topics", "mcqs"];
const fallbackStores = new Map(STORE_NAMES.map((name) => [name, new Map()]));
const fallbackStorageKey = "studymate-offline-fallback-v1";
let databasePromise;
let useMemoryFallback = typeof indexedDB === "undefined";
let migrationInProgress = false;
let fallbackHydrated = false;
let persistenceRequested = false;

function hydrateFallback() {
  if (fallbackHydrated) return;
  fallbackHydrated = true;
  try {
    const saved = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(fallbackStorageKey);
    if (!saved) return;
    const parsed = JSON.parse(saved);
    STORE_NAMES.forEach((name) => {
      if (Array.isArray(parsed[name])) {
        parsed[name].forEach((record) => {
          if (record && typeof record.id === "string") {
            fallbackStores.get(name).set(record.id, record);
          }
        });
      }
    });
  } catch {
    // Memory storage remains available when session storage is restricted.
  }
}

function persistFallback() {
  try {
    if (typeof sessionStorage === "undefined") return;
    const snapshot = Object.fromEntries(STORE_NAMES.map((name) => [name, [...fallbackStores.get(name).values()]]));
    sessionStorage.setItem(fallbackStorageKey, JSON.stringify(snapshot));
  } catch {
    // The in-memory map remains the fallback when session storage is unavailable.
  }
}

function enableMemoryFallback() {
  useMemoryFallback = true;
  hydrateFallback();
}

function createDefaultProfile() {
  return {
    id: PROFILE_ID,
    name: "",
    displayName: "",
    xp: 0,
    rank: "Rookie I",
    mcqCorrectCount: 0,
    topicsLearnedCount: 0,
    chatMessagesCount: 0,
    activeChatSeconds: 0,
    streakDays: 0,
    theme: "light",
    updatedAt: Date.now()
  };
}

function createId() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function openDatabase() {
  if (useMemoryFallback) {
    return Promise.reject(new Error("IndexedDB is unavailable."));
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("profile")) {
          database.createObjectStore("profile", { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains("chats")) {
          const chats = database.createObjectStore("chats", { keyPath: "id" });
          chats.createIndex("updatedAt", "updatedAt");
        }
        if (!database.objectStoreNames.contains("topics")) {
          const topics = database.createObjectStore("topics", { keyPath: "id" });
          topics.createIndex("updatedAt", "updatedAt");
        }
        if (!database.objectStoreNames.contains("mcqs")) {
          const mcqs = database.createObjectStore("mcqs", { keyPath: "id" });
          mcqs.createIndex("createdAt", "createdAt");
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error || new Error("Could not open IndexedDB."));
      request.onblocked = () => reject(new Error("IndexedDB is blocked by another open page."));
    }).catch((error) => {
      enableMemoryFallback();
      throw error;
    });
  }
  return databasePromise;
}

async function runTransaction(storeNames, mode, action) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    let result;
    let transaction;
    try {
      transaction = database.transaction(storeNames, mode);
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction was aborted."));
      transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed."));
      result = action(transaction);
    } catch (error) {
      reject(error);
    }
  });
}

async function withStore(name, mode, action, fallbackAction) {
  if (!useMemoryFallback) {
    try {
      return await runTransaction(name, mode, (transaction) => action(transaction.objectStore(name)));
    } catch {
      enableMemoryFallback();
    }
  }
  hydrateFallback();
  const result = fallbackAction(fallbackStores.get(name));
  if (mode === "readwrite") persistFallback();
  return result;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed."));
  });
}

async function readRecord(store, key) {
  return withStore(store, "readonly", (objectStore) => requestResult(objectStore.get(key)), (memory) => memory.get(key) || null);
}

async function readAll(store) {
  return withStore(store, "readonly", (objectStore) => requestResult(objectStore.getAll()), (memory) => [...memory.values()]);
}

async function writeRecord(store, record) {
  return withStore(store, "readwrite", async (objectStore) => {
    await requestResult(objectStore.put(record));
    return record;
  }, (memory) => {
    memory.set(record.id, record);
    return record;
  });
}

async function migrateLegacyLocalStorage() {
  if (migrationInProgress) return;
  let profile = await readRecord("profile", PROFILE_ID);
  if (!profile) {
    profile = createDefaultProfile();
    await writeRecord("profile", profile);
  }
  if (profile.legacyStorageMigrated) return;
  migrationInProgress = true;

  try {
    const savedChats = typeof localStorage === "undefined"
      ? null
      : localStorage.getItem("studymate-chat-history-v1");
    if (savedChats) {
      const parsed = JSON.parse(savedChats);
      const chats = Array.isArray(parsed) ? parsed : parsed?.chats;
      if (Array.isArray(chats)) {
        for (const chat of chats) {
          if (chat && typeof chat.id === "string" && Array.isArray(chat.messages)) {
            await saveChat(chat);
          }
        }
      }
    }

    const savedQuizzes = typeof localStorage === "undefined"
      ? null
      : localStorage.getItem("studymate-smart-quizzes-v1");
    if (savedQuizzes) {
      const quizzes = JSON.parse(savedQuizzes);
      if (Array.isArray(quizzes)) {
        const current = await readRecord("profile", PROFILE_ID) || createDefaultProfile();
        const merged = new Map((current.savedQuizzes || []).map((quiz) => [quiz.id, quiz]));
        quizzes.forEach((quiz) => {
          if (quiz && typeof quiz.id === "string" && Array.isArray(quiz.questions)) {
            merged.set(quiz.id, quiz);
          }
        });
        await saveUserProfile({ ...current, savedQuizzes: [...merged.values()] });
      }
    }
  } catch (error) {
    console.warn("Legacy browser data could not be fully migrated.", error);
  } finally {
    migrationInProgress = false;
  }

  const current = await readRecord("profile", PROFILE_ID) || createDefaultProfile();
  await writeRecord("profile", { ...current, legacyStorageMigrated: true, updatedAt: Date.now() });
}

export async function initLocalDB() {
  if (!persistenceRequested) {
    persistenceRequested = true;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.storage?.persist === "function") {
        await navigator.storage.persist();
      }
    } catch {
      // Persistence is an optional browser capability.
    }
  }
  if (!useMemoryFallback) {
    try {
      await openDatabase();
    } catch {
      enableMemoryFallback();
    }
  }
  if (useMemoryFallback) hydrateFallback();
  await migrateLegacyLocalStorage();
  return { name: DB_NAME, version: DB_VERSION, persistent: !useMemoryFallback };
}

export async function getUserProfile() {
  await initLocalDB();
  return (await readRecord("profile", PROFILE_ID)) || createDefaultProfile();
}

export async function saveUserProfile(profile) {
  await initLocalDB();
  if (!profile || typeof profile !== "object") {
    throw new Error("A valid profile is required.");
  }
  const current = (await readRecord("profile", PROFILE_ID)) || createDefaultProfile();
  const next = {
    ...current,
    ...profile,
    id: PROFILE_ID,
    updatedAt: Date.now()
  };
  await writeRecord("profile", next);
  return next;
}

export async function updateUserProfile(update) {
  await initLocalDB();
  if (typeof update !== "function") {
    throw new Error("A profile update function is required.");
  }
  if (!useMemoryFallback) {
    try {
      return await runTransaction("profile", "readwrite", (transaction) => {
        const store = transaction.objectStore("profile");
        const result = { profile: null };
        const request = store.get(PROFILE_ID);
        request.onsuccess = () => {
          result.profile = {
            ...update(request.result || createDefaultProfile()),
            id: PROFILE_ID,
            updatedAt: Date.now()
          };
          store.put(result.profile);
        };
        return result;
      }).then((result) => result.profile);
    } catch {
      enableMemoryFallback();
    }
  }
  hydrateFallback();
  const store = fallbackStores.get("profile");
  const profile = {
    ...update(store.get(PROFILE_ID) || createDefaultProfile()),
    id: PROFILE_ID,
    updatedAt: Date.now()
  };
  store.set(PROFILE_ID, profile);
  persistFallback();
  return profile;
}

export async function saveChat(chat) {
  await initLocalDB();
  if (!chat || typeof chat.id !== "string" || !chat.id || !Array.isArray(chat.messages)) {
    throw new Error("A valid chat is required.");
  }
  return writeRecord("chats", {
    id: chat.id,
    title: typeof chat.title === "string" ? chat.title : "New chat",
    messages: chat.messages,
    updatedAt: Number.isFinite(chat.updatedAt) ? chat.updatedAt : Date.now()
  });
}

export async function getChat(id) {
  await initLocalDB();
  return readRecord("chats", id);
}

export async function getAllChats() {
  await initLocalDB();
  return (await readAll("chats")).sort((first, second) => second.updatedAt - first.updatedAt);
}

export async function deleteChat(id) {
  await initLocalDB();
  return withStore("chats", "readwrite", (store) => requestResult(store.delete(id)), (memory) => memory.delete(id));
}

export async function saveTopic(topic) {
  await initLocalDB();
  if (!topic || typeof topic.id !== "string" || !topic.id || typeof topic.title !== "string") {
    throw new Error("A valid topic is required.");
  }
  return writeRecord("topics", {
    id: topic.id,
    title: topic.title,
    subject: typeof topic.subject === "string" ? topic.subject : "",
    summary: typeof topic.summary === "string" ? topic.summary : "",
    completed: topic.completed !== false,
    updatedAt: Number.isFinite(topic.updatedAt) ? topic.updatedAt : Date.now(),
    ...(Number.isFinite(topic.coveredAtMs) ? { coveredAtMs: topic.coveredAtMs } : {})
  });
}

export async function saveTopicAndUpdateProfile(topic, updateProfile) {
  await initLocalDB();
  if (!topic || typeof topic.id !== "string" || !topic.id || typeof topic.title !== "string" || typeof updateProfile !== "function") {
    throw new Error("A valid topic and profile update are required.");
  }
  const record = {
    id: topic.id,
    title: topic.title,
    subject: typeof topic.subject === "string" ? topic.subject : "",
    summary: typeof topic.summary === "string" ? topic.summary : "",
    completed: topic.completed !== false,
    updatedAt: Number.isFinite(topic.updatedAt) ? topic.updatedAt : Date.now(),
    ...(Number.isFinite(topic.coveredAtMs) ? { coveredAtMs: topic.coveredAtMs } : {})
  };
  if (!useMemoryFallback) {
    try {
      return await runTransaction(["topics", "profile"], "readwrite", (transaction) => {
        const topics = transaction.objectStore("topics");
        const profiles = transaction.objectStore("profile");
        const outcome = { added: false };
        const existingTopic = topics.get(record.id);
        existingTopic.onsuccess = () => {
          if (existingTopic.result) return;
          topics.put(record);
          const currentProfile = profiles.get(PROFILE_ID);
          currentProfile.onsuccess = () => {
            const profile = updateProfile(currentProfile.result || createDefaultProfile());
            profiles.put({ ...profile, id: PROFILE_ID, updatedAt: Date.now() });
            outcome.added = true;
            outcome.profile = profile;
          };
        };
        return outcome;
      });
    } catch {
      enableMemoryFallback();
    }
  }
  hydrateFallback();
  const topics = fallbackStores.get("topics");
  if (topics.has(record.id)) return { added: false };
  const profiles = fallbackStores.get("profile");
  const profile = updateProfile(profiles.get(PROFILE_ID) || createDefaultProfile());
  topics.set(record.id, record);
  profiles.set(PROFILE_ID, { ...profile, id: PROFILE_ID, updatedAt: Date.now() });
  persistFallback();
  return { added: true, profile };
}

export async function getAllTopics() {
  await initLocalDB();
  return (await readAll("topics")).sort((first, second) => second.updatedAt - first.updatedAt);
}

export async function saveMCQAttempt(attempt) {
  await initLocalDB();
  if (!attempt || typeof attempt.question !== "string" || !Array.isArray(attempt.options)) {
    throw new Error("A valid MCQ attempt is required.");
  }
  const selectedIndex = Number.isInteger(attempt.selectedIndex) ? attempt.selectedIndex : -1;
  const correctIndex = Number.isInteger(attempt.correctIndex) ? attempt.correctIndex : 0;
  if (
    !attempt.options.length
    || attempt.options.some((option) => typeof option !== "string")
    || selectedIndex < -1
    || selectedIndex >= attempt.options.length
    || correctIndex < 0
    || correctIndex >= attempt.options.length
  ) {
    throw new Error("The MCQ answer data is invalid.");
  }
  const record = {
    id: typeof attempt.id === "string" && attempt.id ? attempt.id : createId(),
    topic: typeof attempt.topic === "string" ? attempt.topic : "",
    question: attempt.question,
    options: attempt.options,
    selectedIndex,
    correctIndex,
    isCorrect: attempt.isCorrect === true && selectedIndex === correctIndex,
    createdAt: Number.isFinite(attempt.createdAt) ? attempt.createdAt : Date.now()
  };
  return writeRecord("mcqs", record);
}

export async function getAllMCQs() {
  await initLocalDB();
  return (await readAll("mcqs")).sort((first, second) => second.createdAt - first.createdAt);
}

export async function exportAllDataJSON() {
  await initLocalDB();
  const [profile, chats, topics, mcqs] = await Promise.all([
    readAll("profile"),
    getAllChats(),
    getAllTopics(),
    getAllMCQs()
  ]);
  return JSON.stringify({
    schema: DB_NAME,
    version: DB_VERSION,
    exportedAt: new Date().toISOString(),
    data: { profile, chats, topics, mcqs }
  }, null, 2);
}

function validateBackup(value) {
  if (!value || value.schema !== DB_NAME || value.version !== DB_VERSION || !value.data) {
    throw new Error("This file is not a supported StudyMate backup.");
  }
  const { profile, chats, topics, mcqs } = value.data;
  if (![profile, chats, topics, mcqs].every(Array.isArray) || profile.length > 1 || profile.some((record) => record?.id !== PROFILE_ID)) {
    throw new Error("The backup data collections are invalid.");
  }
  if (profile.some((record) => (
    !record
    || typeof record.name !== "string"
    || record.name.length > 80
    || typeof record.displayName !== "string"
    || record.displayName.length > 80
    || !Number.isSafeInteger(record.xp)
    || record.xp < 0
    || record.xp > 1000000000
    || typeof record.rank !== "string"
    || record.rank.length > 80
    || !["mcqCorrectCount", "topicsLearnedCount", "chatMessagesCount", "activeChatSeconds", "streakDays"]
      .every((key) => Number.isSafeInteger(record[key]) && record[key] >= 0 && record[key] <= 1000000000)
    || typeof record.theme !== "string"
    || !Number.isFinite(record.updatedAt)
  ))) {
    throw new Error("The backup contains an invalid profile record.");
  }
  if (chats.some((record) => (
    !record
    || typeof record.id !== "string"
    || typeof record.title !== "string"
    || !Array.isArray(record.messages)
    || record.messages.some((message) => (
      !message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string"
    ))
    || !Number.isFinite(record.updatedAt)
  ))) {
    throw new Error("The backup contains an invalid chat record.");
  }
  if (topics.some((record) => !record || typeof record.id !== "string" || typeof record.title !== "string" || typeof record.subject !== "string" || typeof record.summary !== "string" || typeof record.completed !== "boolean" || !Number.isFinite(record.updatedAt))) {
    throw new Error("The backup contains an invalid topic record.");
  }
  if (mcqs.some((record) => (
    !record
    || typeof record.id !== "string"
    || typeof record.topic !== "string"
    || typeof record.question !== "string"
    || !Array.isArray(record.options)
    || record.options.some((option) => typeof option !== "string")
    || !Number.isInteger(record.selectedIndex)
    || record.selectedIndex < -1
    || record.selectedIndex >= record.options.length
    || !Number.isInteger(record.correctIndex)
    || record.correctIndex < 0
    || record.correctIndex >= record.options.length
    || typeof record.isCorrect !== "boolean"
    || !Number.isFinite(record.createdAt)
  ))) {
    throw new Error("The backup contains an invalid MCQ record.");
  }
  return { profile, chats, topics, mcqs };
}

export async function importAllDataJSON(json) {
  await initLocalDB();
  let parsed;
  try {
    parsed = typeof json === "string" ? JSON.parse(json) : json;
  } catch {
    throw new Error("The backup file is not valid JSON.");
  }
  const data = validateBackup(parsed);
  if (!useMemoryFallback) {
    try {
      await runTransaction(STORE_NAMES, "readwrite", (transaction) => {
        STORE_NAMES.forEach((name) => transaction.objectStore(name).clear());
        data.profile.forEach((record) => transaction.objectStore("profile").put(record));
        data.chats.forEach((record) => transaction.objectStore("chats").put(record));
        data.topics.forEach((record) => transaction.objectStore("topics").put(record));
        data.mcqs.forEach((record) => transaction.objectStore("mcqs").put(record));
      });
      return { imported: data.chats.length + data.topics.length + data.mcqs.length + data.profile.length };
    } catch {
      enableMemoryFallback();
    }
  }
  STORE_NAMES.forEach((name) => fallbackStores.get(name).clear());
  data.profile.forEach((record) => fallbackStores.get("profile").set(record.id, record));
  data.chats.forEach((record) => fallbackStores.get("chats").set(record.id, record));
  data.topics.forEach((record) => fallbackStores.get("topics").set(record.id, record));
  data.mcqs.forEach((record) => fallbackStores.get("mcqs").set(record.id, record));
  persistFallback();
  return { imported: data.chats.length + data.topics.length + data.mcqs.length + data.profile.length };
}
