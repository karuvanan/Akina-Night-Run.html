# 赛道和山脚交通圈

外部生成的街道可复制到 [inbox/](inbox/README.md)，在本机编辑器确认接入后发布。参考[单条赛道 JSON](../city/examples/mist-loop.json)。下文为原生赛道与交通圈的数据配置。

- [catalog.json](catalog.json) 注册赛道 ID、文件名、名称及路牌英文缩写。
- [network.json](network.json) 定义交通圈半径、进场距离和每个出口。出口角度从进场切点沿车流方向计算。
- [akina.json](akina.json) 保存原秋名山路线、分段长度、坡度和返程控制点。计时路段 7,552 m。
- [macau-guia.json](macau-guia.json) 按公开图布置 77 个控制点。程序将闭合曲线水平弧长归一到 6,120 m。按公开平面图重建；分段宽度、海拔、景观比例和跨区道路为游戏估算。

[澳门大赛车官方跑道图](https://www.macau.grandprix.gov.mo/uploads/media/official_magazine/72mgp_magazine.pdf#page=10)　[FIA TCR 赛道图](https://www.fiatcrworldtour.com/images/2025/Circuit_maps/FIA-TCR-WT_2025_Circuit_MACAU.pdf)　[澳门大赛车资料](https://www.macau.grandprix.gov.mo/zh-hant/about-us/fact-sheet)

## 云顶路线数据

genting-highlands.json 的 points 第四列为游戏铺装宽度（米），本版约 7.71 至 11.18 米。双向分幅道路按各自的行进方向取样。第一世界酒店入口、过街天桥、寺庙基座和缆车支架按邻近车道净空调整。线路保留梧桐再也与山顶连接段的游戏布局。

sourceMap.laneWays 记录带车道标签的路段，未标注的车道数与路宽按游戏估算。sourceMap.skywayWay 对应地图中的缆车线。地形样本用于塑造山脊和纵坡，赛道高程经过平滑和限坡。不同上下山路线可能相隔很近，更新时需重新跑完整环线的三角面净空检查。

## 云顶高原 05

云顶道路参考 [OpenStreetMap](https://www.openstreetmap.org/#map=14/3.412/101.789)。© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。[云顶赛道数据库](genting-highlands.json) 按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 共享。地形参考 [Mapzen Terrain Tiles / AWS](https://registry.opendata.aws/terrain-tiles/) 的 NASA SRTM、OpenTopography 和 CGIAR-CSI 等数据，详见[来源说明](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)。

sourceMap.mainWayIds 记录道路来源。profile 保存海拔基准、停车点和地标索引。topography 按本地坐标每 40 m 存一份重采样高度。道路使用独立平滑纵断面，山脚跨区连接按游戏布局设计。调整路径后请复核 summitIndex、summitLoopEnd、descent.stages、villageEntry 和 returnIndex。


[genting-highlands.json](genting-highlands.json) 以 Genting Sempah – Genting Highlands Highway 的上下行道路为参考，补入酒店和山脚连接段。points 为平面 x、z、相对海拔和全路宽，单位米。起点海拔按 954 m 显示。上山计时使用 raceM，路径采样、自由驾驶、车距和交通使用 lapM。计时里程从起跑门算起。

- summitIndex、summitLoopEnd、rejoinIndex、villageEntry、returnIndex 按行车顺序标记山顶、酒店区末端、清水岩汇合口、梧桐再也和返程分岔。修改这些点时同步检查计时门和路牌。
- network.json 将 244° 分配给 5 号口。返程 pitAfterLineM 为 16856 m，云顶入口在计时门前 64 m 合流。出口键在云顶本地为 1，直行为 0。
- 做回归测试时用 N 进入山脚交通圈，自行左转进入 5 号口。过山顶酒店后继续下山。确认 1 回秋名、0 再上云顶以及跨区 F 追走都能用。

## 4 号口和联络街

[拉斯维加斯](las-vegas-strip.json) 是 6,201 米逆时针闭环。13 条城市支路将主线连接到酒店街、五处开放广场和球馆东侧环路。检查道路点序、正向计时门与建筑占地，再同步单文件和 HTTP 资源。原始中心线授权与地图参考保存在赛道 JSON 的 references、notes、license 字段。

手动驾驶在路口直接左转。秋名山按 0 留在圈内、1 回山顶、2 澳门、3 滨海湾、4 拉斯维加斯、5 云顶。各城市的起终点过线后，1 号带回山脚，0 继续主线。

## 新加坡滨海湾

[singapore-marina.json](singapore-marina.json) 使用 circuit v1。主线 115 个点，按游戏圈长 4,927 米归一化。交通圈 3 号联络街在返程山路和澳门之间，回程出口取自 exits.pitAfterLineM。所有跨区路段露天衔接。

- 主线按行车方向存放。openCity.edges 的 start 和 end 引用主线控制点下标。via 使用统一平面坐标，建图时按主线缩放系数转换。宽度和高度用米。主线与支路共用道路索引和高度筛选。
- surfaces 定义两处铺装广场。solids、landmarks 记录建筑占地与地标。新增建筑后检查整条主线、支路和路口的车辆净空与相机视线。水岸判定、城市造型及部分车流规则仍在 HTML 的 buildMarinaData、paintMarina 和 driveBranch 中。
- gates 是按顺序排列的主线控制点索引，含起终点。修改点列时同时调整分段、检查点、支路两端和计时门。测试正穿、反穿、平行街、上下层与漏门回补。
- 模型根据公开地图和中心线进行近似。支路和秋名山联络街均为游戏设计。数据来源及 MIT 许可见 JSON 的 references 和 license，分发时保留声明。
- [赛事平面图](https://singaporegp.sg/media/2023/circuit-park-map/2023-09-16-circuit-park-map.pdf) · [赛道指南](https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-marina-bay-street-circuit.3d9yfiqIKoQhcMnRLESWbz) · [路线数据](https://github.com/bacinger/f1-circuits/blob/master/circuits/sg-2008.geojson)

## 增加下一张地图

1. 以 las-vegas-strip.json 为开放赛道模板。闭环 points 不重复首点，扇区、检查点、门及街道起止锚点都按控制点下标。补齐来历和许可证。在 catalog.json 登记 ID、文件、名称和 venue。
2. network.json 的 ports 维护秋名山交通圈的编号与角度。1 至 5 已占用。新增编号时与最近两个路口保持足够距离，并检查跨越 360° 时的间距。现有五个口沿行驶方向依次为 1、3、2、5、4。自动驾驶用局部数字键，方向盘输入优先。
3. 在 connections 加入互为 reverse 的两条有向边。复制秋名山和大道这对连接。字段包括源地区、源边、方向、分流点位置、目标地区和边、接合里程、合流里程、反向 ID。入口使用主线 接收边合流点前 74 米的对齐面，秋名山在联络直道第 64 米、城内第 84 米处接合。回程的局部数字键可重用 1。afterLine 必须与 exits.pitAfterLineM 和 openCity.portals 一致。先核对世界坐标、高度、偏航及逆向退回。
4. 保持所有新街道露天连接。只给真实的建筑轮廓设置碰撞，广场、步行街、辅路和主线边缘要保留横穿能力。新增地标在绘制函数中程序化生成，频繁重复的建筑按空间分组绘制。
5. 用 HTTP 检查 N 面板的可用地区和文件来源。预选 A 转向、D 留在环内、0 继续绕圈、F 追走跨区、摄像机回看、AI 进出支路、三个往返资源计数都要验证。最后按下方脚本同步快照并测试 file://。

## 单文件发布

HTTP(S) 优先读取本目录。双击 HTML 或全局清单损坏时使用 HTML 内置快照。单个可选赛道 JSON 缺失只关闭对应赛道和路口。改 JSON 后如果也要分发独立 HTML，在根目录运行以下 Python 3 脚本同步快照。同步前先完成在线实测。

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
