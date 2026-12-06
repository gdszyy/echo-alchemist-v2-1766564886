import { getPixelTextCanvas } from './pixel_font.js';
import { INK } from './palette.js';
import { readEnemyStatus, battleNumber } from '../render/enemy_status_readout.js';

const VENOM = ['..333..', '.34443.', '.34343.', '..343..', '...3...', '..333..'];
const TURN = ['1111111', '1.....1', '1.111.1', '1.1.1.1', '1.111.1', '1.....1', '1111111'];

function glyph(g, rows, x, y, color) {
    g.fillStyle = INK;
    g.fillRect(x - 1, y - 1, rows[0].length + 2, rows.length + 2);
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] === '.') continue;
        g.fillStyle = rows[r][c] === '4' ? '#d1f5a0' : color;
        g.fillRect(x + c, y + r, 1, 1);
    }
}

function numberCanvas(label, color, font) {
    return getPixelTextCanvas(label.text, { font, color, outline: INK });
}

// @perf-impact: cached small numerals and two fixed glyphs; one HP and one DoT row survive every quality tier.
export function drawEnemyReadouts(g, enemy, game, x, y, w, h) {
    const status = readEnemyStatus(enemy, game);
    const room = Math.max(12, w - 4);
    const lbl = status.hpLabel;
    const intText = lbl.intPart ?? lbl.text;
    const decText = lbl.decPart || '';

    // [v10.2] 整数部分全尺寸不透明，若存在 1 位小数则以半透明 + 缩小一倍字号贴右侧底对齐渲染
    let intCanvas = getPixelTextCanvas(intText, { font: '5x7', color: '#fff1d5', outline: INK });
    const decCanvas = decText ? getPixelTextCanvas(decText, { font: '3x5', color: '#fff1d5', outline: INK }) : null;
    const decScale = 0.6;
    const decW = decCanvas ? Math.max(4, Math.round(decCanvas.width * decScale)) : 0;
    const decH = decCanvas ? Math.max(3, Math.round(decCanvas.height * decScale)) : 0;
    if (intCanvas.width + decW > room) {
        intCanvas = getPixelTextCanvas(intText, { font: '3x5', color: '#fff1d5', outline: INK });
    }
    const totalW = intCanvas.width + decW;
    const hx = Math.round(x + (w - totalW) / 2);
    const hy = Math.round(y + h - intCanvas.height - 1);
    g.drawImage(intCanvas, hx, hy);
    if (decCanvas && decW > 0) {
        const prevAlpha = g.globalAlpha;
        g.globalAlpha = prevAlpha * 0.48;
        g.drawImage(decCanvas, hx + intCanvas.width - 1, hy + intCanvas.height - decH, decW, decH);
        g.globalAlpha = prevAlpha;
    }
    if (!status.venom) return;
    const label = battleNumber(status.venom.amount);
    const ink = status.venom.paused ? '#99d8eb' : '#c1ea84';
    const n = getPixelTextCanvas('-' + label.text + '/', { font: '3x5', color: ink, outline: INK });
    const total = 8 + n.width + 8;
    const wrap = total > w - 2;
    const sx = Math.round(x + (w - (wrap ? 16 : total)) / 2), sy = hy - (wrap ? 15 : 8);
    glyph(g, VENOM, sx, sy, status.venom.paused ? '#6d8c96' : '#84c64b');
    g.drawImage(n, wrap ? Math.round(x + (w - n.width) / 2) : sx + 8, wrap ? sy + 8 : sy);
    glyph(g, TURN, wrap ? sx + 8 : sx + 8 + n.width, sy + 1, ink);
    if (status.venom.paused) { g.fillStyle = '#c6efff'; g.fillRect(sx, sy, 2, 1); g.fillRect(sx + 1, sy - 1, 1, 3); }
    if (label.approximate) { g.fillStyle = ink; g.fillRect(sx + 7, sy, 1, 1); }
}
