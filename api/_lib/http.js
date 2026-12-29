'use strict';

const 最大请求体字节 = 256 * 1024;

function 设置通用头(响应) {
    响应.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    响应.setHeader('X-Content-Type-Options', 'nosniff');
    响应.setHeader('Referrer-Policy', 'no-referrer');
}

function 发送JSON(响应, 状态码, 数据) {
    设置通用头(响应);
    响应.statusCode = 状态码;
    响应.setHeader('Content-Type', 'application/json; charset=utf-8');
    响应.end(JSON.stringify(数据));
}

/*
 * 兼容两种运行环境：
 * - Vercel：Content-Type 为 application/json 时 req.body 已被解析
 * - 本地 dev server / 原始 Node：自行读取请求流
 */
async function 读取JSON体(请求) {
    const 现有 = 请求.body;
    if (现有 !== undefined && 现有 !== null) {
        if (typeof 现有 === 'object' && !Buffer.isBuffer(现有)) return 现有;
        if (typeof 现有 === 'string') {
            if (!现有.trim()) return {};
            try {
                return JSON.parse(现有);
            } catch (错误) {
                throw Object.assign(new Error('请求体不是合法 JSON'), { statusCode: 400 });
            }
        }
        if (Buffer.isBuffer(现有)) {
            const 文本 = 现有.toString('utf8');
            if (!文本.trim()) return {};
            try {
                return JSON.parse(文本);
            } catch (错误) {
                throw Object.assign(new Error('请求体不是合法 JSON'), { statusCode: 400 });
            }
        }
    }

    return await new Promise((resolve, reject) => {
        const 片段 = [];
        let 总长度 = 0;

        请求.on('data', 块 => {
            总长度 += 块.length;
            if (总长度 > 最大请求体字节) {
                reject(Object.assign(new Error('请求体过大'), { statusCode: 413 }));
                请求.destroy();
                return;
            }
            片段.push(块);
        });

        请求.on('end', () => {
            const 文本 = Buffer.concat(片段).toString('utf8');
            if (!文本.trim()) return resolve({});
            try {
                resolve(JSON.parse(文本));
            } catch (错误) {
                reject(Object.assign(new Error('请求体不是合法 JSON'), { statusCode: 400 }));
            }
        });

        请求.on('error', reject);
    });
}

/*
 * 管理接口要求自定义请求头，浏览器无法跨源附带，
 * 配合 SameSite=Lax Cookie 一起防止 CSRF。
 */
function 校验管理请求(请求) {
    const 头部 = 请求.headers || {};
    return 头部['x-hy-admin'] === '1' || 头部['X-HY-Admin'] === '1';
}

module.exports = { 设置通用头, 发送JSON, 读取JSON体, 校验管理请求 };
