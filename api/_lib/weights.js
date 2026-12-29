'use strict';

/*
 * 权重表规范化与校验
 * 语义：权重是"相对默认值的倍率"，默认 1；0 表示该座位不参与抽取。
 * 只保存与默认值不同的条目，保持存储体积最小。
 */

const 最小权重 = 0;
const 最大权重 = 100;
const 默认权重 = 1;
const 记录上限 = 20;

function 四舍五入到(数值, 位数) {
    const 因子 = Math.pow(10, 位数);
    return Math.round(数值 * 因子) / 因子;
}

function 规范化权重表(输入, 合法键集合) {
    if (输入 === null || typeof 输入 !== 'object' || Array.isArray(输入)) {
        return { ok: false, error: '权重必须是对象' };
    }

    const 键列表 = Object.keys(输入);
    if (键列表.length > 5000) {
        return { ok: false, error: '权重条目过多' };
    }

    const 结果 = {};
    for (const key of 键列表) {
        if (!合法键集合.has(key)) {
            return { ok: false, error: `未知座位：${key}` };
        }

        const 原始 = 输入[key];
        const 数值 = typeof 原始 === 'string' && 原始.trim() !== '' ? Number(原始) : 原始;

        if (typeof 数值 !== 'number' || !Number.isFinite(数值)) {
            return { ok: false, error: `座位 ${key} 的权重不是数字` };
        }
        if (数值 < 最小权重 || 数值 > 最大权重) {
            return { ok: false, error: `座位 ${key} 的权重超出范围（${最小权重}–${最大权重}）` };
        }

        const 权重 = 四舍五入到(数值, 4);
        if (权重 === 默认权重) continue;
        结果[key] = 权重;
    }

    return { ok: true, weights: 结果 };
}

function 取权重(权重表, key) {
    const 值 = 权重表 ? 权重表[key] : undefined;
    return typeof 值 === 'number' && Number.isFinite(值) ? 值 : 默认权重;
}

function 生成记录条目(权重表, 动作) {
    const 键列表 = Object.keys(权重表 || {});
    const 数值 = 键列表.map(key => 权重表[key]);
    return {
        t: new Date().toISOString(),
        action: 动作,
        overrides: 键列表.length,
        zero: 数值.filter(值 => 值 === 0).length,
        min: 数值.length ? Math.min(...数值) : null,
        max: 数值.length ? Math.max(...数值) : null,
    };
}

function 追加记录(原记录, 条目) {
    const 记录 = Array.isArray(原记录) ? 原记录.slice() : [];
    记录.push(条目);
    return 记录.slice(-记录上限);
}

module.exports = {
    最小权重,
    最大权重,
    默认权重,
    记录上限,
    规范化权重表,
    取权重,
    生成记录条目,
    追加记录,
};
