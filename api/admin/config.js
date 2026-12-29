'use strict';

const { 发送JSON, 读取JSON体, 校验管理请求 } = require('../_lib/http');
const { 是否已登录 } = require('../_lib/auth');
const { 生成座位清单, 生成座位键列表 } = require('../_lib/seats');
const {
    最小权重,
    最大权重,
    默认权重,
    规范化权重表,
    生成记录条目,
    追加记录,
} = require('../_lib/weights');
const { 读取配置, 写入配置, 存储后端 } = require('../_lib/store');

function 组装响应(配置) {
    return {
        storage: 存储后端(),
        seats: 生成座位清单(),
        weights: 配置.weights || {},
        updatedAt: 配置.updatedAt || null,
        audit: Array.isArray(配置.audit) ? 配置.audit : [],
        limits: { min: 最小权重, max: 最大权重, default: 默认权重 },
    };
}

/*
 * GET /api/admin/config  读取当前权重与座位清单（仅管理员）
 * PUT /api/admin/config  保存权重（仅管理员），请求体 { weights: { "3-15": 0, "7-22": 2 } }
 */
module.exports = async (请求, 响应) => {
    if (!校验管理请求(请求)) {
        return 发送JSON(响应, 403, { error: 'forbidden' });
    }
    if (!是否已登录(请求)) {
        return 发送JSON(响应, 401, { error: 'unauthorized' });
    }

    if (请求.method === 'GET') {
        try {
            const 配置 = await 读取配置();
            return 发送JSON(响应, 200, 组装响应(配置));
        } catch (错误) {
            return 发送JSON(响应, 500, { error: 'storage_error', message: 错误.message });
        }
    }

    if (请求.method === 'PUT') {
        let 请求体;
        try {
            请求体 = await 读取JSON体(请求);
        } catch (错误) {
            return 发送JSON(响应, 错误.statusCode || 400, { error: 'bad_request' });
        }

        const 合法键 = new Set(生成座位键列表());
        const 结果 = 规范化权重表(请求体 && 请求体.weights, 合法键);
        if (!结果.ok) {
            return 发送JSON(响应, 400, { error: 'invalid_weights', message: 结果.error });
        }

        let 配置;
        try {
            配置 = await 读取配置();
        } catch (错误) {
            return 发送JSON(响应, 500, { error: 'storage_error', message: 错误.message });
        }

        配置.weights = 结果.weights;
        配置.updatedAt = new Date().toISOString();
        配置.audit = 追加记录(配置.audit, 生成记录条目(结果.weights, 'update'));

        try {
            await 写入配置(配置);
        } catch (错误) {
            const 状态码 = 错误 && 错误.code === 'STORAGE_NOT_CONFIGURED' ? 503 : 500;
            return 发送JSON(响应, 状态码, { error: 'storage_error', message: 错误.message });
        }

        return 发送JSON(响应, 200, 组装响应(配置));
    }

    响应.setHeader('Allow', 'GET, PUT');
    return 发送JSON(响应, 405, { error: 'method_not_allowed' });
};
