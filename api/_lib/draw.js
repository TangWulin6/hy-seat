'use strict';

const crypto = require('crypto');

/*
 * 加权无放回抽样
 * - 使用 crypto 级别随机数
 * - 权重为 0 的座位绝不会被抽中
 * - 全部权重为 0 时退回均匀随机，保证总能给出结果
 * - 返回结果再洗牌，避免结果顺序与权重产生关联
 */

function 随机小数() {
    return crypto.randomBytes(6).readUIntBE(0, 6) / 281474976710656; // 2^48
}

function 洗牌(数组, 随机) {
    const 随机器 = 随机 || 随机小数;
    for (let i = 数组.length - 1; i > 0; i--) {
        const j = Math.floor(随机器() * (i + 1));
        const 临时 = 数组[i];
        数组[i] = 数组[j];
        数组[j] = 临时;
    }
    return 数组;
}

function 加权无放回抽样(候选键列表, 权重表, 数量, 随机函数) {
    const 随机 = 随机函数 || 随机小数;
    const 池 = 候选键列表.map(key => {
        const 原始 = 权重表 ? 权重表[key] : undefined;
        const 权重 = typeof 原始 === 'number' && Number.isFinite(原始) ? 原始 : 1;
        return { key, w: 权重 > 0 ? 权重 : 0 };
    });

    let 总权重 = 池.reduce((和, 项) => 和 + 项.w, 0);
    const 目标 = Math.min(Math.max(0, 数量 | 0), 池.length);
    const 抽中 = [];

    while (抽中.length < 目标 && 池.length > 0) {
        if (总权重 <= 0) {
            const 索引 = Math.floor(随机() * 池.length);
            抽中.push(池.splice(索引, 1)[0].key);
            continue;
        }

        const 阈值 = 随机() * 总权重;
        let 累计 = 0;
        let 选中索引 = -1;

        for (let i = 0; i < 池.length; i++) {
            if (池[i].w <= 0) continue;
            累计 += 池[i].w;
            if (阈值 < 累计) {
                选中索引 = i;
                break;
            }
        }

        if (选中索引 < 0) {
            for (let i = 池.length - 1; i >= 0; i--) {
                if (池[i].w > 0) {
                    选中索引 = i;
                    break;
                }
            }
        }

        if (选中索引 < 0) {
            const 索引 = Math.floor(随机() * 池.length);
            抽中.push(池.splice(索引, 1)[0].key);
            continue;
        }

        总权重 -= 池[选中索引].w;
        抽中.push(池.splice(选中索引, 1)[0].key);
    }

    return 洗牌(抽中, 随机);
}

module.exports = { 随机小数, 洗牌, 加权无放回抽样 };
