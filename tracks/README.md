# 赛道和山脚交通圈

- [catalog.json](catalog.json) 注册赛道 ID、文件名、名称及路牌英文缩写。
- [network.json](network.json) 定义交通圈半径、进场距离和每个出口。出口角度从进场切点沿车流方向计算。
- [akina.json](akina.json) 保存原秋名山路线、分段长度、坡度和返程控制点。计时路段 7,552 m。
- [macau-guia.json](macau-guia.json) 按公开图布置 77 个控制点。程序将闭合曲线水平弧长归一到 6,120 m。按公开平面图重建；分段宽度、海拔、景观比例和跨区道路为游戏估算。

[澳门大赛车官方跑道图](https://www.macau.grandprix.gov.mo/uploads/media/official_magazine/72mgp_magazine.pdf#page=10)　[FIA TCR 赛道图](https://www.fiatcrworldtour.com/images/2025/Circuit_maps/FIA-TCR-WT_2025_Circuit_MACAU.pdf)　[澳门大赛车资料](https://www.macau.grandprix.gov.mo/zh-hant/about-us/fact-sheet)



## 4 号口和联络街

[拉斯维加斯](las-vegas-strip.json) 是 6,201 米逆时针闭环。13 条城市支路将主线连接到酒店街、五处开放广场和球馆东侧环路。检查道路点序、正向计时门与建筑占地，再同步单文件和 HTTP 资源。原始中心线授权与地图参考保存在赛道 JSON 的 references、notes、license 字段。

手动驾驶在路口直接左转。秋名山按 0 留在圈内、1 回山顶、2 澳门、3 滨海湾、4 拉斯维加斯。各城市的起终点过线后，1 号带回山脚，0 继续主线。

## 新加坡滨海湾

[singapore-marina.json](singapore-marina.json) 使用 circuit v1。主线 115 个点，按游戏圈长 4,927 米归一化。交通圈 3 号联络街在返程山路和澳门之间，回程出口取自 exits.pitAfterLineM。所有跨区路段露天衔接。

- 主线按行车方向存放。openCity.edges 的 start 和 end 引用主线控制点下标。via 使用统一平面坐标，建图时按主线缩放系数转换。宽度和高度用米。主线与支路共用道路索引和高度筛选。
- surfaces 定义两处铺装广场。solids、landmarks 记录建筑占地与地标。新增建筑后检查整条主线、支路和路口的车辆净空与相机视线。水岸判定、城市造型及部分车流规则仍在 HTML 的 buildMarinaData、paintMarina 和 driveBranch 中。
- gates 是按顺序排列的主线控制点索引，含起终点。修改点列时同时调整分段、检查点、支路两端和计时门。测试正穿、反穿、平行街、上下层与漏门回补。
- 模型根据公开地图和中心线进行近似。支路和秋名山联络街均为游戏设计。数据来源及 MIT 许可见 JSON 的 references 和 license，分发时保留声明。
- [赛事平面图](https://singaporegp.sg/media/2023/circuit-park-map/2023-09-16-circuit-park-map.pdf) · [赛道指南](https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-marina-bay-street-circuit.3d9yfiqIKoQhcMnRLESWbz) · [路线数据](https://github.com/bacinger/f1-circuits/blob/master/circuits/sg-2008.geojson)

## 增加下一张地图

1. 以 las-vegas-strip.json 为开放赛道模板。闭环 points 不重复首点，扇区、检查点、门及街道起止锚点都按控制点下标。补齐来历和许可证。在 catalog.json 登记 ID、文件、名称和 venue。
2. network.json 的 ports 维护秋名山交通圈的编号与角度。1 至 4 已占用。新增编号时与最近两个路口保持足够距离，并检查跨越 360° 时的间距。现有四个口沿行驶方向依次为 1、3、2、4。自动驾驶用局部数字键，方向盘输入优先。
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
