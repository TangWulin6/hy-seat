'use strict';

const { 发送JSON, 读取JSON体 } = require('./_lib/http');
const { 生成座位键列表, 应用排数范围, 是合法范围 } = require('./_lib/seats');
const { 加权无放回抽样 } = require('./_lib/draw');
const { 读取配置 } = require('./_lib/store');

const 最大人数 = 6;

/*
 * POST /api/draw
 * 请求体：{ count: 1..6, range: "全部" | "不含第0排" | "不含中间0排" }
 * 响应体：{ seats: ["3-15", "7-22"] }
 *
 * 结果完全在服务端决定：权重只存在于服务端存储中，
 * 响应体只包含座位号，不含权重、命中概率或任何"是否加权"的标记。
 */
module.exports = async (请求, 响应) => {
    if (请求.method !== 'POST') {
        响应.setHeader('Allow', 'POST');
        return 发送JSON(响应, 405, { error: 'method_not_allowed' });
    }

    let 请求体;
    try {
        请求体 = await 读取JSON体(请求);
    } catch (错误) {
        return 发送JSON(响应, 错误.statusCode || 400, { error: 'bad_request' });
    }

    const 人数 = Number(请求体 && 请求体.count);
    if (!Number.isInteger(人数) || 人数 < 1 || 人数 > 最大人数) {
        return 发送JSON(响应, 400, { error: 'invalid_count' });
    }

    const 范围 = 请求体 && 请求体.range ? String(请求体.range) : '全部';
    if (!是合法范围(范围)) {
        return 发送JSON(响应, 400, { error: 'invalid_range' });
    }

    const 候选 = 应用排数范围(生成座位键列表(), 范围);

    let 权重表 = {};
    try {
        const 配置 = await 读取配置();
        权重表 = 配置.weights || {};
    } catch (错误) {
        // 存储异常时按默认（均匀）权重继续，抽奖不能因为后台配置读不到而中断
        console.error('[draw] 读取权重失败，使用默认权重：', 错误 && 错误.message);
        权重表 = {};
    }

    const 抽中 = 加权无放回抽样(候选, 权重表, 人数);
    return 发送JSON(响应, 200, { seats: 抽中 });
};
