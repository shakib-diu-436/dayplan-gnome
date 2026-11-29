// SPDX-License-Identifier: MIT

import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {formatShortDate} from './dateUtils.js';

export const PRIORITIES = ['medium', 'high', 'low'];

export const PRIORITY_LABELS = {
    medium: 'Med',
    high: 'High',
    low: 'Low',
};

const PRIORITY_META = {
    high: {label: 'High', styleClass: 'date-todo-prio-high'},
    medium: {label: 'Med', styleClass: 'date-todo-prio-medium'},
    low: {label: 'Low', styleClass: 'date-todo-prio-low'},
};

/**
 * Create an inline editor card for an existing task so users can edit title,
 * note/topics, date, time, and priority directly in place.
 *
 * @param {object} task
 * @param {object} options
 * @param {boolean} [options.compact]
 * @param {(id: string, patch: object) => void} options.onSaveEdit
 * @param {() => void} options.onCancelEdit
 * @returns {St.BoxLayout}
 */
function createInlineEditRow(task, {compact, onSaveEdit, onCancelEdit}) {
    let prioIdx = Math.max(0, PRIORITIES.indexOf(task.priority));

    const card = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
        style_class: compact
            ? 'date-todo-edit-card date-todo-edit-card-compact'
            : 'date-todo-edit-card',
    });

    const titleEntry = new St.Entry({
        text: task.title,
        hint_text: 'Task title…',
        can_focus: true,
        x_expand: true,
        style_class: 'date-todo-entry',
    });
    card.add_child(titleEntry);

    const noteEntry = new St.Entry({
        text: task.note || '',
        hint_text: 'Note / topics…',
        can_focus: true,
        x_expand: true,
        style_class: 'date-todo-entry date-todo-note-entry',
    });
    card.add_child(noteEntry);

    const metaRow = new St.BoxLayout({
        x_expand: true,
        style_class: 'date-todo-add-options',
    });

    const dateEntry = new St.Entry({
        text: task.date,
        hint_text: 'YYYY-MM-DD',
        can_focus: true,
        x_expand: true,
        style_class: 'date-todo-entry date-todo-date-entry',
    });
    metaRow.add_child(dateEntry);

    const timeEntry = new St.Entry({
        text: task.time || '',
        hint_text: 'HH:MM',
        can_focus: true,
        style_class: 'date-todo-entry date-todo-time-entry',
    });
    metaRow.add_child(timeEntry);

    const prioBtn = new St.Button({
        label: PRIORITY_LABELS[PRIORITIES[prioIdx]],
        can_focus: true,
        style_class: `date-todo-prio-btn date-todo-prio-btn-${PRIORITIES[prioIdx]}`,
    });
    prioBtn.connect('clicked', () => {
        prioBtn.remove_style_class_name(`date-todo-prio-btn-${PRIORITIES[prioIdx]}`);
        prioIdx = (prioIdx + 1) % PRIORITIES.length;
        const next = PRIORITIES[prioIdx];
        prioBtn.set_label(PRIORITY_LABELS[next]);
        prioBtn.add_style_class_name(`date-todo-prio-btn-${next}`);
    });
    metaRow.add_child(prioBtn);

    card.add_child(metaRow);

    const errorLabel = new St.Label({
        text: '',
        visible: false,
        style_class: 'date-todo-error',
    });
    card.add_child(errorLabel);

    const actionsRow = new St.BoxLayout({
        x_expand: true,
        style_class: 'date-todo-edit-actions',
    });

    const spacer = new St.Widget({x_expand: true});
    actionsRow.add_child(spacer);

    const cancelBtn = new St.Button({
        label: 'Cancel',
        can_focus: true,
        style_class: 'date-todo-cancel-btn',
    });
    cancelBtn.connect('clicked', () => onCancelEdit());
    actionsRow.add_child(cancelBtn);

    const saveBtn = new St.Button({
        label: 'Save',
        can_focus: true,
        style_class: 'date-todo-add-btn',
    });

    const submit = () => {
        try {
            onSaveEdit(task.id, {
                title: titleEntry.get_text(),
                note: noteEntry.get_text(),
                date: dateEntry.get_text(),
                time: timeEntry.get_text(),
                priority: PRIORITIES[prioIdx],
            });
        } catch (err) {
            errorLabel.set_text(err.message);
            errorLabel.visible = true;
        }
    };

    saveBtn.connect('clicked', submit);
    titleEntry.clutter_text.connect('activate', submit);
    noteEntry.clutter_text.connect('activate', submit);
    dateEntry.clutter_text.connect('activate', submit);
    timeEntry.clutter_text.connect('activate', submit);

    actionsRow.add_child(saveBtn);
    card.add_child(actionsRow);

    return card;
}

/**
 * Create a reusable task row widget for both the top-bar menu and calendar section.
 *
 * @param {object} task
 * @param {object} options
 * @param {string} options.todayKey
 * @param {boolean} [options.showDate]
 * @param {boolean} [options.compact]
 * @param {string|null} [options.editingTaskId]
 * @param {(id: string) => void} options.onToggle
 * @param {(id: string) => void} options.onDelete
 * @param {(task: object) => void} [options.onEdit]
 * @param {(id: string, patch: object) => void} [options.onSaveEdit]
 * @param {() => void} [options.onCancelEdit]
 * @returns {St.BoxLayout}
 */
export function createTaskRow(task, options) {
    const {
        todayKey,
        showDate = false,
        compact = false,
        editingTaskId = null,
        onToggle,
        onDelete,
        onEdit = null,
        onSaveEdit = null,
        onCancelEdit = null,
    } = options;

    if (editingTaskId === task.id && onSaveEdit && onCancelEdit)
        return createInlineEditRow(task, {compact, onSaveEdit, onCancelEdit});

    const isOverdue = !task.done && task.date < todayKey;
    const prio = PRIORITY_META[task.priority] ?? PRIORITY_META.medium;

    const row = new St.BoxLayout({
        style_class: compact ? 'date-todo-row date-todo-row-compact' : 'date-todo-row',
        x_expand: true,
    });
    if (task.done)
        row.add_style_class_name('date-todo-row-done');
    if (isOverdue)
        row.add_style_class_name('date-todo-row-overdue');

    const prioDot = new St.Widget({
        style_class: `date-todo-prio-dot ${prio.styleClass}`,
        y_align: Clutter.ActorAlign.CENTER,
    });
    row.add_child(prioDot);

    const checkBtn = new St.Button({
        style_class: 'date-todo-icon-btn date-todo-check-btn',
        can_focus: true,
        y_align: Clutter.ActorAlign.START,
        accessible_name: task.done ? `Mark ${task.title} incomplete` : `Complete ${task.title}`,
        child: new St.Icon({
            icon_name: task.done ? 'checkbox-checked-symbolic' : 'checkbox-symbolic',
            style_class: 'date-todo-check-icon',
        }),
    });
    checkBtn.connect('clicked', () => onToggle(task.id));
    row.add_child(checkBtn);

    const textCol = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
        style_class: 'date-todo-text-col',
    });

    const titleLabel = new St.Label({
        text: task.title,
        x_expand: true,
        style_class: task.done ? 'date-todo-title date-todo-title-done' : 'date-todo-title',
    });
    titleLabel.clutter_text.line_wrap = true;
    titleLabel.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    titleLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    textCol.add_child(titleLabel);

    const metaParts = [];
    if (showDate || isOverdue)
        metaParts.push(formatShortDate(task.date, todayKey));
    if (task.time)
        metaParts.push(task.time);
    if (isOverdue)
        metaParts.push('Overdue');
    if (!task.done && typeof task.snoozedUntil === 'number' && task.snoozedUntil > Date.now())
        metaParts.push('Snoozed');
    if (task.priority === 'high' && !task.done)
        metaParts.push('High');

    if (metaParts.length > 0) {
        const metaLabel = new St.Label({
            text: metaParts.join(' • '),
            style_class: isOverdue
                ? 'date-todo-meta date-todo-meta-overdue'
                : 'date-todo-meta',
        });
        textCol.add_child(metaLabel);
    }

    if (task.note) {
        const noteLabel = new St.Label({
            text: task.note,
            x_expand: true,
            style_class: 'date-todo-note',
        });
        noteLabel.clutter_text.line_wrap = true;
        noteLabel.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        noteLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        textCol.add_child(noteLabel);
    }

    row.add_child(textCol);

    if (onEdit) {
        const editBtn = new St.Button({
            style_class: 'date-todo-icon-btn date-todo-edit-btn',
            can_focus: true,
            y_align: Clutter.ActorAlign.START,
            accessible_name: `Edit ${task.title}`,
            child: new St.Icon({
                icon_name: 'document-edit-symbolic',
                style_class: 'date-todo-edit-icon',
            }),
        });
        editBtn.connect('clicked', () => onEdit(task));
        row.add_child(editBtn);
    }

    const deleteBtn = new St.Button({
        style_class: 'date-todo-icon-btn date-todo-delete-btn',
        can_focus: true,
        y_align: Clutter.ActorAlign.START,
        accessible_name: `Delete ${task.title}`,
        child: new St.Icon({
            icon_name: 'user-trash-symbolic',
            style_class: 'date-todo-delete-icon',
        }),
    });
    deleteBtn.connect('clicked', () => onDelete(task.id));
    row.add_child(deleteBtn);

    return row;
}
