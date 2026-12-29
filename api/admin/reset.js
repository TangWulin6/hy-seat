'use strict';

const { 发送JSON, 校验管理请求 } = require('../_lib/http');
const { 是否已登录 } = require('../_lib/auth');
const { 生成记录条目, 追加记录 } = require('../_lib/weights');
const { 读取配置, 写入配置, 存储后端 } = require('../_lib/store');

/*
 * POST /api/admin/reset
 * 清空全部覆盖，所有座位恢复为默认权重（1）
 */
module.exports = async (请求, 响应) => {
    if (请求.method !== 'POST') {
        响应.setHeader('Allow', 'POST');
        return 发送JSON(响应, 405, { error: 'method_not_allowed' });
    }
    if (!校验管理请求(请求)) {
        return 发送JSON(响应, 403, { error: 'forbidden' });
    }
    if (!是否已登录(请求)) {
        return 发送JSON(响应, 401, { error: 'unauthorized' });
    }

    let 配置;
    try {
        配置 = await 读取配置();
    } catch (错误) {
        return 发送JSON(响应, 500, { error: 'storage_error', message: 错误.message });
    }

    配置.weights = {};
    配置.updatedAt = new Date().toISOString();
    配置.audit = 追加记录(配置.audit, 生成记录条目({}, 'reset'));

    try {
        await 写入配置(配置);
    } catch (错误) {
        const 状态码 = 错误 && 错误.code === 'STORAGE_NOT_CONFIGURED' ? 503 : 500;
        return 发送JSON(响应, 状态码, { error: 'storage_error', message: 错误.message });
    }

    return 发送JSON(响应, 200, {
        storage: 存储后端(),
        weights: {},
        updatedAt: 配置.updatedAt,
        audit: 配置.audit,
    });
};
