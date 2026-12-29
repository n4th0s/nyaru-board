# ニャル様鯖（nyaru-board）

クトゥルフ神話TRPG（6版）の長編シナリオで得た情報を、プレイヤー4人で同時に書き込み・整理するためのサイトです。

- ボード：情報を書き込むホワイトボード（Excalidraw。追加・名前変更・並べ替え・ゴミ箱、他の人のカーソル表示）
- NPC相関図：NPCカード（所属・生死などの状態・色・メモ）を自由に配置し、関係線とラベル（矢印の有無・向き）で管理
- キャラクタ：CoC 6版のキャラクタシート（能力値から HP・MP・SAN・DB などを自動計算、技能、所持品、状態とロスト管理）
- ダイス：D100・D8・D6・D4・D3 を1〜10個、3Dのトレイで転がす。出目は物理演算で止まった面から読み取り、全員の画面に履歴が残る（右上の 🎲 からどの画面でも開ける）

## 構成

| 役割 | 技術 |
|---|---|
| 画面 | React + TypeScript + Vite |
| ダイス | three.js（表示） + Rapier（物理演算） |
| 同時編集 | Yjs + Hocuspocus（WebSocket） |
| サーバー | Node.js（Hono + Hocuspocus を1プロセスで） |
| データ保存 | SQLite（Node.js 標準の `node:sqlite`。ネイティブビルド不要） |
| ログイン | 共有 admin アカウント1つ。パスワードは scrypt ハッシュで保存し、ログイン後は署名付きトークン |
| 公開 | Raspberry Pi 1台 + Tailscale Funnel |

画面とAPIと同時編集の通信は、すべて同じサーバー（既定は8080番ポート）から配信します。

## 開発

Node.js 22.13 以上が必要です。

```sh
npm install
npm run hash-password        # パスワードを入力 → 出てきた行を server/.env に書く
npm run dev                  # http://localhost:5173 で画面、8080 でサーバーが起動
```

## Raspberry Pi での運用

### 1. Node.js 22 を入れる

```sh
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

### 2. 取得してビルドする

```sh
git clone <このリポジトリ> ~/nyaru-board
cd ~/nyaru-board
npm install
npm run build
npm run hash-password        # 出てきた行を server/.env に書く
npm start                    # http://<ラズパイのIP>:8080 で動作確認
```

### 3. 自動起動（systemd）

リポジトリのフォルダで、普段使うユーザのまま実行します（途中で sudo のパスワードを聞かれます）。

```sh
sh deploy/install-service.sh
```

実行したユーザとフォルダの場所に合わせて `/etc/systemd/system/nyaru-board.service` を作り、起動します。

### 4. Tailscale Funnel でインターネットに公開する

```sh
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
sudo tailscale funnel --bg 8080
```

`https://<ラズパイ名>.<tailnet名>.ts.net` のような固定URLで公開されます。初回は Tailscale の管理画面で Funnel の有効化を求められることがあります。

### バックアップ

データは `server/data/nyaru-board.sqlite` に入っています。サーバーを止めてこのファイルをコピーすればバックアップになります。

### 更新

```sh
git pull && npm install && npm run build && sudo systemctl restart nyaru-board
```

（リポジトリのフォルダで実行します。`npm run build` は成功したときだけ画面を入れ替えるので、途中で失敗しても前の画面が残ります。型チェックも行うときは `npm run check -w web`）
