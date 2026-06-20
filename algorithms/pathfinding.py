"""A*路径规划算法"""
import heapq
import math


def heuristic(node_a, node_b):
    """计算两点间的欧几里得距离作为启发函数"""
    dx = node_a['x'] - node_b['x']
    dy = node_a['y'] - node_b['y']
    return math.sqrt(dx * dx + dy * dy)


def build_graph(nodes, roads):
    """将节点和道路数据构建为邻接表"""
    node_map = {n['id']: n for n in nodes}
    graph = {n['id']: [] for n in nodes}

    for road in roads:
        a, b = road['from'], road['to']
        congestion = road.get('congestion', 0)
        base_distance = road['distance']
        # 拥堵系数：congestion=0时权重=1，congestion=1时权重=2
        weight = base_distance * (1 + congestion)

        graph[a].append({'to': b, 'weight': weight, 'road': road})
        graph[b].append({'to': a, 'weight': weight, 'road': road})

    return node_map, graph


def find_path(nodes, roads, start_id, end_id):
    """
    A*算法查找最短路径

    返回: {
        'path': [node_id, ...],       # 路径节点序列
        'distance': float,             # 总距离
        'roads': [road_info, ...]      # 经过的道路信息
    }
    如果无路径返回 None
    """
    node_map, graph = build_graph(nodes, roads)

    if start_id not in node_map or end_id not in node_map:
        return None

    start_node = node_map[start_id]
    end_node = node_map[end_id]

    # 优先队列: (f_score, node_id)
    open_set = []
    heapq.heappush(open_set, (0, start_id))

    came_from = {}
    g_score = {start_id: 0}
    f_score = {start_id: heuristic(start_node, end_node)}

    closed_set = set()

    while open_set:
        current_f, current_id = heapq.heappop(open_set)

        if current_id == end_id:
            # 重建路径
            path = []
            roads_used = []
            node_id = end_id
            while node_id in came_from:
                path.append(node_id)
                prev_id, road = came_from[node_id]
                roads_used.append(road)
                node_id = prev_id
            path.append(start_id)
            path.reverse()
            roads_used.reverse()

            return {
                'path': path,
                'distance': g_score[end_id],
                'roads': roads_used,
                'path_coords': [{'x': node_map[nid]['x'], 'y': node_map[nid]['y']} for nid in path]
            }

        if current_id in closed_set:
            continue
        closed_set.add(current_id)

        for neighbor in graph[current_id]:
            to_id = neighbor['to']
            if to_id in closed_set:
                continue

            tentative_g = g_score[current_id] + neighbor['weight']

            if to_id not in g_score or tentative_g < g_score[to_id]:
                came_from[to_id] = (current_id, neighbor['road'])
                g_score[to_id] = tentative_g
                f_score[to_id] = tentative_g + heuristic(node_map[to_id], end_node)
                heapq.heappush(open_set, (f_score[to_id], to_id))

    return None
