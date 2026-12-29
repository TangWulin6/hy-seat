'use strict';

/*
 * 后台页面逻辑验证（无浏览器）
 * 用最小 DOM 桩在 vm 里真实执行 admin/admin.js，覆盖：
 * 登录 → 载入配置 → 座位网格 → 点选/整排/批量 → 保存请求体 → 试抽 → 恢复默认 → 退出
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const 根目录 = path.resolve(__dirname, '..');

function 新元素(标签, id) {
    const 元素 = {
        标签,
        id: id || null,
        子元素: [],
        监听器: {},
        className: '',
        title: '',
        hidden: false,
        disabled: false,
        value: '',
        style: {},
        appendChild(子) {
            this.子元素.push(子);
            return 子;
        },
        addEventListener(类型, 函数) {
            (this.监听器[类型] = this.监听器[类型] || []).push(函数);
        },
        触发(类型, 事件) {
            (this.监听器[类型] || []).forEach(函数 => 函数(事件 || {}));
        },
        focus() {},
    };

    let 文本 = '';
    let 标记 = '';

    Object.defineProperty(元素, 'textContent', {
        get() { return 文本; },
        set(值) {
            文本 = String(值);
            元素.子元素 = [];
        },
    });

    // 与浏览器一致：写入 innerHTML 会清空已有子节点
    Object.defineProperty(元素, 'innerHTML', {
        get() { return 标记; },
        set(值) {
            标记 = String(值);
            元素.子元素 = [];
        },
    });

    return 元素;
}

function 遍历(元素, 回调) {
    回调(元素);
    (元素.子元素 || []).forEach(子 => 遍历(子, 回调));
}

function 按类名收集(根, 类名) {
    const 结果 = [];
    遍历(根, 元素 => {
        if (String(元素.className || '').split(' ').includes(类名)) 结果.push(元素);
    });
    return 结果;
}

function 提取页面ID() {
    const 文本 = fs.readFileSync(path.join(根目录, 'admin/index.html'), 'utf8');
    const 结果 = new Set();
    const 正则 = /id="([^"]+)"/g;
    let 匹配;
    while ((匹配 = 正则.exec(文本)) !== null) 结果.add(匹配[1]);
    return 结果;
}

function 提取脚本引用的ID() {
    const 文本 = fs.readFileSync(path.join(根目录, 'admin/admin.js'), 'utf8');
    const 结果 = new Set();
    const 正则 = /\$\('([^']+)'\)/g;
    let 匹配;
    while ((匹配 = 正则.exec(文本)) !== null) 结果.add(匹配[1]);
    return 结果;
}

async function 刷新微任务(次数) {
    for (let i = 0; i < (次数 || 8); i++) {
        await new Promise(resolve => setImmediate(resolve));
    }
}

module.exports = async function 运行后台界面测试(记录) {
    const { 生成座位键列表 } = require(path.join(根目录, 'api/_lib/seats.js'));
    const 全部键 = 生成座位键列表();

    const 页面ID = 提取页面ID();
    const 引用ID = 提取脚本引用的ID();
    const 缺失 = Array.from(引用ID).filter(id => !页面ID.has(id));
    if (缺失.length) {
        记录('后台脚本引用的元素 ID 均存在于页面', new Error(`缺失：${缺失.join(', ')}`));
        return { 通过: 0, 失败: 1 };
    }
    记录('后台脚本引用的元素 ID 均存在于页面', null);

    const 元素表 = new Map();
    页面ID.forEach(id => 元素表.set(id, 新元素('div', id)));

    const 调用记录 = [];
    let 已登录 = false;
    let 服务端权重 = {};
    let 服务端记录 = [];

    const 假fetch = async (地址, 选项) => {
        const 方法 = (选项 && 选项.method) || 'GET';
        const 路径 = String(地址);
        调用记录.push({ 路径, 方法, 选项 });

        const 回应 = (状态码, 数据) => ({
            ok: 状态码 >= 200 && 状态码 < 300,
            status: 状态码,
            json: async () => 数据,
        });

        if (路径.endsWith('/api/admin/login')) {
            const 密码 = JSON.parse(选项.body).password;
            if (密码 === 'test-password') {
                已登录 = true;
                return 回应(200, { ok: true });
            }
            return 回应(401, { error: 'invalid_password' });
        }

        if (路径.endsWith('/api/admin/logout')) {
            已登录 = false;
            return 回应(200, { ok: true });
        }

        if (!已登录) return 回应(401, { error: 'unauthorized' });

        if (路径.endsWith('/api/admin/config') && 方法 === 'GET') {
            return 回应(200, {
                storage: 'file',
                seats: 全部键.map(key => {
                    const [row, seat] = key.split('-');
                    return { key, row: Number(row), seat };
                }),
                weights: 服务端权重,
                updatedAt: '2026-01-01T00:00:00.000Z',
                audit: 服务端记录,
                limits: { min: 0, max: 100, default: 1 },
            });
        }

        if (路径.endsWith('/api/admin/config') && 方法 === 'PUT') {
            服务端权重 = JSON.parse(选项.body).weights;
            服务端记录 = [{ t: '2026-01-02T00:00:00.000Z', action: 'update', overrides: Object.keys(服务端权重).length, zero: 0, min: 0, max: 0 }];
            return 回应(200, {
                storage: 'file',
                seats: 全部键.map(key => {
                    const [row, seat] = key.split('-');
                    return { key, row: Number(row), seat };
                }),
                weights: 服务端权重,
                updatedAt: '2026-01-02T00:00:00.000Z',
                audit: 服务端记录,
                limits: { min: 0, max: 100, default: 1 },
            });
        }

        if (路径.endsWith('/api/admin/reset')) {
            服务端权重 = {};
            服务端记录 = [{ t: '2026-01-03T00:00:00.000Z', action: 'reset', overrides: 0, zero: 0, min: null, max: null }];
            return 回应(200, { storage: 'file', weights: {}, updatedAt: '2026-01-03T00:00:00.000Z', audit: 服务端记录 });
        }

        return 回应(404, { error: 'not_found' });
    };

    const document = {
        baseURI: 'http://localhost:3000/admin/',
        getElementById: id => 元素表.get(id) || null,
        createElement: 标签 => 新元素(标签),
    };

    const window = {
        座位配置: require(path.join(根目录, 'js/seats.js')),
        confirm: () => true,
    };

    const 上下文 = vm.createContext({
        document,
        window,
        fetch: 假fetch,
        URL,
        console,
        setTimeout,
        clearTimeout,
    });

    vm.runInContext(fs.readFileSync(path.join(根目录, 'admin/admin.js'), 'utf8'), 上下文, { filename: 'admin.js' });
    await 刷新微任务();

    /* ---- 未登录 ---- */
    记录('未登录时只显示登录视图', (() => {
        try {
            assert.strictEqual(元素表.get('管理视图').hidden, true);
            assert.strictEqual(元素表.get('登录视图').style.display, 'flex');
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('错误密码给出提示且不进入后台', await (async () => {
        try {
            元素表.get('密码输入').value = 'wrong';
            元素表.get('登录表单').触发('submit', { preventDefault() {} });
            await 刷新微任务();
            assert.strictEqual(元素表.get('登录提示').textContent, '密码不正确。');
            assert.strictEqual(元素表.get('管理视图').hidden, true);
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    /* ---- 登录 ---- */
    元素表.get('密码输入').value = 'test-password';
    元素表.get('登录表单').触发('submit', { preventDefault() {} });
    await 刷新微任务();

    记录('登录成功后进入管理视图', (() => {
        try {
            assert.strictEqual(元素表.get('管理视图').hidden, false);
            assert.strictEqual(元素表.get('登录视图').style.display, 'none');
            assert.ok(元素表.get('状态栏').textContent.includes('本地文件'));
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    const 网格 = 元素表.get('座位网格');
    const 单元列表 = 按类名收集(网格, '单元');

    记录('座位网格渲染出全部座位', (() => {
        try {
            assert.strictEqual(单元列表.length, 全部键.length);
            assert.strictEqual(按类名收集(网格, '网格行').length, 21);
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('排数下拉框包含 21 排', (() => {
        try {
            assert.strictEqual(元素表.get('排选择').子元素.length, 21);
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    const 目标键 = '3-15';
    const 目标单元 = 单元列表[全部键.indexOf(目标键)];

    记录('点击座位可选中并更新计数', (() => {
        try {
            目标单元.触发('click', {});
            assert.strictEqual(元素表.get('已选数量').textContent, '1');
            assert.ok(目标单元.className.includes('已选中'));
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('Shift 点击可选中连续区间', (() => {
        try {
            const 起点 = 全部键.indexOf('3-15');
            const 终点单元 = 单元列表[起点 + 4];
            终点单元.触发('click', { shiftKey: true });
            assert.strictEqual(元素表.get('已选数量').textContent, '5');
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('应用自定义倍率后出现覆盖与未保存提示', (() => {
        try {
            元素表.get('自定义权重').value = '0';
            元素表.get('应用权重按钮').触发('click', {});
            assert.ok(元素表.get('覆盖概览').innerHTML.includes('<b>5</b>'));
            assert.ok(元素表.get('覆盖明细').子元素.length === 5, '明细应列出 5 个覆盖座位');
            assert.strictEqual(元素表.get('保存按钮').disabled, false);
            assert.ok(元素表.get('状态栏').textContent.includes('有未保存的修改'));
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('越界倍率被拒绝且不改动权重', (() => {
        try {
            元素表.get('自定义权重').value = '500';
            元素表.get('应用权重按钮').触发('click', {});
            assert.ok(元素表.get('提示条').textContent.includes('倍率需要在'));
            assert.ok(元素表.get('覆盖概览').innerHTML.includes('<b>5</b>'));
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('整排设置只影响该排', (() => {
        try {
            const 之前覆盖数 = Number(元素表.get('覆盖概览').innerHTML.match(/<b>(\d+)<\/b>/)[1]);
            元素表.get('清空选择按钮').触发('click', {});
            元素表.get('排选择').value = '6';
            元素表.get('自定义权重').value = '2';
            元素表.get('整排应用按钮').触发('click', {});
            const 第6排键数 = 全部键.filter(key => key.startsWith('6-')).length;
            const 覆盖键数 = Number(元素表.get('覆盖概览').innerHTML.match(/<b>(\d+)<\/b>/)[1]);
            assert.strictEqual(覆盖键数, 之前覆盖数 + 第6排键数);
            assert.ok(元素表.get('覆盖明细').子元素.length > 0, '明细应列出覆盖座位');
            assert.strictEqual(Object.keys(服务端权重).length, 0, '尚未保存，服务端不应变化');
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('放弃修改可回到已保存状态', (() => {
        try {
            元素表.get('放弃按钮').触发('click', {});
            assert.ok(元素表.get('覆盖概览').innerHTML.includes('<b>0</b>'));
            assert.strictEqual(元素表.get('保存按钮').disabled, true);
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('保存时发送的权重体正确', await (async () => {
        try {
            目标单元.触发('click', {});
            元素表.get('自定义权重').value = '0';
            元素表.get('应用权重按钮').触发('click', {});
            元素表.get('保存按钮').触发('click', {});
            await 刷新微任务();

            const 保存调用 = 调用记录.filter(调用 => 调用.方法 === 'PUT').pop();
            assert.ok(保存调用, '应发出 PUT 请求');
            const 请求体 = JSON.parse(保存调用.选项.body);
            assert.deepStrictEqual(请求体.weights, { [目标键]: 0 });
            assert.ok(元素表.get('提示条').textContent.includes('已保存'));
            assert.strictEqual(元素表.get('保存按钮').disabled, true);
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('试抽结果中零权重座位命中 0 次', (() => {
        try {
            元素表.get('试抽次数').value = '300';
            元素表.get('试抽人数').value = '1';
            元素表.get('试抽范围').value = '全部';
            元素表.get('试抽按钮').触发('click', {});
            const 结果 = 元素表.get('试抽结果').innerHTML;
            assert.ok(结果.includes('共 300 次命中'));
            assert.ok(结果.includes('权重为 0 的座位命中 0 次'));
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('除已选外全部设为 0 覆盖全部其余座位', (() => {
        try {
            元素表.get('清空选择按钮').触发('click', {});
            目标单元.触发('click', {});
            元素表.get('只保留已选按钮').触发('click', {});
            const 覆盖数 = Number(元素表.get('覆盖概览').innerHTML.match(/<b>(\d+)<\/b>/)[1]);
            assert.strictEqual(覆盖数, 全部键.length, '所有座位都应成为覆盖项（含已选中的零权重座位）');
            assert.ok(元素表.get('覆盖明细').子元素.length > 0);
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('恢复默认会清空覆盖并写入记录', await (async () => {
        try {
            元素表.get('恢复默认按钮').触发('click', {});
            await 刷新微任务();
            assert.deepStrictEqual(服务端权重, {});
            assert.ok(元素表.get('覆盖概览').innerHTML.includes('<b>0</b>'));
            assert.ok(元素表.get('变更记录').innerHTML.includes('恢复默认'));
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    记录('退出登录后回到登录视图', await (async () => {
        try {
            元素表.get('退出按钮').触发('click', {});
            await 刷新微任务();
            assert.strictEqual(元素表.get('管理视图').hidden, true);
            assert.strictEqual(元素表.get('登录视图').style.display, 'flex');
        } catch (错误) {
            return 错误;
        }
        return null;
    })());

    return null;
};
