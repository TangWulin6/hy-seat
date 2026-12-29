'use strict';

const { 发送JSON, 读取JSON体, 校验管理请求 } = require('../_lib/http');
const { 取管理密码, 常量时间相等, 生成令牌, 设置登录Cookie } = require('../_lib/auth');

const 窗口毫秒 = 10 * 60 * 1000;
const 最大失败次数 = 10;
const 失败记录 = new Map();

function 取来源IP(请求) {
    const 转发 = 请求.headers && 请求.headers['x-forwarded-for'];
    if (typeof 转发 === 'string' && 转发) return 转发.split(',')[0].trim();
    return (请求.socket && 请求.socket.remoteAddress) || 'unknown';
}

function 是否被限流(IP) {
    const 现在 = Date.now();
    const 记录 = 失败记录.get(IP);
    if (!记录 || 记录.重置时间 <= 现在) {
        失败记录.set(IP, { 次数: 0, 重置时间: 现在 + 窗口毫秒 });
        return false;
    }
    return 记录.次数 >= 最大失败次数;
}

function 记录失败(IP) {
    const 现在 = Date.now();
    const 记录 = 失败记录.get(IP);
    if (!记录 || 记录.重置时间 <= 现在) {
        失败记录.set(IP, { 次数: 1, 重置时间: 现在 + 窗口毫秒 });
    } else {
        记录.次数 += 1;
    }
}

/*
 * POST /api/admin/login
 * 请求体：{ password }
 * 成功后下发 HttpOnly 签名 Cookie
 */
module.exports = async (请求, 响应) => {
    if (请求.method !== 'POST') {
        响应.setHeader('Allow', 'POST');
        return 发送JSON(响应, 405, { error: 'method_not_allowed' });
    }
    if (!校验管理请求(请求)) {
        return 发送JSON(响应, 403, { error: 'forbidden' });
    }

    const 密码 = 取管理密码();
    if (!密码) {
        return 发送JSON(响应, 503, {
            error: 'admin_password_not_configured',
            message: '未设置 ADMIN_PASSWORD 环境变量',
        });
    }

    const IP = 取来源IP(请求);
    if (是否被限流(IP)) {
        return 发送JSON(响应, 429, { error: 'too_many_attempts' });
    }

    let 请求体;
    try {
        请求体 = await 读取JSON体(请求);
    } catch (错误) {
        return 发送JSON(响应, 错误.statusCode || 400, { error: 'bad_request' });
    }

    const 输入 = 请求体 && typeof 请求体.password === 'string' ? 请求体.password : '';
    if (!输入 || !常量时间相等(输入, 密码)) {
        记录失败(IP);
        return 发送JSON(响应, 401, { error: 'invalid_password' });
    }

    失败记录.delete(IP);
    设置登录Cookie(响应, 生成令牌(), 请求);
    return 发送JSON(响应, 200, { ok: true });
};
