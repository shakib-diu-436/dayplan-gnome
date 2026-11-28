// SPDX-License-Identifier: MIT

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {normalizeTime} from './src/dateUtils.js';
import {getDefaultStoragePath} from './src/taskStore.js';

const PANEL_POSITIONS = [
    {id: 'left', label: 'Left'},
    {id: 'center', label: 'Center'},
    {id: 'right', label: 'Right'},
];

const CALENDAR_PLACEMENTS = [
    {id: 'top', label: 'Top (Above Events & Weather)'},
    {id: 'bottom', label: 'Bottom (Below Events & Weather)'},
    {id: 'hidden', label: 'Hidden'},
];

/**
 * Create an Adw.ComboRow bound to a string GSettings key.
 *
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {string} title
 * @param {string} subtitle
 * @param {{id: string, label: string}[]} choices
 * @returns {Adw.ComboRow}
 */
function buildStringComboRow(settings, key, title, subtitle, choices) {
    const model = new Gtk.StringList();
    for (const choice of choices)
        model.append(choice.label);

    const row = new Adw.ComboRow({
        title,
        subtitle,
        model,
    });

    const current = settings.get_string(key);
    const idx = choices.findIndex(c => c.id === current);
    row.selected = idx >= 0 ? idx : 0;

    row.connect('notify::selected', () => {
        const chosen = choices[row.selected];
        if (chosen)
            settings.set_string(key, chosen.id);
    });

    return row;
}

export default class DateTodoPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'view-list-symbolic',
        });
        window.add(page);

        // Placement & UI Group
        const uiGroup = new Adw.PreferencesGroup({
            title: 'Placement & Appearance',
            description: 'Control where your date-based tasks appear in GNOME Shell.',
        });
        page.add(uiGroup);

        const topBarRow = new Adw.SwitchRow({
            title: 'Show Top Bar Indicator',
            subtitle: 'Display task counter badge and full planner popup in the top bar.',
        });
        settings.bind('show-top-bar', topBarRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        uiGroup.add(topBarRow);

        uiGroup.add(buildStringComboRow(
            settings,
            'panel-position',
            'Top Bar Position',
            'Side of the top panel where the indicator is placed.',
            PANEL_POSITIONS
        ));

        uiGroup.add(buildStringComboRow(
            settings,
            'show-calendar-widget',
            'Calendar Dropdown Section',
            'Integrate tasks directly inside the GNOME clock/calendar menu.',
            CALENDAR_PLACEMENTS
        ));

        const showCompletedRow = new Adw.SwitchRow({
            title: 'Show Completed Tasks',
            subtitle: 'Keep finished tasks visible with strikethrough styling.',
        });
        settings.bind('show-completed', showCompletedRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        uiGroup.add(showCompletedRow);

        // Notifications & Reminders Group
        const notifGroup = new Adw.PreferencesGroup({
            title: 'Notifications & Reminders',
            description: 'Configure desktop alerts for timed tasks and daily summaries.',
        });
        page.add(notifGroup);

        const enableNotifRow = new Adw.SwitchRow({
            title: 'Enable Reminder Notifications',
            subtitle: 'Notify with Mark Done and Snooze actions when a task is due.',
        });
        settings.bind('enable-notifications', enableNotifRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        notifGroup.add(enableNotifRow);

        const dailySummaryRow = new Adw.SwitchRow({
            title: 'Daily Summary Notification',
            subtitle: 'Send one daily summary listing today’s due and overdue tasks.',
        });
        settings.bind('daily-summary-enabled', dailySummaryRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        notifGroup.add(dailySummaryRow);

        const summaryTimeRow = new Adw.EntryRow({
            title: 'Daily Summary Time (24h HH:MM)',
            show_apply_button: true,
        });
        summaryTimeRow.set_text(settings.get_string('daily-summary-time') || '09:00');
        summaryTimeRow.connect('apply', () => {
            const norm = normalizeTime(summaryTimeRow.get_text());
            if (norm) {
                summaryTimeRow.remove_css_class('error');
                summaryTimeRow.set_text(norm);
                settings.set_string('daily-summary-time', norm);
            } else {
                summaryTimeRow.add_css_class('error');
            }
        });
        notifGroup.add(summaryTimeRow);

        const snoozeRow = new Adw.SpinRow({
            title: 'Snooze Duration (Minutes)',
            subtitle: 'How long to postpone a reminder when clicking Snooze.',
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 240,
                step_increment: 5,
                page_increment: 15,
                value: settings.get_int('snooze-minutes'),
            }),
        });
        settings.bind('snooze-minutes', snoozeRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        notifGroup.add(snoozeRow);

        // Storage info group
        const storageGroup = new Adw.PreferencesGroup({
            title: 'Storage',
        });
        page.add(storageGroup);

        storageGroup.add(new Adw.ActionRow({
            title: 'Tasks Data File',
            subtitle: getDefaultStoragePath(),
            subtitle_selectable: true,
        }));
    }
}
