#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${HOME}/.local/share/applications"
DESKTOP_FILE="${APP_DIR}/atelion.desktop"

chmod +x "${DIR}/launch-linux.sh"
mkdir -p "$APP_DIR"

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Ателион · Atelion
GenericName=Заметки и база знаний
Comment=Мягкое художественное пространство для заметок, графа знаний и локального ИИ
Exec=${DIR}/launch-linux.sh
Icon=${DIR}/public/icon.svg
Terminal=false
Categories=Office;Utility;Education;
StartupWMClass=Atelion
EOF

update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
echo "Установлен ярлык: ${DESKTOP_FILE}"
