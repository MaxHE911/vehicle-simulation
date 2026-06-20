"""地图数据管理"""
import json
import os


class MapData:
    """地图数据"""

    def __init__(self):
        self.name = ''
        self.width = 1000
        self.height = 700
        self.nodes = []
        self.roads = []
        self.node_map = {}

    def load(self, filepath):
        """从JSON文件加载地图"""
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)

        self.name = data.get('name', '仿真地图')
        self.width = data.get('width', 1000)
        self.height = data.get('height', 700)
        self.nodes = data.get('nodes', [])
        self.roads = data.get('roads', [])
        self.node_map = {n['id']: n for n in self.nodes}

    def get_node(self, node_id):
        return self.node_map.get(node_id)

    def get_neighbors(self, node_id):
        """获取相邻节点"""
        neighbors = []
        for road in self.roads:
            if road['from'] == node_id:
                neighbors.append(road['to'])
            elif road['to'] == node_id:
                neighbors.append(road['from'])
        return neighbors

    def set_congestion(self, road_index, congestion):
        """设置道路拥堵程度"""
        if 0 <= road_index < len(self.roads):
            self.roads[road_index]['congestion'] = max(0, min(1, congestion))

    def add_node(self, x, y, node_type='intersection', name=None):
        """添加节点"""
        new_id = max((n['id'] for n in self.nodes), default=-1) + 1
        if not name:
            type_prefix = {'warehouse': '仓库', 'delivery': '配送点', 'intersection': '路口'}
            name = f'{type_prefix.get(node_type, "节点")}{new_id + 1}'
        node = {'id': new_id, 'x': x, 'y': y, 'type': node_type, 'name': name}
        self.nodes.append(node)
        self.node_map[new_id] = node
        return node

    def delete_node(self, node_id):
        """删除节点及其关联道路"""
        if node_id not in self.node_map:
            return False
        self.nodes = [n for n in self.nodes if n['id'] != node_id]
        self.roads = [r for r in self.roads if r['from'] != node_id and r['to'] != node_id]
        del self.node_map[node_id]
        return True

    def add_road(self, from_id, to_id, distance=None):
        """添加道路（自动计算距离）"""
        a = self.get_node(from_id)
        b = self.get_node(to_id)
        if not a or not b:
            return None
        # 检查是否已存在
        for r in self.roads:
            if (r['from'] == from_id and r['to'] == to_id) or \
               (r['from'] == to_id and r['to'] == from_id):
                return r
        if distance is None:
            import math
            dx = a['x'] - b['x']
            dy = a['y'] - b['y']
            distance = round(math.sqrt(dx * dx + dy * dy))
        road = {'from': from_id, 'to': to_id, 'distance': distance, 'congestion': 0}
        self.roads.append(road)
        return road

    def delete_road(self, from_id, to_id):
        """删除道路"""
        before = len(self.roads)
        self.roads = [r for r in self.roads
                      if not ((r['from'] == from_id and r['to'] == to_id) or
                              (r['from'] == to_id and r['to'] == from_id))]
        return len(self.roads) < before

    def to_dict(self):
        return {
            'name': self.name,
            'width': self.width,
            'height': self.height,
            'nodes': self.nodes,
            'roads': self.roads
        }

    @staticmethod
    def default_map_path():
        return os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'default_map.json')
