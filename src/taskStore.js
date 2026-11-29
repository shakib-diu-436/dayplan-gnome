// SPDX-License-Identifier: MIT

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import {
    isValidDateKey,
    normalizeTime,
    toDateKey,
} from './dateUtils.js';

const PRIORITY_ORDER = {
    high: 0,
    medium: 1,
    low: 2,
};

const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);

/**
 * Default XDG data path for persisted tasks.
 *
 * @returns {string}
 */
export function getDefaultStoragePath() {
    return GLib.build_filenamev([GLib.get_user_data_dir(), 'date-todo', 'tasks.json']);
}

/**
 * Compare two tasks for consistent UI ordering:
 * pending before completed, then by date, time, priority, and creation time.
 *
 * @param {object} a
 * @param {object} b
 * @returns {number}
 */
function compareTasks(a, b) {
    if (a.done !== b.done)
        return a.done ? 1 : -1;

    if (a.date !== b.date)
        return a.date.localeCompare(b.date);

    const aTime = a.time || '99:99';
    const bTime = b.time || '99:99';
    if (aTime !== bTime)
        return aTime.localeCompare(bTime);

    const aPrio = PRIORITY_ORDER[a.priority] ?? 1;
    const bPrio = PRIORITY_ORDER[b.priority] ?? 1;
    if (aPrio !== bPrio)
        return aPrio - bPrio;

    return (a.createdAt || '').localeCompare(b.createdAt || '');
}

/**
 * Persistent reactive store for date-based tasks.
 */
export class TaskStore {
    /**
     * @param {string} [storagePath]
     */
    constructor(storagePath = getDefaultStoragePath()) {
        this._storagePath = storagePath;
        this._listeners = new Set();
        this._data = {
            version: 1,
            lastDailySummaryDate: null,
            tasks: [],
        };
        this.load();
    }

    /**
     * Subscribe to store updates. Returns an unsubscribe function.
     *
     * @param {() => void} callback
     * @returns {() => void}
     */
    subscribe(callback) {
        this._listeners.add(callback);
        return () => this._listeners.delete(callback);
    }

    _emit() {
        for (const cb of [...this._listeners]) {
            try {
                cb();
            } catch (err) {
                console.error(`[date-todo] Listener error: ${err}`);
            }
        }
    }

    /**
     * Load tasks from JSON on disk, initializing defaults if missing.
     */
    load() {
        const file = Gio.File.new_for_path(this._storagePath);
        if (!file.query_exists(null))
            return;

        try {
            const [ok, contents] = file.load_contents(null);
            if (!ok)
                return;

            const text = new TextDecoder('utf-8').decode(contents);
            const parsed = JSON.parse(text);
            if (!parsed || typeof parsed !== 'object')
                return;

            const tasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
            this._data = {
                version: 1,
                lastDailySummaryDate: typeof parsed.lastDailySummaryDate === 'string'
                    ? parsed.lastDailySummaryDate
                    : null,
                tasks: tasks
                    .filter(t => t && typeof t.title === 'string' && isValidDateKey(t.date))
                    .map(t => this._sanitizeTask(t)),
            };
        } catch (err) {
            console.error(`[date-todo] Failed to load tasks from ${this._storagePath}: ${err}`);
        }
    }

    _sanitizeTask(raw) {
        const normTime = normalizeTime(raw.time || '');
        return {
            id: String(raw.id || this._generateId()),
            title: String(raw.title).trim(),
            note: typeof raw.note === 'string' ? raw.note.trim() : '',
            date: raw.date,
            time: normTime ?? '',
            priority: VALID_PRIORITIES.has(raw.priority) ? raw.priority : 'medium',
            done: Boolean(raw.done),
            notifiedAt: typeof raw.notifiedAt === 'string' ? raw.notifiedAt : null,
            snoozedUntil: typeof raw.snoozedUntil === 'number' ? raw.snoozedUntil : null,
            createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
            completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : null,
        };
    }

    _generateId() {
        return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    }

    /**
     * Persist current store state atomically to disk.
     */
    save() {
        try {
            const file = Gio.File.new_for_path(this._storagePath);
            const parent = file.get_parent();
            if (parent && !parent.query_exists(null))
                parent.make_directory_with_parents(null);

            const payload = JSON.stringify(this._data, null, 2);
            const bytes = new TextEncoder().encode(payload);
            file.replace_contents(
                bytes,
                null,
                false,
                Gio.FileCreateFlags.REPLACE_DESTINATION,
                null
            );
        } catch (err) {
            console.error(`[date-todo] Failed to save tasks to ${this._storagePath}: ${err}`);
        }
    }

    /**
     * Return all tasks sorted.
     *
     * @returns {object[]}
     */
    getAllTasks() {
        return [...this._data.tasks].sort(compareTasks);
    }

    /**
     * Return tasks scheduled on a specific YYYY-MM-DD date.
     *
     * @param {string} dateKey
     * @param {boolean} [includeCompleted]
     * @returns {object[]}
     */
    getTasksForDate(dateKey, includeCompleted = true) {
        return this._data.tasks
            .filter(t => t.date === dateKey && (includeCompleted || !t.done))
            .sort(compareTasks);
    }

    /**
     * Return all incomplete tasks strictly before todayKey.
     *
     * @param {string} [todayKey]
     * @returns {object[]}
     */
    getOverdueTasks(todayKey = toDateKey()) {
        return this._data.tasks
            .filter(t => !t.done && t.date < todayKey)
            .sort(compareTasks);
    }

    /**
     * Return all incomplete tasks across all dates.
     *
     * @returns {object[]}
     */
    getPendingTasks() {
        return this._data.tasks
            .filter(t => !t.done)
            .sort(compareTasks);
    }

    /**
     * Return counts for badge display and summary notifications.
     *
     * @param {string} [todayKey]
     * @returns {{todayPending: number, todayTotal: number, overdue: number, totalPending: number}}
     */
    getSummaryCounts(todayKey = toDateKey()) {
        let todayPending = 0;
        let todayTotal = 0;
        let overdue = 0;
        let totalPending = 0;

        for (const task of this._data.tasks) {
            if (task.date === todayKey) {
                todayTotal += 1;
                if (!task.done)
                    todayPending += 1;
            }
            if (!task.done) {
                totalPending += 1;
                if (task.date < todayKey)
                    overdue += 1;
            }
        }

        return {todayPending, todayTotal, overdue, totalPending};
    }

    /**
     * Add a new task. Throws an Error if title or date is invalid.
     *
     * @param {{title: string, note?: string, date?: string, time?: string, priority?: string}} input
     * @returns {object}
     */
    addTask({title, note = '', date = toDateKey(), time = '', priority = 'medium'}) {
        const cleanTitle = String(title ?? '').trim();
        if (!cleanTitle)
            throw new Error('Task title cannot be empty.');

        const cleanDate = String(date || toDateKey()).trim();
        if (!isValidDateKey(cleanDate))
            throw new Error(`Invalid date "${cleanDate}". Use YYYY-MM-DD.`);

        const normTime = normalizeTime(time);
        if (normTime === null)
            throw new Error(`Invalid time "${time}". Use HH:MM (24-hour).`);

        const task = this._sanitizeTask({
            id: this._generateId(),
            title: cleanTitle,
            note: String(note ?? '').trim(),
            date: cleanDate,
            time: normTime,
            priority,
            done: false,
            notifiedAt: null,
            snoozedUntil: null,
            createdAt: new Date().toISOString(),
            completedAt: null,
        });

        this._data.tasks.push(task);
        this.save();
        this._emit();
        return task;
    }

    /**
     * Update an existing task's fields (title, note, date, time, priority).
     *
     * @param {string} id
     * @param {{title?: string, note?: string, date?: string, time?: string, priority?: string}} updates
     * @returns {object|null}
     */
    updateTask(id, updates) {
        const task = this._data.tasks.find(t => t.id === id);
        if (!task)
            return null;

        let scheduleChanged = false;

        if (updates.title !== undefined) {
            const cleanTitle = String(updates.title ?? '').trim();
            if (!cleanTitle)
                throw new Error('Task title cannot be empty.');
            task.title = cleanTitle;
        }

        if (updates.note !== undefined)
            task.note = String(updates.note ?? '').trim();

        if (updates.date !== undefined) {
            const cleanDate = String(updates.date || '').trim();
            if (!isValidDateKey(cleanDate))
                throw new Error(`Invalid date "${cleanDate}". Use YYYY-MM-DD.`);
            if (cleanDate !== task.date) {
                task.date = cleanDate;
                scheduleChanged = true;
            }
        }

        if (updates.time !== undefined) {
            const normTime = normalizeTime(updates.time);
            if (normTime === null)
                throw new Error(`Invalid time "${updates.time}". Use HH:MM (24-hour).`);
            if (normTime !== task.time) {
                task.time = normTime;
                scheduleChanged = true;
            }
        }

        if (updates.priority !== undefined && VALID_PRIORITIES.has(updates.priority))
            task.priority = updates.priority;

        if (scheduleChanged) {
            task.notifiedAt = null;
            task.snoozedUntil = null;
        }

        this.save();
        this._emit();
        return task;
    }

    /**
     * Toggle completion status of a task.
     *
     * @param {string} id
     * @returns {object|null}
     */
    toggleTask(id) {
        const task = this._data.tasks.find(t => t.id === id);
        if (!task)
            return null;

        task.done = !task.done;
        task.completedAt = task.done ? new Date().toISOString() : null;
        if (task.done)
            task.snoozedUntil = null;

        this.save();
        this._emit();
        return task;
    }

    /**
     * Mark a task explicitly as completed.
     *
     * @param {string} id
     * @returns {object|null}
     */
    completeTask(id) {
        const task = this._data.tasks.find(t => t.id === id);
        if (!task || task.done)
            return task ?? null;

        task.done = true;
        task.completedAt = new Date().toISOString();
        task.snoozedUntil = null;
        this.save();
        this._emit();
        return task;
    }

    /**
     * Postpone a reminder by N minutes.
     *
     * @param {string} id
     * @param {number} minutes
     * @param {number} [nowMs]
     * @returns {object|null}
     */
    snoozeTask(id, minutes, nowMs = Date.now()) {
        const task = this._data.tasks.find(t => t.id === id);
        if (!task || task.done)
            return null;

        const mins = Math.max(1, Number(minutes) || 15);
        task.snoozedUntil = nowMs + mins * 60 * 1000;
        this.save();
        this._emit();
        return task;
    }

    /**
     * Record that a task notification was sent (without emitting UI rebuild unless requested).
     *
     * @param {string} id
     * @param {string} stamp
     * @param {boolean} [clearSnooze]
     */
    markNotified(id, stamp, clearSnooze = true) {
        const task = this._data.tasks.find(t => t.id === id);
        if (!task)
            return;

        task.notifiedAt = stamp;
        if (clearSnooze)
            task.snoozedUntil = null;
        this.save();
    }

    /**
     * Delete a task by id.
     *
     * @param {string} id
     * @returns {boolean}
     */
    deleteTask(id) {
        const idx = this._data.tasks.findIndex(t => t.id === id);
        if (idx < 0)
            return false;

        this._data.tasks.splice(idx, 1);
        this.save();
        this._emit();
        return true;
    }

    /**
     * Remove completed tasks (optionally scoped to a specific date).
     *
     * @param {string|null} [dateKey]
     * @returns {number}
     */
    clearCompleted(dateKey = null) {
        const before = this._data.tasks.length;
        this._data.tasks = this._data.tasks.filter(t => {
            if (!t.done)
                return true;
            if (dateKey && t.date !== dateKey)
                return true;
            return false;
        });

        const removed = before - this._data.tasks.length;
        if (removed > 0) {
            this.save();
            this._emit();
        }
        return removed;
    }

    getLastDailySummaryDate() {
        return this._data.lastDailySummaryDate;
    }

    setLastDailySummaryDate(dateKey) {
        this._data.lastDailySummaryDate = dateKey;
        this.save();
    }
}
