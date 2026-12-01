#!/usr/bin/env bash
# «Неделя собственника»: публикация под паролем в /op-gm/avito-week/.
# Страница кладётся в ветку op-gm-automation-v1 (папка op-gm-automation/public/avito-week/),
# общий деплой сайта копирует эту папку как есть. Ветка main не меняется.
#
#   ./publish.sh OLD_RAW1.json OLD_RAW2.json NEW_RAW1.json NEW_RAW2.json
#
# Пароль спрашивается в терминале и живёт только в памяти этого процесса.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[ $# -ge 2 ] || { echo "Укажи выгрузки Авито: ./publish.sh RAW1.json RAW2.json ..."; exit 1; }

python3 -I -B "$HERE/build.py" "$@"

read -r -s -p "Пароль страницы (не короче 10 символов): " P1; echo
read -r -s -p "Повтори пароль: " P2; echo
[ "$P1" = "$P2" ] || { echo "Пароли не совпали"; exit 1; }

ROOT="$(git -C "$HERE" rev-parse --show-toplevel)"
WT="$(mktemp -d)/op-gm"
git -C "$ROOT" fetch -q origin op-gm-automation-v1
git -C "$ROOT" worktree add -q --detach "$WT" FETCH_HEAD
trap 'git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1 || true' EXIT

GMW_PW="$P1" node "$HERE/seal.cjs" "$WT/op-gm-automation/public/avito-week"
unset P1 P2

cd "$WT"
git add --sparse op-gm-automation/public/avito-week
if git diff --cached --quiet; then echo "Изменений нет"; exit 0; fi
git commit -q -m "op-gm: Неделя собственника (Авито GM) под паролем, /op-gm/avito-week/"
git push -q origin HEAD:op-gm-automation-v1
echo "Запушено в op-gm-automation-v1. Дальше деплой: gh workflow run deploy-pages.yml --ref main"
