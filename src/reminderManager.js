// SPDX-License-Identifier: MIT

import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {
    formatShortDate,
    normalizeTime,
    toDateKey,
    toEpochMs,
} from './dateUtils.js';

const CHECK_INTERVAL_SECONDS = 30;

/**
 * Periodically checks task due times, snoozed reminders, and daily summaries,
 * dispatching interactive GNOME desktop notifications.
 */
export class ReminderManager {
    /**
     * @param {import('./taskStore.js').TaskStore} store
     * @param {import('gi://Gio').default.Settings} settings
     */
    constructor(store, settings) {
        this._store = store;
        this._settings = settings;
        this._source = null;
        this._timerId = 0;
        this._initialTimerId = 0;

        this._settingsSignalId = this._settings.connect('changed', (_s, key) => {
            if (
                key === 'enable-notifications' ||
                key === 'daily-summary-enabled' ||
                key === 'daily-summary-time'
            ) {
                this.checkNow();
            }
        });

        this._unsubscribe = this._store.subscribe(() => {
            // Delay slightly so rapid typing/toggling batches cleanly.
            if (this._initialTimerId) {
                GLib.source_remove(this._initialTimerId);
                this._initialTimerId = 0;
            }
            this._initialTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                this._initialTimerId = 0;
                this.checkNow();
                return GLib.SOURCE_REMOVE;
            });
        });

        // Initial check shortly after shell startup / extension enable
        this._initialTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3, () => {
            this._initialTimerId = 0;
            this.checkNow();
            return GLib.SOURCE_REMOVE;
        });

        this._timerId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            CHECK_INTERVAL_SECONDS,
            () => {
                this.checkNow();
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    _getSource() {
        if (!this._source) {
            this._source = new MessageTray.Source({
                title: 'Date Todo & Reminders',
                iconName: 'view-list-symbolic',
            });
            this._source.connect('destroy', () => {
                this._source = null;
            });
            Main.messageTray.add(this._source);
        }
        return this._source;
    }

    _notifyTask(task, subtitle) {
        const source = this._getSource();
        const snoozeMins = Math.max(1, this._settings.get_int('snooze-minutes'));
        const isHigh = task.priority === 'high';
        const body = task.note ? `${subtitle}\n${task.note}` : subtitle;

        const notification = new MessageTray.Notification({
            source,
            title: `Reminder: ${task.title}`,
            body,
            iconName: 'alarm-symbolic',
            urgency: isHigh ? MessageTray.Urgency.HIGH : MessageTray.Urgency.NORMAL,
        });

        notification.addAction('Mark Done', () => {
            this._store.completeTask(task.id);
        });

        notification.addAction(`Snooze ${snoozeMins}m`, () => {
            this._store.snoozeTask(task.id, snoozeMins);
        });

        source.addNotification(notification);
    }

    _notifyDailySummary(todayTasks, overdueTasks, todayKey) {
        const source = this._getSource();
        const parts = [];
        if (todayTasks.length > 0)
            parts.push(`${todayTasks.length} due today`);
        if (overdueTasks.length > 0)
            parts.push(`${overdueTasks.length} overdue`);

        const previewItems = [...overdueTasks, ...todayTasks]
            .slice(0, 4)
            .map(t => {
                const when = t.date === todayKey
                    ? (t.time ? t.time : 'Today')
                    : formatShortDate(t.date, todayKey);
                return `• ${t.title} (${when})`;
            });

        const total = todayTasks.length + overdueTasks.length;
        if (total > 4)
            previewItems.push(`+${total - 4} more…`);

        const notification = new MessageTray.Notification({
            source,
            title: `Daily Tasks: ${parts.join(', ')}`,
            body: previewItems.join('\n'),
            iconName: 'x-office-calendar-symbolic',
            urgency: overdueTasks.length > 0
                ? MessageTray.Urgency.HIGH
                : MessageTray.Urgency.NORMAL,
        });

        source.addNotification(notification);
    }

    /**
     * Evaluate pending reminders and daily summary right now.
     */
    checkNow() {
        if (!this._settings.get_boolean('enable-notifications'))
            return;

        const now = new Date();
        const nowMs = now.getTime();
        const todayKey = toDateKey(now);
        const pending = this._store.getPendingTasks();

        for (const task of pending) {
            // 1. Snoozed reminder fired
            if (typeof task.snoozedUntil === 'number' && task.snoozedUntil <= nowMs) {
                const dateLabel = formatShortDate(task.date, todayKey);
                const timePart = task.time ? ` at ${task.time}` : '';
                const stamp = task.time ? `${task.date} ${task.time}` : `${task.date}`;
                this._store.markNotified(task.id, stamp, true);
                this._notifyTask(task, `Snoozed task • ${dateLabel}${timePart}`);
                continue;
            }

            // 2. Exact scheduled date + time reminder
            if (task.time) {
                const dueMs = toEpochMs(task.date, task.time);
                const stamp = `${task.date} ${task.time}`;
                const snoozedInFuture = typeof task.snoozedUntil === 'number' && task.snoozedUntil > nowMs;
                if (
                    dueMs !== null &&
                    nowMs >= dueMs &&
                    !snoozedInFuture &&
                    task.notifiedAt !== stamp
                ) {
                    this._store.markNotified(task.id, stamp, true);
                    const dateLabel = formatShortDate(task.date, todayKey);
                    const prefix = task.date < todayKey ? 'Overdue' : 'Scheduled';
                    this._notifyTask(task, `${prefix} • ${dateLabel} at ${task.time}`);
                }
            }
        }

        // 3. Daily summary notification once per day after configured HH:MM
        if (this._settings.get_boolean('daily-summary-enabled')) {
            const lastDate = this._store.getLastDailySummaryDate();
            if (lastDate !== todayKey) {
                const rawSummaryTime = this._settings.get_string('daily-summary-time') || '09:00';
                const summaryTime = normalizeTime(rawSummaryTime) || '09:00';
                const summaryTriggerMs = toEpochMs(todayKey, summaryTime);

                if (summaryTriggerMs !== null && nowMs >= summaryTriggerMs) {
                    const todayPending = this._store.getTasksForDate(todayKey, false);
                    const overdue = this._store.getOverdueTasks(todayKey);
                    this._store.setLastDailySummaryDate(todayKey);
                    if (todayPending.length > 0 || overdue.length > 0)
                        this._notifyDailySummary(todayPending, overdue, todayKey);
                }
            }
        }
    }

    destroy() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
        if (this._initialTimerId) {
            GLib.source_remove(this._initialTimerId);
            this._initialTimerId = 0;
        }
        if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
        }
        if (this._settingsSignalId) {
            this._settings.disconnect(this._settingsSignalId);
            this._settingsSignalId = 0;
        }
        if (this._source) {
            this._source.destroy();
            this._source = null;
        }
    }
}
