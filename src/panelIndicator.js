// SPDX-License-Identifier: MIT

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {
    addDays,
    formatDateHeading,
    toDateKey,
} from './dateUtils.js';
import {
    createTaskRow,
    PRIORITIES,
    PRIORITY_LABELS,
} from './uiHelpers.js';

/**
 * Top-bar panel indicator and interactive date-based todo popup.
 */
export const DateTodoIndicator = GObject.registerClass(
class DateTodoIndicator extends PanelMenu.Button {
    _init(store, settings, openPrefsCallback) {
        super._init(0.0, 'Date Todo & Reminders', false);

        this._store = store;
        this._settings = settings;
        this._openPrefs = openPrefsCallback;
        this._viewMode = 'day'; // 'day' | 'overdue' | 'all'
        this._selectedDateKey = toDateKey();
        this._priorityIdx = 0;
        this._editingTaskId = null;
        this._refreshIdleId = 0;

        this._buildPanelButton();
        this._buildPopupContent();

        this._unsubscribe = this._store.subscribe(() => this._scheduleRefresh());
        this._settingsSignalId = this._settings.connect('changed::show-completed', () => {
            this._scheduleRefresh();
        });
        this._menuOpenSignalId = this.menu.connect('open-state-changed', (_m, isOpen) => {
            if (isOpen)
                this._scheduleRefresh();
        });

        this._refresh();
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

    _buildPanelButton() {
        const box = new St.BoxLayout({
            style_class: 'panel-status-menu-box date-todo-panel-box',
        });

        const icon = new St.Icon({
            icon_name: 'view-list-symbolic',
            style_class: 'system-status-icon',
        });
        box.add_child(icon);

        this._badgeLabel = new St.Label({
            text: '0',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'date-todo-panel-badge',
        });
        box.add_child(this._badgeLabel);

        this.add_child(box);
    }

    _buildPopupContent() {
        this._container = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'date-todo-popup',
        });
        this.menu.box.add_child(this._container);

        // Header row: title + mode tabs + settings
        const header = new St.BoxLayout({
            style_class: 'date-todo-header',
            x_expand: true,
        });

        const title = new St.Label({
            text: 'Date Todo',
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            style_class: 'date-todo-header-title',
        });
        header.add_child(title);

        this._tabButtons = {};
        for (const [mode, label] of [
            ['day', 'By Date'],
            ['overdue', 'Overdue'],
            ['all', 'All'],
        ]) {
            const btn = new St.Button({
                label,
                can_focus: true,
                style_class: 'date-todo-tab-btn',
            });
            btn.connect('clicked', () => {
                this._viewMode = mode;
                this._editingTaskId = null;
                this._refresh();
            });
            this._tabButtons[mode] = btn;
            header.add_child(btn);
        }

        const prefsBtn = new St.Button({
            style_class: 'date-todo-icon-btn',
            can_focus: true,
            accessible_name: 'Open extension preferences',
            child: new St.Icon({
                icon_name: 'emblem-system-symbolic',
                style_class: 'date-todo-prefs-icon',
            }),
        });
        prefsBtn.connect('clicked', () => {
            this.menu.close();
            this._openPrefs();
        });
        header.add_child(prefsBtn);
        this._container.add_child(header);

        // Date navigation bar (visible in 'day' mode)
        this._dateNavBox = new St.BoxLayout({
            style_class: 'date-todo-date-nav',
            x_expand: true,
        });

        const prevBtn = new St.Button({
            style_class: 'date-todo-nav-btn',
            can_focus: true,
            accessible_name: 'Previous day',
            child: new St.Icon({icon_name: 'go-previous-symbolic', style_class: 'date-todo-nav-icon'}),
        });
        prevBtn.connect('clicked', () => this._shiftDate(-1));
        this._dateNavBox.add_child(prevBtn);

        this._dateTitleBtn = new St.Button({
            label: 'Today',
            x_expand: true,
            can_focus: true,
            style_class: 'date-todo-date-title-btn',
        });
        this._dateTitleBtn.connect('clicked', () => this._selectDate(toDateKey()));
        this._dateNavBox.add_child(this._dateTitleBtn);

        const nextBtn = new St.Button({
            style_class: 'date-todo-nav-btn',
            can_focus: true,
            accessible_name: 'Next day',
            child: new St.Icon({icon_name: 'go-next-symbolic', style_class: 'date-todo-nav-icon'}),
        });
        nextBtn.connect('clicked', () => this._shiftDate(1));
        this._dateNavBox.add_child(nextBtn);

        const tomorrowBtn = new St.Button({
            label: '+1d',
            can_focus: true,
            style_class: 'date-todo-chip-btn',
        });
        tomorrowBtn.connect('clicked', () => this._selectDate(addDays(toDateKey(), 1)));
        this._dateNavBox.add_child(tomorrowBtn);

        const weekBtn = new St.Button({
            label: '+7d',
            can_focus: true,
            style_class: 'date-todo-chip-btn',
        });
        weekBtn.connect('clicked', () => this._selectDate(addDays(toDateKey(), 7)));
        this._dateNavBox.add_child(weekBtn);

        this._container.add_child(this._dateNavBox);

        // Add task form
        const addCard = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'date-todo-add-card',
            x_expand: true,
        });

        this._titleEntry = new St.Entry({
            hint_text: 'Add a new task…',
            can_focus: true,
            x_expand: true,
            style_class: 'date-todo-entry',
        });
        this._titleEntry.clutter_text.connect('activate', () => this._handleAddTask());
        addCard.add_child(this._titleEntry);

        this._noteEntry = new St.Entry({
            hint_text: 'Optional note / topics…',
            can_focus: true,
            x_expand: true,
            style_class: 'date-todo-entry date-todo-note-entry',
        });
        this._noteEntry.clutter_text.connect('activate', () => this._handleAddTask());
        addCard.add_child(this._noteEntry);

        const optionsRow = new St.BoxLayout({
            style_class: 'date-todo-add-options',
            x_expand: true,
        });

        this._dateEntry = new St.Entry({
            text: this._selectedDateKey,
            hint_text: 'YYYY-MM-DD',
            can_focus: true,
            x_expand: true,
            style_class: 'date-todo-entry date-todo-date-entry',
        });
        this._dateEntry.clutter_text.connect('activate', () => this._handleAddTask());
        optionsRow.add_child(this._dateEntry);

        this._timeEntry = new St.Entry({
            hint_text: 'HH:MM',
            can_focus: true,
            style_class: 'date-todo-entry date-todo-time-entry',
        });
        this._timeEntry.clutter_text.connect('activate', () => this._handleAddTask());
        optionsRow.add_child(this._timeEntry);

        this._prioBtn = new St.Button({
            label: PRIORITY_LABELS[PRIORITIES[this._priorityIdx]],
            can_focus: true,
            style_class: 'date-todo-prio-btn date-todo-prio-btn-medium',
        });
        this._prioBtn.connect('clicked', () => this._cyclePriority());
        optionsRow.add_child(this._prioBtn);

        const addBtn = new St.Button({
            label: 'Add',
            can_focus: true,
            style_class: 'date-todo-add-btn',
        });
        addBtn.connect('clicked', () => this._handleAddTask());
        optionsRow.add_child(addBtn);

        addCard.add_child(optionsRow);

        this._errorLabel = new St.Label({
            text: '',
            visible: false,
            style_class: 'date-todo-error',
        });
        addCard.add_child(this._errorLabel);

        this._container.add_child(addCard);

        // Scrollable task list
        this._listBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            style_class: 'date-todo-list',
        });

        const scrollView = new St.ScrollView({
            style_class: 'date-todo-scroll vfade',
            x_expand: true,
            overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            child: this._listBox,
        });
        this._container.add_child(scrollView);

        // Footer
        const footer = new St.BoxLayout({
            style_class: 'date-todo-footer',
            x_expand: true,
        });

        this._summaryLabel = new St.Label({
            text: '',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'date-todo-summary',
        });
        footer.add_child(this._summaryLabel);

        this._clearDoneBtn = new St.Button({
            label: 'Clear Done',
            can_focus: true,
            style_class: 'date-todo-clear-btn',
        });
        this._clearDoneBtn.connect('clicked', () => {
            const scope = this._viewMode === 'day' ? this._selectedDateKey : null;
            this._store.clearCompleted(scope);
        });
        footer.add_child(this._clearDoneBtn);

        this._container.add_child(footer);
    }

    _selectDate(dateKey) {
        this._selectedDateKey = dateKey;
        this._viewMode = 'day';
        this._editingTaskId = null;
        this._dateEntry.set_text(dateKey);
        this._refresh();
    }

    _shiftDate(deltaDays) {
        this._selectDate(addDays(this._selectedDateKey, deltaDays));
    }

    _cyclePriority() {
        const current = PRIORITIES[this._priorityIdx];
        this._prioBtn.remove_style_class_name(`date-todo-prio-btn-${current}`);

        this._priorityIdx = (this._priorityIdx + 1) % PRIORITIES.length;
        const next = PRIORITIES[this._priorityIdx];
        this._prioBtn.set_label(PRIORITY_LABELS[next]);
        this._prioBtn.add_style_class_name(`date-todo-prio-btn-${next}`);
    }

    _handleAddTask() {
        const title = this._titleEntry.get_text().trim();
        const note = this._noteEntry.get_text().trim();
        const date = this._dateEntry.get_text().trim() || this._selectedDateKey;
        const time = this._timeEntry.get_text().trim();
        const priority = PRIORITIES[this._priorityIdx];

        try {
            const created = this._store.addTask({title, note, date, time, priority});
            this._errorLabel.visible = false;
            this._titleEntry.set_text('');
            this._noteEntry.set_text('');
            this._timeEntry.set_text('');
            if (this._viewMode === 'day' && created.date !== this._selectedDateKey) {
                this._selectedDateKey = created.date;
                this._refresh();
            }
        } catch (err) {
            this._errorLabel.set_text(err.message);
            this._errorLabel.visible = true;
        }
    }

    _refresh() {
        const todayKey = toDateKey();
        const showCompleted = this._settings.get_boolean('show-completed');
        const counts = this._store.getSummaryCounts(todayKey);

        // Update top bar badge
        if (counts.overdue > 0) {
            this._badgeLabel.set_text(`${counts.todayPending} (${counts.overdue}!)`);
            this._badgeLabel.add_style_class_name('date-todo-panel-badge-alert');
        } else {
            this._badgeLabel.set_text(`${counts.todayPending}`);
            this._badgeLabel.remove_style_class_name('date-todo-panel-badge-alert');
        }

        // Update tab styles & overdue count
        this._tabButtons.overdue.set_label(
            counts.overdue > 0 ? `Overdue (${counts.overdue})` : 'Overdue'
        );
        for (const [mode, btn] of Object.entries(this._tabButtons)) {
            if (mode === this._viewMode)
                btn.add_style_class_name('date-todo-tab-active');
            else
                btn.remove_style_class_name('date-todo-tab-active');
        }

        // Date nav bar visibility & heading
        this._dateNavBox.visible = this._viewMode === 'day';
        this._dateTitleBtn.set_label(formatDateHeading(this._selectedDateKey, todayKey));

        // Populate task list
        this._listBox.destroy_all_children();

        let tasks = [];
        let showDateInRow = false;
        let emptyMessage = 'No tasks for this date.';

        if (this._viewMode === 'day') {
            tasks = this._store.getTasksForDate(this._selectedDateKey, showCompleted);
        } else if (this._viewMode === 'overdue') {
            tasks = this._store.getOverdueTasks(todayKey);
            showDateInRow = true;
            emptyMessage = 'No overdue tasks. Great job!';
        } else {
            tasks = showCompleted
                ? this._store.getAllTasks()
                : this._store.getPendingTasks();
            showDateInRow = true;
            emptyMessage = 'No tasks yet. Add one above!';
        }

        if (tasks.length === 0) {
            this._listBox.add_child(new St.Label({
                text: emptyMessage,
                style_class: 'date-todo-empty',
            }));
        } else {
            for (const task of tasks) {
                const row = createTaskRow(task, {
                    todayKey,
                    showDate: showDateInRow,
                    compact: false,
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

        // Footer summary
        const summaryParts = [`${counts.todayPending} today`];
        if (counts.overdue > 0)
            summaryParts.push(`${counts.overdue} overdue`);
        summaryParts.push(`${counts.totalPending} total pending`);
        this._summaryLabel.set_text(summaryParts.join(' • '));

        const hasDone = tasks.some(t => t.done);
        this._clearDoneBtn.visible = hasDone;
    }

    destroy() {
        if (this._refreshIdleId) {
            GLib.source_remove(this._refreshIdleId);
            this._refreshIdleId = 0;
        }
        if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
        }
        if (this._settingsSignalId) {
            this._settings.disconnect(this._settingsSignalId);
            this._settingsSignalId = 0;
        }
        if (this._menuOpenSignalId) {
            this.menu.disconnect(this._menuOpenSignalId);
            this._menuOpenSignalId = 0;
        }
        super.destroy();
    }
});
