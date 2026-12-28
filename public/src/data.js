export const STORAGE_KEY = 'life_os_local_v2';
export const LEGACY_STORAGE_KEY = 'life_os_local_v1';
export const VERSION = 2;
export const TIMEZONE = 'Asia/Tehran';

const TYPES = new Set(['task', 'project', 'habit', 'event', 'finance', 'tree', 'folder', 'note', 'area']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = new Set(['inbox', 'planned', 'in_progress', 'done', 'cancelled']);
const HABIT_STATUSES = new Set(['unknown', 'missed', 'standard', 'ideal']);

export const emptyState = () => ({
  version: VERSION,
  items: [],
  habitLogs: [],
  xpLedger: [],
  settings: { timezone: TIMEZONE, dayStart: '08:00', dayEnd: '22:00', dailyCapacityMinutes: 840 },
});

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const validDate = value => typeof value === 'string' && DATE.test(value);
const validText = (value, max = 10000) => typeof value === 'string' && value.length <= max;
const validInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function validItem(item, ids) {
  if (!isObject(item) || typeof item.id !== 'string' || !item.id || item.id.length > 150 || ids.has(item.id)) return false;
  if (!TYPES.has(item.type) || !validText(item.title, 160) || !item.title.trim()) return false;
  ids.add(item.id);
  for (const key of ['date', 'dueDate', 'time', 'duration', 'projectId', 'areaId', 'parentId', 'description', 'body', 'kind', 'status', 'amount', 'createdAt', 'deletedAt', 'recurrence', 'repeatDays', 'completedDate', 'startDate', 'weekday']) {
    if (item[key] !== undefined && !validText(item[key], 10000)) return false;
  }
  for (const key of ['date', 'dueDate', 'completedDate', 'startDate']) if (item[key] !== undefined && !validDate(item[key])) return false;
  if (item.deletedAt !== undefined && !Number.isFinite(Date.parse(item.deletedAt))) return false;
  if (item.type === 'task') {
    if (item.status !== undefined && !STATUSES.has(item.status)) return false;
    if (item.priority !== undefined && !validInteger(item.priority, 1, 4)) return false;
    if (item.estimateMinutes !== undefined && !validInteger(item.estimateMinutes, 0, 1440)) return false;
    if (item.done !== undefined && typeof item.done !== 'boolean') return false;
    if (item.recurrence && !['none', 'daily', 'weekdays', 'weekly'].includes(item.recurrence)) return false;
    if (item.completedDates !== undefined && (!Array.isArray(item.completedDates) || item.completedDates.length > 10000 || !item.completedDates.every(validDate))) return false;
  }
  if (item.type === 'event') {
    if (!validDate(item.date)) return false;
    if (item.duration !== undefined && (!/^\d+$/.test(item.duration) || Number(item.duration) > 10080)) return false;
  }
  if (item.type === 'finance') {
    if (!validDate(item.date) || !['income', 'expense'].includes(item.category)) return false;
    if (!/^\d+$/.test(item.amount || '') || !Number.isSafeInteger(Number(item.amount)) || Number(item.amount) < 1 || Number(item.amount) > 1e12) return false;
  }
  if (item.type === 'tree' && !['knowledge', 'skill'].includes(item.kind)) return false;
  if (item.type === 'habit') {
    if (item.frequency && !['daily', 'weekdays', 'weekly'].includes(item.frequency)) return false;
    if (item.targetPerWeek !== undefined && !validInteger(item.targetPerWeek, 1, 7)) return false;
  }
  if (item.blocks !== undefined) {
    if (item.type !== 'note' || !Array.isArray(item.blocks) || item.blocks.length > 500) return false;
    const blockIds = new Set();
    for (const block of item.blocks) {
      if (!isObject(block) || typeof block.id !== 'string' || !block.id || blockIds.has(block.id) || !['text', 'heading', 'todo'].includes(block.type) || !validText(block.text, 10000)) return false;
      if (block.type === 'todo' && typeof block.checked !== 'boolean') return false;
      blockIds.add(block.id);
    }
  }
  return true;
}

export function validState(state) {
  if (!isObject(state) || state.version !== VERSION || !Array.isArray(state.items) || !Array.isArray(state.habitLogs) || !Array.isArray(state.xpLedger)) return false;
  if (state.items.length > 50000 || state.habitLogs.length > 200000 || state.xpLedger.length > 200000) return false;
  const ids = new Set();
  if (!state.items.every(item => validItem(item, ids))) return false;
  const logKeys = new Set();
  for (const log of state.habitLogs) {
    if (!isObject(log) || typeof log.habitId !== 'string' || !validDate(log.date) || !HABIT_STATUSES.has(log.status)) return false;
    const key = `${log.habitId}:${log.date}`;
    if (logKeys.has(key)) return false;
    logKeys.add(key);
  }
  for (const entry of state.xpLedger) {
    if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.sourceId !== 'string' || typeof entry.occurrenceId !== 'string' || !validInteger(entry.delta, -100000, 100000) || !validText(entry.reason, 240) || !Number.isFinite(Date.parse(entry.createdAt))) return false;
  }
  if (state.settings !== undefined && (!isObject(state.settings) || !validText(state.settings.timezone, 80) || !/^\d{2}:\d{2}$/.test(state.settings.dayStart) || !/^\d{2}:\d{2}$/.test(state.settings.dayEnd) || !validInteger(state.settings.dailyCapacityMinutes, 60, 1440))) return false;
  return true;
}

function migrateV1(state) {
  const next = emptyState();
  next.items = Array.isArray(state?.items) ? state.items.map(item => {
    const result = { ...item };
    if (result.type === 'task') {
      result.status = result.done ? 'done' : (result.date ? 'planned' : 'inbox');
      result.priority = result.priority || 2;
      result.estimateMinutes = Number.isFinite(Number(result.estimateMinutes)) ? Number(result.estimateMinutes) : 30;
      result.recurrence = result.recurrence || 'none';
    }
    if (result.type === 'habit') {
      result.frequency = result.frequency || 'daily';
      result.targetPerWeek = result.targetPerWeek || 7;
    }
    return result;
  }) : [];
  next.habitLogs = Array.isArray(state?.habitLogs) ? state.habitLogs.map(log => ({ ...log, status: log.status === 'missed' ? 'missed' : log.status || 'unknown' })) : [];
  next.xpLedger = Array.isArray(state?.xpLedger) ? state.xpLedger : [];
  return next;
}

export function readState(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw !== null) {
    const state = JSON.parse(raw);
    if (!validState(state)) throw new Error('Invalid or unsupported data');
    return state;
  }
  const legacyRaw = storage.getItem(LEGACY_STORAGE_KEY);
  if (legacyRaw !== null) {
    const migrated = migrateV1(JSON.parse(legacyRaw));
    if (!validState(migrated)) throw new Error('Invalid legacy data');
    return migrated;
  }
  return emptyState();
}

export function saveState(storage, state) {
  if (!validState(state)) throw new Error('Invalid data');
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function removeExpired(state, now = Date.now()) {
  const removed = new Set(state.items.filter(item => item.deletedAt && now - Date.parse(item.deletedAt) >= 15 * 86400000).map(item => item.id));
  if (!removed.size) return { state, removed: 0 };
  return { state: { ...state, items: state.items.filter(item => !removed.has(item.id)), habitLogs: state.habitLogs.filter(log => !removed.has(log.habitId)), xpLedger: state.xpLedger.filter(entry => !removed.has(entry.sourceId)) }, removed: removed.size };
}

export function dateFromParts(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export function addDays(date, amount) {
  const result = dateFromParts(date);
  result.setUTCDate(result.getUTCDate() + amount);
  return result.toISOString().slice(0, 10);
}

export function taskOccursOn(task, date) {
  const start = task.date || task.dueDate;
  if (!start || date < start) return false;
  const recurrence = task.recurrence || 'none';
  if (recurrence === 'none') return date === start;
  const diff = Math.round((dateFromParts(date) - dateFromParts(start)) / 86400000);
  if (recurrence === 'daily') return true;
  if (recurrence === 'weekdays') return dateFromParts(date).getUTCDay() > 0 && dateFromParts(date).getUTCDay() < 6;
  if (recurrence === 'weekly') return diff % 7 === 0;
  return false;
}

export function isDone(task, date = task.date) {
  if ((task.recurrence || 'none') !== 'none') return Array.isArray(task.completedDates) && task.completedDates.includes(date);
  return task.status === 'done' || task.done === true;
}

export function setTaskDone(state, task, date, done) {
  if (!task || task.type !== 'task') return false;
  if ((task.recurrence || 'none') !== 'none') {
    const dates = Array.isArray(task.completedDates) ? task.completedDates : [];
    const index = dates.indexOf(date);
    if (done && index < 0) dates.push(date);
    if (!done && index >= 0) dates.splice(index, 1);
    task.completedDates = dates;
  } else {
    task.done = done;
    task.status = done ? 'done' : (task.date ? 'planned' : 'inbox');
    if (done) task.completedDate = date;
    else delete task.completedDate;
  }
  return true;
}

export function habitOccursOn(habit, date) {
  const start = habit.startDate || habit.date;
  if (start && date < start) return false;
  const frequency = habit.frequency || 'daily';
  const day = dateFromParts(date).getUTCDay();
  if (frequency === 'weekdays') return day > 0 && day < 6;
  if (frequency === 'weekly') return day === Number(habit.weekday ?? 6);
  return true;
}

export function habitSuccessRate(habit, logs, today, lookbackDays = 30) {
  const start = addDays(today, -(lookbackDays - 1));
  const scheduled = [];
  for (let cursor = start; cursor <= today; cursor = addDays(cursor, 1)) if (habitOccursOn(habit, cursor)) scheduled.push(cursor);
  if (!scheduled.length) return 0;
  const logMap = new Map(logs.filter(log => log.habitId === habit.id).map(log => [log.date, log.status]));
  const completed = scheduled.filter(date => ['standard', 'ideal'].includes(logMap.get(date))).length;
  return Math.round((completed / scheduled.length) * 100);
}

export function overlapMinutes(events) {
  const ranges = events.map(event => {
    const [hour, minute] = (event.time || '00:00').split(':').map(Number);
    const start = hour * 60 + minute;
    return [start, start + Number(event.duration || 0)];
  }).filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let current = null;
  for (const range of ranges) {
    if (!current) current = range;
    else if (range[0] <= current[1]) current[1] = Math.max(current[1], range[1]);
    else { total += current[1] - current[0]; current = range; }
  }
  if (current) total += current[1] - current[0];
  return total;
}

export function calculateDayMetrics(state, date) {
  const live = state.items.filter(item => !item.deletedAt);
  const events = live.filter(item => item.type === 'event' && item.date === date);
  const tasks = live.filter(item => item.type === 'task' && !isDone(item, date) && statusOfTask(item) !== 'cancelled' && taskOccursOn(item, date));
  const floating = live.filter(item => item.type === 'task' && !item.date && !item.dueDate && !isDone(item, date) && statusOfTask(item) !== 'cancelled');
  const overdue = live.filter(item => item.type === 'task' && (item.dueDate || (item.recurrence === 'none' ? item.date : '')) && (item.dueDate || item.date) < date && !isDone(item, item.date) && statusOfTask(item) !== 'cancelled');
  const settings = state.settings || emptyState().settings;
  const used = overlapMinutes(events);
  const taskMinutes = tasks.reduce((sum, task) => sum + Number(task.estimateMinutes || 0), 0);
  const capacity = Number(settings.dailyCapacityMinutes || 0);
  const xpToday = state.xpLedger.filter(entry => entry.createdAt.slice(0, 10) === date).reduce((sum, entry) => sum + entry.delta, 0);
  const freeMinutes = Math.max(0, capacity - used);
  return { events, tasks, floating, overdue, usedMinutes: used, taskMinutes, capacityMinutes: capacity, freeMinutes, remainingMinutes: freeMinutes - taskMinutes, xpToday };
}

function statusOfTask(task) {
  return task.status || (task.done ? 'done' : (task.date ? 'planned' : 'inbox'));
}

export function levelFromXp(xp) {
  if (xp <= 0) return { level: 1, current: 0, next: 100, progress: 0 };
  const level = Math.floor(Math.sqrt(xp / 100)) + 1;
  const currentFloor = (level - 1) ** 2 * 100;
  const nextFloor = level ** 2 * 100;
  return { level, current: xp - currentFloor, next: nextFloor - currentFloor, progress: Math.min(100, Math.round(((xp - currentFloor) / (nextFloor - currentFloor)) * 100)) };
}

export function addXpOnce(state, { sourceId, occurrenceId, delta, reason }) {
  if (state.xpLedger.some(entry => entry.sourceId === sourceId && entry.occurrenceId === occurrenceId && entry.delta > 0)) return false;
  state.xpLedger.push({ id: crypto.randomUUID(), sourceId, occurrenceId, delta, reason, createdAt: new Date().toISOString() });
  return true;
}

export function reverseXp(state, sourceId, occurrenceId, reason) {
  const existing = state.xpLedger.find(entry => entry.sourceId === sourceId && entry.occurrenceId === occurrenceId && entry.delta > 0);
  if (!existing || state.xpLedger.some(entry => entry.reversedOf === existing.id)) return false;
  state.xpLedger.push({ id: crypto.randomUUID(), sourceId, occurrenceId: `${occurrenceId}:reverse`, delta: -existing.delta, reason, reversedOf: existing.id, createdAt: new Date().toISOString() });
  return true;
}
