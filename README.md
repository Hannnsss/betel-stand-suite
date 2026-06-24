# 檳榔攤管理系統

這是一套可以放在攤位電腦上跑，也可以部署到伺服器給手機查看的管理系統。

## 功能

- 結帳：點商品加入購物車，完成結帳後自動扣庫存。
- 庫存：新增與編輯商品、售價、成本、目前庫存、低庫存提醒。
- 進貨：記錄進貨，庫存自動增加，商品成本更新。
- 盤點：可手動加減庫存並留下原因。
- 支出：記錄水電、租金、雜支等費用。
- 今日損益：自動計算營收、成本、毛利、支出、淨利。
- 手機查看：畫面會自動適應手機寬度。

## 本機啟動

```powershell
npm start
```

電腦瀏覽器開：

```text
http://localhost:8080
```

手機跟電腦在同一個 Wi-Fi 時，可以開：

```text
http://電腦IP:8080
```

## 上線設定

上線到伺服器前，請設定環境變數：

```text
ADMIN_USERNAME=admin
ADMIN_PASSWORD=請換成強密碼
DATA_DIR=/var/data
```

`ADMIN_PASSWORD` 沒設定時不會要求登入，只適合本機測試。

資料會存在 `DATA_DIR` 裡的 `store.json`。部署到 Render 或 Railway 時，`DATA_DIR` 必須放在 persistent disk / volume 裡。

更完整的部署步驟請看 `DEPLOY.md`。

## GitHub Pages 展示

如果只是先給合夥人看畫面，可以放 GitHub Pages。

GitHub repo 進入 `Settings` -> `Pages`：

- Source 選 `Deploy from a branch`
- Branch 選 `main`
- Folder 選 `/root`

開啟後網址通常會像：

```text
https://你的帳號.github.io/你的repo名稱/
```

GitHub Pages 沒有後台伺服器，所以會自動進入展示模式。展示模式的資料只存在每個人的瀏覽器，不會同步到別人的手機，也不適合正式營業使用。
