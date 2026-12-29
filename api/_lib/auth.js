'use strict';

const crypto = require('crypto');

/*
 * 后台鉴权：环境变量密码 + HMAC 签名 Cookie
 * - Cookie 为 HttpOnly，前端脚本读不到
 * - 令牌带过期时间，签名使用 ADMIN_SECRET（未设置时回退为 ADMIN_PASSWORD）
 */

const Cookie名 = 'hy_admin';
const 有效期秒 = 12 * 60 * 60;

function 取管理密码() {
    return (process.env.ADMIN_PASSWORD || '').trim();
}

function 取签名密钥() {
    return (process.env.ADMIN_SECRET || 取管理密码()).trim();
}

function 常量时间相等(甲, 乙) {
    const 缓冲甲 = Buffer.from(String(甲));
    const 缓冲乙 = Buffer.from(String(乙));
    if (缓冲甲.length !== 缓冲乙.length) return false;
    return crypto.timingSafeEqual(缓冲甲, 缓冲乙);
}

function 签名(内容) {
    return crypto.createHmac('sha256', 取签名密钥()).update(内容).digest('base64url');
}

function 生成令牌() {
    const 现在 = Math.floor(Date.now() / 1000);
    const 载荷 = Buffer.from(
        JSON.stringify({ v: 1, iat: 现在, exp: 现在 + 有效期秒 })
    ).toString('base64url');
    return `${载荷}.${签名(载荷)}`;
}

function 校验令牌(令牌) {
    if (typeof 令牌 !== 'string' || !令牌.includes('.')) return false;
    if (!取签名密钥()) return false;

    const 片段 = 令牌.split('.');
    if (片段.length !== 2) return false;
    const [载荷, 签名值] = 片段;
    if (!载荷 || !签名值) return false;
    if (!常量时间相等(签名值, 签名(载荷))) return false;

    try {
        const 数据 = JSON.parse(Buffer.from(载荷, 'base64url').toString('utf8'));
        if (!数据 || 数据.v !== 1) return false;
        if (typeof 数据.exp !== 'number') return false;
        if (数据.exp < Math.floor(Date.now() / 1000)) return false;
        return true;
    } catch (错误) {
        return false;
    }
}

function 解析Cookie(请求) {
    const 头部 = 请求.headers && (请求.headers.cookie || 请求.headers.Cookie);
    if (!头部) return {};
    const 结果 = {};
    String(头部).split(';').forEach(片段 => {
        const 位置 = 片段.indexOf('=');
        if (位置 < 0) return;
        const 名 = 片段.slice(0, 位置).trim();
        const 值 = 片段.slice(位置 + 1).trim();
        if (!名) return;
        try {
            结果[名] = decodeURIComponent(值);
        } catch (错误) {
            结果[名] = 值;
        }
    });
    return 结果;
}

function 是否已登录(请求) {
    return 校验令牌(解析Cookie(请求)[Cookie名]);
}

function 是否安全连接(请求) {
    const 协议 = 请求.headers && 请求.headers['x-forwarded-proto'];
    return 协议 === 'https' || Boolean(process.env.VERCEL);
}

function 设置登录Cookie(响应, 令牌, 请求) {
    const 属性 = [
        `${Cookie名}=${encodeURIComponent(令牌)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${有效期秒}`,
    ];
    if (是否安全连接(请求)) 属性.push('Secure');
    响应.setHeader('Set-Cookie', 属性.join('; '));
}

function 清除登录Cookie(响应) {
    响应.setHeader('Set-Cookie', `${Cookie名}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

module.exports = {
    Cookie名,
    有效期秒,
    取管理密码,
    常量时间相等,
    生成令牌,
    校验令牌,
    解析Cookie,
    是否已登录,
    设置登录Cookie,
    清除登录Cookie,
};
