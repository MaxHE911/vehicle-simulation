/**
 * ECharts — 浅色主题
 */
class StatsCharts {
    constructor() {
        this.vehicleChart = null;
        this.taskChart = null;
        this.history = { time: [], busy: [], completed: [] };
    }

    init() {
        if (typeof echarts === 'undefined') return;
        this.vehicleChart = echarts.init(document.getElementById('chart-vehicles'));
        this.taskChart = echarts.init(document.getElementById('chart-tasks'));
        this._initVehicle();
        this._initTask();
        window.addEventListener('resize', () => {
            this.vehicleChart?.resize();
            this.taskChart?.resize();
        });
    }

    _baseOpts(title) {
        return {
            title: {
                text: title,
                textStyle: { color: '#5a6270', fontSize: 11, fontWeight: 600, fontFamily: 'Noto Sans SC' },
                left: 14, top: 10
            },
            tooltip: {
                trigger: 'axis',
                backgroundColor: 'rgba(255,255,255,0.95)',
                borderColor: '#e8eaed',
                textStyle: { color: '#1a1d23', fontSize: 11 }
            },
            grid: { left: 40, right: 14, top: 36, bottom: 20 },
            xAxis: {
                type: 'category',
                data: [],
                axisLabel: { color: '#8a919d', fontSize: 10 },
                axisLine: { lineStyle: { color: '#e8eaed' } },
                axisTick: { show: false }
            },
            yAxis: {
                type: 'value',
                minInterval: 1,
                axisLabel: { color: '#8a919d', fontSize: 10 },
                splitLine: { lineStyle: { color: '#f0f2f5' } },
                axisLine: { show: false }
            }
        };
    }

    _initVehicle() {
        this.vehicleChart.setOption({
            ...this._baseOpts('执行中车辆'),
            series: [{
                type: 'line',
                data: [],
                smooth: true,
                symbol: 'circle',
                symbolSize: 6,
                lineStyle: { color: '#3b82f6', width: 2 },
                itemStyle: { color: '#3b82f6', borderColor: '#fff', borderWidth: 2 },
                areaStyle: {
                    color: {
                        type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                        colorStops: [
                            { offset: 0, color: 'rgba(59,130,246,0.15)' },
                            { offset: 1, color: 'rgba(59,130,246,0.01)' }
                        ]
                    }
                }
            }]
        });
    }

    _initTask() {
        this.taskChart.setOption({
            ...this._baseOpts('已完成任务'),
            series: [{
                type: 'bar',
                data: [],
                barWidth: '55%',
                itemStyle: {
                    color: {
                        type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                        colorStops: [
                            { offset: 0, color: '#22c55e' },
                            { offset: 1, color: '#16a34a' }
                        ]
                    },
                    borderRadius: [4, 4, 0, 0]
                }
            }]
        });
    }

    update(stats) {
        if (!this.vehicleChart || !this.taskChart) return;

        // 只在数据变化时更新图表
        const key = `${stats.busy_vehicles}-${stats.completed_tasks}-${Math.floor(stats.elapsed_time)}`;
        if (key === this._lastKey) return;
        this._lastKey = key;

        const t = Math.floor(stats.elapsed_time) + '秒';
        this.history.time.push(t);
        this.history.busy.push(stats.busy_vehicles);
        this.history.completed.push(stats.completed_tasks);
        if (this.history.time.length > 30) {
            this.history.time.shift();
            this.history.busy.shift();
            this.history.completed.shift();
        }
        this.vehicleChart.setOption({ xAxis: { data: this.history.time }, series: [{ data: this.history.busy }] });
        this.taskChart.setOption({ xAxis: { data: this.history.time }, series: [{ data: this.history.completed }] });
    }
}
