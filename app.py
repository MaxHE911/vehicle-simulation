"""Flask后端 - 车辆运输机动仿真"""
import os
import math
from flask import Flask, jsonify, request, send_from_directory
from simulation.engine import SimulationEngine
from simulation.map_data import MapData
from algorithms.pathfinding import find_path

# 数据库模块
from database import (
    init_database, log_event, get_logs, save_snapshot, load_snapshot, get_all_maps, clear_all,
    db_add_node, db_delete_node, db_add_road, db_delete_road,
    db_add_vehicle, db_delete_vehicle, db_add_task, db_update_task_status,
    db_update_vehicle_status, db_update_congestion,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, 'static')

app = Flask(__name__, static_folder=STATIC_DIR, static_url_path='')
engine = SimulationEngine()


# ========== 页面路由 ==========

@app.route('/')
def index():
    return send_from_directory(STATIC_DIR, 'index.html')


@app.route('/image/<path:filename>')
def serve_image(filename):
    return send_from_directory(os.path.join(BASE_DIR, 'image'), filename)


# ========== 地图API ==========

@app.route('/api/map', methods=['GET'])
def get_map():
    """获取地图数据"""
    return jsonify(engine.map_data.to_dict())


# ========== 节点API ==========

@app.route('/api/nodes', methods=['POST'])
def add_node():
    """添加节点"""
    data = request.get_json()
    if not data:
        return jsonify({'error': '请求数据无效'}), 400
    x = data.get('x')
    y = data.get('y')
    node_type = data.get('type', 'intersection')
    name = data.get('name')

    if x is None or y is None:
        return jsonify({'error': '需要指定坐标'}), 400
    if node_type not in ('warehouse', 'delivery', 'intersection'):
        return jsonify({'error': '无效的节点类型'}), 400

    node = engine.map_data.add_node(int(x), int(y), node_type, name)
    # 写入数据库nodes表
    try:
        db_add_node(node['id'], int(x), int(y), node_type, node['name'])
    except Exception:
        pass
    # 自动连接最近的节点
    auto_connect = data.get('auto_connect', True)
    if auto_connect:
        others = [n for n in engine.map_data.nodes if n['id'] != node['id']]
        others.sort(key=lambda n: math.sqrt((n['x'] - node['x'])**2 + (n['y'] - node['y'])**2))
        connected = 0
        for n in others[:2]:  # 连接最近的2个节点
            road = engine.map_data.add_road(node['id'], n['id'])
            if road:
                try:
                    db_add_road(node['id'], n['id'], road['distance'])
                except Exception:
                    pass
            connected += 1
    # 记录日志
    try:
        log_event('add_node', f'添加节点: id={node["id"]}, 名称={node["name"]}, 类型={node_type}, 坐标=({x},{y})')
    except Exception:
        pass
    return jsonify(node)


@app.route('/api/nodes/<int:nid>', methods=['DELETE'])
def delete_node(nid):
    """删除节点"""
    # 检查是否有车辆在该节点
    for v in engine.vehicles.values():
        if v.node_id == nid and v.status != 'idle':
            return jsonify({'error': '节点上有正在执行任务的车辆，无法删除'}), 400

    if engine.map_data.delete_node(nid):
        # 清理引用该节点的车辆，并重置其关联任务
        to_remove = [vid for vid, v in engine.vehicles.items() if v.node_id == nid]
        for vid in to_remove:
            v = engine.vehicles[vid]
            # 如果车辆有任务，将任务重置为pending
            if v.task and v.task.status in ('assigned', 'in_progress'):
                v.task.status = 'pending'
                v.task.vehicle_id = None
                v.task = None
            del engine.vehicles[vid]
        # 从数据库删除节点和关联道路
        try:
            db_delete_node(nid)
            log_event('delete_node', f'删除节点: id={nid}')
        except Exception:
            pass
        return jsonify({'message': '节点已删除'})
    return jsonify({'error': '节点不存在'}), 404


@app.route('/api/roads', methods=['POST'])
def add_road():
    """添加道路"""
    data = request.get_json()
    if not data:
        return jsonify({'error': '请求数据无效'}), 400
    from_id = data.get('from')
    to_id = data.get('to')
    if from_id is None or to_id is None:
        return jsonify({'error': '需要指定起止节点'}), 400
    road = engine.map_data.add_road(from_id, to_id)
    if road:
        try:
            db_add_road(from_id, to_id, road['distance'])
            log_event('add_road', f'添加道路: {from_id}→{to_id}, 距离={road["distance"]}')
        except Exception:
            pass
        return jsonify(road)
    return jsonify({'error': '节点不存在'}), 404


@app.route('/api/roads', methods=['DELETE'])
def delete_road():
    """删除道路"""
    data = request.get_json()
    if not data:
        return jsonify({'error': '请求数据无效'}), 400
    from_id = data.get('from')
    to_id = data.get('to')
    if engine.map_data.delete_road(from_id, to_id):
        try:
            db_delete_road(from_id, to_id)
            log_event('delete_road', f'删除道路: {from_id}→{to_id}')
        except Exception:
            pass
        return jsonify({'message': '道路已删除'})
    return jsonify({'error': '道路不存在'}), 404


# ========== 车辆API ==========

@app.route('/api/vehicles', methods=['GET'])
def get_vehicles():
    """获取所有车辆"""
    return jsonify(engine.get_vehicles())


@app.route('/api/vehicles', methods=['POST'])
def add_vehicle():
    """添加车辆"""
    data = request.get_json()
    if not data:
        return jsonify({'error': '请求数据无效'}), 400
    node_id = data.get('node_id', 0)
    node = engine.map_data.get_node(node_id)
    if not node:
        return jsonify({'error': '节点不存在'}), 400

    v = engine.add_vehicle(node_id)
    try:
        db_add_vehicle(v.id, node_id, v.name, v.color)
        log_event('add_vehicle', f'部署车辆: id={v.id}, 名称={v.name}, 位置=节点{node_id}')
    except Exception:
        pass
    return jsonify(v.to_dict())


@app.route('/api/vehicles/<int:vid>', methods=['DELETE'])
def remove_vehicle(vid):
    """删除车辆"""
    success, msg = engine.remove_vehicle(vid)
    if success:
        try:
            db_delete_vehicle(vid)
            log_event('delete_vehicle', f'撤回车辆: id={vid}')
        except Exception:
            pass
        return jsonify({'message': msg})
    return jsonify({'error': msg}), 400


# ========== 任务API ==========

@app.route('/api/tasks', methods=['GET'])
def get_tasks():
    """获取任务列表"""
    return jsonify(engine.get_tasks())


@app.route('/api/tasks', methods=['POST'])
def create_task():
    """创建运输任务"""
    data = request.get_json()
    if not data:
        return jsonify({'error': '请求数据无效'}), 400
    pickup = data.get('pickup_node')
    delivery = data.get('delivery_node')

    if pickup is None or delivery is None:
        return jsonify({'error': '需要指定取货点和配送点'}), 400

    if pickup == delivery:
        return jsonify({'error': '取货点和配送点不能相同'}), 400

    task = engine.create_task(pickup, delivery)
    # 写入数据库tasks表
    try:
        db_add_task(task.id, pickup, delivery, task.vehicle_id, task.status)
    except Exception:
        pass
    return jsonify(task.to_dict())


# ========== 仿真控制API ==========

@app.route('/api/sim/start', methods=['POST'])
def sim_start():
    engine.start()
    return jsonify({'status': 'running'})


@app.route('/api/sim/pause', methods=['POST'])
def sim_pause():
    engine.pause()
    return jsonify({'status': 'paused'})


@app.route('/api/sim/reset', methods=['POST'])
def sim_reset():
    engine.reset()
    # 清空数据库中的车辆和任务数据
    try:
        from database.models import _get_conn, DEFAULT_MAP_ID
        conn = _get_conn()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM vehicles WHERE map_id = %s", (DEFAULT_MAP_ID,))
        cursor.execute("DELETE FROM tasks WHERE map_id = %s", (DEFAULT_MAP_ID,))
        conn.commit()
        cursor.close()
        conn.close()
        log_event('sim_reset', '仿真重置，清空车辆和任务数据')
    except Exception:
        pass
    return jsonify({'status': 'reset'})


@app.route('/api/sim/speed', methods=['POST'])
def sim_speed():
    data = request.get_json()
    speed = data.get('speed', 1.0)
    engine.set_speed(speed)
    return jsonify({'speed': engine.speed})


@app.route('/api/sim/update', methods=['POST'])
def sim_update():
    """仿真步进"""
    updates = engine.update()
    return jsonify({
        'vehicles': updates,
        'stats': engine.get_stats()
    })


# ========== 统计API ==========

@app.route('/api/stats', methods=['GET'])
def get_stats():
    return jsonify(engine.get_stats())


# ========== 路径查询API ==========

@app.route('/api/path', methods=['POST'])
def find_path_api():
    """查询两点间路径"""
    data = request.get_json()
    start = data.get('start')
    end = data.get('end')

    if start is None or end is None:
        return jsonify({'error': '需要指定起点和终点'}), 400

    result = find_path(engine.map_data.nodes, engine.map_data.roads, start, end)
    if result:
        return jsonify(result)
    return jsonify({'error': '未找到路径'}), 404


# ========== 路况API ==========

@app.route('/api/congestion', methods=['POST'])
def set_congestion():
    """设置道路拥堵程度"""
    data = request.get_json()
    road_index = data.get('road_index')
    congestion = data.get('congestion', 0)

    if road_index is None:
        return jsonify({'error': '需要指定道路索引'}), 400

    engine.map_data.set_congestion(road_index, congestion)
    # 更新数据库
    try:
        if 0 <= road_index < len(engine.map_data.roads):
            road = engine.map_data.roads[road_index]
            db_update_congestion(road['from'], road['to'], congestion)
    except Exception:
        pass
    return jsonify({'message': '路况已更新'})


@app.route('/api/congestion/batch', methods=['POST'])
def set_congestion_batch():
    """批量设置路况"""
    data = request.get_json()
    updates = data.get('updates', [])
    for u in updates:
        engine.map_data.set_congestion(u['road_index'], u['congestion'])
    return jsonify({'message': f'已更新{len(updates)}条道路'})


# ========== 数据库API ==========

@app.route('/api/db/maps', methods=['GET'])
def db_get_maps():
    """获取所有保存的地图列表"""
    try:
        maps = get_all_maps()
        return jsonify(maps)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/db/save', methods=['POST'])
def db_save():
    """保存当前仿真状态到数据库"""
    try:
        map_id = save_snapshot(engine)
        log_event('save', f'保存状态到数据库，map_id={map_id}')
        return jsonify({'map_id': map_id, 'message': f'已保存为快照 #{map_id}'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/db/load/<int:map_id>', methods=['GET'])
def db_load(map_id):
    """从数据库加载仿真状态"""
    try:
        data = load_snapshot(map_id)
        if not data:
            return jsonify({'error': '快照不存在'}), 404

        # 重置引擎并加载数据
        engine.reset()
        engine.map_data.name = data['map']['name']
        engine.map_data.width = data['map']['width']
        engine.map_data.height = data['map']['height']
        engine.map_data.nodes = data['nodes']
        engine.map_data.roads = data['roads']
        engine.map_data.node_map = {n['id']: n for n in data['nodes']}

        # 恢复车辆
        from simulation.vehicle import Vehicle
        for v_data in data['vehicles']:
            v = Vehicle(v_data['vehicle_id'], v_data['node_id'], v_data['name'])
            v.color = v_data['color']
            v.status = v_data['status']
            v.total_distance = v_data['total_distance']
            v.trips_completed = v_data['trips_completed']
            node = engine.map_data.get_node(v_data['node_id'])
            if node:
                v.x = node['x']
                v.y = node['y']
            engine.vehicles[v_data['vehicle_id']] = v
        engine.next_vehicle_id = max(engine.vehicles.keys(), default=-1) + 1

        log_event('load', f'加载快照 #{map_id}')
        return jsonify({'message': f'已加载快照 #{map_id}', 'map': data['map']})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/db/logs', methods=['GET'])
def db_get_logs():
    """获取仿真操作日志"""
    try:
        limit = request.args.get('limit', 50, type=int)
        logs = get_logs(limit)
        return jsonify(logs)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/db/clear', methods=['DELETE'])
def db_clear():
    """清空数据库所有数据"""
    try:
        clear_all()
        return jsonify({'message': '数据库已清空'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ========== 启动 ==========

def load_from_database():
    """从数据库加载数据到引擎"""
    try:
        from database.models import _get_conn, DEFAULT_MAP_ID
        conn = _get_conn()
        cursor = conn.cursor()

        # 检查数据库是否有节点数据
        cursor.execute("SELECT COUNT(*) as cnt FROM nodes WHERE map_id = %s", (DEFAULT_MAP_ID,))
        result = cursor.fetchone()
        node_count = result['cnt'] if result else 0

        if node_count > 0:
            # 从数据库加载
            print(f'从数据库加载数据 (节点:{node_count})')

            # 加载地图信息
            cursor.execute("SELECT * FROM maps WHERE id = %s", (DEFAULT_MAP_ID,))
            map_row = cursor.fetchone()
            if map_row:
                engine.map_data.name = map_row['name']
                engine.map_data.width = map_row['width']
                engine.map_data.height = map_row['height']

            # 加载节点
            cursor.execute("SELECT node_id, x, y, type, name FROM nodes WHERE map_id = %s", (DEFAULT_MAP_ID,))
            nodes = cursor.fetchall()
            engine.map_data.nodes = [{'id': r['node_id'], 'x': r['x'], 'y': r['y'], 'type': r['type'], 'name': r['name']} for r in nodes]
            engine.map_data.node_map = {n['id']: n for n in engine.map_data.nodes}

            # 加载道路
            cursor.execute("SELECT from_node, to_node, distance, congestion FROM roads WHERE map_id = %s", (DEFAULT_MAP_ID,))
            roads = cursor.fetchall()
            engine.map_data.roads = [{'from': r['from_node'], 'to': r['to_node'], 'distance': r['distance'], 'congestion': r['congestion']} for r in roads]

            # 加载车辆
            cursor.execute("SELECT vehicle_id, node_id, name, color, status, total_distance, trips_completed FROM vehicles WHERE map_id = %s", (DEFAULT_MAP_ID,))
            vehicles = cursor.fetchall()
            from simulation.vehicle import Vehicle
            for v_data in vehicles:
                v = Vehicle(v_data['vehicle_id'], v_data['node_id'], v_data['name'])
                v.color = v_data['color']
                v.status = v_data['status']
                v.total_distance = v_data['total_distance']
                v.trips_completed = v_data['trips_completed']
                node = engine.map_data.get_node(v_data['node_id'])
                if node:
                    v.x = node['x']
                    v.y = node['y']
                engine.vehicles[v_data['vehicle_id']] = v
            engine.next_vehicle_id = max(engine.vehicles.keys(), default=-1) + 1

            # 加载任务
            cursor.execute("SELECT task_id, pickup_node, delivery_node, vehicle_id, status FROM tasks WHERE map_id = %s AND status != 'completed'", (DEFAULT_MAP_ID,))
            tasks = cursor.fetchall()
            from simulation.engine import Task
            for t_data in tasks:
                task = Task(t_data['task_id'], t_data['pickup_node'], t_data['delivery_node'])
                task.status = t_data['status']
                task.vehicle_id = t_data['vehicle_id']
                engine.tasks[t_data['task_id']] = task
            engine.next_task_id = max(engine.tasks.keys(), default=-1) + 1

            cursor.close()
            conn.close()
            return True

        cursor.close()
        conn.close()
    except Exception as e:
        print(f'从数据库加载失败: {e}')
    return False


def save_to_database():
    """将当前内存数据保存到数据库"""
    try:
        from database.models import db_add_node, db_add_road, db_add_vehicle, ensure_default_map
        ensure_default_map()

        # 保存节点
        for n in engine.map_data.nodes:
            db_add_node(n['id'], n['x'], n['y'], n['type'], n.get('name', ''))

        # 保存道路
        for r in engine.map_data.roads:
            db_add_road(r['from'], r['to'], r['distance'], r.get('congestion', 0))

        # 保存车辆
        for v in engine.vehicles.values():
            db_add_vehicle(v.id, v.node_id, v.name, v.color, v.status)

        print(f'已将内存数据同步到数据库')
    except Exception as e:
        print(f'保存到数据库失败: {e}')


if __name__ == '__main__':
    # 初始化数据库
    try:
        init_database()
        log_event('startup', '服务器启动')
    except Exception as e:
        print(f'数据库初始化失败: {e}')
        print('将使用内存模式运行')

    # 优先从数据库加载，数据库为空则从JSON加载并同步到数据库
    if not load_from_database():
        map_path = MapData.default_map_path()
        if os.path.exists(map_path):
            engine.load_map(map_path)
            print(f'从JSON加载地图: {engine.map_data.name}')
            save_to_database()

    app.run(debug=True, port=5000)
