// SPDX-License-Identifier: MIT

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {CalendarTaskIntegration} from './src/calendarSection.js';
import {DateTodoIndicator} from './src/panelIndicator.js';
import {ReminderManager} from './src/reminderManager.js';
import {TaskStore} from './src/taskStore.js';

/**
 * GNOME Shell extension entry point for Date Todo & Reminders.
 */
export default class DateTodoExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._store = new TaskStore();
        this._reminders = new ReminderManager(this._store, this._settings);

        this._indicator = null;
        this._calendarIntegration = null;

        this._syncTopBar();
        this._syncCalendarSection();

        this._settingsIds = [
            this._settings.connect('changed::show-top-bar', () => this._syncTopBar()),
            this._settings.connect('changed::panel-position', () => this._syncTopBar(true)),
            this._settings.connect('changed::show-calendar-widget', () => this._syncCalendarSection()),
        ];
    }

    _syncTopBar(forceRecreate = false) {
        const enabled = this._settings.get_boolean('show-top-bar');
        if (!enabled || forceRecreate) {
            if (this._indicator) {
                this._indicator.destroy();
                this._indicator = null;
            }
        }

        if (enabled && !this._indicator) {
            const pos = this._settings.get_string('panel-position') || 'right';
            const validPos = ['left', 'center', 'right'].includes(pos) ? pos : 'right';
            this._indicator = new DateTodoIndicator(
                this._store,
                this._settings,
                () => this.openPreferences()
            );
            Main.panel.addToStatusArea(this.uuid, this._indicator, 0, validPos);
        }
    }

    _syncCalendarSection() {
        if (this._calendarIntegration) {
            this._calendarIntegration.destroy();
            this._calendarIntegration = null;
        }

        const mode = this._settings.get_string('show-calendar-widget') || 'top';
        if (mode !== 'hidden')
            this._calendarIntegration = new CalendarTaskIntegration(this._store, this._settings);
    }

    disable() {
        if (this._settingsIds && this._settings) {
            for (const id of this._settingsIds)
                this._settings.disconnect(id);
            this._settingsIds = null;
        }

        if (this._reminders) {
            this._reminders.destroy();
            this._reminders = null;
        }

        if (this._calendarIntegration) {
            this._calendarIntegration.destroy();
            this._calendarIntegration = null;
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        this._store = null;
        this._settings = null;
    }
}
