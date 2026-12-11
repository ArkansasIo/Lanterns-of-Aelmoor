import { Adventure, GATE, HEIGHT, LANTERNS, SHRINE, WIDTH } from './world';
import './style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ctx = canvas.getContext('2d')!;
const status = document.querySelector<HTMLElement>('#status')!;
const keys = new Set<string>();
let game = new Adventure();
let interact = false;
let last = 0;
const tile = 32;

const keyName = (key: string) => key.toLowerCase();
window.addEventListener('keydown', (event) => {
    const key = keyName(event.key);
    if ([ 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'e', 'z', 'r' ].includes(key)) {
        event.preventDefault();
    }
    if ((key === 'e' || key === ' ') && !keys.has(key)) {
        interact = true;
    }
    if (key === 'r' && game.state !== 'playing') {
        game = new Adventure();
    }
    keys.add(key);
});
window.addEventListener('keyup', (event) => keys.delete(keyName(event.key)));
window.addEventListener('blur', () => keys.clear());
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((button) => {
    const key = button.dataset.key!;
    button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        if (key === 'e') {
            interact = true;
        } else if (key === 'r') {
            if (game.state !== 'playing') {
                game = new Adventure();
            }
        } else {
            keys.add(key);
        }
    });
    const release = () => keys.delete(key);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
});

function draw() {
    ctx.fillStyle = '#1b352d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
            ctx.fillStyle = x >= 20 ? ((x + y) % 2 ? '#37363c' : '#414047') : ((x * 7 + y * 11) % 5 === 0 ? '#244639' : '#203e32');
            ctx.fillRect(x * tile, y * tile, tile, tile);
            if (x < 19 && (x * 13 + y * 7) % 11 === 0) {
                ctx.fillStyle = '#42634a';
                ctx.fillRect(x * tile + 8, y * tile + 11, 3, 5);
                ctx.fillRect(x * tile + 20, y * tile + 19, 3, 3);
            }
        }
    }
    ctx.fillStyle = '#706b62';
    for (let y = 0; y < HEIGHT; y++) {
        if (y < 6 || y > 8 || !game.gateOpen) {
            ctx.fillRect(19 * tile, y * tile, tile, tile);
            ctx.strokeStyle = '#4c4a49';
            ctx.strokeRect(19 * tile, y * tile, tile, tile);
        }
    }
    ctx.fillStyle = game.gateOpen ? '#d2b776' : '#aa7750';
    ctx.fillRect(GATE.x * tile + 2, GATE.y * tile, 5, tile);
    ctx.fillRect(GATE.x * tile + 25, GATE.y * tile, 5, tile);
    LANTERNS.forEach((lantern, i) => {
        const x = lantern.x * tile, y = lantern.y * tile;
        if (game.lanterns[i]) {
            const glow = ctx.createRadialGradient(x, y, 2, x, y, 48);
            glow.addColorStop(0, 'rgba(255,201,101,.5)');
            glow.addColorStop(1, 'rgba(255,201,101,0)');
            ctx.fillStyle = glow;
            ctx.fillRect(x - 48, y - 48, 96, 96);
        }
        ctx.fillStyle = '#a29173';
        ctx.fillRect(x - 6, y, 12, 12);
        ctx.fillStyle = game.lanterns[i] ? '#ffd580' : '#585b55';
        ctx.fillRect(x - 5, y - 11, 10, 11);
        ctx.fillStyle = '#3a302a';
        ctx.fillRect(x - 7, y - 13, 14, 3);
    });
    ctx.fillStyle = '#b2a17a';
    ctx.fillRect(SHRINE.x * tile - 14, SHRINE.y * tile - 12, 28, 24);
    ctx.fillStyle = '#f4c86c';
    ctx.fillRect(SHRINE.x * tile - 4, SHRINE.y * tile - 18, 8, 12);
    for (const enemy of game.enemies) {
        if (enemy.hp <= 0) {
            continue;
        }
        const x = enemy.x * tile, y = enemy.y * tile, size = enemy.boss ? 15 : 11;
        ctx.fillStyle = enemy.hurt ? '#fff1cb' : enemy.boss ? '#6d4167' : '#533e5e';
        ctx.fillRect(x - size, y - size, size * 2, size * 2);
        ctx.fillStyle = '#f6bc76';
        ctx.fillRect(x - 7, y - 3, 4, 4);
        ctx.fillRect(x + 3, y - 3, 4, 4);
    }
    const h = game.hero, x = h.x * tile, y = h.y * tile;
    if (h.invulnerable <= 0 || Math.floor(h.invulnerable * 10) % 2 === 0) {
        ctx.fillStyle = '#18292a';
        ctx.fillRect(x - 9, y - 12, 18, 24);
        ctx.fillStyle = '#e9c39a';
        ctx.fillRect(x - 6, y - 10, 12, 9);
        ctx.fillStyle = '#5c9b87';
        ctx.fillRect(x - 8, y, 16, 11);
    }
    if (h.swing > 0) {
        ctx.strokeStyle = '#fff0bd';
        ctx.lineWidth = 5;
        ctx.beginPath();
        const angle = Math.atan2(h.faceY, h.faceX);
        ctx.arc(x, y, 33, angle - 0.8, angle + 0.8);
        ctx.stroke();
    }
    ctx.fillStyle = 'rgba(10,18,18,.82)';
    ctx.fillRect(0, 0, canvas.width, 30);
    ctx.font = 'bold 15px monospace';
    ctx.fillStyle = '#f4c7a6';
    ctx.fillText(`LIGHT ${'♥'.repeat(h.hp)}${'♡'.repeat(6 - h.hp)}`, 12, 20);
    ctx.fillStyle = '#f3d48b';
    ctx.fillText(`LANTERNS ${game.lanterns.filter(Boolean).length}/3`, 300, 20);
    ctx.fillText(game.gateOpen ? 'SHRINE OPEN' : 'SHRINE SEALED', 550, 20);
    if (game.state !== 'playing') {
        ctx.fillStyle = 'rgba(5,12,15,.8)';
        ctx.fillRect(120, 160, 528, 120);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f4d18c';
        ctx.font = 'bold 26px Georgia';
        ctx.fillText(game.state === 'victory' ? 'THE EMBER ENDURES' : 'THE LIGHT FADES', 384, 208);
        ctx.font = '15px monospace';
        ctx.fillText('Press R to begin again', 384, 246);
        ctx.textAlign = 'left';
    }
    if (status.textContent !== game.message) {
        status.textContent = game.message;
    }
}

function frame(time: number) {
    const dt = last ? Math.min((time - last) / 1000, 0.05) : 0;
    last = time;
    game.step(dt, {
        x: Number(keys.has('arrowright') || keys.has('d')) - Number(keys.has('arrowleft') || keys.has('a')),
        y: Number(keys.has('arrowdown') || keys.has('s')) - Number(keys.has('arrowup') || keys.has('w')),
        attack: keys.has('z') || keys.has('j'),
        interact,
    });
    interact = false;
    draw();
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
