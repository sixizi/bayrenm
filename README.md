# 云脊竞技场 · Cloudridge Arena

一座原创的虚拟足球场，在浏览器里以第一人称自由游览。约 67,400 个座位，三层看台，从草坪、球员通道、更衣室、新闻发布厅一直走到包厢和顶层观景廊。
建筑、球队、队徽和广告均为虚构，与任何真实球场、俱乐部或品牌无关。

纯静态页面：原生 ES 模块，自带 three.js r188，没有构建步骤，运行时不访问任何外部网络。

## 操作

| 按键 | 作用 | 按键 | 作用 |
|---|---|---|---|
| WASD / 方向键 | 移动 | M | 平面图，点选即可前往 |
| 鼠标 | 环视 | T | 跟随导览（N 下一站，B 上一站） |
| Shift | 快走 | P | 拍照（空格拍摄） |
| E | 乘电梯、射门 | H | 隐藏界面 |
| F | 大力射门 | Esc | 菜单与设置 |

手机上左手拇指移动，右手拖动环视。时间（白昼、黄昏、夜场）、观众人数和画质都在设置里。

## 本地运行

```bash
python3 tests/serve.py 8812      # 与正式环境相同的安全策略
```

打开 <http://localhost:8812/arena/>。加上 `?at=home` 可以直接到某一站，站点和其他参数见 `js/main.js` 开头。

## 测试

```bash
for t in util plan walk ball inside; do node tests/$t-test.mjs; done   # 尺寸、行走、足球、室内是否可达
node tests/e2e.mjs                                                      # 真实 Chrome 里的完整操作和帧率，用法见文件开头
```

## 发布

`deploy/cloudridge.conf` 是 nginx 片段，首次发布时放到服务器并在 `server` 中 `include`。之后每次更新：

```bash
bash deploy/publish.sh 用户@主机
```

脚本只上传 `index.html css/ js/ vendor/`，逐个校验后再替换，旧版本保留为 `cloudridge.prev`。

设计约定、尺寸来源和各模块的分工见 [DESIGN.md](DESIGN.md)。
