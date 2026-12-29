'use strict';

// 校验：新项目 js/seats.js 的座位配置与原项目 js/index.js 完全一致
const fs = require('fs');
const path = require('path');

const 根 = '/Users/hmz/WorkBuddy AI/2026-12-29-23-39-15';
const 原文本 = fs.readFileSync(path.join(根, '_upstream_site/hy/js/index.js'), 'utf8');

const 起 = 原文本.indexOf('const 座位配置 = [');
const 止 = 原文本.indexOf('];', 起);
if (起 < 0 || 止 < 0) throw new Error('未找到原座位配置');

const 数组文本 = 原文本.slice(起 + 'const 座位配置 = '.length, 止 + 1);
const 原配置 = new Function(`return ${数组文本};`)();
const 新配置 = require(path.join(根, 'hy-seat-draw/js/seats.js'));

function 键列表(配置) {
    const 键 = [];
    配置.forEach(行 => {
        if (行.row === ' ') return;
        行.seats.split('ab').forEach(内容 => {
            内容.trim().split(' ').forEach(座位 => {
                if (座位 !== '') 键.push(`${行.row}-${座位}`);
            });
        });
    });
    return 键;
}

const 原键 = 键列表(原配置);
const 新键 = 键列表(新配置);

console.log('原配置行数:', 原配置.length, ' 新配置行数:', 新配置.length);
console.log('原座位键数:', 原键.length, ' 新座位键数:', 新键.length);
console.log('键序列完全一致:', JSON.stringify(原键) === JSON.stringify(新键));

const 原行 = 原配置.map(行 => `${行.row}|${行.seats}`);
const 新行 = 新配置.map(行 => `${行.row}|${行.seats}`);
console.log('每排座位字符串完全一致:', JSON.stringify(原行) === JSON.stringify(新行));

const 不一致 = [];
for (let i = 0; i < Math.max(原行.length, 新行.length); i++) {
    if (原行[i] !== 新行[i]) 不一致.push({ 行: i, 原: 原行[i], 新: 新行[i] });
}
console.log('不一致的排:', 不一致.length ? JSON.stringify(不一致, null, 2) : '无');
