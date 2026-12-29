#!/usr/bin/env node
'use strict';

/*
 * 本地开发服务器（零依赖）
 * - 静态文件：仅暴露 /、/index.html、/robots.txt、/css/*、/js/*、/admin/*
 * - 接口：/api/** 映射到 api/**.js，与 Vercel 的函数签名一致
 * - 环境变量：自动读取项目根目录的 .env
 *
 * 用法：node scripts/dev-server.js  （默认 http://localhost:3000）
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const 根目录 = path.resolve(__dirname, '..');
const 端口 = Number(process.env.PORT || 3000);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
};

const 允许的静态前缀 = ['/css/', '/js/', '/assets/', '/admin/'];

function 加载环境变量() {
    const 文件 = path.join(根目录, '.env');
    if (!fs.existsSync(文件)) return;

    fs.readFileSync(文件, 'utf8').split(/\r?\n/).forEach(行 => {
        const 文本 = 行.trim();
        if (!文本 || 文本.startsWith('#')) return;
        const 位置 = 文本.indexOf('=');
        if (位置 < 0) return;

        const 名 = 文本.slice(0, 位置).trim();
        let 值 = 文本.slice(位置 + 1).trim();
        if ((值.startsWith('"') && 值.endsWith('"')) || (值.startsWith("'") && 值.endsWith("'"))) {
            值 = 值.slice(1, -1);
        }
        if (名 && !(名 in process.env)) process.env[名] = 值;
    });
}

function 解析接口文件(路径名) {
    const 相对 = 路径名.replace(/^\/+/, '');
    if (!相对.startsWith('api/')) return null;
    if (相对.split('/').some(片段 => 片段.startsWith('_') || 片段.startsWith('.'))) return null;

    const 候选 = path.normalize(path.join(根目录, 相对 + '.js'));
    if (!候选.startsWith(path.join(根目录, 'api'))) return null;
    return fs.existsSync(候选) ? 候选 : null;
}

function 是允许的静态路径(路径名) {
    if (路径名 === '/' || 路径名 === '/index.html' || 路径名 === '/robots.txt') return true;
    if (路径名 === '/admin' || 路径名 === '/admin/') return true;
    return 允许的静态前缀.some(前缀 => 路径名.startsWith(前缀));
}

function 发送文本(响应, 状态码, 文本, 类型) {
    响应.writeHead(状态码, { 'Content-Type': 类型 || 'text/plain; charset=utf-8' });
    响应.end(文本);
}

function 尝试读取(文件, 回调) {
    fs.stat(文件, (错误, 信息) => {
        if (错误 || !信息.isFile()) return 回调(null);
        fs.readFile(文件, (读取错误, 内容) => 回调(读取错误 ? null : 内容));
    });
}

function 处理静态(请求, 响应, 路径名) {
    if (!是允许的静态路径(路径名)) {
        return 发送文本(响应, 404, 'not found');
    }

    let 相对;
    try {
        相对 = decodeURIComponent(路径名);
    } catch (错误) {
        return 发送文本(响应, 400, 'bad request');
    }

    if (相对.split('/').some(片段 => 片段.startsWith('.') || 片段.startsWith('_'))) {
        return 发送文本(响应, 404, 'not found');
    }

    const 候选列表 = [];
    const 基础 = path.normalize(path.join(根目录, 相对));
    if (!基础.startsWith(根目录)) return 发送文本(响应, 403, 'forbidden');

    if (相对.endsWith('/')) {
        候选列表.push(path.join(基础, 'index.html'));
    } else {
        候选列表.push(基础);
        候选列表.push(基础 + '.html');
        候选列表.push(path.join(基础, 'index.html'));
    }

    const 依次尝试 = (序号) => {
        if (序号 >= 候选列表.length) return 发送文本(响应, 404, 'not found');
        尝试读取(候选列表[序号], 内容 => {
            if (!内容) return 依次尝试(序号 + 1);
            const 类型 = MIME[path.extname(候选列表[序号])] || 'application/octet-stream';
            响应.writeHead(200, {
                'Content-Type': 类型,
                'Cache-Control': 'no-cache',
            });
            响应.end(内容);
        });
    };

    依次尝试(0);
}

async function 处理接口(请求, 响应, 文件) {
    let 处理函数;
    try {
        处理函数 = require(文件);
    } catch (错误) {
        console.error('[dev] 加载接口失败：', 错误);
        return 发送文本(响应, 500, JSON.stringify({ error: 'handler_load_failed' }), 'application/json; charset=utf-8');
    }

    try {
        await 处理函数(请求, 响应);
    } catch (错误) {
        console.error('[dev] 接口执行异常：', 错误);
        if (!响应.headersSent) {
            发送文本(响应, 500, JSON.stringify({ error: 'internal_error' }), 'application/json; charset=utf-8');
        } else {
            响应.end();
        }
    }
}

const 服务器 = http.createServer((请求, 响应) => {
    const 路径名 = (请求.url || '/').split('?')[0];

    if (路径名.startsWith('/api/')) {
        const 文件 = 解析接口文件(路径名);
        if (!文件) {
            return 发送文本(响应, 404, JSON.stringify({ error: 'not_found' }), 'application/json; charset=utf-8');
        }
        return 处理接口(请求, 响应, 文件);
    }

    return 处理静态(请求, 响应, 路径名);
});

加载环境变量();

服务器.listen(端口, () => {
    console.log(`本地服务已启动：http://localhost:${端口}`);
    console.log(`后台管理页：    http://localhost:${端口}/admin`);
    if (!process.env.ADMIN_PASSWORD) {
        console.log('⚠ 未设置 ADMIN_PASSWORD，后台无法登录。请在项目根目录创建 .env 并写入 ADMIN_PASSWORD=你的密码');
    }
});
