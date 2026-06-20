"""数据库连接与初始化"""
import os
import pymysql
from pymysql.cursors import DictCursor

DB_CONFIG = {
    'host': os.environ.get('MYSQL_HOST', 'localhost'),
    'port': int(os.environ.get('MYSQL_PORT', '3306')),
    'user': os.environ.get('MYSQL_USER', 'root'),
    'password': os.environ.get('MYSQL_PASSWORD', '123456'),
    'charset': 'utf8mb4',
    'cursorclass': DictCursor,
}

DB_NAME = 'vehicle_simulation'


def get_connection(db=None):
    """获取数据库连接"""
    config = DB_CONFIG.copy()
    if db:
        config['database'] = db
    return pymysql.connect(**config)


def init_database():
    """初始化数据库和表结构"""
    conn = get_connection()
    cursor = conn.cursor()

    # 创建数据库
    cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{DB_NAME}` DEFAULT CHARACTER SET utf8mb4")
    cursor.execute(f"USE `{DB_NAME}`")

    # 地图表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS maps (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            width INT NOT NULL DEFAULT 1000,
            height INT NOT NULL DEFAULT 700,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB
    """)

    # 节点表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS nodes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            map_id INT NOT NULL,
            node_id INT NOT NULL COMMENT '节点在地图中的ID',
            x INT NOT NULL,
            y INT NOT NULL,
            type VARCHAR(20) NOT NULL DEFAULT 'intersection',
            name VARCHAR(50),
            FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
        ) ENGINE=InnoDB
    """)

    # 道路表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS roads (
            id INT AUTO_INCREMENT PRIMARY KEY,
            map_id INT NOT NULL,
            from_node INT NOT NULL,
            to_node INT NOT NULL,
            distance INT NOT NULL,
            congestion FLOAT NOT NULL DEFAULT 0,
            FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
        ) ENGINE=InnoDB
    """)

    # 车辆表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS vehicles (
            id INT AUTO_INCREMENT PRIMARY KEY,
            map_id INT NOT NULL,
            vehicle_id INT NOT NULL COMMENT '车辆在仿真中的ID',
            node_id INT NOT NULL,
            name VARCHAR(50) NOT NULL,
            color VARCHAR(20) NOT NULL DEFAULT '#3498db',
            status VARCHAR(20) NOT NULL DEFAULT 'idle',
            total_distance FLOAT NOT NULL DEFAULT 0,
            trips_completed INT NOT NULL DEFAULT 0,
            FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
        ) ENGINE=InnoDB
    """)

    # 任务表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INT AUTO_INCREMENT PRIMARY KEY,
            map_id INT NOT NULL,
            task_id INT NOT NULL COMMENT '任务在仿真中的ID',
            pickup_node INT NOT NULL,
            delivery_node INT NOT NULL,
            vehicle_id INT COMMENT '分配的车辆ID',
            status VARCHAR(20) NOT NULL DEFAULT 'pending',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP NULL,
            FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
        ) ENGINE=InnoDB
    """)

    # 仿真日志表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sim_logs (
            id INT AUTO_INCREMENT PRIMARY KEY,
            event_type VARCHAR(50) NOT NULL,
            details TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB
    """)

    conn.commit()
    cursor.close()
    conn.close()
    print(f"数据库 [{DB_NAME}] 初始化完成")
