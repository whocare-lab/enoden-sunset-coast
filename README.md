# 江之電・夕陽海岸線（Three.js）

一列兩節編組的小型郊外電車，沿湘南海岸由東往西（稲村ヶ崎 → 七里ヶ浜 → 鎌倉高校前 → 腰越 → 江ノ島）無限循環行駛，背景是夕陽下的相模灣。
所有幾何、天空、海面、站名牌都由程式產生，不使用外部圖片、3D 模型或貼圖檔；Three.js 以 ES module 從 jsDelivr 載入固定版本 `three@0.160.0`，不需建置工具。

## 立即觀看

| | 連結 |
|---|---|
| ▶️ **互動 3D 網頁**（手機、電腦皆可；點畫面切換鏡頭，右下角開啟聲音） | **https://whocare-lab.github.io/enoden-sunset-coast/** |
| 🎬 **24 秒直式短片**（含背景音樂與音效） | **https://whocare-lab.github.io/enoden-sunset-coast/output/enoden-24s.mp4** |
| 🎓 **3D 場景製作技巧講解影片**（橫式 3 分 22 秒，簡報＋石頭哥旁白＋字幕） | **https://whocare-lab.github.io/enoden-sunset-coast/output/enoden-3d-tutorial.mp4** |
| 📱 **直式短片腳本預覽**（即時算出的 24 秒直式畫面循環播放；`scripts/record.mjs` 也用這個模式逐格錄成 MP4） | https://whocare-lab.github.io/enoden-sunset-coast/?reels=1 |

[![短片畫面：空拍、平交道、月台、車窗、側面跟拍](checks/stage5_video_frames.jpg)](https://whocare-lab.github.io/enoden-sunset-coast/output/enoden-24s.mp4)

> 小提醒：iPhone 若沒有聲音，請先點右下角「開啟聲音」，並把音量調大；影片播放器預設靜音時，點喇叭圖示即可。

## 開啟方式

| 網址參數 | 作用 |
|---|---|
| （無） | 一般模式：自動電影運鏡（每 6.6–8 秒切換、0.8 秒淡入淡出），點畫面切下一個鏡頭 |
| [`?reels=1`](https://whocare-lab.github.io/enoden-sunset-coast/?reels=1) | 24 秒直式腳本：一般瀏覽器開啟時等比縮放並循環預覽；錄影腳本呼叫 `window.seek(t)` 後改為逐格輸出 1080×1920 |
| `?t=秒數` | 凍結在指定時間（測試用） |
| `?cam=side\|crossing\|platform\|aerial\|window` | 強制某個鏡頭（測試用） |
| `?noauto=1` | 停用 fps 自動降級（測試用） |
| `?shadows=0`、`?dpr=1` | 關閉陰影／指定 pixelRatio（效能比較用） |

左上角 fps 預設隱藏，加上 `?debug=1` 可顯示，點一下縮小；右下角「開啟聲音」以 Web Audio 合成平交道警鈴、行駛節奏聲與海浪聲（預設靜音）。

## 檔案

```
index.html, style.css
js/main.js       render(t) 主迴圈、UI、fps 監測與自動降級
js/route.js      封閉 CatmullRomCurve3 路線＋依弧長積分的時刻表（進站減速、停靠 2 秒、出站加速）
js/director.js   鏡頭排程（決定性）、五種鏡頭、淡入淡出、點擊切換、錄影腳本
js/world.js      天空／海面 shader、霧、地形、江ノ島與富士山剪影、光源
js/track.js      道床、枕木、鐵軌、架空線、電線桿、圍欄、國道、護欄、隧道口
js/train.js      電車（含車窗視角用內裝）
js/stations.js   五個車站、站名牌、平交道（遮斷桿＋交互閃爍紅燈）
js/props.js      樹、民宅、浪花、帆船、海鳥、汽車（小路車輛遇遮斷桿停等）
js/audio.js      Web Audio 合成音效
scripts/check.mjs   自我驗收截圖（iPhone 390×844 與 1080×1920）
scripts/record.mjs  輸出 24 秒 MP4
```

## 決定性

畫面只由時間 `t` 決定：`render(t)` 計算列車、平交道、車輛、浪花、鏡頭等所有狀態。
不使用 `Math.random()`／`Date.now()`；隨機分布用 `mulberry32`（種子 1927）。
小路汽車的停等是以固定步長預先模擬一個週期後查表，仍然只依 `t` 取值。
（點擊切換鏡頭與聲音屬於使用者互動，錄影模式不受影響。）

## 錄製 24 秒影片

```bash

npm i -D playwright && npx playwright install chromium   # 若尚未安裝
node scripts/record.mjs        # → output/enoden-24s.mp4（H.264、yuv420p、preset veryfast）
```
需要系統已安裝 ffmpeg（含 libx264）。

## 版權

只描繪真實地點的風景與一般造型的電車；沒有任何鐵道公司標誌、商標、動畫或漫畫角色與構圖。

### 互動路線圖
在一般模式點選站名，會跳到模擬列車停站的時間並暫停。按「播放」回到自動運鏡。站點採等距排列，標記依相鄰兩站間的軌道進度移動，非實際列車定位或時刻表。使用網址指定鏡頭時保留指定視角。
