# 车辆运输机动仿真系统

基于Web的物流调度仿真平台，通过可视化城市路网和车辆动态运行，展示A*路径规划算法和多车辆调度策略。

## 功能特性

- **A*路径规划**：基于启发式搜索的最短路径算法，支持拥堵权重
- **多车辆调度**：最近空闲车辆优先策略，任务队列自动消化
- **路况模拟**：可设置单条道路或全局拥堵程度，观察路径动态重规划
- **地图编辑**：自由添加/删除节点和道路，支持自动连线
- **实时动画**：Canvas渲染车辆移动，60fps流畅动画
- **数据统计**：ECharts图表展示车辆状态和任务完成趋势
- **MySQL集成**：所有操作实时同步到数据库，支持数据持久化
- **快速演示**：4种预设场景一键启动

## 技术栈

| 层次 | 技术 |
|------|------|
| 前端 | HTML5 Canvas + 原生JavaScript + ECharts |
| 后端 | Python Flask |
| 数据库 | MySQL + PyMySQL |
| 算法 | A*路径规划 + 最近车辆优先调度 |

## 快速开始

### 环境要求

- Python 3.10+
- MySQL 5.7+
- 现代浏览器（Chrome/Edge）

### 安装

```bash
# 克隆项目
git clone git@github.com:MaxHE911/vehicle-simulation.git
cd vehicle-simulation

# 安装依赖
pip install flask pymysql
```

### 配置数据库

设置环境变量（或直接修改 `database/db.py` 中的默认值）：

```bash
# Windows PowerShell
$env:MYSQL_HOST="localhost"
$env:MYSQL_PORT="3306"
$env:MYSQL_USER="root"
$env:MYSQL_PASSWORD="你的密码"
```

### 启动

```bash
python app.py
```

浏览器打开 http://localhost:5000

## 项目结构

```
vehicle-simulation/
├── app.py                    # Flask后端入口
├── algorithms/
│   └── pathfinding.py        # A*路径规划算法
├── simulation/
│   ├── engine.py             # 仿真引擎
│   ├── vehicle.py            # 车辆模型
│   └── map_data.py           # 地图数据管理
├── database/
│   ├── db.py                 # 数据库连接
│   └── models.py             # CRUD操作
├── static/
│   ├── index.html            # 主页面
│   ├── css/style.css         # 样式表
│   └── js/
│       ├── app.js            # 主应用逻辑
│       ├── mapRenderer.js    # Canvas渲染器
│       ├── controls.js       # 控制面板
│       └── charts.js         # ECharts图表
├── image/                    # 图标资源
├── data/
│   └── default_map.json      # 默认地图数据
└── docs/                     # 项目文档
```

## API接口

| 方法 | 路径 | 功能 |
|------|------|------|
| GET | `/api/map` | 获取地图数据 |
| POST | `/api/nodes` | 添加节点 |
| DELETE | `/api/nodes/{id}` | 删除节点 |
| POST | `/api/roads` | 添加道路 |
| DELETE | `/api/roads` | 删除道路 |
| GET | `/api/vehicles` | 获取车辆列表 |
| POST | `/api/vehicles` | 添加车辆 |
| DELETE | `/api/vehicles/{id}` | 删除车辆 |
| GET | `/api/tasks` | 获取任务列表 |
| POST | `/api/tasks` | 创建任务 |
| POST | `/api/sim/start` | 启动仿真 |
| POST | `/api/sim/pause` | 暂停仿真 |
| POST | `/api/sim/reset` | 重置仿真 |
| POST | `/api/sim/speed` | 设置速度 |
| POST | `/api/sim/update` | 仿真步进 |
| GET | `/api/stats` | 获取统计 |
| POST | `/api/congestion` | 设置单条道路拥堵 |
| POST | `/api/congestion/batch` | 批量设置路况 |

## 演示场景

| 场景 | 说明 |
|------|------|
| 基础配送 | 1车1任务，展示A*最短路径 |
| 多车调度 | 3车多任务，展示最近车辆优先调度 |
| 拥堵绕行 | 中部路段拥堵，A*自动绕行，后期解除拥堵 |
| 高峰配送 | 2车8任务排队，展示任务队列调度 |

## 文档

- [需求分析说明书](docs/需求分析说明书.md)
- [概要设计说明书](docs/概要设计说明书.md)
- [测试设计及结果报告书](docs/测试设计及结果报告书.md)
- [演示稿子](docs/演示稿子.md)
- [PPT大纲](docs/PPT大纲.md)
