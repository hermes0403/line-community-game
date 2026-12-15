# LINE 社群遊戲中心

手機優先的 LINE 社群活動網站，使用 GitHub Pages + Supabase。

## 玩家功能
- 首次建立帳號時輸入社群暱稱，由伺服器產生唯一的 6 碼英數玩家 ID。
- 跨裝置登入需輸入玩家 ID 與建立帳號時顯示的恢復密碼；恢復密碼只顯示一次，請自行妥善保存。
- 查看社群公告。
- 查看每日／每週任務與個人完成進度。
- 領取已完成任務的積分。
- 查看積分排行榜前 10 名。
- 查看社群提供的項目資訊。

## 管理員功能
- 使用管理員原有的電子郵件與密碼登入。
- 管理員身份由資料庫中的 `profiles.role = 'admin'` 控制；一般玩家不能自行升級權限。
- 發布／下架公告。
- 建立每日／每週任務。
- 查看玩家清單及複製玩家 UUID。
- 手動更新玩家任務進度。

管理員固定顯示 ID 為 `110403`，此 ID 不會分配給一般玩家。管理員仍須通過獨立的管理員登入驗證。

## 帳號安全
- 前端只使用 Supabase publishable key。
- Service Role Key 僅能存放於 Supabase Edge Function 的伺服器環境，禁止放入前端或 GitHub。
- 玩家 ID 不是登入密碼；跨裝置登入必須同時提供恢復密碼。
- 請勿把恢復密碼分享給其他人。

## Supabase
Project ref: `xpetopmtaloqxjrhjvpw`

建立玩家帳號使用已部署的 `create-player` Edge Function。新帳號由伺服器建立，並透過資料庫 trigger 建立玩家資料。

## 啟用 GitHub Pages
1. Repository → Settings → Pages。
2. Build and deployment 選擇 Deploy from a branch。
3. Branch 選 `main`，資料夾選 `/(root)`，按 Save。
4. 部署網址：`https://hermes0403.github.io/line-community-game/`。

## 注意
任務進度目前由管理員手動更新；LINE 群組指令及 LINE Messaging API 尚未串接。
