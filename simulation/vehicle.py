"""车辆模型"""
import math


class Vehicle:
    """车辆实体"""

    # 车辆状态
    IDLE = 'idle'               # 空闲
    TO_PICKUP = 'to_pickup'     # 前往取货点
    LOADING = 'loading'         # 装货中
    DELIVERING = 'delivering'   # 运输中
    UNLOADING = 'unloading'     # 卸货中
    RETURNING = 'returning'     # 返回仓库

    def __init__(self, vehicle_id, node_id, name=None):
        self.id = vehicle_id
        self.name = name or f'车辆{vehicle_id}'
        self.node_id = node_id          # 当前所在节点
        self.status = self.IDLE
        self.x = 0                      # 当前像素坐标
        self.y = 0
        self.path = []                  # 当前路径节点序列
        self.path_coords = []           # 当前路径坐标序列
        self.path_index = 0             # 当前路径进度
        self.progress = 0.0             # 当前路段进度 (0~1)
        self.speed = 2.0                # 移动速度(像素/帧)
        self.task = None                # 当前任务
        self.total_distance = 0.0       # 累计行驶距离
        self.trips_completed = 0        # 完成趟次
        self.color = self._get_color(vehicle_id)

    def _get_color(self, vid):
        """根据ID分配颜色"""
        colors = ['#3498db', '#e74c3c', '#2ecc71', '#f39c12', '#9b59b6',
                  '#1abc9c', '#e67e22', '#34495e']
        return colors[vid % len(colors)]

    def set_path(self, path_coords):
        """设置移动路径"""
        self.path_coords = path_coords
        self.path_index = 0
        self.progress = 0.0

    def update(self, dt):
        """更新车辆位置，返回是否到达终点"""
        if not self.path_coords or self.path_index >= len(self.path_coords) - 1:
            return True

        current = self.path_coords[self.path_index]
        next_point = self.path_coords[self.path_index + 1]

        dx = next_point['x'] - current['x']
        dy = next_point['y'] - current['y']
        segment_length = math.sqrt(dx * dx + dy * dy)

        if segment_length == 0:
            self.path_index += 1
            return self.path_index >= len(self.path_coords) - 1

        self.progress += self.speed / segment_length

        if self.progress >= 1.0:
            self.progress = 0.0
            self.path_index += 1
            self.x = next_point['x']
            self.y = next_point['y']
            self.total_distance += segment_length

            if self.path_index >= len(self.path_coords) - 1:
                return True
        else:
            self.x = current['x'] + dx * self.progress
            self.y = current['y'] + dy * self.progress

        return False

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'node_id': self.node_id,
            'status': self.status,
            'x': self.x,
            'y': self.y,
            'color': self.color,
            'total_distance': round(self.total_distance, 1),
            'trips_completed': self.trips_completed,
            'task_id': self.task.id if self.task else None,
            'path_coords': self.path_coords,
            'path_index': self.path_index
        }
