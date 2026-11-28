#!/usr/bin/env bash
set -euo pipefail

UUID="date-todo@shakib.github.io"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT_DIR="${HOME}/.local/share/gnome-shell/extensions/${UUID}"
DIST_DIR="${ROOT_DIR}/dist"

echo "==> Compiling GSettings schemas..."
glib-compile-schemas "${ROOT_DIR}/schemas"

echo "==> Packaging extension with gnome-extensions pack..."
mkdir -p "${DIST_DIR}"
gnome-extensions pack "${ROOT_DIR}" \
    --force \
    --out-dir="${DIST_DIR}" \
    --extra-source="src" \
    --schema="schemas/org.gnome.shell.extensions.date-todo.gschema.xml"

BUNDLE="${DIST_DIR}/${UUID}.shell-extension.zip"

echo "==> Installing ${BUNDLE}..."
gnome-extensions install --force "${BUNDLE}"

echo "==> Enabling ${UUID}..."
if ! gnome-extensions enable "${UUID}" 2>/dev/null; then
    CURRENT_ENABLED="$(gsettings get org.gnome.shell enabled-extensions)"
    if [[ "${CURRENT_ENABLED}" != *"'${UUID}'"* ]]; then
        if [[ "${CURRENT_ENABLED}" == "@as []" || "${CURRENT_ENABLED}" == "[]" ]]; then
            gsettings set org.gnome.shell enabled-extensions "['${UUID}']"
        else
            UPDATED_ENABLED="${CURRENT_ENABLED%]}, '${UUID}']"
            gsettings set org.gnome.shell enabled-extensions "${UPDATED_ENABLED}"
        fi
        echo "Pre-enabled ${UUID} in GSettings for your next login."
    fi
fi

echo ""
echo "Installed to: ${EXT_DIR}"
echo "If you are running Wayland (default on modern Ubuntu), log out and log back in once"
echo "so GNOME Shell loads the new extension."
echo "On X11, press Alt+F2, type 'r', and press Enter."
