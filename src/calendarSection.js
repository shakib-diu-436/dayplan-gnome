// SPDX-License-Identifier: MIT

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    formatDateHeading,
    gDateTimeToKey,
    toDateKey,
} from './dateUtils.js';
import {createTaskRow} from './uiHelpers.js';

/**
 * Integrates a date-synchronized task list and quick-add input directly inside
 * the GNOME Shell clock/calendar dropdown (DateMenu).
 */
export class CalendarTaskIntegration {
    /**
     * @param {import('./taskStore.js').TaskStore} store
     * @param {import('gi://Gio').default.Settings} settings
     */
    constructor(store, settings) {
        this._store = store;
        this._settings = settings;
        this._selectedDateKey = toDateKey();
        this._editingTaskId = null;
        this._container = null;
        this._calendarSignalId = 0;
        this._menuOpenSignalId = 0;
        this._unsubscribe = null;
        this._showCompletedSignalId = 0;
        this._refreshIdleId = 0;

        this._mount();
    }

    _scheduleRefresh() {
        if (this._refreshIdleId)
            return;
        this._refreshIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._refreshIdleId = 0;
            this._refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _mount() {
        const dateMenu = Main.panel.statusArea.dateMenu;
        const displaysBox = dateMenu?._displaysSection?.child;
        const calendar = dateMenu?._calendar;
        if (!displaysBox || !calendar) {
            console.warn('[date-todo] DateMenu displays container not found; skipping calendar integration.');
            return;
        }

        this._container = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            style_class: 'date-todo-calendar-section',
        });

        // Header
        const header = new St.BoxLayout({
            x_expand: true,
            style_class: 'date-todo-cal-header',
        });

        this._headingLabel = new St.Label({
            text: 'Tasks',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'date-todo-cal-title',
        });
        header.add_child(this._headingLabel);

        this._countLabel = new St.Label({
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'date-todo-cal-count',
        });
        header.add_child(this._countLabel);
        this._container.add_child(header);

        // Inline quick-add row for selected calendar date
        const addRow = new St.BoxLayout({
            x_expand: true,
            style_class: 'date-todo-cal-add-row',
        });

        this._titleEntry = new St.Entry({
            hint_text: 'Add task for selected date…',
            can_focus: true,
            x_expand: true,
            style_class: 'date-todo-entry date-todo-cal-entry',
        });
        this._titleEntry.clutter_text.connect('activate', () => this._handleAdd());
        addRow.add_child(this._titleEntry);

        this._timeEntry = new St.Entry({
            hint_text: 'HH:MM',
            can_focus: true,
            style_class: 'date-todo-entry date-todo-cal-time-entry',
        });
        this._timeEntry.clutter_text.connect('activate', () => this._handleAdd());
        addRow.add_child(this._timeEntry);

        const addBtn = new St.Button({
            label: '+',
            can_focus: true,
            accessible_name: 'Add task to selected date',
            style_class: 'date-todo-cal-add-btn',
        });
        addBtn.connect('clicked', () => this._handleAdd());
        addRow.add_child(addBtn);
        this._container.add_child(addRow);

        this._noteEntry = new St.Entry({
            hint_text: 'Optional note / topics…',
            can_focus: true,
            x_expand: true,
            style_class: 'date-todo-entry date-todo-note-entry',
        });
        this._noteEntry.clutter_text.connect('activate', () => this._handleAdd());
        this._container.add_child(this._noteEntry);

        this._errorLabel = new St.Label({
            text: '',
            visible: false,
            style_class: 'date-todo-error',
        });
        this._container.add_child(this._errorLabel);

        // Task list
        this._listBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            style_class: 'date-todo-cal-list',
        });
        this._container.add_child(this._listBox);

        // Insert into DateMenu's displays box
        const placement = this._settings.get_string('show-calendar-widget');
        if (placement === 'bottom')
            displaysBox.add_child(this._container);
        else
            displaysBox.insert_child_at_index(this._container, 0);

        // Listen to GNOME Calendar date clicks
        this._calendarSignalId = calendar.connect('selected-date-changed', (_cal, datetime) => {
            this._selectedDateKey = gDateTimeToKey(datetime);
            this._editingTaskId = null;
            this._errorLabel.visible = false;
            this._refresh();
        });

        this._menuOpenSignalId = dateMenu.menu.connect('open-state-changed', (_m, isOpen) => {
            if (isOpen) {
                this._selectedDateKey = toDateKey();
                this._editingTaskId = null;
                this._errorLabel.visible = false;
                this._refresh();
            }
        });

        this._unsubscribe = this._store.subscribe(() => this._scheduleRefresh());
        this._showCompletedSignalId = this._settings.connect('changed::show-completed', () => {
            this._scheduleRefresh();
        });

        this._refresh();
    }

    _handleAdd() {
        const title = this._titleEntry.get_text().trim();
        const note = this._noteEntry.get_text().trim();
        const time = this._timeEntry.get_text().trim();

        try {
            this._store.addTask({
                title,
                note,
                date: this._selectedDateKey,
                time,
                priority: 'medium',
            });
            this._errorLabel.visible = false;
            this._titleEntry.set_text('');
            this._noteEntry.set_text('');
            this._timeEntry.set_text('');
        } catch (err) {
            this._errorLabel.set_text(err.message);
            this._errorLabel.visible = true;
        }
    }

    _refresh() {
        if (!this._container)
            return;

        const todayKey = toDateKey();
        const showCompleted = this._settings.get_boolean('show-completed');
        const tasks = this._store.getTasksForDate(this._selectedDateKey, showCompleted);
        const pendingCount = tasks.filter(t => !t.done).length;

        this._headingLabel.set_text(`Tasks — ${formatDateHeading(this._selectedDateKey, todayKey)}`);
        this._countLabel.set_text(pendingCount > 0 ? `${pendingCount} pending` : '');
        this._countLabel.visible = pendingCount > 0;
        this._titleEntry.set_hint_text(`Add task for ${this._selectedDateKey}…`);

        this._listBox.destroy_all_children();
        if (tasks.length === 0) {
            this._listBox.add_child(new St.Label({
                text: 'No tasks scheduled for this date.',
                style_class: 'date-todo-cal-empty',
            }));
            return;
        }

        for (const task of tasks) {
            const row = createTaskRow(task, {
                todayKey,
                showDate: false,
                compact: true,
                editingTaskId: this._editingTaskId,
                onToggle: id => this._store.toggleTask(id),
                onDelete: id => {
                    if (this._editingTaskId === id)
                        this._editingTaskId = null;
                    this._store.deleteTask(id);
                },
                onEdit: t => {
                    this._editingTaskId = t.id;
                    this._refresh();
                },
                onSaveEdit: (id, patch) => {
                    this._editingTaskId = null;
                    this._store.updateTask(id, patch);
                },
                onCancelEdit: () => {
                    this._editingTaskId = null;
                    this._refresh();
                },
            });
            this._listBox.add_child(row);
        }
    }

    destroy() {
        if (this._refreshIdleId) {
            GLib.source_remove(this._refreshIdleId);
            this._refreshIdleId = 0;
        }
        const dateMenu = Main.panel.statusArea.dateMenu;
        if (this._calendarSignalId && dateMenu?._calendar) {
            dateMenu._calendar.disconnect(this._calendarSignalId);
            this._calendarSignalId = 0;
        }
        if (this._menuOpenSignalId && dateMenu?.menu) {
            dateMenu.menu.disconnect(this._menuOpenSignalId);
            this._menuOpenSignalId = 0;
        }
        if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
        }
        if (this._showCompletedSignalId) {
            this._settings.disconnect(this._showCompletedSignalId);
            this._showCompletedSignalId = 0;
        }
        if (this._container) {
            this._container.destroy();
            this._container = null;
        }
    }
}
