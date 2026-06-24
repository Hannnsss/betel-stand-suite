# 上線部署筆記

## 建議平台

第一版建議用 Render，選 Singapore 區域、Starter web service，並掛 1 GB persistent disk。這套系統目前用檔案保存資料，所以一定要有持久硬碟，不要只用一般免費服務。

Railway 也可以，速度快、介面簡單，但要另外在服務上加 Volume，並設定 `DATA_DIR=/var/data`。

Vercel、Netlify 比較適合純前端網站，這套有結帳和庫存寫入，不建議直接放那類平台。

## Render 上線步驟

1. 把這個資料夾放到 GitHub。
2. 到 Render 建立 Blueprint 或 Web Service。
3. 區域選 Singapore。
4. 確認有 persistent disk，掛載到 `/var/data`。
5. 環境變數設定：
   - `DATA_DIR=/var/data`
   - `ADMIN_USERNAME=admin`
   - `ADMIN_PASSWORD=你自己設定的強密碼`
6. 部署完成後開 Render 給的網址。

## Railway 上線步驟

1. 把這個資料夾放到 GitHub。
2. Railway 新增專案並連到 GitHub repo。
3. 新增 Volume，掛載路徑設 `/var/data`。
4. 環境變數設定：
   - `DATA_DIR=/var/data`
   - `ADMIN_USERNAME=admin`
   - `ADMIN_PASSWORD=你自己設定的強密碼`
5. 部署完成後開 Railway 給的網址。

## 上線前注意

- 沒有設定 `ADMIN_PASSWORD` 時，系統不會要求登入，只適合在本機測試。
- 上線後務必固定備份 `store.json`。
- 之後如果交易量變多，建議把資料從 JSON 檔升級成 SQLite 或 PostgreSQL。
