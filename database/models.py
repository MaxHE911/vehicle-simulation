"""数据库CRUD操作"""
from database.db import get_connection, DB_NAME


def _get_conn():
    return get_connection(DB_NAME)


# ========== 默认地图管理 ==========

DEFAULT_MAP_ID = 1

def ensure_default_map():
    """确保默认地图记录存在"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(f"SELECT id FROM maps WHERE id = {DEFAULT_MAP_ID}")
    if not cursor.fetchone():
        cursor.execute(
            "INSERT INTO maps (id, name, width, height) VALUES (%s, %s, %s, %s)",
            (DEFAULT_MAP_ID, '城市物流仿真地图', 1000, 700)
        )
        conn.commit()
    cursor.close()
    conn.close()


# ========== 节点实时操作 ==========

def db_add_node(node_id, x, y, node_type, name):
    """实时添加节点到数据库"""
    ensure_default_map()
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO nodes (map_id, node_id, x, y, type, name) VALUES (%s,%s,%s,%s,%s,%s)",
        (DEFAULT_MAP_ID, node_id, x, y, node_type, name)
    )
    conn.commit()
    cursor.close()
    conn.close()


def db_delete_node(node_id):
    """实时从数据库删除节点"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "DELETE FROM nodes WHERE map_id = %s AND node_id = %s",
        (DEFAULT_MAP_ID, node_id)
    )
    # 同时删除关联道路
    cursor.execute(
        "DELETE FROM roads WHERE map_id = %s AND (from_node = %s OR to_node = %s)",
        (DEFAULT_MAP_ID, node_id, node_id)
    )
    conn.commit()
    cursor.close()
    conn.close()


def db_update_node(node_id, x=None, y=None, name=None):
    """更新节点信息"""
    conn = _get_conn()
    cursor = conn.cursor()
    updates = []
    params = []
    if x is not None:
        updates.append("x = %s")
        params.append(x)
    if y is not None:
        updates.append("y = %s")
        params.append(y)
    if name is not None:
        updates.append("name = %s")
        params.append(name)
    if updates:
        params.extend([DEFAULT_MAP_ID, node_id])
        cursor.execute(
            f"UPDATE nodes SET {', '.join(updates)} WHERE map_id = %s AND node_id = %s",
            params
        )
        conn.commit()
    cursor.close()
    conn.close()


# ========== 道路实时操作 ==========

def db_add_road(from_node, to_node, distance, congestion=0):
    """实时添加道路到数据库"""
    ensure_default_map()
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO roads (map_id, from_node, to_node, distance, congestion) VALUES (%s,%s,%s,%s,%s)",
        (DEFAULT_MAP_ID, from_node, to_node, distance, congestion)
    )
    conn.commit()
    cursor.close()
    conn.close()


def db_delete_road(from_node, to_node):
    """实时从数据库删除道路"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "DELETE FROM roads WHERE map_id = %s AND ((from_node = %s AND to_node = %s) OR (from_node = %s AND to_node = %s))",
        (DEFAULT_MAP_ID, from_node, to_node, to_node, from_node)
    )
    conn.commit()
    cursor.close()
    conn.close()


def db_update_congestion(from_node, to_node, congestion):
    """更新道路拥堵程度"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE roads SET congestion = %s WHERE map_id = %s AND ((from_node = %s AND to_node = %s) OR (from_node = %s AND to_node = %s))",
        (congestion, DEFAULT_MAP_ID, from_node, to_node, to_node, from_node)
    )
    conn.commit()
    cursor.close()
    conn.close()


# ========== 车辆实时操作 ==========

def db_add_vehicle(vehicle_id, node_id, name, color, status='idle'):
    """实时添加车辆到数据库"""
    ensure_default_map()
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO vehicles (map_id, vehicle_id, node_id, name, color, status, total_distance, trips_completed) "
        "VALUES (%s,%s,%s,%s,%s,%s,0,0)",
        (DEFAULT_MAP_ID, vehicle_id, node_id, name, color, status)
    )
    conn.commit()
    cursor.close()
    conn.close()


def db_delete_vehicle(vehicle_id):
    """实时从数据库删除车辆"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "DELETE FROM vehicles WHERE map_id = %s AND vehicle_id = %s",
        (DEFAULT_MAP_ID, vehicle_id)
    )
    conn.commit()
    cursor.close()
    conn.close()


def db_update_vehicle_status(vehicle_id, status, total_distance=None, trips_completed=None):
    """更新车辆状态"""
    conn = _get_conn()
    cursor = conn.cursor()
    if total_distance is not None and trips_completed is not None:
        cursor.execute(
            "UPDATE vehicles SET status = %s, total_distance = %s, trips_completed = %s WHERE map_id = %s AND vehicle_id = %s",
            (status, total_distance, trips_completed, DEFAULT_MAP_ID, vehicle_id)
        )
    else:
        cursor.execute(
            "UPDATE vehicles SET status = %s WHERE map_id = %s AND vehicle_id = %s",
            (status, DEFAULT_MAP_ID, vehicle_id)
        )
    conn.commit()
    cursor.close()
    conn.close()


# ========== 任务实时操作 ==========

def db_add_task(task_id, pickup_node, delivery_node, vehicle_id=None, status='pending'):
    """实时添加任务到数据库"""
    ensure_default_map()
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO tasks (map_id, task_id, pickup_node, delivery_node, vehicle_id, status) "
        "VALUES (%s,%s,%s,%s,%s,%s)",
        (DEFAULT_MAP_ID, task_id, pickup_node, delivery_node, vehicle_id, status)
    )
    conn.commit()
    cursor.close()
    conn.close()


def db_update_task_status(task_id, status, vehicle_id=None):
    """更新任务状态"""
    conn = _get_conn()
    cursor = conn.cursor()
    if vehicle_id is not None:
        cursor.execute(
            "UPDATE tasks SET status = %s, vehicle_id = %s WHERE map_id = %s AND task_id = %s",
            (status, vehicle_id, DEFAULT_MAP_ID, task_id)
        )
    else:
        cursor.execute(
            "UPDATE tasks SET status = %s WHERE map_id = %s AND task_id = %s",
            (status, DEFAULT_MAP_ID, task_id)
        )
    if status == 'completed':
        cursor.execute(
            "UPDATE tasks SET completed_at = NOW() WHERE map_id = %s AND task_id = %s",
            (DEFAULT_MAP_ID, task_id)
        )
    conn.commit()
    cursor.close()
    conn.close()


# ========== 日志 ==========

def log_event(event_type, details=''):
    """记录仿真事件日志"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO sim_logs (event_type, details) VALUES (%s, %s)",
        (event_type, details)
    )
    conn.commit()
    cursor.close()
    conn.close()


def get_logs(limit=50):
    """获取最近的日志"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, event_type, details, created_at FROM sim_logs ORDER BY id DESC LIMIT %s",
        (limit,)
    )
    rows = cursor.fetchall()
    cursor.close()
    conn.close()
    # 转换datetime为字符串
    for r in rows:
        if r.get('created_at'):
            r['created_at'] = str(r['created_at'])
    return rows


# ========== 保存快照 ==========

def save_snapshot(engine):
    """将当前仿真状态保存到数据库"""
    conn = _get_conn()
    cursor = conn.cursor()

    # 创建地图记录
    md = engine.map_data
    cursor.execute(
        "INSERT INTO maps (name, width, height) VALUES (%s, %s, %s)",
        (md.name, md.width, md.height)
    )
    map_id = cursor.lastrowid

    # 保存节点
    for n in md.nodes:
        cursor.execute(
            "INSERT INTO nodes (map_id, node_id, x, y, type, name) VALUES (%s,%s,%s,%s,%s,%s)",
            (map_id, n['id'], n['x'], n['y'], n['type'], n.get('name', ''))
        )

    # 保存道路
    for r in md.roads:
        cursor.execute(
            "INSERT INTO roads (map_id, from_node, to_node, distance, congestion) VALUES (%s,%s,%s,%s,%s)",
            (map_id, r['from'], r['to'], r['distance'], r.get('congestion', 0))
        )

    # 保存车辆
    for v in engine.vehicles.values():
        cursor.execute(
            "INSERT INTO vehicles (map_id, vehicle_id, node_id, name, color, status, total_distance, trips_completed) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
            (map_id, v.id, v.node_id, v.name, v.color, v.status, v.total_distance, v.trips_completed)
        )

    # 保存任务
    for t in engine.tasks.values():
        cursor.execute(
            "INSERT INTO tasks (map_id, task_id, pickup_node, delivery_node, vehicle_id, status, completed_at) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s)",
            (map_id, t.id, t.pickup_node, t.delivery_node, t.vehicle_id, t.status, t.completed_at)
        )

    # 记录日志
    cursor.execute(
        "INSERT INTO sim_logs (event_type, details) VALUES (%s, %s)",
        ('save_snapshot', f'保存快照 #{map_id}，节点:{len(md.nodes)}，道路:{len(md.roads)}，车辆:{len(engine.vehicles)}，任务:{len(engine.tasks)}')
    )

    conn.commit()
    cursor.close()
    conn.close()
    return map_id


def load_snapshot(map_id):
    """从数据库加载仿真状态"""
    conn = _get_conn()
    cursor = conn.cursor()

    # 加载地图
    cursor.execute("SELECT * FROM maps WHERE id = %s", (map_id,))
    map_row = cursor.fetchone()
    if not map_row:
        cursor.close()
        conn.close()
        return None

    # 加载节点
    cursor.execute("SELECT node_id, x, y, type, name FROM nodes WHERE map_id = %s", (map_id,))
    nodes = [{'id': r['node_id'], 'x': r['x'], 'y': r['y'], 'type': r['type'], 'name': r['name']} for r in cursor.fetchall()]

    # 加载道路
    cursor.execute("SELECT from_node, to_node, distance, congestion FROM roads WHERE map_id = %s", (map_id,))
    roads = [{'from': r['from_node'], 'to': r['to_node'], 'distance': r['distance'], 'congestion': r['congestion']} for r in cursor.fetchall()]

    # 加载车辆
    cursor.execute("SELECT vehicle_id, node_id, name, color, status, total_distance, trips_completed FROM vehicles WHERE map_id = %s", (map_id,))
    vehicles = cursor.fetchall()

    # 加载任务
    cursor.execute("SELECT task_id, pickup_node, delivery_node, vehicle_id, status, completed_at FROM tasks WHERE map_id = %s", (map_id,))
    tasks = cursor.fetchall()

    # 记录日志
    cursor.execute(
        "INSERT INTO sim_logs (event_type, details) VALUES (%s, %s)",
        ('load_snapshot', f'加载快照 #{map_id}')
    )

    conn.commit()
    cursor.close()
    conn.close()

    return {
        'map': {'name': map_row['name'], 'width': map_row['width'], 'height': map_row['height']},
        'nodes': nodes,
        'roads': roads,
        'vehicles': vehicles,
        'tasks': tasks,
    }


def get_all_maps():
    """获取所有保存的地图列表"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT m.id, m.name, m.width, m.height, m.created_at,
               (SELECT COUNT(*) FROM nodes WHERE map_id = m.id) as node_count,
               (SELECT COUNT(*) FROM roads WHERE map_id = m.id) as road_count,
               (SELECT COUNT(*) FROM vehicles WHERE map_id = m.id) as vehicle_count,
               (SELECT COUNT(*) FROM tasks WHERE map_id = m.id) as task_count
        FROM maps m ORDER BY m.id DESC
    """)
    rows = cursor.fetchall()
    cursor.close()
    conn.close()
    for r in rows:
        if r.get('created_at'):
            r['created_at'] = str(r['created_at'])
    return rows


def clear_all():
    """清空所有数据"""
    conn = _get_conn()
    cursor = conn.cursor()
    cursor.execute(f"USE `{DB_NAME}`")
    # 按外键依赖顺序删除
    cursor.execute("DELETE FROM sim_logs")
    cursor.execute("DELETE FROM tasks")
    cursor.execute("DELETE FROM vehicles")
    cursor.execute("DELETE FROM roads")
    cursor.execute("DELETE FROM nodes")
    cursor.execute("DELETE FROM maps")
    cursor.execute("ALTER TABLE maps AUTO_INCREMENT = 1")
    conn.commit()
    cursor.close()
    conn.close()
    log_event('clear_all', '清空所有数据库数据')
