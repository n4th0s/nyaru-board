#!/bin/sh
# 実行したユーザとこのリポジトリの場所に合わせて systemd サービスを登録する
# 使い方: リポジトリのフォルダで `sh deploy/install-service.sh`
set -eu

APP_DIR=$(cd "$(dirname "$0")/.." && pwd)
APP_USER=$(id -un)
NPM=$(command -v npm)

sudo tee /etc/systemd/system/nyaru-board.service >/dev/null <<UNIT
[Unit]
Description=nyaru-board
After=network-online.target
Wants=network-online.target

[Service]
User=${APP_USER}
WorkingDirectory=${APP_DIR}
ExecStart=${NPM} start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable nyaru-board
sudo systemctl restart nyaru-board
echo "nyaru-board を ${APP_USER} / ${APP_DIR} で登録しました"
systemctl --no-pager status nyaru-board | head -5
