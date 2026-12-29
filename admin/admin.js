(function () {
    'use strict';

    const 座位配置 = window.座位配置 || [];

    const 接口地址 = (路径) => new URL('../api/admin/' + 路径, document.baseURI).toString();
    const 通用请求头 = { 'Content-Type': 'application/json', 'X-HY-Admin': '1' };

    const 状态 = {
        座位清单: [],
        覆盖: {},
        已保存: {},
        选中: new Set(),
        存储: '',
        更新时间: null,
        记录: [],
        限制: { min: 0, max: 100, default: 1 },
        上次点击键: null,
    };

    const 单元映射 = new Map();
    const 行映射 = new Map();
    let 网格已构建 = false;

    const $ = (id) => document.getElementById(id);

    const 元素 = {
        登录视图: $('登录视图'),
        管理视图: $('管理视图'),
        登录表单: $('登录表单'),
        密码输入: $('密码输入'),
        登录提示: $('登录提示'),
        状态栏: $('状态栏'),
        提示条: $('提示条'),
        座位网格: $('座位网格'),
        已选数量: $('已选数量'),
        快捷值: $('快捷值'),
        自定义权重: $('自定义权重'),
        排选择: $('排选择'),
        覆盖概览: $('覆盖概览'),
        覆盖明细: $('覆盖明细'),
        试抽次数: $('试抽次数'),
        试抽人数: $('试抽人数'),
        试抽范围: $('试抽范围'),
        试抽结果: $('试抽结果'),
        变更记录: $('变更记录'),
        保存按钮: $('保存按钮'),
        放弃按钮: $('放弃按钮'),
        恢复默认按钮: $('恢复默认按钮'),
        退出按钮: $('退出按钮'),
        全选按钮: $('全选按钮'),
        清空选择按钮: $('清空选择按钮'),
        应用权重按钮: $('应用权重按钮'),
        已选恢复默认按钮: $('已选恢复默认按钮'),
        整排应用按钮: $('整排应用按钮'),
        只保留已选按钮: $('只保留已选按钮'),
        试抽按钮: $('试抽按钮'),
    };

    const 快捷倍率 = [
        { 值: 0, 文本: '0 不参与' },
        { 值: 0.1, 文本: '×0.1' },
        { 值: 0.25, 文本: '×0.25' },
        { 值: 0.5, 文本: '×0.5' },
        { 值: 1, 文本: '×1 默认' },
        { 值: 1.5, 文本: '×1.5' },
        { 值: 2, 文本: '×2' },
        { 值: 3, 文本: '×3' },
        { 值: 5, 文本: '×5' },
        { 值: 10, 文本: '×10' },
    ];

    /* ---------------- 工具函数 ---------------- */

    let 提示计时器 = null;

    function 提示(文本, 类型) {
        元素.提示条.textContent = 文本;
        元素.提示条.className = '提示条' + (类型 ? ' ' + 类型 : '');
        元素.提示条.hidden = false;
        if (提示计时器) clearTimeout(提示计时器);
        提示计时器 = setTimeout(() => { 元素.提示条.hidden = true; }, 6000);
    }

    function 格式权重(值) {
        if (值 === null || 值 === undefined) return '—';
        if (值 === 0) return '0';
        const 文本 = Number.isInteger(值) ? String(值) : 值.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
        return '×' + 文本;
    }

    function 键转文字(key) {
        const 片段 = key.split('-');
        return `${片段[0]}排${片段[1]}号`;
    }

    function 比较键(甲, 乙) {
        const [甲排, 甲座] = 甲.split('-').map(Number);
        const [乙排, 乙座] = 乙.split('-').map(Number);
        if (甲排 !== 乙排) return 甲排 - 乙排;
        return 甲座 - 乙座;
    }

    function 取权重(key) {
        const 值 = 状态.覆盖[key];
        return typeof 值 === 'number' && Number.isFinite(值) ? 值 : 1;
    }

    function 有未保存修改() {
        const 甲 = Object.keys(状态.覆盖).sort();
        const 乙 = Object.keys(状态.已保存).sort();
        if (甲.length !== 乙.length) return true;
        return 甲.some((键, 序号) => 键 !== 乙[序号] || 状态.覆盖[键] !== 状态.已保存[键]);
    }

    async function 请求(路径, 选项) {
        const 配置 = 选项 || {};
        const 响应 = await fetch(接口地址(路径), {
            method: 配置.method || 'GET',
            headers: 通用请求头,
            credentials: 'same-origin',
            cache: 'no-store',
            body: 配置.body ? JSON.stringify(配置.body) : undefined,
        });

        let 数据 = null;
        try {
            数据 = await 响应.json();
        } catch (错误) {
            数据 = null;
        }

        if (!响应.ok) {
            const 消息 = (数据 && (数据.message || 数据.error)) || `请求失败（HTTP ${响应.status}）`;
            const 异常 = new Error(消息);
            异常.status = 响应.status;
            throw 异常;
        }

        return 数据;
    }

    /* ---------------- 座位网格 ---------------- */

    function 构建网格() {
        if (网格已构建) return;
        元素.座位网格.innerHTML = '';
        单元映射.clear();
        行映射.clear();

        座位配置.forEach(行信息 => {
            if (行信息.row === ' ') {
                const 分隔 = document.createElement('div');
                分隔.className = '网格分隔';
                元素.座位网格.appendChild(分隔);
                return;
            }

            const 行元素 = document.createElement('div');
            行元素.className = '网格行';

            const 行号按钮 = document.createElement('button');
            行号按钮.type = 'button';
            行号按钮.className = '行号';
            行号按钮.textContent = `${行信息.row}排`;
            行号按钮.title = `选中 / 取消 ${行信息.row} 排全部座位`;
            行号按钮.addEventListener('click', () => 选中整排(行信息.row));
            行元素.appendChild(行号按钮);

            const 本行键 = [];
            行信息.seats.split('ab').forEach((内容, 索引) => {
                if (索引 > 0) {
                    const 过道 = document.createElement('span');
                    过道.className = '过道';
                    行元素.appendChild(过道);
                }

                内容.trim().split(' ').forEach(座位 => {
                    if (座位 === '') return;
                    const key = `${行信息.row}-${座位}`;
                    if (单元映射.has(key)) return;

                    const 按钮 = document.createElement('button');
                    按钮.type = 'button';
                    按钮.className = '单元';
                    按钮.textContent = 座位;
                    按钮.addEventListener('click', 事件 => 切换选中(key, 事件));
                    行元素.appendChild(按钮);
                    单元映射.set(key, 按钮);
                    本行键.push(key);
                });
            });

            const 右侧标签 = document.createElement('span');
            右侧标签.textContent = `${行信息.row}排`;
            右侧标签.style.cssText = 'flex:0 0 46px;font-size:12px;color:#2f6fed;padding:2px 4px;';
            行元素.appendChild(右侧标签);

            行映射.set(String(行信息.row), 本行键);
            元素.座位网格.appendChild(行元素);
        });

        网格已构建 = true;
    }

    function 填充排选择() {
        元素.排选择.innerHTML = '';
        座位配置.forEach(行信息 => {
            if (行信息.row === ' ') return;
            const 选项 = document.createElement('option');
            选项.value = String(行信息.row);
            选项.textContent = `${行信息.row} 排`;
            元素.排选择.appendChild(选项);
        });
    }

    /* ---------------- 选择 ---------------- */

    function 切换选中(key, 事件) {
        if (事件 && 事件.shiftKey && 状态.上次点击键 && 状态.上次点击键 !== key) {
            const 全部键 = 状态.座位清单.map(项 => 项.key);
            const 起 = 全部键.indexOf(状态.上次点击键);
            const 止 = 全部键.indexOf(key);
            if (起 >= 0 && 止 >= 0) {
                const 小 = Math.min(起, 止);
                const 大 = Math.max(起, 止);
                for (let i = 小; i <= 大; i++) 状态.选中.add(全部键[i]);
            }
        } else if (状态.选中.has(key)) {
            状态.选中.delete(key);
        } else {
            状态.选中.add(key);
        }
        状态.上次点击键 = key;
        刷新();
    }

    function 选中整排(排号) {
        const 键列表 = 行映射.get(String(排号)) || [];
        const 全部已选 = 键列表.length > 0 && 键列表.every(key => 状态.选中.has(key));
        键列表.forEach(key => {
            if (全部已选) 状态.选中.delete(key);
            else 状态.选中.add(key);
        });
        刷新();
    }

    function 选中键列表() {
        return Array.from(状态.选中);
    }

    /* ---------------- 渲染 ---------------- */

    function 刷新() {
        刷新网格();
        元素.已选数量.textContent = String(状态.选中.size);
        刷新概览();
        刷新明细();
        刷新状态栏();
        const 未保存 = 有未保存修改();
        元素.保存按钮.disabled = !未保存;
        元素.放弃按钮.disabled = !未保存;
    }

    function 刷新网格() {
        单元映射.forEach((按钮, key) => {
            const 权重 = 取权重(key);
            const 类名 = ['单元'];

            if (权重 === 0) {
                类名.push('权重零');
            } else if (权重 < 1) {
                类名.push('权重降低');
            } else if (权重 > 1) {
                const 等级 = 权重 <= 1.5 ? 1 : 权重 <= 3 ? 2 : 权重 <= 6 ? 3 : 4;
                类名.push('升' + 等级);
            }

            if (状态.选中.has(key)) 类名.push('已选中');

            按钮.className = 类名.join(' ');
            按钮.title = `${键转文字(key)}　倍率 ${格式权重(权重)}`;
        });
    }

    function 刷新概览() {
        const 键列表 = Object.keys(状态.覆盖);
        const 数值 = 键列表.map(key => 状态.覆盖[key]);
        const 零数量 = 数值.filter(值 => 值 === 0).length;
        const 最高 = 数值.length ? Math.max(...数值) : 1;
        const 最低 = 数值.length ? Math.min(...数值) : 1;

        元素.覆盖概览.innerHTML = [
            `<div class="概览项"><b>${键列表.length}</b><span>已覆盖座位</span></div>`,
            `<div class="概览项"><b>${零数量}</b><span>不参与抽取</span></div>`,
            `<div class="概览项"><b>${格式权重(最高)}</b><span>最高倍率</span></div>`,
            `<div class="概览项"><b>${格式权重(最低)}</b><span>最低倍率</span></div>`,
        ].join('');
    }

    function 刷新明细() {
        const 键列表 = Object.keys(状态.覆盖).sort(比较键);
        元素.覆盖明细.innerHTML = '';

        if (!键列表.length) {
            const 空 = document.createElement('p');
            空.className = '空提示';
            空.textContent = '当前没有任何覆盖，全部座位按默认倍率 ×1 参与抽取。';
            元素.覆盖明细.appendChild(空);
            return;
        }

        const 截断 = 键列表.slice(0, 300);
        截断.forEach(key => {
            const 项 = document.createElement('div');
            项.className = '明细项' + (状态.选中.has(key) ? ' 已选中' : '');

            const 左 = document.createElement('span');
            左.textContent = 键转文字(key);
            const 右 = document.createElement('span');
            右.textContent = 格式权重(状态.覆盖[key]);

            项.appendChild(左);
            项.appendChild(右);
            项.addEventListener('click', () => {
                状态.选中.clear();
                状态.选中.add(key);
                状态.上次点击键 = key;
                刷新();
            });
            元素.覆盖明细.appendChild(项);
        });

        if (键列表.length > 截断.length) {
            const 更多 = document.createElement('p');
            更多.className = '空提示';
            更多.textContent = `… 其余 ${键列表.length - 截断.length} 条未显示`;
            元素.覆盖明细.appendChild(更多);
        }
    }

    function 刷新状态栏() {
        const 存储文本 = {
            redis: '持久化存储：Upstash Redis',
            file: '持久化存储：本地文件（仅开发环境）',
            unconfigured: '⚠ 未配置持久化存储，保存会失败',
        }[状态.存储] || `持久化存储：${状态.存储 || '未知'}`;

        const 时间 = 状态.更新时间 ? new Date(状态.更新时间).toLocaleString('zh-CN') : '尚未保存过';
        const 未保存 = 有未保存修改() ? '　·　有未保存的修改' : '';
        元素.状态栏.textContent = `${存储文本}　·　上次保存：${时间}${未保存}`;
    }

    function 渲染记录() {
        if (!状态.记录.length) {
            元素.变更记录.innerHTML = '<p class="空提示">暂无记录。</p>';
            return;
        }

        元素.变更记录.innerHTML = 状态.记录.slice().reverse().map(条目 => {
            const 时间 = 条目.t ? new Date(条目.t).toLocaleString('zh-CN') : '未知时间';
            const 动作 = 条目.action === 'reset' ? '恢复默认' : '保存权重';
            let 详情 = '清空全部覆盖';
            if (条目.action !== 'reset') {
                详情 = 条目.overrides
                    ? `覆盖 ${条目.overrides} 个座位，其中 ${条目.zero} 个为 0，倍率 ${格式权重(条目.min)} – ${格式权重(条目.max)}`
                    : '未设置任何覆盖';
            }
            return `<div class="记录项"><div>${时间} · ${动作}</div><div>${详情}</div></div>`;
        }).join('');
    }

    /* ---------------- 权重操作 ---------------- */

    function 设置权重(键列表, 值) {
        const 数值 = Number(值);
        if (!Number.isFinite(数值) || 数值 < 状态.限制.min || 数值 > 状态.限制.max) {
            提示(`倍率需要在 ${状态.限制.min}–${状态.限制.max} 之间`, '错误');
            return false;
        }

        const 取整值 = Math.round(数值 * 10000) / 10000;
        键列表.forEach(key => {
            if (取整值 === 1) delete 状态.覆盖[key];
            else 状态.覆盖[key] = 取整值;
        });

        刷新();
        return true;
    }

    async function 保存() {
        元素.保存按钮.disabled = true;
        try {
            const 数据 = await 请求('config', { method: 'PUT', body: { weights: 状态.覆盖 } });
            应用配置(数据);
            刷新();
            渲染记录();
            提示('已保存并立即生效。', '成功');
        } catch (错误) {
            提示(`保存失败：${错误.message}`, '错误');
            元素.保存按钮.disabled = !有未保存修改();
        }
    }

    async function 恢复默认() {
        if (!window.confirm('将清空全部覆盖，所有座位恢复为默认倍率 ×1。确定继续？')) return;
        try {
            const 数据 = await 请求('reset', { method: 'POST' });
            状态.覆盖 = {};
            状态.已保存 = {};
            状态.更新时间 = 数据.updatedAt || null;
            状态.记录 = Array.isArray(数据.audit) ? 数据.audit : [];
            刷新();
            渲染记录();
            提示('已恢复默认，全部座位按 ×1 参与抽取。', '成功');
        } catch (错误) {
            提示(`恢复失败：${错误.message}`, '错误');
        }
    }

    /* ---------------- 试抽（本地模拟，与服务端同一算法） ---------------- */

    function 候选键(范围) {
        let 键列表 = 状态.座位清单.map(项 => 项.key);
        if (范围 === '不含第0排') {
            键列表 = 键列表.filter(key => !key.startsWith('0-'));
        } else if (范围 === '不含中间0排') {
            键列表 = 键列表.filter(key => {
                const 片段 = key.split('-');
                if (片段[0] === '0') {
                    const 数字 = parseInt(片段[1], 10);
                    if (数字 >= 1 && 数字 <= 20) return false;
                }
                return true;
            });
        }
        return 键列表;
    }

    function 本地加权抽样(候选, 数量) {
        const 池 = 候选.map(key => ({ key, w: Math.max(0, 取权重(key)) }));
        let 总权重 = 池.reduce((和, 项) => 和 + 项.w, 0);
        const 目标 = Math.min(数量, 池.length);
        const 抽中 = [];

        while (抽中.length < 目标 && 池.length > 0) {
            if (总权重 <= 0) {
                抽中.push(池.splice(Math.floor(Math.random() * 池.length), 1)[0].key);
                continue;
            }

            const 阈值 = Math.random() * 总权重;
            let 累计 = 0;
            let 索引 = -1;

            for (let i = 0; i < 池.length; i++) {
                if (池[i].w <= 0) continue;
                累计 += 池[i].w;
                if (阈值 < 累计) {
                    索引 = i;
                    break;
                }
            }

            if (索引 < 0) {
                for (let i = 池.length - 1; i >= 0; i--) {
                    if (池[i].w > 0) {
                        索引 = i;
                        break;
                    }
                }
            }

            if (索引 < 0) {
                抽中.push(池.splice(Math.floor(Math.random() * 池.length), 1)[0].key);
                continue;
            }

            总权重 -= 池[索引].w;
            抽中.push(池.splice(索引, 1)[0].key);
        }

        return 抽中;
    }

    function 试抽() {
        const 次数 = Math.min(20000, Math.max(1, parseInt(元素.试抽次数.value, 10) || 500));
        const 人数 = Math.min(6, Math.max(1, parseInt(元素.试抽人数.value, 10) || 1));
        const 范围 = 元素.试抽范围.value;
        const 候选 = 候选键(范围);

        if (!候选.length) {
            元素.试抽结果.innerHTML = '<p class="空提示">该范围没有可用座位。</p>';
            return;
        }

        const 计数 = new Map();
        let 零权重命中 = 0;
        for (let i = 0; i < 次数; i++) {
            本地加权抽样(候选, 人数).forEach(key => {
                计数.set(key, (计数.get(key) || 0) + 1);
                if (取权重(key) === 0) 零权重命中 += 1;
            });
        }

        const 总命中 = 次数 * Math.min(人数, 候选.length);
        const 条目 = Array.from(计数.entries()).sort((甲, 乙) => 乙[1] - 甲[1]);
        const 最高 = 条目.length ? 条目[0][1] : 1;

        const 行 = 条目.slice(0, 20).map(([key, 命中]) => {
            const 百分比 = ((命中 / 总命中) * 100).toFixed(2);
            const 宽度 = Math.max(2, Math.round((命中 / 最高) * 100));
            return `<div class="试抽行"><span>${键转文字(key)}</span><span class="试抽条"><i style="width:${宽度}%"></i></span><span class="试抽数">${命中} 次 · ${百分比}%</span></div>`;
        }).join('');

        const 说明 = `<p class="说明">共 ${总命中} 次命中，候选座位 ${候选.length} 个；下表为命中次数前 20 名。权重为 0 的座位命中 ${零权重命中} 次。</p>`;
        元素.试抽结果.innerHTML = 说明 + 行;
    }

    /* ---------------- 视图切换与初始化 ---------------- */

    function 显示管理() {
        元素.登录视图.style.display = 'none';
        元素.管理视图.hidden = false;
    }

    function 显示登录() {
        元素.登录视图.style.display = 'flex';
        元素.管理视图.hidden = true;
        元素.密码输入.focus();
    }

    function 应用配置(数据) {
        状态.座位清单 = Array.isArray(数据.seats) ? 数据.seats : [];
        状态.覆盖 = Object.assign({}, 数据.weights || {});
        状态.已保存 = Object.assign({}, 数据.weights || {});
        状态.存储 = 数据.storage || '';
        状态.更新时间 = 数据.updatedAt || null;
        状态.记录 = Array.isArray(数据.audit) ? 数据.audit : [];
        if (数据.limits) 状态.限制 = 数据.limits;
        状态.选中.clear();
        状态.上次点击键 = null;
    }

    async function 载入配置() {
        const 数据 = await 请求('config');
        应用配置(数据);
        构建网格();
        填充排选择();
        刷新();
        渲染记录();
    }

    function 绑定快捷值() {
        快捷倍率.forEach(项 => {
            const 按钮 = document.createElement('button');
            按钮.type = 'button';
            按钮.textContent = 项.文本;
            按钮.addEventListener('click', () => {
                元素.自定义权重.value = String(项.值);
                const 键列表 = 选中键列表();
                if (!键列表.length) {
                    提示('请先选中要调整的座位。');
                    return;
                }
                if (设置权重(键列表, 项.值)) {
                    提示(`已把 ${键列表.length} 个座位设为 ${格式权重(项.值)}，记得保存。`);
                }
            });
            元素.快捷值.appendChild(按钮);
        });
    }

    function 绑定事件() {
        元素.登录表单.addEventListener('submit', async 事件 => {
            事件.preventDefault();
            元素.登录提示.textContent = '';
            try {
                await 请求('login', { method: 'POST', body: { password: 元素.密码输入.value } });
                元素.密码输入.value = '';
                await 载入配置();
                显示管理();
            } catch (错误) {
                if (错误.status === 429) 元素.登录提示.textContent = '尝试次数过多，请稍后再试。';
                else if (错误.status === 503) 元素.登录提示.textContent = '服务端未配置 ADMIN_PASSWORD。';
                else 元素.登录提示.textContent = '密码不正确。';
            }
        });

        元素.退出按钮.addEventListener('click', async () => {
            try {
                await 请求('logout', { method: 'POST' });
            } catch (错误) {
                /* 忽略：本地也要退出 */
            }
            显示登录();
        });

        元素.保存按钮.addEventListener('click', 保存);
        元素.恢复默认按钮.addEventListener('click', 恢复默认);

        元素.放弃按钮.addEventListener('click', () => {
            状态.覆盖 = Object.assign({}, 状态.已保存);
            刷新();
            提示('已放弃未保存的修改。');
        });

        元素.全选按钮.addEventListener('click', () => {
            状态.座位清单.forEach(项 => 状态.选中.add(项.key));
            刷新();
        });

        元素.清空选择按钮.addEventListener('click', () => {
            状态.选中.clear();
            刷新();
        });

        元素.应用权重按钮.addEventListener('click', () => {
            const 键列表 = 选中键列表();
            if (!键列表.length) {
                提示('请先选中要调整的座位。');
                return;
            }
            if (设置权重(键列表, 元素.自定义权重.value)) {
                提示(`已把 ${键列表.length} 个座位设为 ${格式权重(Number(元素.自定义权重.value))}，记得保存。`);
            }
        });

        元素.已选恢复默认按钮.addEventListener('click', () => {
            const 键列表 = 选中键列表();
            if (!键列表.length) {
                提示('请先选中要恢复的座位。');
                return;
            }
            设置权重(键列表, 1);
            提示(`已把 ${键列表.length} 个座位恢复为默认倍率。`);
        });

        元素.整排应用按钮.addEventListener('click', () => {
            const 键列表 = 行映射.get(元素.排选择.value) || [];
            if (!键列表.length) return;
            if (设置权重(键列表, 元素.自定义权重.value)) {
                提示(`已把 ${元素.排选择.value} 排的 ${键列表.length} 个座位设为 ${格式权重(Number(元素.自定义权重.value))}，记得保存。`);
            }
        });

        元素.只保留已选按钮.addEventListener('click', () => {
            const 键列表 = 选中键列表();
            if (!键列表.length) {
                提示('请先选中要保留的座位。');
                return;
            }
            if (!window.confirm(`除已选的 ${键列表.length} 个座位外，其余座位全部设为 0（不参与抽取）。确定继续？`)) return;

            状态.座位清单.forEach(项 => {
                if (状态.选中.has(项.key)) return;
                状态.覆盖[项.key] = 0;
            });
            刷新();
            提示('已把未选中的座位全部设为 0，建议先试抽确认，再保存。');
        });

        元素.试抽按钮.addEventListener('click', 试抽);
    }

    (async function 初始化() {
        绑定快捷值();
        绑定事件();

        try {
            await 载入配置();
            显示管理();
        } catch (错误) {
            显示登录();
            if (错误.status && 错误.status !== 401) {
                元素.登录提示.textContent = `无法连接后台：${错误.message}`;
            }
        }
    })();
})();
