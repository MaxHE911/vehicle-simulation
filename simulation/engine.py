"""仿真引擎"""
import time
from simulation.vehicle import Vehicle
from simulation.map_data import MapData
from algorithms.pathfinding import find_path


class Task:
    """运输任务"""

    PENDING = 'pending'
    ASSIGNED = 'assigned'
    IN_PROGRESS = 'in_progress'
    COMPLETED = 'completed'

    def __init__(self, task_id, pickup_node, delivery_node):
        self.id = task_id
        self.pickup_node = pickup_node
        self.delivery_node = delivery_node
        self.status = self.PENDING
        self.vehicle_id = None
        self.created_at = time.time()
        self.completed_at = None

    def to_dict(self):
        return {
            'id': self.id,
            'pickup_node': self.pickup_node,
            'delivery_node': self.delivery_node,
            'status': self.status,
            'vehicle_id': self.vehicle_id,
            'completed_at': self.completed_at
        }


class SimulationEngine:
    """仿真引擎"""

    def __init__(self):
        self.map_data = MapData()
        self.vehicles = {}
        self.tasks = {}
        self.running = False
        self.speed = 1.0
        self.next_vehicle_id = 0
        self.next_task_id = 0
        self.start_time = None
        self.elapsed_time = 0.0
        self.completed_tasks = 0
        self.total_distance = 0.0

    def load_map(self, filepath):
        """加载地图"""
        self.map_data.load(filepath)
        # 在仓库节点放置初始车辆
        warehouses = [n for n in self.map_data.nodes if n['type'] == 'warehouse']
        if warehouses:
            for i, wh in enumerate(warehouses[:2]):
                self.add_vehicle(wh['id'])

    def add_vehicle(self, node_id):
        """添加车辆"""
        vid = self.next_vehicle_id
        self.next_vehicle_id += 1
        node = self.map_data.get_node(node_id)
        v = Vehicle(vid, node_id, f'车辆{vid + 1}')
        if node:
            v.x = node['x']
            v.y = node['y']
        self.vehicles[vid] = v
        return v

    def remove_vehicle(self, vehicle_id):
        """删除车辆"""
        if vehicle_id in self.vehicles:
            v = self.vehicles[vehicle_id]
            if v.status != Vehicle.IDLE:
                return False, '车辆正在执行任务，无法删除'
            del self.vehicles[vehicle_id]
            return True, '删除成功'
        return False, '车辆不存在'

    def create_task(self, pickup_node, delivery_node):
        """创建运输任务"""
        tid = self.next_task_id
        self.next_task_id += 1
        task = Task(tid, pickup_node, delivery_node)
        self.tasks[tid] = task
        self._assign_task(task)
        # 记录日志
        try:
            from database import log_event
            log_event('create_task', f'创建任务#{tid}: 节点{pickup_node}→节点{delivery_node}，分配车辆:{task.vehicle_id}')
        except Exception:
            pass
        return task

    def _assign_task(self, task):
        """为任务分配车辆（最近空闲车辆优先）"""
        idle_vehicles = [v for v in self.vehicles.values() if v.status == Vehicle.IDLE]
        if not idle_vehicles:
            return False

        # 找到离取货点最近的空闲车辆
        pickup_node = self.map_data.get_node(task.pickup_node)
        if not pickup_node:
            return False

        best_vehicle = None
        best_distance = float('inf')
        best_result = None

        for v in idle_vehicles:
            result = find_path(self.map_data.nodes, self.map_data.roads,
                               v.node_id, task.pickup_node)
            if result and result['distance'] < best_distance:
                best_distance = result['distance']
                best_vehicle = v
                best_result = result

        if best_vehicle:
            best_vehicle.status = Vehicle.TO_PICKUP
            best_vehicle.task = task
            task.status = Task.ASSIGNED
            task.vehicle_id = best_vehicle.id

            # 复用之前计算的路径结果
            if best_result:
                best_vehicle.path = best_result['path']
                best_vehicle.set_path(best_result['path_coords'])
            return True

        return False

    def start(self):
        """开始仿真"""
        self.running = True
        if self.start_time is None:
            self.start_time = time.time()
        try:
            from database import log_event
            log_event('sim_start', f'仿真启动，车辆:{len(self.vehicles)}，任务:{len(self.tasks)}')
        except Exception:
            pass

    def pause(self):
        """暂停仿真"""
        self.running = False
        try:
            from database import log_event
            log_event('sim_pause', f'仿真暂停，已完成:{self.completed_tasks}')
        except Exception:
            pass

    def reset(self):
        """重置仿真"""
        self.running = False
        self.vehicles.clear()
        self.tasks.clear()
        self.next_vehicle_id = 0
        self.next_task_id = 0
        self.start_time = None
        self.elapsed_time = 0.0
        self.completed_tasks = 0
        self.total_distance = 0.0
        # 重新加载地图初始车辆
        warehouses = [n for n in self.map_data.nodes if n['type'] == 'warehouse']
        if warehouses:
            for wh in warehouses[:2]:
                self.add_vehicle(wh['id'])

    def set_speed(self, speed):
        """设置仿真速度"""
        self.speed = max(0.1, min(5.0, speed))

    def update(self):
        """仿真步进，返回所有车辆状态"""
        if not self.running:
            return []

        for v in self.vehicles.values():
            if v.status == Vehicle.IDLE:
                continue

            # 更新速度（受仿真速度倍率影响）
            v.speed = 2.0 * self.speed

            arrived = v.update(1)

            if arrived:
                self._handle_arrival(v)

        self.elapsed_time += 0.016 * self.speed  # 约60fps
        # 返回所有车辆（包括空闲的），避免前端额外请求
        return [v.to_dict() for v in self.vehicles.values()]

    def _handle_arrival(self, vehicle):
        """处理车辆到达逻辑"""
        if vehicle.status == Vehicle.TO_PICKUP:
            # 到达取货点，开始装货
            vehicle.node_id = vehicle.task.pickup_node

            # 规划到配送点的路径
            result = find_path(self.map_data.nodes, self.map_data.roads,
                               vehicle.node_id, vehicle.task.delivery_node)
            if result:
                vehicle.status = Vehicle.DELIVERING
                vehicle.path = result['path']
                vehicle.set_path(result['path_coords'])
                vehicle.task.status = Task.IN_PROGRESS
            else:
                # 无路径可达，任务失败，车辆回到空闲
                vehicle.task.status = Task.COMPLETED
                vehicle.status = Vehicle.IDLE
                vehicle.task = None

        elif vehicle.status == Vehicle.DELIVERING:
            # 到达配送点，任务完成
            vehicle.node_id = vehicle.task.delivery_node
            completed_task_id = vehicle.task.id
            vehicle.task.status = Task.COMPLETED
            vehicle.task.completed_at = time.time()
            vehicle.trips_completed += 1
            vehicle.status = Vehicle.IDLE
            vehicle.task = None
            self.completed_tasks += 1
            # 记录日志
            try:
                from database import log_event
                log_event('task_completed', f'任务#{completed_task_id}完成，车辆:{vehicle.name}，累计里程:{round(vehicle.total_distance,1)}m')
            except Exception:
                pass

            # 检查是否有待分配的任务
            pending = [t for t in self.tasks.values() if t.status == Task.PENDING]
            if pending:
                self._assign_task(pending[0])

    def get_stats(self):
        """获取统计数据"""
        total_vehicles = len(self.vehicles)
        idle_vehicles = sum(1 for v in self.vehicles.values() if v.status == Vehicle.IDLE)
        busy_vehicles = total_vehicles - idle_vehicles
        total_trips = sum(v.trips_completed for v in self.vehicles.values())
        total_dist = sum(v.total_distance for v in self.vehicles.values())

        return {
            'total_vehicles': total_vehicles,
            'idle_vehicles': idle_vehicles,
            'busy_vehicles': busy_vehicles,
            'total_tasks': len(self.tasks),
            'completed_tasks': self.completed_tasks,
            'pending_tasks': sum(1 for t in self.tasks.values() if t.status == Task.PENDING),
            'total_trips': total_trips,
            'total_distance': round(total_dist, 1),
            'elapsed_time': round(self.elapsed_time, 1),
            'running': self.running,
            'speed': self.speed
        }

    def get_vehicles(self):
        return [v.to_dict() for v in self.vehicles.values()]

    def get_tasks(self):
        return [t.to_dict() for t in self.tasks.values()]
