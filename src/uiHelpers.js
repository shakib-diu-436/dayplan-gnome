// SPDX-License-Identifier: MIT

import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {formatShortDate} from './dateUtils.js';

const PRIORITY_META = {
    high: {label: 'High', styleClass: 'date-todo-prio-high'},
    medium: {label: 'Med', styleClass: 'date-todo-prio-medium'},
    low: {label: 'Low', styleClass: 'date-todo-prio-low'},
};

/**
 * Create a reusable task row widget for both the top-bar menu and calendar section.
 *
 * @param {object} task
 * @param {object} options
 * @param {string} options.todayKey
 * @param {boolean} [options.showDate]
 * @param {boolean} [options.compact]
 * @param {(id: string) => void} options.onToggle
 * @param {(id: string) => void} options.onDelete
 * @returns {St.BoxLayout}
 */
export function createTaskRow(task, options) {
    const {
        todayKey,
        showDate = false,
        compact = false,
        onToggle,
        onDelete,
    } = options;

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

    row.add_child(textCol);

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
