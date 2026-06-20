/**
 * Canvas地图渲染器 — 性能优化版
 */
class MapRenderer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.mapData = null;
        this.vehicles = [];
        this.offsetX = 0;
        this.offsetY = 0;
        this.scale = 1;
        this.isDragging = false;
        this.dragStartX = 0;
        this.dragStartY = 0;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.hoveredNode = null;
        this.hoveredRoad = null;
        this.mouseX = 0;
        this.mouseY = 0;
        this.nodeRadius = 18;
        this.vehicleSize = 12;
        this.time = 0;
        this.editMode = 'view';
        this.dirty = true;         // 脏标记：需要重绘
        this.lastHoveredNode = null; // 上次悬停的节点，避免重复DOM更新

        // 离屏Canvas缓存静态元素
        this.staticCanvas = document.createElement('canvas');
        this.staticCtx = this.staticCanvas.getContext('2d');
        this.staticDirty = true;   // 静态层需要重绘

        // 预计算的nodeMap缓存
        this._nodeMap = null;

        // 车辆图片
        this.carImage = new Image();
        this.carImageLoaded = false;
        this.carImage.src = '/image/car.png';
        this.carImage.onload = () => { this.carImageLoaded = true; this.dirty = true; };
        this.carImage.onerror = () => console.warn('车辆图片加载失败，使用备用渲染');

        // 节点图片（可选，放image文件夹下即可自动加载）
        this.nodeIcons = {};
        const iconMap = {
            'warehouse': '/image/warehouse-icon.png',
            'delivery': '/image/packagedelivery-icon.png',
            'intersection': '/image/intersection-road.png',
        };
        Object.entries(iconMap).forEach(([type, src]) => {
            const img = new Image();
            img.src = src;
            img.onload = () => { this.nodeIcons[type] = img; this.dirty = true; };
        });

        // 道路图片
        this.roadImage = new Image();
        this.roadImageLoaded = false;
        this.roadImage.src = '/image/Road_icon.png';
        this.roadImage.onload = () => { this.roadImageLoaded = true; this.staticDirty = true; this.dirty = true; };

        // 回调
        this.onMapClick = null;
        this.onNodeClick = null;
        this.onRoadClick = null;

        this._setupEvents();
        this._resize();
        window.addEventListener('resize', () => this._resize());
        this._animate();
    }

    setEditMode(mode) { this.editMode = mode; }

    _setupEvents() {
        this.canvas.addEventListener('mousedown', (e) => {
            this.isDragging = true;
            this.dragStartX = e.clientX;
            this.dragStartY = e.clientY;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
        });

        this.canvas.addEventListener('mousemove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouseX = e.clientX - rect.left;
            this.mouseY = e.clientY - rect.top;
            if (this.isDragging) {
                this.offsetX += e.clientX - this.lastMouseX;
                this.offsetY += e.clientY - this.lastMouseY;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                this.dirty = true; // 拖拽时需要重绘
            }
            this._checkHover(this.mouseX, this.mouseY);
            this._checkRoadHover(this.mouseX, this.mouseY);
            this._updateCoord();
        });

        this.canvas.addEventListener('mouseup', (e) => {
            const dx = Math.abs(e.clientX - this.dragStartX);
            const dy = Math.abs(e.clientY - this.dragStartY);
            // 只有拖拽距离很小时才算点击
            if (dx < 5 && dy < 5) {
                this._handleClick(this.mouseX, this.mouseY);
            }
            this.isDragging = false;
        });
        this.canvas.addEventListener('mouseleave', () => {
            this.isDragging = false;
            this.hoveredNode = null;
            this._hideTooltip();
        });

        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const rect = this.canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left, my = e.clientY - rect.top;
            const z = e.deltaY > 0 ? 0.92 : 1.08;
            const ns = Math.max(0.3, Math.min(3, this.scale * z));
            this.offsetX = mx - (mx - this.offsetX) * (ns / this.scale);
            this.offsetY = my - (my - this.offsetY) * (ns / this.scale);
            this.scale = ns;
            this.dirty = true; // 缩放时需要重绘
        });

        document.getElementById('zoom-in')?.addEventListener('click', () => { this.scale = Math.min(3, this.scale * 1.25); this.dirty = true; });
        document.getElementById('zoom-out')?.addEventListener('click', () => { this.scale = Math.max(0.3, this.scale * 0.8); this.dirty = true; });
        document.getElementById('zoom-fit')?.addEventListener('click', () => { this.fitToView(); this.dirty = true; });
    }

    _resize() {
        const c = this.canvas.parentElement;
        const dpr = window.devicePixelRatio || 1;
        this.canvas.width = c.clientWidth * dpr;
        this.canvas.height = c.clientHeight * dpr;
        this.canvas.style.width = c.clientWidth + 'px';
        this.canvas.style.height = c.clientHeight + 'px';
        this.ctx.setTransform(1, 0, 0, 1, 0, 0); // 重置变换矩阵
        this.ctx.scale(dpr, dpr);
        this.dw = c.clientWidth;
        this.dh = c.clientHeight;
    }

    fitToView() {
        if (!this.mapData) return;
        const pad = 60;
        const sx = (this.dw - pad * 2) / this.mapData.width;
        const sy = (this.dh - pad * 2) / this.mapData.height;
        this.scale = Math.min(sx, sy, 1.5);
        this.offsetX = (this.dw - this.mapData.width * this.scale) / 2;
        this.offsetY = (this.dh - this.mapData.height * this.scale) / 2;
    }

    setMapData(data) {
        this.mapData = data;
        // 预计算nodeMap缓存
        this._nodeMap = {};
        if (data && data.nodes) {
            data.nodes.forEach(n => { this._nodeMap[n.id] = n; });
        }
        this.staticDirty = true;
        this.dirty = true;
        this.fitToView();
    }

    setVehicles(v) {
        this.vehicles = v;
        this.dirty = true; // 车辆变化需要重绘
    }

    setEditMode(mode) {
        this.editMode = mode;
        this.dirty = true;
    }

    _animate() {
        this.time += 0.016;
        // 只在脏标记或动画需要时重绘
        const hasAnimatedElements = this.editMode === 'delete' || this.vehicles.some(v => v.status !== 'idle');
        if (this.dirty || hasAnimatedElements) {
            this.render();
            this.dirty = false;
        }
        requestAnimationFrame(() => this._animate());
    }

    _handleClick(mx, my) {
        if (!this.mapData) return;
        const worldX = (mx - this.offsetX) / this.scale;
        const worldY = (my - this.offsetY) / this.scale;

        // 检查是否点击了节点
        for (const n of this.mapData.nodes) {
            const sx = n.x * this.scale + this.offsetX;
            const sy = n.y * this.scale + this.offsetY;
            const r = this.nodeRadius * this.scale;
            if ((mx - sx) ** 2 + (my - sy) ** 2 < (r * 1.5) ** 2) {
                this.onNodeClick?.(n.id);
                return;
            }
        }

        // 检查是否点击了道路（线段附近）— 删除模式或路况编辑模式
        if (this.editMode === 'delete' || this.editMode === 'congestion') {
            const nm = this._nodeMap || {};
            for (const road of this.mapData.roads) {
                const a = nm[road.from], b = nm[road.to];
                if (!a || !b) continue;
                const ax = a.x * this.scale + this.offsetX;
                const ay = a.y * this.scale + this.offsetY;
                const bx = b.x * this.scale + this.offsetX;
                const by = b.y * this.scale + this.offsetY;
                if (this._pointToSegmentDist(mx, my, ax, ay, bx, by) < 10) {
                    this.onRoadClick?.(road.from, road.to);
                    return;
                }
            }
        }

        // 点击空白区域 — 添加模式下添加节点
        if (this.editMode === 'add') {
            this.onMapClick?.(worldX, worldY);
        }
    }

    _pointToSegmentDist(px, py, ax, ay, bx, by) {
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        if (len2 === 0) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
        let t = ((px - ax) * dx + (py - ay) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const cx = ax + t * dx, cy = ay + t * dy;
        return Math.sqrt((px - cx) ** 2 + (py - cy) ** 2);
    }

    _checkRoadHover(mx, my) {
        if (!this.mapData || (this.editMode !== 'delete' && this.editMode !== 'congestion')) {
            if (this.hoveredRoad) { this.hoveredRoad = null; this.dirty = true; }
            return;
        }
        const nm = this._nodeMap || {};
        let found = null;
        for (const road of this.mapData.roads) {
            const a = nm[road.from], b = nm[road.to];
            if (!a || !b) continue;
            const ax = a.x * this.scale + this.offsetX;
            const ay = a.y * this.scale + this.offsetY;
            const bx = b.x * this.scale + this.offsetX;
            const by = b.y * this.scale + this.offsetY;
            if (this._pointToSegmentDist(mx, my, ax, ay, bx, by) < 10) {
                found = road;
                break;
            }
        }
        if (found !== this.hoveredRoad) {
            this.hoveredRoad = found;
            this.dirty = true;
        }
    }

    _checkHover(mx, my) {
        if (!this.mapData) return;
        let found = null;
        for (const n of this.mapData.nodes) {
            const sx = n.x * this.scale + this.offsetX;
            const sy = n.y * this.scale + this.offsetY;
            const r = this.nodeRadius * this.scale;
            if ((mx - sx) ** 2 + (my - sy) ** 2 < (r * 1.4) ** 2) { found = n; break; }
        }

        // 只在悬停节点变化时更新DOM和标记dirty
        if (found !== this.lastHoveredNode) {
            this.hoveredNode = found;
            this.lastHoveredNode = found;
            this.dirty = true;

            const tip = document.getElementById('map-tooltip');
            if (found && tip) {
                const tl = { warehouse: '仓库', delivery: '配送点', intersection: '路口' }[found.type] || '';
                tip.innerHTML = `
                    <div class="tip-title">${found.name}</div>
                    <div class="tip-row"><span>类型</span><span>${tl}</span></div>
                    <div class="tip-row"><span>坐标</span><span>(${found.x}, ${found.y})</span></div>
                `;
                tip.style.display = 'block';
            } else { this._hideTooltip(); }
        }

        // 更新tooltip位置（不重绘Canvas）
        const tip = document.getElementById('map-tooltip');
        if (found && tip) {
            tip.style.left = Math.min(mx + 16, this.dw - 160) + 'px';
            tip.style.top = (my - 10) + 'px';
        }
    }

    _hideTooltip() { document.getElementById('map-tooltip')?.style.setProperty('display', 'none'); }

    _updateCoord() {
        const el = document.getElementById('cursor-coord');
        if (!el || !this.mapData) return;
        const wx = Math.round((this.mouseX - this.offsetX) / this.scale);
        const wy = Math.round((this.mouseY - this.offsetY) / this.scale);
        el.textContent = `X: ${wx}  Y: ${wy}`;
    }

    render() {
        const ctx = this.ctx;
        ctx.fillStyle = '#eef1f6';
        ctx.fillRect(0, 0, this.dw, this.dh);
        if (!this.mapData) return;

        // 渲染静态层到离屏Canvas（只在地图数据变化或缩放/平移时重绘）
        if (this.staticDirty) {
            this._renderStaticLayer();
            this.staticDirty = false;
        }

        ctx.save();
        ctx.translate(this.offsetX, this.offsetY);
        ctx.scale(this.scale, this.scale);

        // 绘制缓存的静态层
        ctx.drawImage(this.staticCanvas, 0, 0);

        // 绘制动态元素
        this._drawTrails(ctx);
        this._drawNodes(ctx);
        this._drawVehicles(ctx);
        ctx.restore();
    }

    _renderStaticLayer() {
        const w = this.mapData.width;
        const h = this.mapData.height;
        this.staticCanvas.width = w;
        this.staticCanvas.height = h;
        const ctx = this.staticCtx;

        ctx.fillStyle = '#eef1f6';
        ctx.fillRect(0, 0, w, h);

        // 批量绘制网格线（一次beginPath）
        ctx.strokeStyle = '#dde1e8';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        const s = 50;
        for (let x = 0; x <= w; x += s) {
            ctx.moveTo(x, 0); ctx.lineTo(x, h);
        }
        for (let y = 0; y <= h; y += s) {
            ctx.moveTo(0, y); ctx.lineTo(w, y);
        }
        ctx.stroke();

        // 绘制道路
        this._drawRoads(ctx);
    }

    _drawRoads(ctx) {
        const nm = this._nodeMap || {};
        if (!this._nodeMap) {
            this.mapData.nodes.forEach(n => { nm[n.id] = n; });
            this._nodeMap = nm;
        }

        const useImage = this.roadImageLoaded;

        this.mapData.roads.forEach(r => {
            const a = nm[r.from], b = nm[r.to];
            if (!a || !b) return;
            const c = r.congestion || 0;

            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx);
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;

            if (useImage) {
                // 使用道路图片
                const roadWidth = 20; // 道路图片的显示宽度
                ctx.save();
                ctx.translate(midX, midY);
                ctx.rotate(angle + Math.PI / 2); // 图片是竖着的，需要旋转
                ctx.drawImage(this.roadImage, -roadWidth / 2, -dist / 2, roadWidth, dist);

                // 拥堵叠加色
                if (c > 0) {
                    let overlay;
                    if (c < 0.3) overlay = 'rgba(163,217,163,0.3)';
                    else if (c < 0.6) overlay = 'rgba(230,211,122,0.4)';
                    else overlay = 'rgba(230,144,144,0.5)';
                    ctx.fillStyle = overlay;
                    ctx.fillRect(-roadWidth / 2, -dist / 2, roadWidth, dist);
                }
                ctx.restore();

                // 悬停高亮（删除模式红色，路况模式蓝色）
                if (this.hoveredRoad === r && (this.editMode === 'delete' || this.editMode === 'congestion')) {
                    ctx.save();
                    ctx.translate(midX, midY);
                    ctx.rotate(angle + Math.PI / 2);
                    ctx.strokeStyle = this.editMode === 'delete' ? '#ef4444' : '#3b82f6';
                    ctx.lineWidth = 3;
                    ctx.strokeRect(-roadWidth / 2 - 2, -dist / 2 - 2, roadWidth + 4, dist + 4);
                    ctx.restore();
                }
            } else {
                // 备用：线条绘制
                let col;
                if (this.hoveredRoad === r && this.editMode === 'delete') col = '#ef4444';
                else if (this.hoveredRoad === r && this.editMode === 'congestion') col = '#3b82f6';
                else if (c === 0) col = '#c8cdd5';
                else if (c < 0.3) col = '#a3d9a3';
                else if (c < 0.6) col = '#e6d37a';
                else col = '#e69090';

                ctx.strokeStyle = col;
                ctx.lineWidth = (this.editMode === 'delete' && this.hoveredRoad === r) ? 8 : 6;
                ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();

                ctx.strokeStyle = c > 0.5 ? '#d4a06044' : '#b0b8c444';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 5]);
                ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                ctx.setLineDash([]);
            }

            // 距离标签
            ctx.fillStyle = '#8a919d';
            ctx.font = '10px "Noto Sans SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(r.distance + '', midX, midY - 6);
        });
    }

    _drawTrails(ctx) {
        this.vehicles.forEach(v => {
            if (v.status === 'idle' || !v.path_coords || v.path_coords.length < 2) return;
            ctx.strokeStyle = v.color + '33';
            ctx.lineWidth = 3;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(v.path_coords[0].x, v.path_coords[0].y);
            v.path_coords.forEach(p => ctx.lineTo(p.x, p.y));
            ctx.stroke();
            ctx.setLineDash([]);
        });
    }

    _drawNodes(ctx) {
        this.mapData.nodes.forEach(node => {
            const r = this.nodeRadius;
            const hov = this.hoveredNode === node;
            const nr = hov ? r * 1.15 : r;
            const hasIcon = !!this.nodeIcons[node.type];

            let fill, fallbackIcon;
            if (node.type === 'warehouse') { fill = '#f97316'; fallbackIcon = '仓'; }
            else if (node.type === 'delivery') { fill = '#22c55e'; fallbackIcon = '配'; }
            else { fill = '#94a3b8'; fallbackIcon = ''; }

            const isDeleteHov = this.editMode === 'delete' && hov;

            // 只有在没有图标时才画背景圆（有图标时透明显示）
            if (!hasIcon) {
                // 外圈光晕
                ctx.beginPath();
                ctx.arc(node.x, node.y, nr + 4, 0, Math.PI * 2);
                ctx.fillStyle = isDeleteHov ? 'rgba(239,68,68,0.2)' : fill + '15';
                ctx.fill();

                // 主圆（背景）
                ctx.beginPath();
                ctx.arc(node.x, node.y, nr, 0, Math.PI * 2);
                ctx.fillStyle = isDeleteHov ? '#ef4444' : fill;
                ctx.fill();
                ctx.strokeStyle = hov ? '#ffffff' : fill + 'cc';
                ctx.lineWidth = hov ? 3 : 2;
                ctx.stroke();
            } else {
                // 有图标时只画悬停效果
                if (hov) {
                    ctx.beginPath();
                    ctx.arc(node.x, node.y, nr + 6, 0, Math.PI * 2);
                    ctx.fillStyle = isDeleteHov ? 'rgba(239,68,68,0.2)' : 'rgba(59,130,246,0.15)';
                    ctx.fill();
                    ctx.strokeStyle = isDeleteHov ? '#ef4444' : '#3b82f6';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
                if (isDeleteHov) {
                    ctx.beginPath();
                    ctx.arc(node.x, node.y, nr + 6, 0, Math.PI * 2);
                    ctx.fillStyle = 'rgba(239,68,68,0.2)';
                    ctx.fill();
                    ctx.strokeStyle = '#ef4444';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
            }

            // 悬停白环（只有无图标时）
            if (hov && !hasIcon) {
                ctx.beginPath();
                ctx.arc(node.x, node.y, nr + 3, 0, Math.PI * 2);
                ctx.strokeStyle = isDeleteHov ? '#ef444488' : '#ffffff88';
                ctx.lineWidth = 2;
                ctx.stroke();
            }

            // 删除模式 X 标记
            if (isDeleteHov) {
                ctx.strokeStyle = hasIcon ? '#ef4444' : '#ffffff';
                ctx.lineWidth = 2.5;
                const xs = (hasIcon ? nr + 6 : nr) * 0.4;
                ctx.beginPath();
                ctx.moveTo(node.x - xs, node.y - xs);
                ctx.lineTo(node.x + xs, node.y + xs);
                ctx.moveTo(node.x + xs, node.y - xs);
                ctx.lineTo(node.x - xs, node.y + xs);
                ctx.stroke();
            }

            // 图标：优先用图片，否则用文字
            const iconImg = this.nodeIcons[node.type];
            if (iconImg) {
                const imgSize = nr * 2;
                ctx.drawImage(iconImg, node.x - imgSize / 2, node.y - imgSize / 2, imgSize, imgSize);
            } else if (fallbackIcon) {
                ctx.fillStyle = '#ffffff';
                ctx.font = `bold ${Math.round(nr * 0.85)}px "Noto Sans SC", sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(fallbackIcon, node.x, node.y + 1);
            }

            // 名称
            ctx.fillStyle = hov ? '#1a1d23' : '#5a6270';
            ctx.font = `${hov ? '12' : '10'}px "Noto Sans SC", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(node.name || '', node.x, node.y + nr + 6);
        });
    }

    _drawVehicles(ctx) {
        this.vehicles.forEach(v => {
            const s = this.vehicleSize;
            const { x, y } = v;
            if (x === 0 && y === 0) return;

            // 光晕
            const pulse = Math.sin(this.time * 3 + v.id * 2) * 0.3 + 0.7;
            ctx.beginPath();
            ctx.arc(x, y, s + 6, 0, Math.PI * 2);
            ctx.fillStyle = v.color + Math.round(40 * pulse).toString(16).padStart(2, '0');
            ctx.fill();

            // 计算旋转角度
            let angle = 0;
            if (v.status !== 'idle' && v.path_coords && v.path_index < v.path_coords.length - 1) {
                const curr = v.path_coords[v.path_index];
                const next = v.path_coords[v.path_index + 1];
                if (next) {
                    angle = Math.atan2(next.y - curr.y, next.x - curr.x);
                }
            }

            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);

            if (this.carImageLoaded) {
                // 使用车辆图片
                const imgSize = s * 2.2;
                ctx.drawImage(this.carImage, -imgSize / 2, -imgSize / 2, imgSize, imgSize);
            } else {
                // 备用：椭圆+箭头
                const hw = s * 0.7, hh = s * 0.45;
                ctx.beginPath();
                ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
                ctx.fillStyle = v.color;
                ctx.fill();
                ctx.strokeStyle = '#ffffff88';
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(hw + 2, 0);
                ctx.lineTo(hw - 5, -hh * 0.6);
                ctx.lineTo(hw - 5, hh * 0.6);
                ctx.closePath();
                ctx.fillStyle = '#ffffffcc';
                ctx.fill();
            }

            ctx.restore();

            // 名称标签
            ctx.font = 'bold 10px "Noto Sans SC", sans-serif';
            const nw = ctx.measureText(v.name).width + 10;
            ctx.fillStyle = '#ffffffdd';
            ctx.beginPath();
            ctx.roundRect(x - nw / 2, y - s - 20, nw, 16, 4);
            ctx.fill();
            ctx.strokeStyle = '#d0d5dd';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(x - nw / 2, y - s - 20, nw, 16, 4);
            ctx.stroke();
            ctx.fillStyle = '#1a1d23';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(v.name, x, y - s - 12);

            // 状态标签
            let stText = '', stColor = '#94a3b8';
            if (v.status === 'idle') { stText = '待命'; stColor = '#22c55e'; }
            else if (v.status === 'to_pickup') { stText = '取货中'; stColor = '#d97706'; }
            else if (v.status === 'delivering') { stText = '运输中'; stColor = '#3b82f6'; }
            if (stText) {
                ctx.font = '9px "Noto Sans SC", sans-serif';
                const sw = ctx.measureText(stText).width + 8;
                ctx.fillStyle = stColor + '18';
                ctx.beginPath();
                ctx.roundRect(x - sw / 2, y + s + 5, sw, 14, 4);
                ctx.fill();
                ctx.fillStyle = stColor;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(stText, x, y + s + 12);
            }
        });
    }
}
