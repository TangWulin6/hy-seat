'use strict';

const { 发送JSON, 校验管理请求 } = require('../_lib/http');
const { 清除登录Cookie } = require('../_lib/auth');

/* POST /api/admin/logout */
module.exports = async (请求, 响应) => {
    if (请求.method !== 'POST') {
        响应.setHeader('Allow', 'POST');
        return 发送JSON(响应, 405, { error: 'method_not_allowed' });
    }
    if (!校验管理请求(请求)) {
        return 发送JSON(响应, 403, { error: 'forbidden' });
    }

    清除登录Cookie(响应);
    return 发送JSON(响应, 200, { ok: true });
};
