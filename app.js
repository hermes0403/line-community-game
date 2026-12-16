import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const SUPABASE_URL = "https://xpetopmtaloqxjrhjvpw.supabase.co";
const SUPABASE_KEY = "sb_publishable_mx_nm8bUTJvUbC8AyScqSQ_wDKANUxF";
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (s) => document.querySelector(s);
const state = { user:null, profile:null, page:"home", tasks:[], announcements:[], products:[], adminPlayers:[], authMode:"create", newCredentials:null, loading:false };
let presenceHeartbeatTimer=null, adminPresenceTimer=null, miningRealtimeChannel=null, miningRefreshTimer=null, activeMiningLayer=1;
let miningTileCache=new Map(), miningRemotePlayers=[], miningHoldTimer=null, miningMoveTimer=null, miningPositionSyncTimer=null, miningMapResetReady=false, skipMiningClick=false, skipMiningMoveClick=false, lastMiningTrackAt=0, lastMiningKeyMoveAt=0, miningCooldownMs=3000, miningNextMineAt=0, miningCountdownTimer=null;
const miningPlayer={x:0.15,y:3.5,dir:"right",busy:false};
const presenceSessionId=crypto.randomUUID();
const esc = (v="") => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => Number(n||0).toLocaleString("zh-TW");
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function shell(html){$("#main").innerHTML=html}
function isAdmin(){return state.profile?.role==="admin"}
function showAuth(mode="create"){
  state.authMode=mode;$("#bottom-nav").hidden=true;$("#account-area").innerHTML="";
  const create=mode==="create";
  shell(`<div class="auth-wrap"><div class="auth-card"><div class="eyebrow">COMMUNITY GAME</div><h1>${create?"建立玩家帳號":"玩家帳號登入"}</h1><p>${create?"第一次使用請建立帳號，系統會產生專屬 6 碼 ID。":"輸入你的 6 碼 ID，即可登入原本帳號。"}</p>
  <form id="auth-form" class="form">
  ${create?'<div class="field"><label>社群名字</label><input name="nickname" maxlength="20" required autocomplete="nickname" placeholder="輸入你在 LINE 社群使用的名字"></div>':'<div class="field"><label>玩家 ID／管理員登入碼</label><input name="login_code" minlength="6" maxlength="64" required autocapitalize="off" autocomplete="off" placeholder="輸入 6 碼玩家 ID 或管理員登入碼"></div>'}
  <button class="btn" type="submit">${create?"建立帳號":"登入"}</button><div id="auth-error" class="error"></div></form>
  <div class="auth-switch"><button type="button" data-auth="create" class="${create?"active":""}">建立帳號</button><button type="button" data-auth="login" class="${!create?"active":""}">登入</button></div>
  </div></div>`);
}
function showAdminLogin(){
  state.authMode="admin";$("#bottom-nav").hidden=true;$("#account-area").innerHTML="";
  shell(`<div class="auth-wrap"><div class="auth-card"><div class="eyebrow">ADMIN LOGIN</div><h1>管理員登入</h1><p>管理員必須使用原有的管理員電子郵件與密碼驗證。</p><form id="auth-form" class="form"><div class="field"><label>電子郵件</label><input name="email" type="email" required autocomplete="username"></div><div class="field"><label>密碼</label><input name="password" type="password" required autocomplete="current-password"></div><button class="btn" type="submit">登入管理員</button><div id="auth-error" class="error"></div></form><button class="text-button" type="button" data-auth="login">返回玩家登入</button></div></div>`);
}
async function createPlayer(nickname){
  const response=await fetch(SUPABASE_URL+"/functions/v1/create-player",{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+SUPABASE_KEY},body:JSON.stringify({nickname})});
  const data=await response.json().catch(()=>({error:"伺服器回應格式錯誤"}));
  if(!response.ok)throw new Error(data.error||"建立帳號失敗");
  return data;
}
function withTimeout(promise,ms,label){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label)),ms)})]).finally(()=>clearTimeout(timer));
}
function showStartupError(message){
  shell('<div class="auth-wrap"><div class="auth-card"><div class="eyebrow">CONNECTION</div><h1>連線未完成</h1><p>'+esc(message)+'</p><button class="btn" id="retry-startup">重新連線</button><p class="hint">重新連線不會刪除帳號或玩家資料。</p></div></div>');
  $("#bottom-nav").hidden=true;
}
async function boot(){
  try{
    const {data:{session}}=await withTimeout(supabase.auth.getSession(),12000,"讀取登入狀態逾時，請重新連線。");
    if(session){state.user=session.user;await withTimeout(loadApp(),18000,"讀取遊戲資料逾時，請重新連線。")}else showAuth();
    supabase.auth.onAuthStateChange((_event,session)=>{
      state.user=session?.user||null;
      if(state.user){if(!state.loading)withTimeout(loadApp(),18000,"讀取遊戲資料逾時，請重新連線。").catch(e=>showStartupError(e.message))}
      else{state.profile=null;showAuth()}
    });
  }catch(error){showStartupError(error.message||"遊戲資料庫連線失敗")}
}
async function loadApp(){
  if(state.loading)return;state.loading=true;
  try{
    const {data:profile,error}=await supabase.from("profiles").select("user_id,display_name,role,account_id,score,approval_status").eq("user_id",state.user.id).maybeSingle();
    if(error||!profile){shell('<div class="empty">讀取玩家資料失敗：'+esc(error?.message||"找不到玩家資料")+'</div>');return}
    state.profile=profile;
    if(profile.approval_status==="pending"){
      state.tasks=[];state.announcements=[];state.products=[];state.page="home";
      $("#bottom-nav").hidden=true;$("#account-area").innerHTML="";
      shell('<div class="auth-wrap"><div class="auth-card"><div class="eyebrow">JOIN REQUEST</div><h1>申請已送出</h1><p>你的加入申請正在等待管理員審核。審核通過前，任務、鑽石排行榜、商城及社群公告都不會開放。</p><button class="btn" id="logout">返回登入頁</button></div></div>');
      if(state.newCredentials){showCredentials(state.newCredentials);state.newCredentials=null}
      return;
    }
    if(profile.approval_status==="rejected"){
      $("#bottom-nav").hidden=true;$("#account-area").innerHTML="";
      shell('<div class="auth-wrap"><div class="auth-card"><div class="eyebrow">JOIN REQUEST</div><h1>申請未通過</h1><p>目前無法使用此帳號，任務、鑽石排行榜、商城及社群公告皆無法查看。請聯絡社群管理員。</p><button class="btn" id="logout">返回登入頁</button></div></div>');
      return;
    }
    startPresenceHeartbeat();
    const {error:loginRecordError}=await supabase.rpc("record_daily_login");
    if(loginRecordError)console.warn("累積登入紀錄更新失敗：",loginRecordError.message);
    const [tasks,announcements,products]=await Promise.all([
      supabase.from("tasks").select("*").eq("active",true).order("created_at"),
      supabase.from("announcements").select("*").eq("active",true).order("created_at",{ascending:false}).limit(10),
      supabase.from("shop_products").select("id,name,description,active,sort_order").eq("active",true).order("sort_order")
    ]);
    state.tasks=tasks.data||[];state.announcements=announcements.data||[];state.products=products.data||[];
    $("#bottom-nav").hidden=false;
    const adminNav=document.querySelector('#bottom-nav [data-page="admin"]');if(adminNav)adminNav.hidden=!isAdmin();
    const shownId=isAdmin()?"110403":(profile.account_id||"尚未設定");
    $("#account-area").innerHTML=`<div class="account"><span class="email">${esc(profile.display_name||"玩家")} · ID ${esc(shownId)}</span>${isAdmin()?'<span class="admin-badge">管理員</span>':''}<button id="logout">登出</button></div>`;
    render();
    if(state.newCredentials){showCredentials(state.newCredentials);state.newCredentials=null}
  }finally{state.loading=false}
}
function showCredentials(c){
  const modal=document.createElement("div");modal.className="credential-overlay";
  modal.innerHTML=`<div class="credential-card"><h2>帳號建立成功</h2><p>請立刻保存你的玩家 ID。更換裝置時，只要輸入這組 ID 即可登入。</p><div class="credential-row"><span>玩家 ID（請妥善保存）</span><strong>${esc(c.account_id)}</strong><button data-copy="${esc(c.account_id)}">複製</button></div><p class="hint">知道這組 ID 的人可能登入你的帳號，請勿公開分享。</p><button class="btn" id="credentials-close">我已保存</button></div>`;
  document.body.appendChild(modal);
}
function nav(){document.querySelectorAll("#bottom-nav button").forEach(b=>b.classList.toggle("active",b.dataset.page===state.page))}
function render(){if(state.page!=="admin"&&adminPresenceTimer){clearInterval(adminPresenceTimer);adminPresenceTimer=null}if(state.page!=="mining"){if(miningRealtimeChannel){supabase.removeChannel(miningRealtimeChannel);miningRealtimeChannel=null}if(miningRefreshTimer){clearInterval(miningRefreshTimer);miningRefreshTimer=null}}nav();if(state.page==="home")home();if(state.page==="tasks")tasksPage();if(state.page==="rank")rankPage();if(state.page==="shop")shopPage();if(state.page==="mining")miningPage();if(state.page==="inventory")inventoryPage();if(state.page==="admin")adminPage()}
async function home(){
  const {data:homeItems}=await supabase.from("shop_inventory").select("id,product_name,purchased_at,used_at").eq("user_id",state.user.id).is("used_at",null).order("purchased_at",{ascending:false}).limit(200);
  shell(`<div class="container"><section class="welcome"><div class="eyebrow">WELCOME BACK</div><h1>${esc(state.profile.display_name)}，歡迎回來！</h1><p>完成社群任務、查看公告，和大家一起參與活動。</p></section>
  <div class="stats"><div class="stat"><span>累積鑽石</span><strong>💎 ${fmt(state.profile.score)}</strong></div><div class="stat"><span>玩家身份</span><strong style="font-size:17px">${isAdmin()?"管理員":"一般玩家"}</strong></div><div class="stat"><span>目前任務</span><strong>${state.tasks.length}</strong></div></div>
  <div class="section-head"><div><h2>📢 社群公告</h2><p>最新活動與重要消息</p></div></div><div class="list">${state.announcements.map(a=>`<div class="panel"><strong>${esc(a.title)}</strong><p class="muted" style="font-size:12px;white-space:pre-wrap">${esc(a.body)}</p></div>`).join("")||'<div class="empty">目前沒有公告</div>'}</div>
  <div class="section-head"><div><h2>🎒 玩家背包</h2></div></div>
  <div class="inventory-grid">${(homeItems||[]).map(x=>`<button class="inventory-item" data-inventory-id="${x.id}"><span class="inventory-emoji">🎁</span><strong>${esc(x.product_name)}</strong></button>`).join("")||'<div class="empty">背包目前沒有可使用的道具</div>'}</div>
</div>`);
}
async function tasksPage(){
  const [{data:progress,error},{count:checkinCount,error:checkinError},{data:recentCheckins,error:recentError}]=await Promise.all([
    supabase.from("task_progress").select("task_id,period_key,progress,claimed_at").eq("user_id",state.user.id),
    supabase.from("daily_checkins").select("id",{count:"exact",head:true}).eq("user_id",state.user.id),
    supabase.from("daily_checkins").select("day_number,checkin_date,reward_points").eq("user_id",state.user.id).order("day_number",{ascending:false}).limit(3)
  ]);
  if(error){shell('<div class="empty">讀取任務進度失敗：'+esc(error.message)+'</div>');return}
  if(checkinError||recentError){shell('<div class="empty">每日簽到資料讀取失敗：'+esc(checkinError?.message||recentError?.message)+'</div>');return}
  const now=new Date();const daily=now.toLocaleDateString("en-CA",{timeZone:"Asia/Taipei"});
  const wd=new Date(now.toLocaleString("en-US",{timeZone:"Asia/Taipei"}));wd.setDate(wd.getDate()-((wd.getDay()+6)%7));
  const week=wd.getFullYear()+"-"+String(wd.getMonth()+1).padStart(2,"0")+"-"+String(wd.getDate()).padStart(2,"0");
  const rows=state.tasks.map(t=>{const key=t.task_type==="login_milestone"?"lifetime":(t.period==="daily"?daily:week);const p=(progress||[]).find(x=>x.task_id===t.id&&x.period_key===key);return {...t,progress:p?.progress||0,claimed:!!p?.claimed_at}});
  const total=checkinCount||0, today=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Taipei"});
  const checkedToday=(recentCheckins||[]).some(x=>x.checkin_date===today);
  const firstDay=total===0?1:total+1, visibleDays=[firstDay,firstDay+1,firstDay+2];
  const rewardForDay=n=>[40,50,60,60,75,80,80,80,80,85,90,90,95,95,95,100,100,100,100,120,105,105,110,110,110][n-1]??110;
  const recentMap=new Map((recentCheckins||[]).map(x=>[x.day_number,x]));
  const signInPanel=`<section class="panel" style="margin-bottom:18px"><div class="section-head"><div><h2>📅 每日簽到</h2><p>累積簽到 ${total} 天 · 每天可領取一次</p></div></div><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;overflow:hidden">${visibleDays.map(n=>{const item=recentMap.get(n);const isCurrent=n===total+1;return `<div class="checkin-day ${item?'is-done':isCurrent?'is-current':'is-pending'}"><strong>第 ${n} 天</strong><div class="checkin-reward">💎${fmt(rewardForDay(n))}</div><small>${item?'已簽到':isCurrent?(checkedToday?'明日待簽到':'今日可簽到'):'待簽到'}</small></div>`;}).join("")}</div><button class="btn" id="daily-checkin" style="width:100%;margin-top:12px" ${checkedToday?'disabled':''}>${checkedToday?'今日已簽到':'每日簽到並領取鑽石'}</button></section>`;
  shell(`<div class="container"><div class="section-head"><div><h2>任務中心</h2><p>完成任務可獲得鑽石</p></div></div>${signInPanel}<div class="list">${rows.map(t=>`<div class="task"><div><div class="row" style="justify-content:flex-start"><strong>${esc(t.name)}</strong><span class="tag">${t.task_type==="login_milestone"?"累積登入":t.period==="daily"?"每日":"每週"}</span></div><p>${esc(t.task_type==="login_milestone"?`累積登入社群遊戲平台達 ${t.target_count} 天即可領取`:t.description)} · 進度 ${t.progress}/${t.target_count}</p><p>完成獎勵：💎 ${fmt(t.reward_points)}</p></div><button class="btn ${t.claimed?"secondary":""}" data-claim="${t.id}" data-task-type="${t.task_type}" ${t.progress<t.target_count||t.claimed?"disabled":""}>${t.claimed?"已完成":t.progress>=t.target_count?"領取鑽石":"進行中"}</button></div>`).join("")||'<div class="empty">目前尚未發布任務</div>'}</div></div>`);
}
async function shopPage(){
  const [{data:products,error:productError},{data:purchases,error:purchaseError},{data:pickaxeRow,error:pickaxeError}]=await Promise.all([
    supabase.from("shop_products").select("id,name,description,price,stock,active,sort_order").eq("active",true).order("sort_order"),
    supabase.from("shop_purchases").select("id,product_name,price_paid,created_at").eq("user_id",state.user.id).order("created_at",{ascending:false}).limit(30),
    supabase.from("mining_pickaxe_upgrades").select("level").eq("user_id",state.user.id).maybeSingle()
  ]);
  if(productError||purchaseError||pickaxeError){shell('<div class="container"><div class="empty">商城資料讀取失敗：'+esc(productError?.message||purchaseError?.message||pickaxeError?.message)+'</div></div>');return}
  const pickaxeLevel=Number(pickaxeRow?.level||0);
  const pickaxeItems=[
   {level:0,name:"木鎬",icon:"🪵",price:0,effect:"傷害 1・每 3 秒挖掘一次"},
   {level:1,name:"石鎬",icon:"🪨",price:300,effect:"傷害 2・每 2.7 秒挖掘一次"},
   {level:2,name:"鐵鎬",icon:"⛏️",price:800,effect:"傷害 2・每 2.3 秒挖掘一次"},
   {level:3,name:"金鎬",icon:"🥇",price:1800,effect:"傷害 3・每 2 秒挖掘一次"},
   {level:4,name:"鑽石鎬",icon:"💎",price:4000,effect:"傷害 3・每 1.5 秒挖掘一次"}
  ];
  const pickaxeShop='<div class="pickaxe-list"><div class="section-head"><div><h2>⛏️ 鎬子</h2></div></div><div class="pickaxe-grid">'+pickaxeItems.map(item=>{
    const action=item.level===pickaxeLevel?'<span class="tag">使用中</span>':item.level<pickaxeLevel?'<span class="tag">已擁有</span>':item.level===pickaxeLevel+1?'<button class="btn" data-buy-pickaxe="'+item.level+'">購買</button>':'<span class="tag">未解鎖</span>';
    return '<article class="pickaxe-item '+(item.level===pickaxeLevel?'is-equipped':'')+'"><div class="pickaxe-icon">'+item.icon+'</div><div class="pickaxe-info"><strong>'+item.name+'</strong><small>'+item.effect+'</small><b>'+(item.price===0?'免費':'💎 '+fmt(item.price))+'</b></div>'+action+'</article>';
  }).join('')+'</div></div>';
  shell(`<div class="container"><div class="section-head"><div><h2>💎 鑽石商城</h2><p>目前餘額：💎 ${fmt(state.profile.score)}</p></div></div>
   ${pickaxeShop}
   <div class="shop-grid">
   <article class="shop-item mining-shop-item"><div class="shop-item-icon">🥚</div><div class="shop-item-body"><div class="hunting-egg-title"><strong>狩獵蛋</strong><button type="button" class="odds-toggle" data-toggle-hunting-odds aria-expanded="false">機率</button></div><p>孵化隨機尾數的挖掘寵物，每日鑽石收益。</p><div class="hunting-egg-odds-content" hidden><div class="mining-odds"><div class="mining-odds-row"><span>一尾</span><span>36.36%</span><strong>每日 💎 2</strong></div><div class="mining-odds-row"><span>二尾</span><span>29.09%</span><strong>每日 💎 3</strong></div><div class="mining-odds-row"><span>三尾</span><span>18.18%</span><strong>每日 💎 5</strong></div><div class="mining-odds-row"><span>四尾</span><span>9.55%</span><strong>每日 💎 8</strong></div><div class="mining-odds-row"><span>五尾</span><span>4.09%</span><strong>每日 💎 12</strong></div><div class="mining-odds-row"><span>六尾</span><span>1.24%</span><strong>每日 💎 18</strong></div><div class="mining-odds-row"><span>七尾</span><span>0.86%</span><strong>每日 💎 25</strong></div><div class="mining-odds-row"><span>八尾</span><span>0.59%</span><strong>每日 💎 40</strong></div><div class="mining-odds-row"><span>九尾</span><span>0.04%</span><strong>每日 💎 100</strong></div></div></div><div class="shop-item-meta"><b>💎 200</b><span>不限購買次數</span></div><button class="btn" id="buy-mining-egg">購買並孵化</button></div></article>
   ${(products||[]).map(p=>`<article class="shop-item"><div class="shop-item-icon">🎁</div><div class="shop-item-body"><strong>${esc(p.name)}</strong><p>${esc(p.description||"")}</p><div class="shop-item-meta"><b>💎 ${fmt(p.price)}</b><span>${p.stock===null?"不限庫存":p.stock>0?"剩餘 "+fmt(p.stock):"已售完"}</span></div><button class="btn" data-buy-shop="${p.id}" ${p.stock!==null&&p.stock<=0?"disabled":""}>兌換商品</button></div></article>`).join("")}
   </div>
  <div class="section-head"><div><h2>🧾 我的購買紀錄</h2><p>最近 30 筆兌換紀錄</p></div></div>
  <div class="list">${(purchases||[]).map(p=>`<div class="record"><div><strong>${esc(p.product_name)}</strong><p class="muted">${new Date(p.created_at).toLocaleString("zh-TW")}</p></div><b>−💎 ${fmt(p.price_paid)}</b></div>`).join("")||'<div class="empty">目前沒有購買紀錄</div>'}</div></div>`);
}

const miningPetSkillText=["","挖開礦石時 3% 機率額外 +1 鑽石","挖開礦石時 4% 機率額外 +1 鑽石","挖開礦石時 5% 機率額外 +1 鑽石","挖開礦石時 5% 機率額外 +2 鑽石","挖開礦石時 6% 機率額外 +2 鑽石","挖開礦石時 6% 機率額外 +3 鑽石","挖開礦石時 7% 機率額外 +3 鑽石","挖開礦石時 8% 機率額外 +4 鑽石","挖開礦石時 10% 機率額外 +5 鑽石"];
const miningPickaxeNames=["木鎬","石鎬","鐵鎬","金鎬","鑽石鎬"];
const miningPickaxeDamage=[1,2,2,3,3];
const miningPickaxeCooldowns=[3000,2700,2300,2000,1500];
const miningLayers=[
 {layer:1,name:"淺層礦坑",unlock:0},
 {layer:2,name:"水晶礦坑",unlock:100},
 {layer:3,name:"深層礦坑",unlock:500},
 {layer:4,name:"核心礦坑",unlock:1500}
];
function miningLayerTabsMarkup(totalHits){return miningLayers.map(l=>`<button class="mine-layer-tab ${l.layer===activeMiningLayer?"active":""}" data-mine-layer-tab="${l.layer}" ${totalHits<l.unlock?"disabled":""}>${l.layer}F ${l.name}${totalHits<l.unlock?" 🔒":""}</button>`).join("")}
function miningMapMarkup(tiles,layer,totalHits,resetAt,players=[]){
 const map=new Map((tiles||[]).map(t=>[`${t.x}-${t.y}`,t]));
 const resetReady=!!(resetAt&&Date.parse(resetAt)<=Date.now());
 miningMapResetReady=resetReady;
 miningTileCache=map;
 if(resetReady){miningPlayer.x=.15;miningPlayer.y=3.5;miningPlayer.dir="right";}
 const minedCount=(tiles||[]).filter(t=>t.mined).length;
 const cells=[];
 for(let y=1;y<=8;y++)for(let x=1;x<=10;x++){
  const tile=map.get(`${x}-${y}`);
  const mined=!!tile?.mined&&!resetReady;
  const revealed=mined?tile.tile_type:null;
  const minedClass=revealed==="gem"?" dug-gem":revealed==="diamond"?" dug-diamond":"";
  const vein=tile?.tile_type==="gem"?"✧":tile?.tile_type==="diamond"?"◆":"";
  const hp=Number(tile?.hp||0),max=Number(tile?.max_hp||1);
  const damage=!mined&&tile&&hp<max;
  cells.push(`<div class="mine-cell ${mined?"dug"+minedClass:damage?"damaged":"rock"}" data-mine-x="${x}" data-mine-y="${y}" aria-label="${mined?"已挖開": "岩石"}">${mined?"":(damage?"🪨":vein?`<span class="mine-vein mine-vein-${tile.tile_type}">${vein}</span>`:"🪨")}${damage?`<small>${hp}/${max}</small>`:""}</div>`);
 }
 const avatarLeft=miningPlayer.x*10,avatarTop=(miningPlayer.y/8)*100;
 const fallbackPlayers=(players||[]).filter(p=>p.user_id!==state.user?.id).map(p=>`<div class="mine-avatar mine-other-avatar" style="left:${Number(p.x)===0?1.5:(Number(p.x)-.5)*10}%;top:${((Number(p.y)-.5)/8)*100}%" title="${esc(p.display_name||"玩家")}">🧑<small>${esc((p.display_name||"玩家").slice(0,6))}</small></div>`).join("");
 const count=resetReady?0:minedCount;
 return `<div class="mine-cave" aria-label="地下礦坑俯視地圖"><div class="mine-cave-grid">${cells.join("")}</div><div class="mine-players" id="mine-players">${fallbackPlayers}</div><div class="mine-avatar mine-self-avatar" style="left:${avatarLeft}%;top:${avatarTop}%" aria-label="我的角色">🧑‍🚀</div><div class="mine-entrance">入口</div></div><div class="mine-map-footer"><span>已挖掘 ${count} / 80 格</span><span>${resetReady?"新礦層已生成，可以開始挖掘":count===80?"整層已開採，45 秒後重新生成":"移動探索・挖開岩石前進"}</span></div>`;
}
function moveMiningPlayer(dir){
 if(state.page!=="mining"||miningPlayer.busy)return;
 const vectors={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
 const [dx,dy]=vectors[dir]||[0,0],step=.22,nx=Math.max(.1,Math.min(9.9,miningPlayer.x+dx*step)),ny=Math.max(.1,Math.min(7.9,miningPlayer.y+dy*step));
 miningPlayer.dir=dir;
 if(nx>=.4){
  const cellX=Math.floor(nx)+1,cellY=Math.floor(ny)+1,tile=miningTileCache.get(cellX+"-"+cellY);
  if(miningMapResetReady||!tile?.mined)return;
 }
 miningPlayer.x=nx;miningPlayer.y=ny;
 const avatar=$(".mine-self-avatar");
 if(avatar){avatar.style.left=(nx*10)+"%";avatar.style.top=(ny/8*100)+"%"}
 trackMiningPosition();
}
function updateMiningCountdown(){
 const el=$("#mine-countdown");if(!el)return;
 const left=Math.max(0,miningNextMineAt-Date.now());
 el.textContent=left>0?`下一次 ${(left/1000).toFixed(1)}s`:"可挖掘";
 el.classList.toggle("is-ready",left<=0);
}
function startMiningCountdown(){
 if(miningCountdownTimer)clearInterval(miningCountdownTimer);
 updateMiningCountdown();
 miningCountdownTimer=setInterval(updateMiningCountdown,100);
}
async function mineInFront(){
 if(state.page!=="mining"||miningPlayer.busy)return;
 if(Date.now()<miningNextMineAt){updateMiningCountdown();return;}
 const vectors={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
 const [dx,dy]=vectors[miningPlayer.dir]||[1,0],x=Math.floor(miningPlayer.x+dx*.55)+1,y=Math.floor(miningPlayer.y+dy*.55)+1;
 if(x<1||x>10||y<1||y>8){toast("前方沒有可挖掘的岩石");return}
 const tile=miningTileCache.get(`${x}-${y}`);
 if(!tile){toast("這個位置沒有礦石");return}
 if(tile.mined&&!miningMapResetReady){toast("這條通道已經挖開了");return}
 miningPlayer.busy=true;
 miningNextMineAt=Date.now()+miningCooldownMs;updateMiningCountdown();
 const button=$("#mine-action");if(button)button.disabled=true;
 try{
  const {data,error}=await supabase.rpc("mine_shared_tile",{p_layer:activeMiningLayer,p_x:x,p_y:y});
  if(error)throw error;
  miningNextMineAt=Date.now()+Number(data?.cooldown_seconds?data.cooldown_seconds*1000:miningCooldownMs);
  updateMiningCountdown();
  if(data?.diamond_reward||data?.gem_reward){
   state.profile.score=Number(state.profile.score||0)+Number(data.diamond_reward||0);
   toast("挖掘完成！"+(data.diamond_reward?"獲得 💎 "+data.diamond_reward:"")+(data.gem_reward?" ＋ ✨ 寶石 ×1":""));
  }else toast("正在敲開岩石…");
  await refreshMiningWorld();
 }catch(error){toast(error.message||"挖掘失敗")}
 finally{miningPlayer.busy=false;if(button)button.disabled=false}
}
async function trackMiningPosition(force=false){
 if(!state.user||state.page!=="mining")return;
 if(miningRealtimeChannel&& (force||Date.now()-lastMiningTrackAt>=250)){
  lastMiningTrackAt=Date.now();
  try{await miningRealtimeChannel.track({user_id:state.user.id,display_name:state.profile?.display_name||"玩家",x:miningPlayer.x,y:miningPlayer.y,layer:activeMiningLayer})}catch(error){console.warn("礦坑位置同步失敗",error)}
 }
 if(miningPositionSyncTimer)clearTimeout(miningPositionSyncTimer);
 miningPositionSyncTimer=setTimeout(async()=>{
  const px=miningPlayer.x<.4?0:Math.floor(miningPlayer.x)+1;
  const py=Math.max(1,Math.min(8,Math.floor(miningPlayer.y)+1));
  try{const {error}=await supabase.rpc("set_mining_player_position",{p_layer:activeMiningLayer,p_x:px,p_y:py,p_direction:miningPlayer.dir});if(error)console.warn("礦坑位置儲存失敗",error.message)}catch(error){console.warn("礦坑位置儲存失敗",error)}
 },350);
}
function renderRemoteMiningPlayers(){
 const box=$("#mine-players");if(!box)return;
 box.innerHTML=miningRemotePlayers.filter(p=>Number(p.layer)===Number(activeMiningLayer)).map(p=>'<div class="mine-avatar mine-other-avatar" style="left:'+(Number(p.x)*10)+'%;top:'+(Number(p.y)/8*100)+'%" title="'+esc(p.display_name||"玩家")+'">🧑</div>').join("");
}
async function refreshMiningWorld(){
 if(state.page!=="mining")return;
 const [tilesRes,mapsRes,statsRes,leaderRes,playersRes]=await Promise.all([
  supabase.from("mining_world_tiles").select("layer,x,y,hp,max_hp,tile_type,mined").eq("layer",activeMiningLayer).order("y").order("x"),
  supabase.from("mining_world_maps").select("layer,cycle_id,reset_at").eq("layer",activeMiningLayer).maybeSingle(),
  supabase.from("mining_world_stats").select("total_hits,gems").eq("user_id",state.user.id).maybeSingle(),
  supabase.rpc("get_mining_leaderboard"),
  supabase.rpc("get_mining_player_positions",{p_layer:activeMiningLayer})
 ]);
 if(tilesRes.error||mapsRes.error)return;
 const hits=Number(statsRes.data?.total_hits||0),resetAt=mapsRes.data?.reset_at;
 const target=$("#mining-map");if(target)target.innerHTML=miningMapMarkup(tilesRes.data||[],activeMiningLayer,hits,resetAt,playersRes.data||[]);
 const tabs=$(".mine-layer-tabs");if(tabs)tabs.innerHTML=miningLayerTabsMarkup(hits);
 const board=$(".mining-leaderboard");if(board&&leaderRes.data)board.innerHTML=leaderRes.data.map((p,i)=>`<div class="record"><div><strong>${i+1}. ${esc(p.display_name||"玩家")}</strong></div><b>${fmt(p.total_hits)} 次</b></div>`).join("")||'<div class="empty">目前還沒有挖掘紀錄</div>';
 const gems=$("#mining-gem-count");if(gems)gems.textContent=fmt(statsRes.data?.gems||0);
 const hitCount=$("#mining-hit-count");if(hitCount)hitCount.textContent=fmt(hits);
 const total=$("#mining-map-total");if(total)total.textContent=fmt(hits);
}
async function miningPage(){
 const [petsRes,tilesRes,mapsRes,statsRes,leaderRes,pickaxeRes,playersRes]=await Promise.all([
  supabase.from("mining_pets").select("id,tail,daily_income,acquired_at,last_collected_date").eq("user_id",state.user.id).order("acquired_at",{ascending:false}).limit(300),
  supabase.from("mining_world_tiles").select("layer,x,y,hp,max_hp,tile_type,mined").eq("layer",activeMiningLayer).order("y").order("x"),
  supabase.from("mining_world_maps").select("layer,cycle_id,reset_at").eq("layer",activeMiningLayer).maybeSingle(),
  supabase.from("mining_world_stats").select("total_hits,gems").eq("user_id",state.user.id).maybeSingle(),
  supabase.rpc("get_mining_leaderboard"),
  supabase.from("mining_pickaxe_upgrades").select("level").eq("user_id",state.user.id).maybeSingle(),
  supabase.rpc("get_mining_player_positions",{p_layer:activeMiningLayer})
 ]);
 if(petsRes.error||tilesRes.error||mapsRes.error||statsRes.error||pickaxeRes.error){
  shell('<div class="container"><div class="empty">挖掘基地讀取失敗：'+esc(petsRes.error?.message||tilesRes.error?.message||mapsRes.error?.message||statsRes.error?.message)+'</div></div>');return;
 }
 const rows=petsRes.data||[],stats=statsRes.data||{total_hits:0,gems:0},hits=Number(stats.total_hits||0);
 const pickaxeLevel=Number(pickaxeRes.data?.level||0);
 miningCooldownMs=miningPickaxeCooldowns[pickaxeLevel]||3000;
 miningNextMineAt=0;
 const bestPetTail=rows.reduce((best,p)=>Math.max(best,Number(p.tail)||0),0);
 const today=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Taipei"});
 const dayDiff=(from,to)=>Math.max(0,Math.round((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000));
 const pending=rows.reduce((sum,p)=>sum+dayDiff(p.last_collected_date,today)*Number(p.daily_income),0);
 const daily=rows.reduce((sum,p)=>sum+Number(p.daily_income),0);
 const unlocked=miningLayers.filter(l=>hits>=l.unlock);
 if(!unlocked.some(l=>l.layer===activeMiningLayer))activeMiningLayer=1;
 const layer= miningLayers.find(l=>l.layer===activeMiningLayer);
 const leaderboard=leaderRes.data||[];
 shell(`<div class="container mining-container">
  <section class="mining-hero"><div class="eyebrow">MINING BASE</div><h1>⛏️ 挖掘基地</h1><p>在共同地下礦區自由選擇位置挖掘。所有玩家看到同一張地圖，挖開的位置會即時同步。</p><div class="mining-stats"><div><small>累積挖掘</small><strong id="mining-hit-count">${fmt(hits)} 次</strong></div><div><small>寶石收藏</small><strong>✨ <span id="mining-gem-count">${fmt(stats.gems)}</span></strong></div><div><small>寵物每日收益</small><strong>💎 ${fmt(daily)}</strong></div></div><div class="mining-personal-income"><span>寵物待領取收益</span><b>💎 ${fmt(pending)}</b><button class="btn mining-collect" id="collect-mining" ${pending<=0?"disabled":""}>領取</button></div></section>
  <section class="panel mining-map-panel"><div class="section-head"><div><h2>🗺️ 地下礦區</h2><p>使用方向鍵移動角色，面向岩石時按下挖掘開路。</p></div><span class="tag">多人共用礦層</span></div>
   <div class="mine-layer-tabs">${miningLayerTabsMarkup(hits)}</div>
   <div class="mining-current-tool">目前使用：<strong>${miningPickaxeNames[pickaxeLevel]||"木鎬"}</strong><span>每次傷害 ${miningPickaxeDamage[pickaxeLevel]||1}</span><a href="#" data-page="shop">升級鎬子</a></div>
   <div class="mine-map-title"><strong>${layer.name}</strong><span>⛏️ <span id="mining-map-total">${fmt(hits)}</span> 次總挖掘</span></div>
   <div id="mining-map">${miningMapMarkup(tilesRes.data||[],activeMiningLayer,hits,mapsRes.data?.reset_at,playersRes.data||[])}</div>
   <div class="mine-controls"><div class="mine-dpad"><button type="button" data-move-dir="up" aria-label="向上">▲</button><button type="button" data-move-dir="left" aria-label="向左">◀</button><button type="button" data-move-dir="down" aria-label="向下">▼</button><button type="button" data-move-dir="right" aria-label="向右">▶</button></div><button type="button" class="btn mine-action" id="mine-action">⛏️ 挖掘</button><span class="mine-countdown" id="mine-countdown" aria-live="off">可挖掘</span><span class="mine-key-hint">長按「挖掘」可連續敲擊・鍵盤 WASD／方向鍵移動</span></div>
   <div class="mine-map-legend"><span><i class="legend-rock"></i>未挖掘</span><span><i class="legend-dug"></i>已挖開</span><span>💎 鑽石格</span><span>✨ 寶石格</span></div>
   <p class="mine-note">普通石塊挖開可獲得鑽石；特殊鑽石格獎勵更多，稀有寶石格可直接獲得寶石。整層 80 格挖完後，45 秒後生成新地圖。</p>
  </section>
  <section class="panel"><div class="section-head"><div><h2>🏆 挖掘貢獻排行榜</h2><p>依累積挖掘次數排名</p></div></div><div class="list mining-leaderboard">${leaderboard.map((p,i)=>`<div class="record"><div><strong>${i+1}. ${esc(p.display_name||"玩家")}</strong></div><b>${fmt(p.total_hits)} 次</b></div>`).join("")||'<div class="empty">目前還沒有挖掘紀錄</div>'}</div></section>
  <section class="panel"><div class="section-head"><div><h2>🎒 我的挖掘寵物</h2><p>每隻寵物獨立累積收益；挖礦技能以最高尾數寵物為準，不重複疊加</p></div></div><div class="mining-pets">${rows.map(p=>`<article class="mining-pet tail-${p.tail}"><div class="mining-pet-icon">${"🦊".repeat(Math.min(p.tail,3))}</div><div><strong>${["","一尾","二尾","三尾","四尾","五尾","六尾","七尾","八尾","九尾"][p.tail]}</strong><p>每日 +💎 ${fmt(p.daily_income)}</p><small class="mining-pet-skill">技能：${miningPetSkillText[p.tail]||"無"}${Number(p.tail)===bestPetTail?' · 生效中':''}</small><small>已累積 ${dayDiff(p.last_collected_date,today)} 天</small></div></article>`).join("")||'<div class="empty">目前還沒有挖掘寵物，先孵化一顆狩獵蛋吧！</div>'}</div></section>
 </div>`);
 startMiningCountdown();
 if(!miningRealtimeChannel){
  miningRealtimeChannel=supabase.channel("shared-mining-map",{config:{presence:{key:state.user.id}}})
   .on("postgres_changes",{event:"*",schema:"public",table:"mining_world_tiles"},()=>refreshMiningWorld())
   .on("postgres_changes",{event:"*",schema:"public",table:"mining_world_maps"},()=>refreshMiningWorld())
   .on("postgres_changes",{event:"*",schema:"public",table:"mining_player_positions"},()=>refreshMiningWorld())
   .on("postgres_changes",{event:"*",schema:"public",table:"mining_world_stats",filter:"user_id=eq."+state.user.id},()=>refreshMiningWorld())
   .on("presence",{event:"sync"},()=>{const all=miningRealtimeChannel.presenceState();miningRemotePlayers=Object.values(all).flat().filter(p=>p.user_id!==state.user.id);renderRemoteMiningPlayers()})
   .subscribe(async status=>{if(status==="SUBSCRIBED")await trackMiningPosition(true)});
 }
 if(!miningRefreshTimer)miningRefreshTimer=setInterval(async()=>{if(state.page!=="mining")return;try{await supabase.rpc("set_mining_player_position",{p_layer:activeMiningLayer,p_x:miningPlayer.x,p_y:miningPlayer.y,p_direction:miningPlayer.dir})}catch{}refreshMiningWorld()},8000);
}
async function inventoryPage(){
  const {data:items,error}=await supabase.from("shop_inventory").select("id,product_name,purchased_at,used_at").eq("user_id",state.user.id).order("purchased_at",{ascending:false}).limit(200);
  if(error){shell('<div class="container"><div class="empty">背包讀取失敗：'+esc(error.message)+'</div></div>');return}
  const available=(items||[]).filter(x=>!x.used_at),used=(items||[]).filter(x=>x.used_at);
  shell(`<div class="container"><div class="section-head"><div><h2>🎒 玩家背包</h2><p>可使用道具：${available.length} 件</p></div></div>
  <div class="inventory-grid">${available.map(x=>`<button class="inventory-item" data-inventory-id="${x.id}"><span class="inventory-emoji">🎁</span><strong>${esc(x.product_name)}</strong><small>點擊查看</small></button>`).join("")||'<div class="empty">背包目前沒有可使用的道具</div>'}</div>
  <div class="section-head"><div><h2>已使用</h2><p>已使用的道具不會再次出現在背包</p></div></div>
  <div class="list">${used.map(x=>`<div class="record"><div><strong>${esc(x.product_name)}</strong><p class="muted">使用時間：${new Date(x.used_at).toLocaleString("zh-TW")}</p></div><span class="tag">已使用</span></div>`).join("")||'<div class="empty">尚無使用紀錄</div>'}</div></div>`);
}
function showInventoryModal(id,name){
  document.querySelector("#inventory-modal")?.remove();
  const modal=document.createElement("div");modal.className="credential-overlay";modal.id="inventory-modal";
  modal.innerHTML=`<div class="credential-card"><h2>🎁 ${esc(name)}</h2><p>確定要使用這件道具嗎？使用後會從背包移除，並留下管理員可查看的使用紀錄。</p><div class="member-actions"><button class="btn" data-use-inventory="${id}">使用</button><button class="btn secondary" id="inventory-cancel">取消</button></div></div>`;
  document.body.appendChild(modal);
}
function rankPage(){state.page=isAdmin()?"admin":"home";render()}
function adminPage(){
  if(!isAdmin()){state.page="home";home();return}
  shell(`<div class="container admin-container">
  <header class="admin-hero"><div><span class="eyebrow">CONTROL CENTER</span><h1>管理員控制台</h1><p>集中管理社群公告、任務與玩家帳號</p></div><span class="admin-badge">ADMIN</span></header>
  <div class="admin-dashboard">
    <section class="admin-section admin-card"><div class="admin-card-head"><span class="admin-icon">📢</span><div><h3>發布公告</h3><p>向所有玩家發布最新消息</p></div></div><form id="announcement-form" class="form"><div class="field"><label>公告標題</label><input name="title" maxlength="80" required placeholder="輸入公告標題"></div><div class="field"><label>公告內容</label><textarea name="body" required placeholder="輸入公告內容"></textarea></div><button class="btn">發布公告</button></form></section>
    <section class="admin-section admin-card"><div class="admin-card-head"><span class="admin-icon">☑️</span><div><h3>建立任務</h3><p>設定玩家可完成的每日或每週任務</p></div></div><form id="task-form" class="form"><div class="field"><label>任務名稱</label><input name="name" required placeholder="輸入任務名稱"></div><div class="field"><label>任務週期</label><select name="period"><option value="daily">每日</option><option value="weekly">每週</option></select></div><div class="field"><label>任務說明</label><input name="description" placeholder="簡短說明任務內容"></div><div class="form two"><div class="field"><label>鑽石獎勵 💎</label><input name="reward_points" type="number" min="0" value="10"></div><div class="field"><label>完成目標次數</label><input name="target_count" type="number" min="1" value="1"></div></div><button class="btn">建立任務</button></form></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">🧩</span><div><h3>手動更新任務進度</h3><p>指定玩家並調整任務完成次數</p></div></div><form id="progress-form" class="form admin-progress-form"><div class="field"><label>選擇玩家</label><select name="user_id" required><option value="">請選擇已通過審核的玩家</option></select></div><div class="field"><label>選擇任務</label><select name="task_id" required>${state.tasks.filter(t=>t.task_type!=="login_milestone").map(t=>'<option value="'+t.id+'">'+esc(t.name)+'（獎勵 💎 '+fmt(t.reward_points)+'）</option>').join("")}</select></div><button class="btn" type="submit">標記完成並發放鑽石</button></form></section>
    <section class="admin-section admin-focus admin-wide"><div class="admin-title"><div><span class="eyebrow">MEMBER CONTROL</span><h3>👥 玩家管理中心</h3><p>審核新加入申請、管理現有玩家帳號</p></div><span class="admin-badge">管理員專用</span></div><div class="admin-member-grid"><div class="admin-subsection"><h4>🕒 待審核加入申請</h4><div id="pending-player-list" class="list">讀取中…</div></div><div class="admin-subsection"><h4>👥 全部玩家帳號</h4><div id="player-list" class="list">讀取中…</div></div></div></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">🟢</span><div><h3>玩家在線狀況</h3><p>110 秒內有心跳視為在線，每 40 秒更新；統計進入次數與累積遊玩時間</p></div><span class="tag" id="admin-online-count">讀取中</span></div><div id="admin-online-list" class="list"><div class="empty">正在讀取在線玩家…</div></div></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">🎁</span><div><h3>發放玩家獎勵</h3><p>選擇玩家後，直接發放鑽石、挖掘寵物或背包道具</p></div></div><form id="admin-reward-form" class="form"><div class="field"><label>選擇玩家</label><select name="user_id" required><option value="">請選擇玩家</option><option value="__admin__">👑 管理員帳號</option><option value="__all_players__">👥 全部玩家（已通過審核）</option></select></div><div class="field"><label>獎勵類型</label><select name="reward_type" id="admin-reward-type"><option value="diamonds">鑽石</option><option value="mining_pet">九尾挖掘寵物</option><option value="item">背包道具</option></select></div><div class="field" id="reward-amount-field"><label>鑽石數量</label><input name="amount" type="number" min="1" max="1000000" step="1" value="100" required></div><div class="field" id="reward-tail-field" hidden><label>挖掘寵物尾數</label><select name="tail"><option value="1">一尾</option><option value="2">二尾</option><option value="3">三尾</option><option value="4">四尾</option><option value="5">五尾</option><option value="6">六尾</option><option value="7">七尾</option><option value="8">八尾</option><option value="9">九尾</option></select></div><div class="field" id="reward-item-field" hidden><label>道具名稱</label><input name="item_name" maxlength="80" placeholder="輸入要放進玩家背包的道具名稱"></div><button class="btn" type="submit">確認發放</button></form><div class="admin-subsection"><h4>最近發放紀錄</h4><div id="admin-reward-log" class="list">讀取中…</div></div></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">💎</span><div><h3>鑽石商城管理</h3><p>新增商品、調整價格與庫存、管理上架狀態</p></div></div><form id="shop-product-form" class="form"><input type="hidden" name="product_id"><div class="form two"><div class="field"><label>商品名稱</label><input name="name" maxlength="80" required placeholder="輸入商品名稱"></div><div class="field"><label>鑽石價格</label><input name="price" type="number" min="0" step="1" required value="10"></div></div><div class="field"><label>商品說明</label><textarea name="description" maxlength="500" placeholder="說明商品內容"></textarea></div><div class="field"><label>庫存（留空代表不限量）</label><input name="stock" type="number" min="0" step="1" placeholder="例如 20"></div><button class="btn" type="submit">新增商品</button><button class="btn secondary" type="button" id="shop-product-cancel" hidden>取消編輯</button></form><div id="admin-shop-list" class="list" style="margin-top:16px">讀取中…</div></section>

    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">📊</span><div><h3>商城購買統計</h3><p>各商品購買人數與玩家名單（依玩家去重）</p></div></div><div id="admin-shop-stats" class="list">讀取中…</div></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">🔔</span><div><h3>背包道具使用通知</h3><p>玩家使用道具後，這裡會留下玩家、道具及時間</p></div></div><div id="admin-item-use-log" class="list">讀取中…</div></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">📅</span><div><h3>玩家每日簽到紀錄</h3><p>查看玩家簽到日期、累積天數及領取鑽石</p></div></div><div id="admin-daily-checkins" class="list">讀取中…</div></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">🏆</span><div><h3>鑽石排行榜</h3><p>僅管理員可查看目前鑽石前 10 名</p></div></div><div id="admin-diamond-leaderboard" class="list"><div class="empty">讀取中…</div></div></section>
    <section class="admin-section admin-card admin-wide"><div class="admin-card-head"><span class="admin-icon">🗂️</span><div><h3>已發布公告</h3><p>管理目前顯示中的公告</p></div></div><div class="list admin-announcement-list">${state.announcements.map(a=>'<div class="record"><div><strong>'+esc(a.title)+'</strong><p>'+esc(a.body)+'</p></div><button class="btn secondary" data-hide-announcement="'+a.id+'">下架</button></div>').join("")||'<p class="hint">目前沒有公告</p>'}</div></section>
  </div></div>`);
  loadAdminPlayers();
  loadAdminPresence();
  loadAdminRewardLogs();
  if(adminPresenceTimer)clearInterval(adminPresenceTimer);
  adminPresenceTimer=setInterval(loadAdminPresence,40000);
  loadAdminShopProducts();
  loadAdminShopStats();
  loadAdminItemUses();
  loadAdminDailyCheckins();
  loadAdminDiamondLeaderboard();
  makeAdminSectionsCollapsible();
  syncAdminRewardFields();
}
function makeAdminSectionsCollapsible(){
  const dashboard=document.querySelector(".admin-dashboard");
  if(!dashboard)return;
  dashboard.querySelectorAll(":scope > .admin-section").forEach(section=>{
    if(section.dataset.collapsible==="true")return;
    const header=section.querySelector(":scope > .admin-card-head, :scope > .admin-title");
    if(!header)return;
    const details=document.createElement("details");
    details.className=section.className+" admin-collapsible";
    details.dataset.collapsible="true";
    const summary=document.createElement("summary");
    summary.className="admin-collapse-summary";
    const content=document.createElement("div");
    content.className="admin-collapse-content";
    summary.appendChild(header.cloneNode(true));
    [...section.children].forEach(child=>{if(child!==header)content.appendChild(child)});
    details.append(summary,content);
    section.replaceWith(details);
  });
  if(dashboard.dataset.grouped==="true")return;
  const groups=[
    {id:"community",label:"📢 社群與任務",desc:"公告發布、任務建立與進度調整",selectors:["#announcement-form","#task-form","#progress-form",".admin-announcement-list"]},
    {id:"players",label:"👥 玩家管理",desc:"在線狀況、審核申請、發放獎勵與管理玩家",selectors:["#admin-online-list","#pending-player-list","#player-list","#admin-reward-form","#admin-reward-log"]},
    {id:"shop",label:"💎 商城管理",desc:"商品設定、購買統計與道具使用紀錄",selectors:["#shop-product-form","#admin-shop-stats","#admin-item-use-log"]},
    {id:"records",label:"📊 紀錄與排行榜",desc:"每日簽到紀錄、鑽石前 10 名",selectors:["#admin-daily-checkins","#admin-diamond-leaderboard"]}
  ];
  const tabs=document.createElement("div");
  tabs.className="admin-tabs";
  tabs.setAttribute("role","tablist");
  const panels=new Map();
  groups.forEach((group,index)=>{
    const panel=document.createElement("section");
    panel.className="admin-tab-panel";
    panel.dataset.adminPanel=group.id;
    panel.hidden=index!==0;
    panel.innerHTML='<div class="admin-group-intro"><strong>'+group.label+'</strong><span>'+group.desc+'</span></div>';
    group.selectors.forEach(selector=>{
      const target=dashboard.querySelector(selector);
      const section=target?.closest(".admin-collapsible");
      if(section&&section.parentElement===dashboard)panel.appendChild(section);
    });
    panels.set(group.id,panel);
    const button=document.createElement("button");
    button.type="button";
    button.className="admin-tab"+(index===0?" active":"");
    button.dataset.adminTab=group.id;
    button.setAttribute("role","tab");
    button.setAttribute("aria-selected",index===0?"true":"false");
    button.textContent=group.label;
    tabs.appendChild(button);
  });
  dashboard.before(tabs);
  panels.forEach(panel=>dashboard.appendChild(panel));
  dashboard.classList.add("admin-dashboard-grouped");
  dashboard.dataset.grouped="true";
  tabs.addEventListener("click",event=>{
    const button=event.target.closest("[data-admin-tab]");
    if(!button)return;
    tabs.querySelectorAll(".admin-tab").forEach(tab=>{
      const active=tab===button;
      tab.classList.toggle("active",active);
      tab.setAttribute("aria-selected",active?"true":"false");
    });
    panels.forEach((panel,id)=>{panel.hidden=id!==button.dataset.adminTab});
  });
}
async function loadAdminDiamondLeaderboard(){
  const box=$("#admin-diamond-leaderboard");if(!box||!isAdmin())return;
  const {data,error}=await supabase.from("profiles").select("display_name,score").eq("approval_status","approved").neq("role","admin").order("score",{ascending:false}).limit(10);
  if(error){box.innerHTML='<div class="empty">排行榜讀取失敗：'+esc(error.message)+'</div>';return}
  box.innerHTML=(data||[]).map((p,i)=>'<div class="record admin-rank-row"><div class="row" style="justify-content:flex-start"><span class="tag">#'+(i+1)+'</span><strong>'+esc(p.display_name||"未命名玩家")+'</strong></div><strong>💎 '+fmt(p.score)+'</strong></div>').join("")||'<div class="empty">目前沒有排行榜資料</div>';
}
async function loadAdminDailyCheckins(){
  const target=$("#admin-daily-checkins");if(!target||!isAdmin())return;
  const {data:records,error}=await supabase.from("daily_checkins").select("user_id,checkin_date,day_number,reward_points,created_at").order("created_at",{ascending:false}).limit(200);
  if(error){target.innerHTML='<div class="empty">簽到紀錄讀取失敗：'+esc(error.message)+'</div>';return}
  if(!records?.length){target.innerHTML='<div class="empty">目前還沒有玩家簽到紀錄</div>';return}
  const ids=[...new Set(records.map(x=>x.user_id))];
  const {data:players, error:playerError}=await supabase.from("profiles").select("user_id,display_name").in("user_id",ids);
  if(playerError){target.innerHTML='<div class="empty">玩家名稱讀取失敗：'+esc(playerError.message)+'</div>';return}
  const names=new Map((players||[]).map(p=>[p.user_id,p.display_name]));
  target.innerHTML=records.map(x=>'<div class="record"><div><strong>'+esc(names.get(x.user_id)||"未知玩家")+'</strong><p class="muted">第 '+x.day_number+' 天 · '+esc(x.checkin_date)+'</p></div><b>+💎 '+fmt(x.reward_points)+'</b></div>').join("");
}
async function loadAdminShopProducts(){
  const box=$("#admin-shop-list");if(!box||!isAdmin())return;
  const {data,error}=await supabase.from("shop_products").select("id,name,description,price,stock,active,sort_order").order("sort_order");
  if(error){box.innerHTML='<p class="error">'+esc(error.message)+'</p>';return}
  box.innerHTML=(data||[]).map(p=>`<div class="record shop-admin-record"><div><strong>${esc(p.name)}</strong><p>💎 ${fmt(p.price)} · ${p.stock===null?"不限庫存":"庫存 "+fmt(p.stock)} · ${p.active?"上架中":"已下架"}</p></div><div class="member-actions"><button class="btn secondary" data-edit-shop="${p.id}">編輯</button><button class="btn secondary" data-toggle-shop="${p.id}" data-active="${p.active}">${p.active?"下架":"上架"}</button><button class="btn danger" data-delete-shop="${p.id}">刪除</button></div></div>`).join("")||'<p class="hint">尚未建立商品。</p>';
}

async function loadAdminShopStats(){
  const box=$("#admin-shop-stats");if(!box||!isAdmin())return;
  const [{data:purchases,error:pError},{data:players,error:uError}]=await Promise.all([
    supabase.from("shop_purchases").select("id,product_name,user_id,price_paid,created_at").eq("source","shop").order("created_at",{ascending:false}).limit(1000),
    supabase.from("profiles").select("user_id,display_name")
  ]);
  if(pError||uError){box.innerHTML='<p class="error">'+esc(pError?.message||uError?.message)+'</p>';return}
  const names=new Map((players||[]).map(p=>[p.user_id,p.display_name]));
  const groups=new Map();
  for(const p of purchases||[]){if(!groups.has(p.product_name))groups.set(p.product_name,new Map());const g=groups.get(p.product_name);if(!g.has(p.user_id))g.set(p.user_id,{name:names.get(p.user_id)||"未知玩家",last:p.created_at});}
  box.innerHTML=[...groups.entries()].map(([product,users])=>'<div class="record inventory-stat"><div><strong>'+esc(product)+'</strong><p>購買人數：'+users.size+' 人</p><p class="muted">'+[...users.values()].map(u=>esc(u.name)).join("、")+'</p></div><span class="tag">'+users.size+' 人</span></div>').join("")||'<p class="hint">目前尚無購買紀錄。</p>';
}
async function loadAdminItemUses(){
  const box=$("#admin-item-use-log");if(!box||!isAdmin())return;
  const [{data:items,error:iError},{data:players,error:pError}]=await Promise.all([
    supabase.from("shop_inventory").select("id,user_id,product_name,used_at").not("used_at","is",null).order("used_at",{ascending:false}).limit(200),
    supabase.from("profiles").select("user_id,display_name")
  ]);
  if(iError||pError){box.innerHTML='<p class="error">'+esc(iError?.message||pError?.message)+'</p>';return}
  const names=new Map((players||[]).map(p=>[p.user_id,p.display_name]));
  box.innerHTML=(items||[]).map(x=>'<div class="record"><div><strong>'+esc(names.get(x.user_id)||"未知玩家")+' 使用了 '+esc(x.product_name)+'</strong><p class="muted">'+new Date(x.used_at).toLocaleString("zh-TW")+'</p></div><span class="tag">已使用</span></div>').join("")||'<p class="hint">目前沒有道具使用紀錄。</p>';
}
async function startPresenceHeartbeat(){
  if(presenceHeartbeatTimer)clearInterval(presenceHeartbeatTimer);
  const beat=async()=>{
    if(!state.user||!state.profile||state.profile.approval_status!=="approved")return;
    const {error}=await supabase.rpc("update_player_presence",{p_session_id:presenceSessionId});
    if(error)console.warn("在線狀態更新失敗：",error.message);
  };
  await beat();
  presenceHeartbeatTimer=setInterval(beat,40000);
}
async function loadAdminPresence(){
  const box=$("#admin-online-list"),count=$("#admin-online-count");
  if(!box||!isAdmin())return;
  const {data:rows,error}=await supabase.rpc("admin_list_online_players");
  if(error){box.innerHTML='<p class="error">在線狀況讀取失敗：'+esc(error.message)+'</p>';if(count)count.textContent="讀取失敗";return}
  const online=rows||[];
  if(count)count.textContent="在線 "+online.length+" 人";
  if(!online.length){box.innerHTML='<div class="empty">目前沒有在線玩家</div>';return}
  box.innerHTML=online.map(x=>{
    const seconds=Math.max(0,Math.floor((Date.now()-Date.parse(x.last_seen))/1000));
    const total=Math.max(0,Number(x.total_play_seconds)||0),hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60);
    return '<div class="record online-record"><div><strong><span class="online-dot"></span>'+esc(x.display_name||"未知玩家")+'</strong><p>最近活動：'+(seconds<5?"剛剛":seconds+" 秒前")+'</p><p class="muted">累積遊玩：'+(hours?hours+" 小時 ":"")+minutes+' 分鐘 · 進入 '+fmt(x.session_count)+' 次</p></div><span class="tag online-tag">在線</span></div>';
  }).join("");
}
async function loadAdminRewardLogs(){
  const box=$("#admin-reward-log");if(!box||!isAdmin())return;
  const {data:logs,error}=await supabase.rpc("admin_get_reward_logs");
  if(error){box.innerHTML='<p class="error">發放紀錄讀取失敗：'+esc(error.message)+'</p>';return}
  if(!logs?.length){box.innerHTML='<p class="hint">目前還沒有發放紀錄。</p>';return}
  const ids=[...new Set(logs.map(x=>x.user_id))];
  const {data:players,error:playerError}=await supabase.from("profiles").select("user_id,display_name").in("user_id",ids);
  if(playerError){box.innerHTML='<p class="error">'+esc(playerError.message)+'</p>';return}
  const names=new Map((players||[]).map(p=>[p.user_id,p.display_name]));
  box.innerHTML=logs.map(x=>'<div class="record"><div><strong>'+esc(names.get(x.user_id)||"未知玩家")+' · '+esc(x.description)+'</strong><p>'+new Date(x.created_at).toLocaleString("zh-TW")+'</p></div><span class="tag">已發放</span></div>').join("");
}
async function loadAdminPlayers(){
  const box=$("#player-list"),pendingBox=$("#pending-player-list");if(!box||!pendingBox)return;
  const {data,error}=await supabase.from("profiles").select("user_id,display_name,account_id,score,role,approval_status").order("created_at",{ascending:false}).limit(200);
  if(error){box.innerHTML='<p class="error">'+esc(error.message)+'</p>';pendingBox.innerHTML="無法讀取";return}
  const rows=data||[],pending=rows.filter(p=>p.role!=="admin"&&p.approval_status==="pending");state.adminPlayers=rows.filter(p=>p.role==="player"&&p.approval_status==="approved");const progressPlayer=$("#progress-form select[name=user_id]");if(progressPlayer){const current=progressPlayer.value;progressPlayer.innerHTML='<option value="">請選擇已通過審核的玩家</option>'+state.adminPlayers.map(p=>'<option value="'+esc(p.user_id)+'">'+esc(p.display_name)+'（💎 '+fmt(p.score)+'）</option>').join("");if(state.adminPlayers.some(p=>p.user_id===current))progressPlayer.value=current;}
  const rewardPlayer=$("#admin-reward-form select[name=user_id]");if(rewardPlayer){const currentReward=rewardPlayer.value;rewardPlayer.innerHTML='<option value="">請選擇玩家</option><option value="__admin__">👑 管理員帳號</option><option value="__all_players__">👥 全部玩家（已通過審核）</option>'+state.adminPlayers.map(p=>'<option value="'+esc(p.user_id)+'">'+esc(p.display_name)+'（💎 '+fmt(p.score)+'）</option>').join("");if(currentReward==="__admin__"||currentReward==="__all_players__"||state.adminPlayers.some(p=>p.user_id===currentReward))rewardPlayer.value=currentReward;}
  pendingBox.innerHTML=pending.map(p=>`<div class="record member-record"><div><strong>${esc(p.display_name)}</strong><p>ID：${esc(p.account_id||"未設定")} · 申請審核中</p></div><div class="member-actions"><button class="btn" data-approve-player="${esc(p.user_id)}">批准加入</button><button class="btn secondary" data-reject-player="${esc(p.user_id)}">拒絕</button></div></div>`).join("")||'<p class="hint">目前沒有待審核申請。</p>';
  box.innerHTML=rows.filter(p=>p.role!=="admin").map(p=>`<div class="record member-record"><div><strong>${esc(p.display_name)}</strong><p>ID：${esc(p.account_id||"未設定")} · 💎 ${fmt(p.score)} · ${p.approval_status==="approved"?"已通過":p.approval_status==="rejected"?"未通過":"待審核"}</p></div><div class="member-actions"><button class="btn secondary" data-copy="${esc(p.user_id)}">複製 UUID</button><button class="btn danger" data-delete-player="${esc(p.user_id)}" data-player-name="${esc(p.display_name)}">刪除帳號</button></div></div>`).join("")||'<p class="hint">目前沒有玩家資料。</p>';
}
const formObj=f=>Object.fromEntries(new FormData(f).entries());
document.addEventListener("pointerdown",e=>{
 const button=e.target.closest("[data-move-dir]");if(!button||state.page!=="mining")return;
 skipMiningMoveClick=true;
 moveMiningPlayer(button.dataset.moveDir);
 if(miningMoveTimer)clearInterval(miningMoveTimer);
 miningMoveTimer=setInterval(()=>moveMiningPlayer(button.dataset.moveDir),120);
});
const stopMiningMove=()=>{if(miningMoveTimer){clearInterval(miningMoveTimer);miningMoveTimer=null}};
document.addEventListener("pointerup",stopMiningMove);
document.addEventListener("pointercancel",stopMiningMove);
document.addEventListener("pointerdown",e=>{
 const button=e.target.closest("#mine-action");if(!button||state.page!=="mining")return;
 skipMiningClick=true;
 mineInFront();
 if(miningHoldTimer)clearInterval(miningHoldTimer);
 miningHoldTimer=setInterval(()=>{if(Date.now()>=miningNextMineAt&&!miningPlayer.busy)mineInFront()},100);
});
const stopMiningHold=()=>{if(miningHoldTimer){clearInterval(miningHoldTimer);miningHoldTimer=null}};
document.addEventListener("pointerup",stopMiningHold);
document.addEventListener("pointercancel",stopMiningHold);
document.addEventListener("keydown",e=>{
 if(state.page!=="mining"||e.altKey||e.ctrlKey||e.metaKey)return;
 if(e.target.closest("input,textarea,select,[contenteditable=true]"))return;
 const key=e.key.toLowerCase(),dirs={arrowup:"up",w:"up",arrowdown:"down",s:"down",arrowleft:"left",a:"left",arrowright:"right",d:"right"};
 if(dirs[key]){e.preventDefault();if(!e.repeat||Date.now()-lastMiningKeyMoveAt>85){lastMiningKeyMoveAt=Date.now();moveMiningPlayer(dirs[key])}return}
 if(key===" "||key==="enter"){e.preventDefault();if(!e.repeat)mineInFront()}
});
document.addEventListener("click",async e=>{
  const auth=e.target.closest("[data-auth]");if(auth){const mode=auth.dataset.auth;if(mode==="admin")showAdminLogin();else showAuth(mode);return}
  const pg=e.target.closest("[data-page]");if(pg){state.page=pg.dataset.page;render();return}
  const oddsToggle=e.target.closest("[data-toggle-hunting-odds]");if(oddsToggle){const odds=oddsToggle.parentElement.parentElement.querySelector(".hunting-egg-odds-content");if(odds){odds.hidden=!odds.hidden;oddsToggle.setAttribute("aria-expanded",String(!odds.hidden));oddsToggle.textContent=odds.hidden?"機率":"收起"}return}
  const buyMining=e.target.closest("#buy-mining-egg");if(buyMining){if(!confirm("確定花費 200 鑽石孵化狩獵蛋？"))return;buyMining.disabled=true;try{const {data,error}=await supabase.rpc("buy_mining_egg");if(error)throw error;toast("孵化成功！獲得 "+["","一尾","二尾","三尾","四尾","五尾","六尾","七尾","八尾","九尾"][data.tail]+"，每日 +"+data.daily_income+" 鑽石");await loadApp();state.page="mining";await miningPage()}catch(error){toast(error.message||"孵化失敗");buyMining.disabled=false}return}
  const buyPickaxe=e.target.closest("[data-buy-pickaxe]");if(buyPickaxe){const level=Number(buyPickaxe.dataset.buyPickaxe);const prices=[0,300,800,1800,4000];if(!confirm(`確定花費 ${fmt(prices[level])} 鑽石購買並裝備這把鎬子？`))return;buyPickaxe.disabled=true;try{const {data,error}=await supabase.rpc("buy_mining_pickaxe",{p_level:level});if(error)throw error;toast("升級成功！已裝備新鎬子");await loadApp();state.page="shop";await shopPage()}catch(error){toast(error.message||"購買鎬子失敗");buyPickaxe.disabled=false}return}
  const collectMining=e.target.closest("#collect-mining");if(collectMining){collectMining.disabled=true;try{const {data,error}=await supabase.rpc("collect_mining_income");if(error)throw error;toast("領取成功！獲得 "+fmt(data.collected)+" 鑽石");await loadApp();state.page="mining";await miningPage()}catch(error){toast(error.message||"領取失敗");collectMining.disabled=false}return}
  const layerTab=e.target.closest("[data-mine-layer-tab]");if(layerTab){activeMiningLayer=Number(layerTab.dataset.mineLayerTab);miningPlayer.x=0.15;miningPlayer.y=3.5;miningPlayer.dir="right";await miningPage();await trackMiningPosition(true);return}
  const move=e.target.closest("[data-move-dir]");if(move){if(skipMiningMoveClick){skipMiningMoveClick=false;return}moveMiningPlayer(move.dataset.moveDir);return}
  if(e.target.closest("#mine-action")){if(skipMiningClick){skipMiningClick=false;return}await mineInFront();return}

  const copy=e.target.closest("[data-copy]");if(copy){await navigator.clipboard.writeText(copy.dataset.copy);toast("已複製");return}
  const inventory=e.target.closest("[data-inventory-id]");if(inventory){const {data,error}=await supabase.from("shop_inventory").select("id,product_name,used_at").eq("id",inventory.dataset.inventoryId).eq("user_id",state.user.id).single();if(error||data?.used_at){toast("這件道具目前無法使用");return}showInventoryModal(data.id,data.product_name);return}
  const useItem=e.target.closest("[data-use-inventory]");if(useItem){useItem.disabled=true;try{const {data,error}=await supabase.rpc("use_shop_inventory_item",{p_inventory_id:useItem.dataset.useInventory});if(error)throw error;document.querySelector("#inventory-modal")?.remove();toast("已使用："+data.product_name);await home()}catch(error){toast(error.message||"使用失敗");useItem.disabled=false}return}
  if(e.target.closest("#inventory-cancel")){document.querySelector("#inventory-modal")?.remove();return}
  const buy=e.target.closest("[data-buy-shop]");
  if(buy){if(!confirm("確定使用鑽石兌換這項商品？"))return;buy.disabled=true;try{const {data,error}=await supabase.rpc("buy_shop_product",{p_product_id:buy.dataset.buyShop});if(error)throw error;toast("兌換成功，已扣除 "+fmt(data.price_paid)+" 鑽石");await loadApp();state.page="shop";await shopPage()}catch(error){toast(error.message||"兌換失敗");buy.disabled=false}return}
  const editShop=e.target.closest("[data-edit-shop]");
  if(editShop&&isAdmin()){const {data,error}=await supabase.from("shop_products").select("*").eq("id",editShop.dataset.editShop).single();if(error){toast(error.message);return}const f=$("#shop-product-form");f.elements.product_id.value=data.id;f.elements.name.value=data.name;f.elements.price.value=data.price;f.elements.description.value=data.description||"";f.elements.stock.value=data.stock??"";f.querySelector('button[type="submit"]').textContent="儲存商品修改";$("#shop-product-cancel").hidden=false;f.scrollIntoView({behavior:"smooth",block:"center"});return}
  const toggleShop=e.target.closest("[data-toggle-shop]");
  if(toggleShop&&isAdmin()){toggleShop.disabled=true;const {error}=await supabase.from("shop_products").update({active:toggleShop.dataset.active!=="true"}).eq("id",toggleShop.dataset.toggleShop);toast(error?.message||"商品狀態已更新");await loadAdminShopProducts();return}
  const deleteShop=e.target.closest("[data-delete-shop]");
  if(deleteShop&&isAdmin()){if(!confirm("確定刪除此商品？既有購買紀錄會保留。"))return;deleteShop.disabled=true;const {error}=await supabase.from("shop_products").delete().eq("id",deleteShop.dataset.deleteShop);toast(error?.message||"商品已刪除");await loadAdminShopProducts();return}
  if(e.target.closest("#shop-product-cancel")){const f=$("#shop-product-form");f.reset();f.elements.product_id.value="";f.elements.price.value="10";f.querySelector('button[type="submit"]').textContent="新增商品";$("#shop-product-cancel").hidden=true;return}
  const approve=e.target.closest("[data-approve-player]");if(approve&&isAdmin()){approve.disabled=true;const {error}=await supabase.from("profiles").update({approval_status:"approved"}).eq("user_id",approve.dataset.approvePlayer);toast(error?.message||"已批准玩家加入");await loadAdminPlayers();return}
  const reject=e.target.closest("[data-reject-player]");if(reject&&isAdmin()){reject.disabled=true;const {error}=await supabase.from("profiles").update({approval_status:"rejected"}).eq("user_id",reject.dataset.rejectPlayer);toast(error?.message||"已拒絕加入申請");await loadAdminPlayers();return}
  const remove=e.target.closest("[data-delete-player]");if(remove&&isAdmin()){const playerName=remove.dataset.playerName||"這位玩家";if(!confirm("確定要永久刪除「"+playerName+"」的帳號及相關登入資料嗎？此操作無法復原。"))return;remove.disabled=true;try{const {data:{session}}=await supabase.auth.getSession();const response=await fetch(SUPABASE_URL+"/functions/v1/admin-delete-player",{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+session.access_token},body:JSON.stringify({user_id:remove.dataset.deletePlayer})});const result=await response.json().catch(()=>({error:"伺服器回應格式錯誤"}));if(!response.ok)throw new Error(result.error||"刪除失敗");toast("玩家帳號已刪除");await loadAdminPlayers()}catch(error){toast(error.message||"刪除失敗");remove.disabled=false}return}

  if(e.target.closest("#retry-startup")){location.reload();return}
  if(e.target.closest("#credentials-close")){document.querySelector(".credential-overlay")?.remove();return}
  if(e.target.closest("#logout")){if(presenceHeartbeatTimer){clearInterval(presenceHeartbeatTimer);presenceHeartbeatTimer=null}if(adminPresenceTimer){clearInterval(adminPresenceTimer);adminPresenceTimer=null}await supabase.auth.signOut();return}
  const dailyCheckin=e.target.closest("#daily-checkin");if(dailyCheckin){dailyCheckin.disabled=true;try{const {data,error}=await supabase.rpc("claim_daily_checkin");if(error)throw error;toast("第 "+data.day_number+" 天簽到成功，獲得 "+fmt(data.reward_points)+" 鑽石");await loadApp();state.page="tasks";await tasksPage()}catch(error){toast(error.message||"簽到失敗");dailyCheckin.disabled=false}return}
  const claim=e.target.closest("[data-claim]");if(claim){claim.disabled=true;const rpcName=claim.dataset.taskType==="login_milestone"?"claim_login_milestone":"claim_task_reward";const {error}=await supabase.rpc(rpcName,{p_task_id:claim.dataset.claim});if(error){toast(error.message);claim.disabled=false}else{toast("已取得鑽石");await loadApp();state.page="tasks";await tasksPage()}return}
  const hide=e.target.closest("[data-hide-announcement]");if(hide&&isAdmin()){const {error}=await supabase.from("announcements").update({active:false}).eq("id",hide.dataset.hideAnnouncement);toast(error?.message||"公告已下架");await loadApp();state.page="admin";adminPage();return}
});
function syncAdminRewardFields(){
  const form=$("#admin-reward-form");if(!form)return;
  const type=form.elements.reward_type.value;
  $("#reward-amount-field").hidden=type!=="diamonds";
  $("#reward-tail-field").hidden=type!=="mining_pet";
  $("#reward-item-field").hidden=type!=="item";
  form.elements.amount.required=type==="diamonds";
  form.elements.tail.required=type==="mining_pet";
  form.elements.item_name.required=type==="item";
}
document.addEventListener("change",e=>{
  if(e.target.id==="admin-reward-type")syncAdminRewardFields();
});
document.addEventListener("submit",async e=>{
  const f=e.target;
  if(f.id==="auth-form"){
    e.preventDefault();const v=formObj(f);const err=$("#auth-error");const btn=f.querySelector("button[type=submit]");btn.disabled=true;err.textContent="";
    try{
      if(state.authMode==="create"){
        const nickname=String(v.nickname||"").trim();if(!nickname)throw new Error("請輸入社群名字");
        const creds=await createPlayer(nickname);
        state.newCredentials=creds;
        const {error}=await supabase.auth.verifyOtp({token_hash:creds.token_hash,type:"magiclink"});
        if(error){state.newCredentials=null;throw error;}
      }else if(state.authMode==="login"){
        const id=String(v.login_code||"").trim();if(!id)throw new Error("請輸入玩家 ID 或管理員登入碼");
        const response=await fetch(SUPABASE_URL+"/functions/v1/login-player",{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+SUPABASE_KEY},body:JSON.stringify({login_code:id})});
        const result=await response.json().catch(()=>({error:"伺服器回應格式錯誤"}));
        if(!response.ok)throw new Error(result.error||"登入失敗");
        const {error}=await supabase.auth.verifyOtp({token_hash:result.token_hash,type:"magiclink"});
        if(error)throw new Error("登入失敗，請稍後再試");
      }else{
        const {error}=await supabase.auth.signInWithPassword({email:v.email,password:v.password});
        if(error)throw error;
      }
    }catch(error){err.textContent=error.message||"操作失敗"}finally{btn.disabled=false}
    return;
  }
  if(f.id==="shop-product-form"&&isAdmin()){
    e.preventDefault();const v=formObj(f);const payload={name:v.name.trim(),description:(v.description||"").trim(),price:Number(v.price),stock:v.stock===""?null:Number(v.stock),active:true};
    if(!payload.name||!Number.isSafeInteger(payload.price)||payload.price<0||(payload.stock!==null&&(!Number.isSafeInteger(payload.stock)||payload.stock<0))){toast("請檢查商品名稱、價格與庫存");return}
    const id=String(v.product_id||"").trim();const result=id?await supabase.from("shop_products").update(payload).eq("id",id):await supabase.from("shop_products").insert({...payload,code:"item-"+crypto.randomUUID()});
    if(result.error){toast(result.error.message);return}
    toast(id?"商品修改完成":"商品已新增");f.reset();f.elements.product_id.value="";f.elements.price.value="10";f.querySelector('button[type="submit"]').textContent="新增商品";$("#shop-product-cancel").hidden=true;await loadAdminShopProducts();await loadApp();state.page="admin";adminPage();return;
  }
  if(f.id==="announcement-form"&&isAdmin()){
    e.preventDefault();const v=formObj(f);const {error}=await supabase.from("announcements").insert({title:v.title.trim(),body:v.body.trim()});toast(error?.message||"公告已發布");await loadApp();state.page="admin";adminPage();return;
  }
  if(f.id==="task-form"&&isAdmin()){
    e.preventDefault();const v=formObj(f);const {error}=await supabase.from("tasks").insert({name:v.name.trim(),description:v.description,period:v.period,reward_points:Number(v.reward_points),target_count:Number(v.target_count),task_type:"manual"});toast(error?.message||"任務已建立");await loadApp();state.page="admin";adminPage();return;
  }
  if(f.id==="admin-reward-form"&&isAdmin()){
    e.preventDefault();const v=formObj(f);
    const target=v.user_id;
    if(!target){toast("請先選擇發放對象");return}
    const type=v.reward_type;
    if(type==="item"&&!String(v.item_name||"").trim()){toast("請輸入道具名稱");return}
    const description=type==="diamonds"?"鑽石 "+fmt(v.amount):type==="mining_pet"?["","一尾","二尾","三尾","四尾","五尾","六尾","七尾","八尾","九尾"][Number(v.tail)]+"挖掘寵物":"背包道具："+String(v.item_name||"").trim();
    const recipient=target==="__admin__"?"管理員帳號":target==="__all_players__"?"全部已通過審核玩家":(state.adminPlayers.find(p=>p.user_id===target)?.display_name||"指定玩家");
    if(target!=="__admin__"&&target!=="__all_players__"&&!state.adminPlayers.some(p=>p.user_id===target)){toast("玩家資料無效，請重新整理");return}
    const confirmText=target==="__all_players__"?"即將發放給全部 "+state.adminPlayers.length+" 位已通過審核玩家。\n\n每位玩家都會收到："+description+"\n\n確定繼續嗎？":"確定發放給「"+recipient+"」："+description+"？";
    if(!confirm(confirmText))return;
    const submit=f.querySelector('button[type="submit"]');submit.disabled=true;
    try{
      const {data,error}=await supabase.rpc("admin_grant_reward_to_target",{
        p_target:target,p_reward_type:type,p_amount:type==="diamonds"?Number(v.amount):0,
        p_tail:type==="mining_pet"?Number(v.tail):null,p_item_name:type==="item"?String(v.item_name).trim():null
      });
      if(error)throw error;
      toast(data.message||"發放完成");
      f.reset();syncAdminRewardFields();
      await loadAdminRewardLogs();await loadAdminPlayers();
    }catch(error){toast(error.message||"發放失敗")}finally{submit.disabled=false}
    return;
  }
  if(f.id==="progress-form"&&isAdmin()){
    e.preventDefault();const v=formObj(f);if(!v.user_id||!v.task_id){toast("請先選擇玩家與任務");return}const player=state.adminPlayers.find(p=>p.user_id===v.user_id);const task=state.tasks.find(t=>t.id===v.task_id);if(!player||!task){toast("玩家或任務資料無效，請重新整理");return}if(!confirm("確定將「"+player.display_name+"」的「"+task.name+"」標記為完成，並發放 "+fmt(task.reward_points)+" 鑽石嗎？"))return;const submit=f.querySelector('button[type="submit"]');submit.disabled=true;try{const {data,error}=await supabase.rpc("admin_complete_task_for_player",{p_task_id:v.task_id,p_user_id:v.user_id});if(error)throw error;toast(player.display_name+" 已完成任務，發放 "+fmt(data.reward_points)+" 鑽石");await loadApp();state.page="admin";}catch(error){toast(error.message||"更新失敗")}finally{submit.disabled=false}return;
  }
});
boot().catch(e=>shell('<div class="empty">啟動失敗：'+esc(e.message)+'</div>'));
