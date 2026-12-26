# 赛道和山脚交通圈

- [catalog.json](catalog.json) 注册赛道 ID、文件名、名称及路牌英文缩写。
- [network.json](network.json) 定义交通圈半径、进场距离和每个出口。出口角度从进场切点沿车流方向计算。
- [akina.json](akina.json) 保存原秋名山路线、分段长度、坡度和返程控制点。计时路段 7,552 m。
- [macau-guia.json](macau-guia.json) 按公开图布置 77 个控制点。程序将闭合曲线水平弧长归一到 6,120 m。按公开平面图重建；分段宽度、海拔、景观比例和跨区道路为游戏估算。

[澳门大赛车官方跑道图](https://www.macau.grandprix.gov.mo/uploads/media/official_magazine/72mgp_magazine.pdf#page=10)　[FIA TCR 赛道图](https://www.fiatcrworldtour.com/images/2025/Circuit_maps/FIA-TCR-WT_2025_Circuit_MACAU.pdf)　[澳门大赛车资料](https://www.macau.grandprix.gov.mo/zh-hant/about-us/fact-sheet)

跨地图行驶是自由驾驶的一部分。两端道路在起步前完成准备，沿指示牌开入联络路即可直达另一地区。手动在澳门出口按 A 左转即可直接驶入，按 D 保持环内。自动驾驶按 0 继续绕圈，1 走返程山路，2 驶向澳门，3 和 4 保留给以后接入的赛道。澳门回程分岔设在起终点后 126 m 处，比赛始终沿主赛道计时。

## 怎样接入下一条 AI 生成的路线

当前接口支持一个秋名山下坡主场景和多个闭合环道。保留秋名山、澳门及 1 号上坡出口。以下示例给 3 号出口接一条新环道。

1. 以 `macau-guia.json` 的结构生成 `harbour-east.json`，文件名和 ID 使用小写英数和连字符。以 UTF-8 保存。数据只包含 JSON。
2. 在 catalog.json 的 tracks 数组加入下面的记录。

```json
{
  "id": "harbour-east",
  "file": "harbour-east.json",
  "name": "东港夜赛",
  "venue": "EAST"
}
```

3. 在 network.json 中修改 3 号出口，保留原角度、编号和 id。出口之间留出至少 38°，避免隧道和指示牌相交。

```json
{
  "key": "3",
  "id": "ai-west",
  "angle": 137,
  "label": "东港夜赛",
  "to": "harbour-east",
  "action": "portal"
}
```

4. 在仓库根目录运行 README 的静态服务器。打开 `Akina-Night-Run.html?track=harbour-east`。按 N 看路网来源，若回退到内置快照，请检查控制台、JSON 语法、文件名大小写、索引和目标 ID。确认两地往返、AI 跑完一圈、出入口净空、赛车能通过最窄弯后再发布。

### 可交给 AI 的路线约束

以澳门 JSON 为结构样例，生成新的环形赛道。保留 version 1，type 设为 circuit，id 为 harbour-east。使用自己的地图及地标。按行驶顺序输出 points，每项依次为水平 x、水平 z、海拔米、全路宽米四个有限数字。最后自动闭合，避免重复首点。平面按 lapM 缩放，高程与宽度直接用米。长度限制 500–25,000 m，12–1,500 个点，宽度 6–24 m。起点前后预留直道和侧向余量给倒车区、龙门和联络道。检查曲线自交、过陡坡道、发夹弯内侧和相邻道路的护栏间距。

将 stageIndices 设为从 0 开始递增的六个点索引，sectorLabels 写六个中文路段名，checkpointIndices 写三个递增的中途检查点索引。landmarks 以点序排列，至少一处，使用 at、name、en 定义索引、中文和英文名。返程设置为 {"exits": {"return": "akina", "pitAfterLineM": 126}}。控制点决定方向。加入 references 和 notes 说明资料出处和估算项。新路线使用通用道路场景，澳门专属建筑按原控制点索引布置。改变澳门控制点顺序时需同步调整建筑、弯道标记和髮夹弯速度限制。

## 单文件发布

HTTP(S) 优先读取本目录。双击 HTML 或清单加载失败时使用 HTML 内置快照。改 JSON 后如果也要分发独立 HTML，在根目录运行以下 Python 3 脚本同步快照。同步前先完成在线实测。

```python
from pathlib import Path
import json

def load(file):
    return json.loads((Path("tracks") / file).read_text(encoding="utf-8-sig"))

catalog = load("catalog.json")
pack = {
    "catalog": catalog,
    "network": load("network.json"),
    "tracks": {entry["id"]: load(entry["file"]) for entry in catalog["tracks"]},
}
page = Path("Akina-Night-Run.html")
html = page.read_bytes().decode("utf-8")
marker = "const bundledTracks="
begin = html.index(marker) + len(marker)
_, end = json.JSONDecoder().raw_decode(html, begin)
payload = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).replace("<", chr(92) + "u003c")
page.write_bytes((html[:begin] + payload + html[end:]).encode("utf-8"))
```

### 联络道接入

新增环道需在赛道起点后约 80 至 180 米留出分流区，并在其后约 310 米处预留左侧合流空间。检查外侧 30 米范围内的护栏、建筑和加油站。计时圈沿原主线闭合。预留口启用后会在首次进入时一并创建静态场景及 AI 走线，新增地图时注意显存和启动时间。
