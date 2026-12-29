/*
 * 座位布局 —— 前后端共用的唯一数据源
 *
 * 浏览器端：window.座位配置
 * 服务端（Vercel 函数）：require('../../js/seats.js')
 *
 * 注意：座位字符串与原项目完全一致，ab 表示过道，改动会影响渲染与抽奖候选集。
 */
(function (root, factory) {
    var data = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = data;
    } else {
        root.座位配置 = data;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    var 标准排 = "45 43 41 39 37 35 33 31 29 27 25 23 21 ab 19 17 15 13 11 9 7 5 3 1 2 4 6 8 10 12 14 16 18 20 ab 22 24 26 28 30 32 34 36 38 40 42 44 46";

    return [
        { row: 0, seats: "ab ab ab ab ab ab ab 31 29 27 25 23 21 ab 19 17 15 13 11 9 7 5 3 1 2 4 6 8 10 12 14 16 18 20 ab 22 24 26 28 30 32 ab ab ab ab ab ab ab" },
        { row: 1, seats: "ab ab ab ab ab 35 33 31 29 27 25 23 21 ab 19 17 15 13 11 9 7 5 3 1 2 4 6 8 10 12 14 16 18 20 ab 22 24 26 28 30 32 34 36 ab ab ab ab ab" },
        { row: 2, seats: "ab ab ab ab 37 35 33 31 29 27 25 23 21 ab 19 17 15 13 11 9 7 5 3 1 2 4 6 8 10 12 14 16 18 20 ab 22 24 26 28 30 32 34 36 38 ab ab ab ab" },
        { row: 3, seats: "ab ab ab 39 37 35 33 31 29 27 25 23 21 ab 19 17 15 13 11 9 7 5 3 1 2 4 6 8 10 12 14 16 18 20 ab 22 24 26 28 30 32 34 36 38 40 ab ab ab" },
        { row: 4, seats: "ab ab 41 39 37 35 33 31 29 27 25 23 21 ab 19 17 15 13 11 9 7 5 3 1 2 4 6 8 10 12 14 16 18 20 ab 22 24 26 28 30 32 34 36 38 40 42 ab ab" },
        { row: 5, seats: "ab 43 41 39 37 35 33 31 29 27 25 23 21 ab 19 17 15 13 11 9 7 5 3 1 2 4 6 8 10 12 14 16 18 20 ab 22 24 26 28 30 32 34 36 38 40 42 44 ab" },
        { row: 6, seats: 标准排 },
        { row: 7, seats: 标准排 },
        { row: 8, seats: 标准排 },
        { row: " ", seats: " " },
        ...Array.from({ length: 12 }, function (_, i) { return { row: i + 9, seats: 标准排 }; }),
    ];
});
