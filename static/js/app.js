/**
 * 主应用 — 车辆运输机动仿真
 */
class App {
    constructor() {
        this.mapRenderer = new MapRenderer('map-canvas');
        this.controls = new ControlPanel();
        this.charts = new StatsCharts();
        this.isRunning = false;
        this.updateInterval = null;
        this.nodeMap = {};  // 节点ID -> 节点信息
    }

    async init() {
        try {
            const resp = await fetch('/api/map');
            const mapData = await resp.json();
            this.mapRenderer.setMapData(mapData);
            this.controls.init(mapData);
            // 构建nodeMap
            mapData.nodes.forEach(n => { this.nodeMap[n.id] = n; });
        } catch (e) {
            console.error('加载地图失败:', e);
            Toast.error('加载地图失败，请检查后端服务');
            return;
        }

        this.charts.init();

        this.controls.onAddVehicle = (n) => this.addVehicle(n);
        this.controls.onRemoveVehicle = (v) => this.removeVehicle(v);
        this.controls.onAddTask = (p, d) => this.addTask(p, d);
        this.controls.onStart = () => this.start();
        this.controls.onPause = () => this.pause();
        this.controls.onReset = () => this.reset();
        this.controls.onSpeedChange = (s) => this.setSpeed(s);
        this.controls.onCongestionChange = (v) => this.applyCongestion(v);
        this.controls.onDemo = (name) => this.runDemo(name);

        // 地图编辑回调
        this.controls.onMapClick = (x, y, type, name, auto) => this.addMapNode(x, y, type, name, auto);
        this.controls.onNodeClick = (n1, n2, action) => this.handleNodeAction(n1, n2, action);
        this.controls.onRoadClick = (from, to) => this.deleteRoad(from, to);

        // 地图渲染器回调
        this.mapRenderer.onMapClick = (x, y) => this.controls.handleMapClick(x, y);
        this.mapRenderer.onNodeClick = (nid) => this.controls.handleNodeClick(nid);
        this.mapRenderer.onRoadClick = (from, to) => this.controls.handleRoadClick(from, to);

        // 编辑模式同步：controls切换模式时同步到mapRenderer
        this.controls.onModeChange = (mode) => this.mapRenderer.setEditMode(mode);

        // 路况编辑回调
        this.controls.onCongestionSelect = (val) => {
            this.mapRenderer.setEditMode('congestion');
        };
        this.controls.onSingleRoadCongestion = (from, to, val) => this.setSingleRoadCongestion(from, to, val);

        await this.refresh();
    }

    // ========== 车辆操作 ==========

    async addVehicle(nodeId) {
        try {
            const r = await fetch('/api/vehicles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ node_id: nodeId })
            });
            if (r.ok) { Toast.success('车辆已部署'); await this.refresh(); }
            else { const e = await r.json(); Toast.error(e.error || '部署失败'); }
        } catch { Toast.error('部署车辆失败'); }
    }

    async removeVehicle(vid) {
        try {
            const r = await fetch(`/api/vehicles/${vid}`, { method: 'DELETE' });
            if (r.ok) { Toast.info('车辆已撤回'); await this.refresh(); }
            else { const e = await r.json(); Toast.warning(e.error || '撤回失败'); }
        } catch { Toast.error('撤回车辆失败'); }
    }

    // ========== 任务操作 ==========

    async addTask(pickup, delivery) {
        try {
            const r = await fetch('/api/tasks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pickup_node: pickup, delivery_node: delivery })
            });
            if (r.ok) { Toast.success('任务已创建'); await this.refresh(); }
            else { const e = await r.json(); Toast.error(e.error || '创建失败'); }
        } catch { Toast.error('创建任务失败'); }
    }

    // ========== 仿真控制 ==========

    async start() {
        try {
            await fetch('/api/sim/start', { method: 'POST' });
            this.isRunning = true;
            this.controls.setRunningState(true);
            Toast.info('仿真已启动');
            this._startLoop();
        } catch { Toast.error('启动失败'); }
    }

    async pause() {
        try {
            await fetch('/api/sim/pause', { method: 'POST' });
            this.isRunning = false;
            this.controls.setRunningState(false);
            Toast.info('仿真已暂停');
            this._stopLoop();
        } catch { Toast.error('暂停失败'); }
    }

    async reset() {
        try {
            this.isRunning = false;
            this._stopLoop();
            await fetch('/api/sim/reset', { method: 'POST' });
            this.controls.setRunningState(false);
            Toast.info('仿真已重置');
            await this.refresh();
        } catch { Toast.error('重置失败'); }
    }

    async setSpeed(speed) {
        try {
            await fetch('/api/sim/speed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ speed })
            });
        } catch (e) { console.error(e); }
    }

    async applyCongestion(value) {
        try {
            const mapResp = await fetch('/api/map');
            const mapData = await mapResp.json();
            const updates = mapData.roads.map((r, i) => ({ road_index: i, congestion: value }));
            await fetch('/api/congestion/batch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ updates })
            });
            const newMap = await (await fetch('/api/map')).json();
            this.mapRenderer.setMapData(newMap);
            const labels = { 0: '畅通', 0.3: '轻度拥堵', 0.6: '中度拥堵', 1.0: '严重拥堵' };
            Toast.info('路况已切换：' + (labels[value] || value));
        } catch { Toast.error('设置路况失败'); }
    }

    async setSingleRoadCongestion(fromId, toId, congestion) {
        try {
            // 找到道路在roads数组中的索引
            const mapResp = await fetch('/api/map');
            const mapData = await mapResp.json();
            const roadIndex = mapData.roads.findIndex(r =>
                (r.from === fromId && r.to === toId) || (r.from === toId && r.to === fromId)
            );
            if (roadIndex === -1) { Toast.warning('道路不存在'); return; }

            await fetch('/api/congestion', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ road_index: roadIndex, congestion })
            });

            // 刷新地图
            const newMap = await (await fetch('/api/map')).json();
            this.mapRenderer.setMapData(newMap);

            const labels = { 0: '畅通', 0.3: '轻度拥堵', 0.6: '中度拥堵', 1.0: '严重拥堵' };
            Toast.success(`道路 ${fromId}→${toId} 已设为 ${labels[congestion] || congestion}`);
        } catch { Toast.error('设置路况失败'); }
    }

    // ========== 快速演示 ==========

    async runDemo(name) {
        // 先重置
        this.isRunning = false;
        this._stopLoop();
        await fetch('/api/sim/reset', { method: 'POST' });
        this.controls.setRunningState(false);
        // 动态获取道路数量
        const mapData = await (await fetch('/api/map')).json();
        const roadCount = mapData.roads.length;
        await this._setCongestionBatch(Array.from({ length: roadCount }, (_, i) => ({ road_index: i, congestion: 0 })));
        this.mapRenderer.setMapData(mapData);
        document.querySelectorAll('.cong-btn').forEach(b => b.classList.remove('active'));
        document.querySelector('.cong-btn[data-value="0"]').classList.add('active');

        switch (name) {
            case 'basic':
                await this._demoBasic();
                break;
            case 'multi':
                await this._demoMulti();
                break;
            case 'congestion':
                await this._demoCongestion();
                break;
            case 'rush':
                await this._demoRush();
                break;
        }
    }

    // 演示1：基础配送 — 单车单任务
    async _demoBasic() {
        await this._addV(1);          // 仓库1部署1车
        await this._addT(1, 5);       // 仓库1 → 配送点2
        await this.start();
        Toast.success('【基础配送】1辆车从仓库1出发，经路径规划到达配送点2');
    }

    // 演示2：多车调度 — 展示最近空闲车辆优先分配
    async _demoMulti() {
        await this._addV(1);  // 仓库1
        await this._addV(7);  // 仓库2
        await this._addV(4);  // 路口C（非仓库位置）
        // 先发2个任务，观察调度逻辑：哪个车被分配到哪个任务
        await this._addT(1, 3);   // 仓库1 → 配送1
        await this._addT(7, 10);  // 仓库2 → 配送4
        // 启动后等车辆取货再追加任务
        await this.start();
        Toast.success('【多车调度】3辆车，2个初始任务，观察最近车辆优先分配');
        // 延迟追加任务
        setTimeout(async () => {
            await this._addT(1, 8);   // 仓库1 → 配送3
            Toast.info('已追加新任务：仓库1 → 配送3');
        }, 3000);
    }

    // 演示3：拥堵绕行 — 展示A*算法根据路况重新规划路径
    async _demoCongestion() {
        await this._addV(1);  // 仓库1
        await this._addV(7);  // 仓库2

        // 设置中部道路严重拥堵
        await this._setCongestionBatch([
            { road_index: 3, congestion: 1.0 },   // 仓库1→配送1 拥堵
            { road_index: 8, congestion: 1.0 },   // 路口D→配送1 拥堵
            { road_index: 4, congestion: 1.0 },   // 仓库1→配送2 拥堵
            { road_index: 9, congestion: 1.0 },   // 路口D→配送2 拥堵
        ]);
        const newMap = await (await fetch('/api/map')).json();
        this.mapRenderer.setMapData(newMap);

        // 创建任务：起点和终点在拥堵区域两侧
        await this._addT(1, 10);  // 仓库1 → 配送4（需绕过拥堵区）
        await this._addT(7, 3);   // 仓库2 → 配送1（也需绕行）
        await this.start();
        Toast.success('【拥堵绕行】中部道路严重拥堵，A*算法自动选择绕行路径');

        // 延迟解除拥堵，观察路径变化
        setTimeout(async () => {
            const m = await (await fetch('/api/map')).json();
            await this._setCongestionBatch(Array.from({ length: m.roads.length }, (_, i) => ({ road_index: i, congestion: 0 })));
            const m2 = await (await fetch('/api/map')).json();
            this.mapRenderer.setMapData(m2);
            Toast.info('路况已恢复畅通');
        }, 8000);
    }

    // 演示4：高峰配送 — 大量任务排队，展示调度队列和车辆利用率
    async _demoRush() {
        // 2辆车从2个仓库出发
        await this._addV(1);  // 仓库1
        await this._addV(7);  // 仓库2

        // 一次性创建8个任务，覆盖所有配送点
        const tasks = [
            [1, 3],   // 仓库1 → 配送1
            [1, 5],   // 仓库1 → 配送2
            [1, 8],   // 仓库1 → 配送3
            [1, 10],  // 仓库1 → 配送4
            [7, 3],   // 仓库2 → 配送1
            [7, 5],   // 仓库2 → 配送2
            [7, 8],   // 仓库2 → 配送3
            [7, 10],  // 仓库2 → 配送4
        ];
        for (const [p, d] of tasks) {
            await this._addT(p, d);
        }

        await this.start();
        Toast.success('【高峰配送】2辆车，8个任务排队，观察任务排队和调度效率');
    }

    // ========== 地图编辑 ==========

    async addMapNode(x, y, type, name, autoConnect) {
        try {
            const r = await fetch('/api/nodes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ x: Math.round(x), y: Math.round(y), type, name, auto_connect: autoConnect })
            });
            if (r.ok) {
                const node = await r.json();
                Toast.success(`已添加${node.name}`);
                await this.refreshMap();
                this.refresh(); // 刷新下拉列表
            } else {
                const e = await r.json();
                Toast.error(e.error || '添加失败');
            }
        } catch { Toast.error('添加节点失败'); }
    }

    async handleNodeAction(n1, n2, action) {
        if (action === 'connect') {
            // 连线
            try {
                const r = await fetch('/api/roads', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ from: n1, to: n2 })
                });
                if (r.ok) { Toast.success('道路已连接'); await this.refreshMap(); }
                else { const e = await r.json(); Toast.error(e.error || '连接失败'); }
            } catch { Toast.error('连接失败'); }
        } else if (action === 'delete') {
            // 删除节点
            try {
                const r = await fetch(`/api/nodes/${n1}`, { method: 'DELETE' });
                if (r.ok) { Toast.info('节点已删除'); await this.refreshMap(); this.refresh(); }
                else { const e = await r.json(); Toast.warning(e.error || '删除失败'); }
            } catch { Toast.error('删除失败'); }
        }
    }

    async deleteRoad(fromId, toId) {
        try {
            const r = await fetch('/api/roads', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ from: fromId, to: toId })
            });
            if (r.ok) { Toast.info('道路已删除'); await this.refreshMap(); }
            else { const e = await r.json(); Toast.warning(e.error || '删除失败'); }
        } catch { Toast.error('删除失败'); }
    }

    async refreshMap() {
        const resp = await fetch('/api/map');
        const mapData = await resp.json();
        this.mapRenderer.setMapData(mapData);
        // 更新nodeMap
        this.nodeMap = {};
        mapData.nodes.forEach(n => { this.nodeMap[n.id] = n; });
    }

    // ========== 辅助方法 ==========

    async _addV(nodeId) {
        await fetch('/api/vehicles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ node_id: nodeId })
        });
    }

    async _addT(pickup, delivery) {
        await fetch('/api/tasks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pickup_node: pickup, delivery_node: delivery })
        });
    }

    async _setCongestionBatch(updates) {
        await fetch('/api/congestion/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ updates })
        });
    }

    // ========== 数据刷新 ==========

    async refresh() {
        try {
            const [vr, tr, sr] = await Promise.all([
                fetch('/api/vehicles'),
                fetch('/api/tasks'),
                fetch('/api/stats')
            ]);
            const vehicles = await vr.json();
            const tasks = await tr.json();
            const stats = await sr.json();

            this.mapRenderer.setVehicles(vehicles);
            this.controls.updateVehicleList(vehicles);
            this.controls.updateTaskList(tasks, this.nodeMap);
            this._updateStats(stats);
        } catch (e) { console.error(e); }
    }

    _startLoop() {
        if (this.updateInterval) return;
        this.updateInterval = setInterval(() => this._tick(), 200);
    }

    _stopLoop() {
        if (this.updateInterval) { clearInterval(this.updateInterval); this.updateInterval = null; }
    }

    async _tick() {
        if (!this.isRunning) return;
        try {
            // sim/update 已返回所有车辆和stats，只需2个请求
            const [updateResp, tasksResp] = await Promise.all([
                fetch('/api/sim/update', { method: 'POST' }),
                fetch('/api/tasks')
            ]);
            const data = await updateResp.json();
            const tasks = await tasksResp.json();

            // 直接使用 update 返回的车辆数据（已包含所有车辆）
            if (data.vehicles && data.vehicles.length > 0) {
                this.mapRenderer.setVehicles(data.vehicles);
                this.controls.updateVehicleList(data.vehicles);
            }

            this.controls.updateTaskList(tasks, this.nodeMap);

            if (data.stats) {
                this._updateStats(data.stats);
                this.charts.update(data.stats);
            }
        } catch (e) { console.error('仿真步进错误:', e); }
    }

    _updateStats(s) {
        document.getElementById('stat-vehicles').textContent = s.total_vehicles;
        document.getElementById('stat-busy').textContent = s.busy_vehicles;
        document.getElementById('stat-tasks').textContent = s.total_tasks;
        document.getElementById('stat-completed').textContent = s.completed_tasks;
        document.getElementById('stat-distance').textContent = s.total_distance;
        document.getElementById('stat-time').textContent = Math.floor(s.elapsed_time);
    }
}

const app = new App();
document.addEventListener('DOMContentLoaded', () => app.init());
