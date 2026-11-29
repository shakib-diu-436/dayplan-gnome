// SPDX-License-Identifier: MIT

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import {
    addDays,
    formatDateHeading,
    isValidDateKey,
    normalizeTime,
    parseDateKey,
    toDateKey,
    toEpochMs,
} from '../src/dateUtils.js';
import {TaskStore} from '../src/taskStore.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
    if (actual !== expected)
        throw new Error(`${message}: expected "${expected}", got "${actual}"`);
}

function runDateUtilsTests() {
    assert(isValidDateKey('2026-11-29'), 'Valid date should pass');
    assert(!isValidDateKey('2026-02-30'), 'Feb 30 should be rejected');
    assert(!isValidDateKey('2026-13-01'), 'Month 13 should be rejected');
    assert(!isValidDateKey('29-11-2026'), 'DD-MM-YYYY should be rejected');

    assertEqual(normalizeTime('9:05'), '09:05', 'Single-digit hour should pad');
    assertEqual(normalizeTime('23:59'), '23:59', '23:59 should be valid');
    assertEqual(normalizeTime(''), '', 'Empty time should normalize to empty string');
    assertEqual(normalizeTime('24:00'), null, '24:00 should be invalid');
    assertEqual(normalizeTime('12:60'), null, '12:60 should be invalid');

    assertEqual(addDays('2026-11-29', 1), '2026-11-30', 'Add 1 day');
    assertEqual(addDays('2026-11-30', 1), '2026-12-01', 'Month rollover');
    assertEqual(addDays('2026-12-01', -1), '2026-11-30', 'Month rollback');

    const parsed = parseDateKey('2026-11-29');
    assertEqual(toDateKey(parsed), '2026-11-29', 'Round-trip date key');

    assertEqual(formatDateHeading('2026-11-29', '2026-11-29'), 'Today (Nov 29)', 'Today heading');
    assertEqual(formatDateHeading('2026-11-30', '2026-11-29'), 'Tomorrow (Nov 30)', 'Tomorrow heading');
    assertEqual(formatDateHeading('2026-11-28', '2026-11-29'), 'Yesterday (Nov 28)', 'Yesterday heading');

    const ts = toEpochMs('2026-11-29', '14:30');
    assert(typeof ts === 'number' && ts > 0, 'toEpochMs returns valid epoch timestamp');
}

function runTaskStoreTests() {
    const tmpDir = GLib.dir_make_tmp('date-todo-test-XXXXXX');
    const storagePath = GLib.build_filenamev([tmpDir, 'tasks.json']);

    try {
        const store = new TaskStore(storagePath);
        let events = 0;
        const unsubscribe = store.subscribe(() => {
            events += 1;
        });

        const t1 = store.addTask({
            title: 'Submit project report',
            note: 'Include architecture diagram and test summary',
            date: '2026-11-29',
            time: '9:30',
            priority: 'high',
        });
        assertEqual(t1.time, '09:30', 'Task time normalized');
        assertEqual(t1.priority, 'high', 'Task priority saved');
        assertEqual(t1.note, 'Include architecture diagram and test summary', 'Task note saved');
        assertEqual(events, 1, 'Subscribe notified on add');

        const t2 = store.addTask({
            title: 'Buy groceries',
            date: '2026-11-29',
        });
        const t3 = store.addTask({
            title: 'Old overdue task',
            date: '2026-11-25',
            priority: 'low',
        });

        let threw = false;
        try {
            store.addTask({title: 'Bad date', date: '2026-02-30'});
        } catch {
            threw = true;
        }
        assert(threw, 'Invalid date throws');

        const todayTasks = store.getTasksForDate('2026-11-29', true);
        assertEqual(todayTasks.length, 2, 'Two tasks for 2026-11-29');
        assertEqual(todayTasks[0].id, t1.id, 'Timed task sorts before untimed task');

        const overdue = store.getOverdueTasks('2026-11-29');
        assertEqual(overdue.length, 1, 'One overdue task');
        assertEqual(overdue[0].id, t3.id, 'Overdue task matches');

        const counts = store.getSummaryCounts('2026-11-29');
        assertEqual(counts.todayPending, 2, 'Two pending today');
        assertEqual(counts.overdue, 1, 'One overdue');
        assertEqual(counts.totalPending, 3, 'Three total pending');

        // Persistence check
        const reloaded = new TaskStore(storagePath);
        assertEqual(reloaded.getAllTasks().length, 3, 'Tasks persist across reload');
        const reloadedT1 = reloaded.getAllTasks().find(t => t.id === t1.id);
        assertEqual(reloadedT1.note, 'Include architecture diagram and test summary', 'Task note persists');

        // Update task + note check
        store.markNotified(t1.id, '2026-11-29 09:30', true);
        const updated = store.updateTask(t1.id, {
            title: 'AI Quiz',
            note: 'Topics: BFS, DFS, A* search',
            date: '2026-11-30',
            time: '10:15',
            priority: 'medium',
        });
        assertEqual(updated.title, 'AI Quiz', 'Updated title');
        assertEqual(updated.note, 'Topics: BFS, DFS, A* search', 'Updated note');
        assertEqual(updated.date, '2026-11-30', 'Updated date');
        assertEqual(updated.time, '10:15', 'Updated time');
        assertEqual(updated.priority, 'medium', 'Updated priority');
        assertEqual(updated.notifiedAt, null, 'Schedule change resets notifiedAt');

        store.toggleTask(t2.id);
        assertEqual(store.getTasksForDate('2026-11-29', false).length, 0, 'Pending filter excludes done');
        assertEqual(store.getTasksForDate('2026-11-30', false).length, 1, 'Moved task appears on new date');

        store.snoozeTask(t1.id, 15, 1000000);
        const snoozed = store.getAllTasks().find(t => t.id === t1.id);
        assertEqual(snoozed.snoozedUntil, 1000000 + 15 * 60 * 1000, 'Snooze timestamp computed');

        const cleared = store.clearCompleted('2026-11-29');
        assertEqual(cleared, 1, 'Cleared 1 completed task');

        assert(store.deleteTask(t3.id), 'Delete returns true');
        assertEqual(store.getAllTasks().length, 1, 'One task remaining');

        unsubscribe();
    } finally {
        const file = Gio.File.new_for_path(storagePath);
        if (file.query_exists(null))
            file.delete(null);
        const dir = Gio.File.new_for_path(tmpDir);
        if (dir.query_exists(null))
            dir.delete(null);
    }
}

runDateUtilsTests();
runTaskStoreTests();
print('All Date Todo unit tests passed!');
