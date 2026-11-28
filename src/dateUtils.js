// SPDX-License-Identifier: MIT

const MONTHS_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Pad a positive integer to 2 digits.
 *
 * @param {number} n
 * @returns {string}
 */
export function pad2(n) {
    return String(n).padStart(2, '0');
}

/**
 * Convert a JS Date into a local YYYY-MM-DD key.
 *
 * @param {Date} date
 * @returns {string}
 */
export function toDateKey(date = new Date()) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Convert a GLib.DateTime into a YYYY-MM-DD key without timezone drift.
 *
 * @param {import('gi://GLib').default.DateTime} dt
 * @returns {string}
 */
export function gDateTimeToKey(dt) {
    return `${dt.get_year()}-${pad2(dt.get_month())}-${pad2(dt.get_day_of_month())}`;
}

/**
 * Parse a YYYY-MM-DD string into a local Date at midnight, or null if invalid.
 *
 * @param {string} key
 * @returns {Date|null}
 */
export function parseDateKey(key) {
    if (typeof key !== 'string')
        return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
    if (!match)
        return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day, 0, 0, 0, 0);

    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    )
        return null;

    return date;
}

/**
 * Validate whether a string is a valid YYYY-MM-DD date key.
 *
 * @param {string} key
 * @returns {boolean}
 */
export function isValidDateKey(key) {
    return parseDateKey(key) !== null;
}

/**
 * Normalize and validate a 24-hour time string (H:MM or HH:MM) to HH:MM, or return null.
 * Empty strings return ''.
 *
 * @param {string} raw
 * @returns {string|null}
 */
export function normalizeTime(raw) {
    if (raw === undefined || raw === null)
        return '';
    const trimmed = String(raw).trim();
    if (!trimmed)
        return '';

    const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
    if (!match)
        return null;

    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59)
        return null;

    return `${pad2(hours)}:${pad2(minutes)}`;
}

/**
 * Add days to a YYYY-MM-DD date key and return the resulting YYYY-MM-DD key.
 *
 * @param {string} key
 * @param {number} deltaDays
 * @returns {string}
 */
export function addDays(key, deltaDays) {
    const base = parseDateKey(key) ?? new Date();
    const shifted = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
    return toDateKey(shifted);
}

/**
 * Convert YYYY-MM-DD and optional HH:MM into local epoch milliseconds.
 *
 * @param {string} dateKey
 * @param {string} [timeStr]
 * @returns {number|null}
 */
export function toEpochMs(dateKey, timeStr = '00:00') {
    const base = parseDateKey(dateKey);
    if (!base)
        return null;

    const normTime = normalizeTime(timeStr || '00:00');
    if (normTime === null)
        return null;

    const [hh, mm] = (normTime || '00:00').split(':').map(Number);
    base.setHours(hh, mm, 0, 0);
    return base.getTime();
}

/**
 * Format a YYYY-MM-DD date key into a readable label relative to today.
 *
 * @param {string} dateKey
 * @param {string} [todayKey]
 * @returns {string}
 */
export function formatDateHeading(dateKey, todayKey = toDateKey()) {
    const date = parseDateKey(dateKey);
    if (!date)
        return dateKey;

    const shortDate = `${MONTHS_SHORT[date.getMonth()]} ${pad2(date.getDate())}`;
    if (dateKey === todayKey)
        return `Today (${shortDate})`;
    if (dateKey === addDays(todayKey, 1))
        return `Tomorrow (${shortDate})`;
    if (dateKey === addDays(todayKey, -1))
        return `Yesterday (${shortDate})`;

    const weekday = WEEKDAYS_SHORT[date.getDay()];
    return `${weekday}, ${shortDate}, ${date.getFullYear()}`;
}

/**
 * Format a compact badge string for a date relative to today.
 *
 * @param {string} dateKey
 * @param {string} [todayKey]
 * @returns {string}
 */
export function formatShortDate(dateKey, todayKey = toDateKey()) {
    if (dateKey === todayKey)
        return 'Today';
    if (dateKey === addDays(todayKey, 1))
        return 'Tomorrow';
    if (dateKey === addDays(todayKey, -1))
        return 'Yesterday';

    const date = parseDateKey(dateKey);
    if (!date)
        return dateKey;
    return `${MONTHS_SHORT[date.getMonth()]} ${pad2(date.getDate())}`;
}
