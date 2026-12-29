'use strict';

const fs = require('fs/promises');
const path = require('path');

/*
 * 权重配置持久化
 *
 * 生产（Vercel）：Upstash Redis / Vercel KV 的 REST 接口，零依赖，无需安装 SDK
 *   环境变量：UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 *            （或 KV_REST_API_URL + KV_REST_API_TOKEN）
 * 本地开发：写入 .data/weights.json
 * 未配置存储且运行在 Vercel 上：读取按默认权重，写入会明确报错（避免"改了没生效"）
 */

const 存储键 = 'hy:seat-weights:v1';
const 记录上限 = 20;

function 默认配置() {
    return { version: 1, weights: {}, updatedAt: null, audit: [] };
}

function 取Redis凭据() {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
    if (!url || !token) return null;
    return { url: url.replace(/\/+$/, ''), token };
}

function 存储后端() {
    if (取Redis凭据()) return 'redis';
    if (process.env.VERCEL) return 'unconfigured';
    return 'file';
}

function 数据目录() {
    return process.env.HY_DATA_DIR || path.join(process.cwd(), '.data');
}

function 数据文件() {
    return path.join(数据目录(), 'weights.json');
}

function 合并配置(原始) {
    const 配置 = 默认配置();
    if (!原始 || typeof 原始 !== 'object') return 配置;
    if (原始.weights && typeof 原始.weights === 'object' && !Array.isArray(原始.weights)) {
        配置.weights = 原始.weights;
    }
    if (typeof 原始.updatedAt === 'string') 配置.updatedAt = 原始.updatedAt;
    if (Array.isArray(原始.audit)) 配置.audit = 原始.audit.slice(-记录上限);
    return 配置;
}

async function redis命令(凭据, 命令) {
    const 响应 = await fetch(凭据.url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${凭据.token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(命令),
    });

    if (!响应.ok) {
        throw new Error(`Redis 请求失败：HTTP ${响应.status}`);
    }

    const 数据 = await 响应.json();
    if (数据 && 数据.error) {
        throw new Error(`Redis 返回错误：${数据.error}`);
    }
    return 数据 ? 数据.result : null;
}

async function 读取配置() {
    const 后端 = 存储后端();

    if (后端 === 'redis') {
        const 原始 = await redis命令(取Redis凭据(), ['GET', 存储键]);
        if (原始 === null || 原始 === undefined || 原始 === '') return 默认配置();
        try {
            return 合并配置(JSON.parse(原始));
        } catch (错误) {
            console.error('[store] 存储内容不是合法 JSON，按默认配置处理：', 错误 && 错误.message);
            return 默认配置();
        }
    }

    if (后端 === 'file') {
        try {
            const 文本 = await fs.readFile(数据文件(), 'utf8');
            return 合并配置(JSON.parse(文本));
        } catch (错误) {
            if (错误 && 错误.code === 'ENOENT') return 默认配置();
            throw 错误;
        }
    }

    return 默认配置();
}

async function 写入配置(配置) {
    const 后端 = 存储后端();

    if (后端 === 'redis') {
        await redis命令(取Redis凭据(), ['SET', 存储键, JSON.stringify(配置)]);
        return;
    }

    if (后端 === 'file') {
        await fs.mkdir(数据目录(), { recursive: true });
        await fs.writeFile(数据文件(), JSON.stringify(配置, null, 2), 'utf8');
        return;
    }

    const 错误 = new Error(
        '未配置持久化存储：请在 Vercel 项目中接入 Upstash Redis（或 Vercel KV），并设置 UPSTASH_REDIS_REST_URL 与 UPSTASH_REDIS_REST_TOKEN'
    );
    错误.code = 'STORAGE_NOT_CONFIGURED';
    throw 错误;
}

module.exports = { 存储键, 默认配置, 存储后端, 读取配置, 写入配置 };
