# LINE 社群遊戲

手機優先的社群活動網站，使用 GitHub Pages + Supabase。

## 目前功能
- 電子郵件註冊、登入、登出
- 玩家代幣與抽獎次數顯示
- 商店購買抽獎次數
- 抽獎池列表與資料庫 RPC 抽獎
- 每日／每週任務與獎勵領取
- 個人購買、抽獎紀錄
- 前 10 名代幣排行榜
- 管理員商品價格、抽獎池、獎品、任務、玩家代幣與任務進度管理

## Supabase
前端只使用公開 publishable key。不可將 service_role / secret key 放進前端或 GitHub。
Supabase project ref: `xpetopmtaloqxjrhjvpw`

## 啟用 GitHub Pages
1. Repository → Settings → Pages。
2. Build and deployment 選擇 Deploy from a branch。
3. Branch 選 `main`，資料夾選 `/(root))，按 Save。
4. 等待部署後網址為 `https://hermes0403.github.io/line-community-game/`。

## 管理員帳號
註冊後預設都是一般玩家。需由專案擁有者在 Supabase SQL Editor 手動授權指定 user_id：
```sql
update public.profiles set role = 'admin' where user_id = '使用者 UUID';
```
不可把管理員升權功能開放給一般玩家。

## 注意
抽獎池與任務目前需管理員建立後玩家才會看到。任務進度目前由管理員手動更新；LINE 群組指令及 LINE Messaging API 尚未串接。
