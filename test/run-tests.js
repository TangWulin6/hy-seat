'use strict';

/*
 * 自动化验证（零依赖）：node test/run-tests.js
 * 覆盖：座位解析与前端一致性、加权抽样统计、权重校验、存储、鉴权、端到端接口行为
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const 根目录 = path.resolve(__dirname, '..');

process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'test-password';
process.env.ADMIN_SECRET = process.env.ADMIN_SECRET || 'test-secret';
delete process.env.VERCEL;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.KV_REST_API_URL;

const { 生成座位清单, 生成座位键列表, 应用排数范围 } = require(path.join(根目录, 'api/_lib/seats.js'));
const { 规范化权重表, 追加记录, 生成记录条目 } = require(path.join(根目录, 'api/_lib/weights.js'));
const { 加权无放回抽样 } = require(path.join(根目录, 'api/_lib/draw.js'));
const { 读取配置, 写入配置, 存储后端 } = require(path.join(根目录, 'api/_lib/store.js'));
const { 生成令牌, 校验令牌 } = require(path.join(根目录, 'api/_lib/auth.js'));

let 通过 = 0;
let 失败 = 0;

function 记录(名称, 错误) {
    if (错误) {
        失败 += 1;
        console.log(`  ✗ ${名称}`);
        console.log(`    ${错误.message}`);
    } else {
        通过 += 1;
        console.log(`  ✓ ${名称}`);
    }
}

function 测试(名称, 函数) {
    try {
        函数();
        记录(名称, null);
    } catch (错误) {
        记录(名称, 错误);
    }
}

async function 异步测试(名称, 函数) {
    try {
        await 函数();
        记录(名称, null);
    } catch (错误) {
        记录(名称, 错误);
    }
}

/* 与浏览器端 generateSeats() 完全相同的键生成逻辑 */
function 客户端键列表() {
    const 座位配置 = require(path.join(根目录, 'js/seats.js'));
    const 键列表 = [];
    座位配置.forEach(行信息 => {
        if (行信息.row === ' ') return;
        行信息.seats.split('ab').forEach(内容 => {
            内容.trim().split(' ').forEach(座位 => {
                if (座位 === '') return;
                键列表.push(`${行信息.row}-${座位}`);
            });
        });
    });
    return 键列表;
}

function 临时目录() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'hy-test-'));
}

async function 启动服务(环境变量) {
    const 端口 = 4000 + Math.floor(Math.random() * 1000);
    const 进程 = spawn(process.execPath, [path.join(根目录, 'scripts/dev-server.js')], {
        env: Object.assign({}, process.env, { PORT: String(端口) }, 环境变量),
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    await new Promise((resolve, reject) => {
        const 计时器 = setTimeout(() => reject(new Error('服务启动超时')), 8000);
        进程.stdout.on('data', 数据 => {
            if (String(数据).includes('本地服务已启动')) {
                clearTimeout(计时器);
                resolve();
            }
        });
        进程.on('exit', 代码 => reject(new Error(`服务提前退出：${代码}`)));
    });

    return { 端口, 停止: () => 进程.kill() };
}

async function 主流程() {
    console.log('\n[1] 座位解析');
    const 全部键 = 生成座位键列表();
    const 客户端键 = 客户端键列表();

    测试('服务端与前端生成的座位键完全一致', () => {
        assert.deepStrictEqual(全部键, 客户端键);
    });

    测试('座位键唯一且格式正确', () => {
        assert.strictEqual(new Set(全部键).size, 全部键.length);
        全部键.forEach(key => assert.match(key, /^\d+-\d+$/));
    });

    测试('0 排 32 个座位、6 排 46 个座位', () => {
        const 清单 = 生成座位清单();
        assert.strictEqual(清单.filter(项 => 项.row === 0).length, 32);
        assert.strictEqual(清单.filter(项 => 项.row === 6).length, 46);
    });

    测试('排数范围过滤正确', () => {
        const 全部 = 应用排数范围(全部键, '全部');
        assert.strictEqual(全部.length, 全部键.length);

        const 不含第0排 = 应用排数范围(全部键, '不含第0排');
        assert.strictEqual(不含第0排.length, 全部键.length - 32);
        assert.ok(不含第0排.every(key => !key.startsWith('0-')));

        const 不含中间 = 应用排数范围(全部键, '不含中间0排');
        assert.strictEqual(不含中间.length, 全部键.length - 20);
    });

    console.log(`    （共 ${全部键.length} 个座位键）`);

    console.log('\n[2] 加权抽样');

    测试('权重为 0 的座位绝不会被抽中', () => {
        const 候选 = ['1-1', '1-2', '1-3', '1-4'];
        const 权重 = { '1-1': 0, '1-2': 0 };
        for (let i = 0; i < 3000; i++) {
            const 结果 = 加权无放回抽样(候选, 权重, 2);
            assert.ok(!结果.includes('1-1') && !结果.includes('1-2'), `出现零权重座位：${结果}`);
        }
    });

    测试('倍率比例符合预期（×2 : ×1 ≈ 2 : 1）', () => {
        const 候选 = ['1-1', '1-2'];
        const 权重 = { '1-1': 2 };
        let 甲 = 0;
        const 次数 = 20000;
        for (let i = 0; i < 次数; i++) {
            if (加权无放回抽样(候选, 权重, 1)[0] === '1-1') 甲 += 1;
        }
        const 比例 = 甲 / (次数 - 甲);
        assert.ok(比例 > 1.85 && 比例 < 2.15, `实际比例 ${比例.toFixed(3)}`);
    });

    测试('无放回：不重复且数量正确', () => {
        const 候选 = 全部键.slice(0, 50);
        const 结果 = 加权无放回抽样(候选, { [候选[0]]: 5 }, 6);
        assert.strictEqual(结果.length, 6);
        assert.strictEqual(new Set(结果).size, 6);
    });

    测试('数量超过候选数时返回全部候选', () => {
        const 候选 = ['1-1', '1-2'];
        const 结果 = 加权无放回抽样(候选, {}, 6);
        assert.strictEqual(结果.length, 2);
    });

    测试('全部权重为 0 时退回均匀随机且不报错', () => {
        const 候选 = ['1-1', '1-2', '1-3'];
        const 结果 = 加权无放回抽样(候选, { '1-1': 0, '1-2': 0, '1-3': 0 }, 2);
        assert.strictEqual(结果.length, 2);
        assert.strictEqual(new Set(结果).size, 2);
    });

    测试('未出现在权重表中的座位按默认 ×1 处理', () => {
        const 候选 = ['1-1', '1-2'];
        let 乙 = 0;
        for (let i = 0; i < 6000; i++) {
            if (加权无放回抽样(候选, {}, 1)[0] === '1-2') 乙 += 1;
        }
        const 比例 = 乙 / 6000;
        assert.ok(比例 > 0.45 && 比例 < 0.55, `实际占比 ${比例.toFixed(3)}`);
    });

    console.log('\n[3] 权重校验');

    const 合法键 = new Set(全部键);

    测试('拒绝未知座位键', () => {
        const 结果 = 规范化权重表({ '99-99': 2 }, 合法键);
        assert.strictEqual(结果.ok, false);
    });

    测试('拒绝越界与非数字权重', () => {
        assert.strictEqual(规范化权重表({ '1-1': -1 }, 合法键).ok, false);
        assert.strictEqual(规范化权重表({ '1-1': 101 }, 合法键).ok, false);
        assert.strictEqual(规范化权重表({ '1-1': 'abc' }, 合法键).ok, false);
        assert.strictEqual(规范化权重表({ '1-1': null }, 合法键).ok, false);
    });

    测试('默认倍率不落库、其余保留并四舍五入', () => {
        const 结果 = 规范化权重表({ '1-1': 1, '1-2': 0.123456, '1-3': 0 }, 合法键);
        assert.strictEqual(结果.ok, true);
        assert.deepStrictEqual(结果.weights, { '1-2': 0.1235, '1-3': 0 });
    });

    测试('记录条目与上限', () => {
        const 记录 = 追加记录([], 生成记录条目({ '1-1': 0, '1-2': 3 }, 'update'));
        assert.strictEqual(记录.length, 1);
        assert.strictEqual(记录[0].overrides, 2);
        assert.strictEqual(记录[0].zero, 1);
        assert.strictEqual(记录[0].max, 3);
    });

    console.log('\n[4] 存储（本地文件后端）');

    const 数据目录 = 临时目录();
    process.env.HY_DATA_DIR = 数据目录;

    await 异步测试('未配置 Redis 时使用本地文件后端', async () => {
        assert.strictEqual(存储后端(), 'file');
        const 初始 = await 读取配置();
        assert.deepStrictEqual(初始.weights, {});
    });

    await 异步测试('写入后可读回', async () => {
        await 写入配置({ version: 1, weights: { '1-1': 0 }, updatedAt: '2026-01-01T00:00:00.000Z', audit: [] });
        const 读回 = await 读取配置();
        assert.deepStrictEqual(读回.weights, { '1-1': 0 });
        assert.strictEqual(读回.updatedAt, '2026-01-01T00:00:00.000Z');
    });

    await 异步测试('Vercel 上未配置存储时写入明确报错', async () => {
        process.env.VERCEL = '1';
        try {
            assert.strictEqual(存储后端(), 'unconfigured');
            await assert.rejects(() => 写入配置({ weights: {} }), 错误 => 错误.code === 'STORAGE_NOT_CONFIGURED');
        } finally {
            delete process.env.VERCEL;
        }
    });

    console.log('\n[5] 鉴权');

    测试('令牌可签发并通过校验', () => {
        const 令牌 = 生成令牌();
        assert.strictEqual(校验令牌(令牌), true);
    });

    测试('篡改或伪造的令牌被拒绝', () => {
        const 令牌 = 生成令牌();
        const [载荷, 签名] = 令牌.split('.');
        assert.strictEqual(校验令牌(`${载荷}.${签名}x`), false);
        assert.strictEqual(校验令牌('随便写.123'), false);
        assert.strictEqual(校验令牌(''), false);
        assert.strictEqual(校验令牌(undefined), false);
    });

    测试('过期令牌被拒绝', () => {
        const crypto = require('crypto');
        const 载荷 = Buffer.from(JSON.stringify({
            v: 1,
            iat: Math.floor(Date.now() / 1000) - 7200,
            exp: Math.floor(Date.now() / 1000) - 60,
        })).toString('base64url');
        const 签名值 = crypto.createHmac('sha256', process.env.ADMIN_SECRET).update(载荷).digest('base64url');
        assert.strictEqual(校验令牌(`${载荷}.${签名值}`), false);
    });

    console.log('\n[6] 端到端（本地 dev server）');

    const 服务 = await 启动服务({
        ADMIN_PASSWORD: 'test-password',
        ADMIN_SECRET: 'test-secret',
        HY_DATA_DIR: 数据目录,
    });
    const 基址 = `http://127.0.0.1:${服务.端口}`;
    const 管理头 = { 'Content-Type': 'application/json', 'X-HY-Admin': '1' };
    let Cookie = '';

    try {
        await 异步测试('首页可访问且包含抽奖控件', async () => {
            const 响应 = await fetch(`${基址}/`);
            assert.strictEqual(响应.status, 200);
            const 文本 = await 响应.text();
            assert.ok(文本.includes('开始抽奖'));
            assert.ok(文本.includes('js/seats.js'));
        });

        await 异步测试('后台页面可访问但不从前台链接', async () => {
            const 响应 = await fetch(`${基址}/admin`);
            assert.strictEqual(响应.status, 200);
            const 文本 = await 响应.text();
            assert.ok(文本.includes('noindex'));
            const 首页 = await (await fetch(`${基址}/`)).text();
            assert.ok(!首页.includes('admin'));
        });

        await 异步测试('抽奖接口返回正确数量且无重复', async () => {
            const 响应 = await fetch(`${基址}/api/draw`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ count: 3, range: '全部' }),
            });
            assert.strictEqual(响应.status, 200);
            const 数据 = await 响应.json();
            assert.strictEqual(数据.seats.length, 3);
            assert.strictEqual(new Set(数据.seats).size, 3);
            数据.seats.forEach(key => assert.ok(合法键.has(key)));
        });

        await 异步测试('抽奖响应体只含座位号，不泄露权重信息', async () => {
            const 响应 = await fetch(`${基址}/api/draw`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ count: 1, range: '全部' }),
            });
            const 文本 = await 响应.text();
            assert.ok(!/weight/i.test(文本));
            assert.ok(!/bias|概率|倍率/i.test(文本));
            assert.deepStrictEqual(Object.keys(JSON.parse(文本)), ['seats']);
        });

        await 异步测试('非法参数被拒绝', async () => {
            const 发送 = (请求体) => fetch(`${基址}/api/draw`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(请求体),
            });
            assert.strictEqual((await 发送({ count: 0, range: '全部' })).status, 400);
            assert.strictEqual((await 发送({ count: 7, range: '全部' })).status, 400);
            assert.strictEqual((await 发送({ count: 1, range: '乱写' })).status, 400);
            assert.strictEqual((await fetch(`${基址}/api/draw`)).status, 405);
        });

        await 异步测试('未登录访问后台接口返回 401', async () => {
            const 响应 = await fetch(`${基址}/api/admin/config`, { headers: 管理头 });
            assert.strictEqual(响应.status, 401);
        });

        await 异步测试('缺少自定义请求头返回 403（CSRF 防护）', async () => {
            const 响应 = await fetch(`${基址}/api/admin/config`);
            assert.strictEqual(响应.status, 403);
        });

        await 异步测试('错误密码返回 401', async () => {
            const 响应 = await fetch(`${基址}/api/admin/login`, {
                method: 'POST',
                headers: 管理头,
                body: JSON.stringify({ password: 'wrong' }),
            });
            assert.strictEqual(响应.status, 401);
        });

        await 异步测试('登录成功并下发 HttpOnly Cookie', async () => {
            const 响应 = await fetch(`${基址}/api/admin/login`, {
                method: 'POST',
                headers: 管理头,
                body: JSON.stringify({ password: 'test-password' }),
            });
            assert.strictEqual(响应.status, 200);
            const 设置 = 响应.headers.get('set-cookie') || '';
            assert.ok(设置.includes('hy_admin='));
            assert.ok(/HttpOnly/i.test(设置));
            Cookie = 设置.split(';')[0];
        });

        await 异步测试('登录后可读取配置与座位清单', async () => {
            const 响应 = await fetch(`${基址}/api/admin/config`, {
                headers: Object.assign({}, 管理头, { Cookie }),
            });
            assert.strictEqual(响应.status, 200);
            const 数据 = await 响应.json();
            assert.strictEqual(数据.seats.length, 全部键.length);
            assert.deepStrictEqual(数据.weights, { '1-1': 0 });
        });

        const 目标键 = '3-15';

        await 异步测试('保存权重成功并写入变更记录', async () => {
            const 响应 = await fetch(`${基址}/api/admin/config`, {
                method: 'PUT',
                headers: Object.assign({}, 管理头, { Cookie }),
                body: JSON.stringify({ weights: { [目标键]: 0, '5-20': 3 } }),
            });
            assert.strictEqual(响应.status, 200);
            const 数据 = await 响应.json();
            assert.strictEqual(数据.weights[目标键], 0);
            assert.strictEqual(数据.weights['5-20'], 3);
            assert.ok(数据.audit.length >= 1);
        });

        await 异步测试('保存非法权重被拒绝', async () => {
            const 响应 = await fetch(`${基址}/api/admin/config`, {
                method: 'PUT',
                headers: Object.assign({}, 管理头, { Cookie }),
                body: JSON.stringify({ weights: { '99-99': 1 } }),
            });
            assert.strictEqual(响应.status, 400);
        });

        await 异步测试('权重立即生效：零权重座位不再被抽中', async () => {
            for (let i = 0; i < 120; i++) {
                const 响应 = await fetch(`${基址}/api/draw`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ count: 6, range: '全部' }),
                });
                const 数据 = await 响应.json();
                assert.ok(!数据.seats.includes(目标键), `零权重座位被抽中：${数据.seats}`);
            }
        });

        await 异步测试('恢复默认后零权重座位重新参与抽取', async () => {
            const 响应 = await fetch(`${基址}/api/admin/reset`, {
                method: 'POST',
                headers: Object.assign({}, 管理头, { Cookie }),
            });
            assert.strictEqual(响应.status, 200);

            let 命中 = false;
            for (let i = 0; i < 400 && !命中; i++) {
                const 抽奖 = await fetch(`${基址}/api/draw`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ count: 6, range: '全部' }),
                });
                const 数据 = await 抽奖.json();
                命中 = 数据.seats.includes(目标键);
            }
            assert.ok(命中, '恢复默认后目标座位应重新可被抽中');
        });

        await 异步测试('退出登录后后台接口重新要求鉴权', async () => {
            await fetch(`${基址}/api/admin/logout`, {
                method: 'POST',
                headers: Object.assign({}, 管理头, { Cookie }),
            });
            const 响应 = await fetch(`${基址}/api/admin/config`, {
                headers: Object.assign({}, 管理头, { Cookie: 'hy_admin=cleared' }),
            });
            assert.strictEqual(响应.status, 401);
        });

        await 异步测试('不暴露服务端内部文件', async () => {
            for (const 路径 of ['/api/_lib/store.js', '/.env', '/test/run-tests.js', '/scripts/dev-server.js']) {
                const 响应 = await fetch(`${基址}${路径}`);
                assert.ok(响应.status === 404 || 响应.status === 403, `${路径} 返回了 ${响应.status}`);
            }
        });
    } finally {
        服务.停止();
        fs.rmSync(数据目录, { recursive: true, force: true });
    }

    console.log('\n[7] 后台页面逻辑（最小 DOM 桩）');
    const 后台界面测试 = require(path.join(根目录, 'test/admin-ui.js'));
    await 后台界面测试(记录);

    console.log(`\n结果：通过 ${通过} 项，失败 ${失败} 项\n`);
    process.exit(失败 === 0 ? 0 : 1);
}

主流程().catch(错误 => {
    console.error('测试执行异常：', 错误);
    process.exit(1);
});
