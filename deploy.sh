#!/usr/bin/env bash
set -e

# Конфигурация сервера
SERVER_IP="213.193.199.74"
REMOTE_USER="root"
REMOTE_DIR="/var/www/html"

echo "============================================="
echo "==> 1. Локальная сборка проекта Astro..."
echo "============================================="
npm run build

echo ""
echo "============================================="
echo "==> 2. Синхронизация файлов на $SERVER_IP:$REMOTE_DIR..."
echo "============================================="
# Создаем директорию на сервере, если её нет
ssh ${REMOTE_USER}@${SERVER_IP} "mkdir -p ${REMOTE_DIR}"

# Быстрая выгрузка сжатой статики через rsync
rsync -avz --delete \
  dist/ ${REMOTE_USER}@${SERVER_IP}:${REMOTE_DIR}/

echo ""
echo "============================================="
echo "==> 3. Обновление прав на сервере..."
echo "============================================="
ssh ${REMOTE_USER}@${SERVER_IP} "chmod -R 755 ${REMOTE_DIR}"

echo ""
echo "✨ Деплой успешно завершён!"
echo "   Хаб: https://superiormor.ru"
echo "   Книга: https://unison.superiormor.ru"
echo "============================================="
