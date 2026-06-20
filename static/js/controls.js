/**
 * 控制面板 — 增强版
 */
class ControlPanel {
    constructor() {
        this.onAddVehicle = null;
        this.onRemoveVehicle = null;
        this.onAddTask = null;
        this.onStart = null;
        this.onPause = null;
        this.onReset = null;
        this.onSpeedChange = null;
        this.onCongestionChange = null;
        this.onCongestionSelect = null;
        this.onSingleRoadCongestion = null;
        this.onDemo = null;
        // 地图编辑回调
        this.onMapClick = null;       // (x, y) 添加节点
        this.onNodeClick = null;      // (nodeId) 选择节点（连线/删除）
        this.onRoadClick = null;      // (fromId, toId) 删除道路
        // 编辑状态
        this.editMode = 'view';       // view / add / connect / delete
        this.selectedNodeType = 'intersection';
        this.connectFirst = null;     // 连线模式的第一个节点
    }

    init(mapData) {
        this._populateNodeSelects(mapData);
        this._bindEvents();
        this._startClock();
    }

    _populateNodeSelects(mapData) {
        const vehicleNode = document.getElementById('vehicle-node');
        const taskPickup = document.getElementById('task-pickup');
        const taskDelivery = document.getElementById('task-delivery');

        [vehicleNode, taskPickup, taskDelivery].forEach(sel => {
            const firstOpt = sel.options[0];
            sel.innerHTML = '';
            sel.appendChild(firstOpt);
        });

        mapData.nodes.forEach(node => {
            const typeTag = { warehouse: '仓库', delivery: '配送', intersection: '路口' }[node.type] || '';
            const label = `${node.name}（${typeTag}）`;
            vehicleNode.appendChild(new Option(label, node.id));
            taskPickup.appendChild(new Option(label, node.id));
            taskDelivery.appendChild(new Option(label, node.id));
        });
    }

    _startClock() {
        const el = document.getElementById('sys-clock');
        if (!el) return;
        const tick = () => { el.textContent = new Date().toTimeString().slice(0, 8); };
        tick();
        setInterval(tick, 1000);
    }

    _bindEvents() {
        document.getElementById('btn-start').addEventListener('click', () => this.onStart?.());
        document.getElementById('btn-pause').addEventListener('click', () => this.onPause?.());
        document.getElementById('btn-reset').addEventListener('click', () => this.onReset?.());

        const slider = document.getElementById('speed-slider');
        const fill = document.getElementById('speed-fill');
        const valEl = document.getElementById('speed-value');
        const updateFill = () => {
            fill.style.width = ((parseFloat(slider.value) - 0.5) / 4.5 * 100) + '%';
            valEl.textContent = parseFloat(slider.value).toFixed(1) + '×';
        };
        updateFill();
        slider.addEventListener('input', () => { updateFill(); this.onSpeedChange?.(parseFloat(slider.value)); });

        document.getElementById('btn-add-vehicle').addEventListener('click', () => {
            const v = document.getElementById('vehicle-node').value;
            if (!v) { Toast.warning('请先选择部署位置'); return; }
            this.onAddVehicle?.(parseInt(v));
        });

        document.getElementById('btn-add-task').addEventListener('click', () => {
            const p = document.getElementById('task-pickup').value;
            const d = document.getElementById('task-delivery').value;
            if (!p || !d) { Toast.warning('请选择取货点和配送点'); return; }
            if (p === d) { Toast.warning('取货点和配送点不能相同'); return; }
            this.onAddTask?.(parseInt(p), parseInt(d));
        });

        document.querySelectorAll('.preset-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                const p = parseInt(btn.dataset.pickup), d = parseInt(btn.dataset.delivery);
                document.getElementById('task-pickup').value = p;
                document.getElementById('task-delivery').value = d;
                this.onAddTask?.(p, d);
            });
        });

        // 路况选择（只选级别，不立即应用）
        this.selectedCongestion = 0;
        document.querySelectorAll('.cong-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.cong-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.selectedCongestion = parseFloat(btn.dataset.value);
                // 同步模式到 controls 和 mapRenderer
                this.editMode = 'congestion';
                this.onCongestionSelect?.(this.selectedCongestion);
            });
        });

        // 全部应用按钮
        document.getElementById('btn-apply-all')?.addEventListener('click', () => {
            this.onCongestionChange?.(this.selectedCongestion);
        });

        document.querySelectorAll('.demo-card').forEach(card => {
            card.addEventListener('click', () => this.onDemo?.(card.dataset.demo));
        });

        // 地图编辑模式
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.editMode = btn.dataset.mode;
                this.connectFirst = null;
                // 切换到其他模式时，取消路况选中状态
                document.querySelectorAll('.cong-btn').forEach(b => b.classList.remove('active'));
                // 显示/隐藏对应面板
                document.getElementById('add-panel').style.display = this.editMode === 'add' ? '' : 'none';
                document.getElementById('connect-panel').style.display = this.editMode === 'connect' ? '' : 'none';
                document.getElementById('delete-panel').style.display = this.editMode === 'delete' ? '' : 'none';
                this._updateConnectInfo();
                // 同步到地图渲染器
                this.onModeChange?.(this.editMode);
            });
        });

        // 节点类型选择
        document.querySelectorAll('.ntype-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.ntype-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.selectedNodeType = btn.dataset.ntype;
            });
        });
    }

    updateVehicleList(vehicles) {
        // 数据未变化时跳过DOM更新
        const key = JSON.stringify(vehicles.map(v => ({ id: v.id, status: v.status, dist: v.total_distance, trips: v.trips_completed })));
        if (key === this._lastVehicleKey) return;
        this._lastVehicleKey = key;

        const c = document.getElementById('vehicle-list');
        const n = document.getElementById('vehicle-count');
        c.innerHTML = '';
        if (n) n.textContent = vehicles.length;

        vehicles.forEach(v => {
            const sc = v.status === 'idle' ? 'st-idle' : 'st-busy';
            const sm = { 'idle': '待命', 'to_pickup': '前往取货', 'delivering': '运输中', 'loading': '装货中' };
            const d = document.createElement('div');
            d.className = `ditem ${sc}`;
            d.innerHTML = `
                <div class="ditem-info">
                    <span class="ditem-name" style="color:${v.color}">${v.name}</span>
                    <span class="ditem-meta">${sm[v.status] || v.status} · ${v.total_distance}米 · ${v.trips_completed}趟</span>
                </div>
                ${v.status === 'idle' ? `<span class="ditem-action" data-vid="${v.id}" title="撤回">×</span>` : ''}
            `;
            const a = d.querySelector('.ditem-action');
            if (a) a.addEventListener('click', () => this.onRemoveVehicle?.(v.id));
            c.appendChild(d);
        });
    }

    updateTaskList(tasks, nodeMap) {
        // 数据未变化时跳过DOM更新
        const key = JSON.stringify(tasks.map(t => ({ id: t.id, status: t.status, vid: t.vehicle_id })));
        if (key === this._lastTaskKey) return;
        this._lastTaskKey = key;

        const c = document.getElementById('task-list');
        const n = document.getElementById('task-count');
        c.innerHTML = '';
        if (n) n.textContent = tasks.length;

        const recent = tasks.slice(-10);
        recent.forEach(t => {
            const isDone = t.status === 'completed';
            const isRunning = t.status === 'in_progress' || t.status === 'assigned';
            const sc = isDone ? 'st-done' : isRunning ? 'st-busy' : 'st-idle';

            // 状态信息
            const sm = { 'pending': '等待分配', 'assigned': '已分配', 'in_progress': '运输中', 'completed': '已完成' };
            const statusText = sm[t.status] || t.status;

            // 节点名称（如果有nodeMap）
            const pn = nodeMap ? (nodeMap[t.pickup_node]?.name || `节点${t.pickup_node}`) : `节点${t.pickup_node}`;
            const dn = nodeMap ? (nodeMap[t.delivery_node]?.name || `节点${t.delivery_node}`) : `节点${t.delivery_node}`;

            const d = document.createElement('div');
            d.className = `ditem ${sc}`;

            if (isDone) {
                // 已完成任务：更丰富的展示
                d.innerHTML = `
                    <div class="ditem-info">
                        <span class="ditem-name">
                            <span class="task-check">✓</span>
                            任务 #${t.id}
                        </span>
                        <span class="ditem-meta task-done-meta">
                            ${pn} → ${dn}
                            ${t.vehicle_id !== null ? ` · 车辆${t.vehicle_id + 1}完成` : ''}
                        </span>
                    </div>
                    <span class="task-done-badge">完成</span>
                `;
            } else {
                // 进行中/等待中
                let statusIcon = '';
                if (t.status === 'pending') statusIcon = '<span class="task-pending-dot"></span>';
                else if (isRunning) statusIcon = '<span class="task-running-dot"></span>';

                d.innerHTML = `
                    <div class="ditem-info">
                        <span class="ditem-name">${statusIcon}任务 #${t.id}</span>
                        <span class="ditem-meta">${pn} → ${dn} · ${statusText}</span>
                    </div>
                `;
            }
            c.appendChild(d);
        });
    }

    // 地图点击处理
    handleMapClick(worldX, worldY) {
        if (this.editMode === 'add') {
            const name = document.getElementById('node-name-input')?.value || '';
            const autoConnect = document.getElementById('auto-connect')?.checked ?? true;
            this.onMapClick?.(worldX, worldY, this.selectedNodeType, name, autoConnect);
        }
    }

    // 节点点击处理
    handleNodeClick(nodeId) {
        if (this.editMode === 'connect') {
            if (!this.connectFirst) {
                this.connectFirst = nodeId;
                this._updateConnectInfo();
            } else {
                if (this.connectFirst !== nodeId) {
                    this.onNodeClick?.(this.connectFirst, nodeId, 'connect');
                }
                this.connectFirst = null;
                this._updateConnectInfo();
            }
        } else if (this.editMode === 'delete') {
            this.onNodeClick?.(nodeId, null, 'delete');
        }
    }

    // 道路点击处理
    handleRoadClick(fromId, toId) {
        if (this.editMode === 'delete') {
            this.onRoadClick?.(fromId, toId);
        } else if (this.editMode === 'congestion') {
            // 设置单条道路拥堵
            this.onSingleRoadCongestion?.(fromId, toId, this.selectedCongestion);
        }
    }

    _updateConnectInfo() {
        const el = document.getElementById('connect-info');
        if (!el) return;
        if (this.connectFirst) {
            el.textContent = `已选择节点 ${this.connectFirst}，请点击终点节点`;
            el.style.background = 'var(--green-light)';
            el.style.color = 'var(--green)';
        } else {
            el.textContent = '请点击起点节点';
            el.style.background = 'var(--blue-light)';
            el.style.color = 'var(--blue)';
        }
    }

    setRunningState(running) {
        document.getElementById('btn-start').disabled = running;
        document.getElementById('btn-pause').disabled = !running;

        const bar = document.getElementById('sim-status-bar');
        const label = bar.querySelector('.status-label');
        bar.className = 'sim-status-bar';

        if (running) {
            bar.classList.add('running');
            label.textContent = '仿真运行中';
        } else {
            const t = document.getElementById('stat-time');
            if (t && t.textContent !== '0') {
                bar.classList.add('paused');
                label.textContent = '已暂停';
            } else {
                label.textContent = '就绪';
            }
        }
    }
}

class Toast {
    static _el = null;
    static _get() { if (!this._el) this._el = document.getElementById('toast-container'); return this._el; }
    static _show(msg, type) {
        const c = this._get(); if (!c) return;
        const t = document.createElement('div');
        t.className = `toast ${type}`;
        t.textContent = msg;
        c.appendChild(t);
        setTimeout(() => t.remove(), 3000);
    }
    static info(m)    { this._show(m, 'info'); }
    static success(m) { this._show(m, 'success'); }
    static warning(m) { this._show(m, 'warning'); }
    static error(m)   { this._show(m, 'error'); }
}
