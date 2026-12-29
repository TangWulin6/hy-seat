'use strict';

/*
 * 服务端座位解析：与浏览器端 js/index.js 的 generateSeats() 保持完全一致的键格式
 * 键格式：`${排号}-${座位号}`，例如 "3-15"
 */

const 座位配置 = require('../../js/seats.js');

const 允许的排数范围 = ['全部', '不含第0排', '不含中间0排'];

function 解析行座位(行信息) {
    const 座位号 = [];
    行信息.seats.split('ab').forEach(区域内容 => {
        区域内容.trim().split(' ').forEach(座位 => {
            if (座位 !== '') 座位号.push(座位);
        });
    });
    return 座位号;
}

let 清单缓存 = null;

function 生成座位清单() {
    if (清单缓存) return 清单缓存;
    const 清单 = [];
    const 已见 = new Set();
    座位配置.forEach(行信息 => {
        if (行信息.row === ' ') return;
        解析行座位(行信息).forEach(座位 => {
            const key = `${行信息.row}-${座位}`;
            if (已见.has(key)) return;
            已见.add(key);
            清单.push({ key, row: 行信息.row, seat: 座位 });
        });
    });
    清单缓存 = 清单;
    return 清单;
}

function 生成座位键列表() {
    return 生成座位清单().map(项 => 项.key);
}

function 应用排数范围(键列表, 范围) {
    switch (范围) {
        case '不含第0排':
            return 键列表.filter(key => !key.startsWith('0-'));
        case '不含中间0排':
            return 键列表.filter(key => {
                const [排号, 座位号] = key.split('-');
                if (排号 === '0') {
                    const 数字 = parseInt(座位号, 10);
                    if (数字 >= 1 && 数字 <= 20) return false;
                }
                return true;
            });
        case '全部':
        default:
            return 键列表.slice();
    }
}

function 是合法范围(范围) {
    return 允许的排数范围.includes(范围);
}

module.exports = {
    允许的排数范围,
    生成座位清单,
    生成座位键列表,
    应用排数范围,
    是合法范围,
};
