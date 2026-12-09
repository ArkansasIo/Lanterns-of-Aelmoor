/**
 * The HTML overlay: location panel, minimap, dialogue box, banners, toolbar, travel menu and
 * touch controls. Styled after the game's own menus (world3d.html holds the CSS).
 */

export interface Place {
    name: string;
    sub: string;
    region: string;
    map: string;
    row: number;
    col: number;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
};

export class Ui {
    readonly root = el('div', 'w3d-ui');
    private readonly place = el('div', 'w3d-panel w3d-place');
    private readonly placeName = el('div', 'w3d-place-name');
    private readonly placeSub = el('div', 'w3d-place-sub');
    readonly minimap = el('canvas', 'w3d-minimap');
    private readonly banner = el('div', 'w3d-banner');
    private readonly dialog = el('div', 'w3d-panel w3d-dialog');
    private readonly dialogName = el('div', 'w3d-dialog-name');
    private readonly dialogText = el('div', 'w3d-dialog-text');
    private readonly toast = el('div', 'w3d-toast');
    private readonly travel = el('div', 'w3d-panel w3d-travel');
    private readonly travelList = el('div', 'w3d-travel-list');
    private readonly travelSearch = el('input', 'w3d-travel-search');
    readonly fade = el('div', 'w3d-fade');
    private readonly help = el('div', 'w3d-panel w3d-help');
    private lines: string[] = [];
    private lineIndex = 0;
    private shown = 0;
    private full = '';
    private bannerTimer = 0;
    private toastTimer = 0;
    private places: Place[] = [];
    onTravel: (p: Place) => void = () => {};
    onButton: (id: string) => void = () => {};
    readonly touchDir = { x: 0, y: 0 };
    onTouchAction: () => void = () => {};

    constructor(parent: HTMLElement) {
        this.place.append(this.placeName, this.placeSub);
        this.dialog.append(this.dialogName, this.dialogText, el('div', 'w3d-dialog-more', '▼'));
        this.minimap.width = 180;
        this.minimap.height = 180;
        const mapWrap = el('div', 'w3d-panel w3d-mapwrap');
        mapWrap.append(this.minimap);

        const bar = el('div', 'w3d-toolbar');
        for (const [ id, label ] of [ [ 'time', 'TIME' ], [ 'map', 'MAP' ], [ 'travel', 'TRAVEL' ], [ 'look', 'LOOK' ], [ 'fly', 'WALK' ], [ 'music', 'MUSIC' ], [ 'help', '?' ] ]) {
            const b = el('button', 'w3d-btn', label);
            b.dataset.id = id;
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                this.onButton(id);
                b.blur();
            });
            bar.append(b);
        }

        const head = el('div', 'w3d-travel-head');
        head.append(el('span', '', 'TRAVEL ACROSS AELMOOR'), this.travelSearch);
        const close = el('button', 'w3d-btn', 'CLOSE');
        close.addEventListener('click', () => {
            this.showTravel(false);
        });
        head.append(close);
        this.travelSearch.placeholder = 'search towns, dungeons, regions…';
        this.travelSearch.addEventListener('input', () => {
            this.renderTravel();
        });
        this.travelSearch.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Escape') this.showTravel(false);
        });
        this.travel.append(head, this.travelList);

        this.help.innerHTML = [
            '<b>MOVE</b> arrows / WASD', '<b>TALK · OPEN</b> Z / Space / Enter', '<b>RUN</b> hold Shift', '<b>TURN CAMERA</b> Q / E · drag',
            '<b>ZOOM</b> wheel / + −', '<b>WORLD MAP</b> M (click to jump)', '<b>TRAVEL</b> T', '<b>TIME OF DAY</b> N', '<b>HERO LOOK</b> L', '<b>FLY</b> F',
        ].map((s) => `<div>${s}</div>`).join('');

        const pad = el('div', 'w3d-touch');
        const dpad = el('div', 'w3d-dpad');
        for (const [ id, x, y, label ] of [ [ 'u', 0, -1, '▲' ], [ 'd', 0, 1, '▼' ], [ 'l', -1, 0, '◀' ], [ 'r', 1, 0, '▶' ] ] as const) {
            const b = el('button', `w3d-dbtn w3d-d${id}`, label);
            const on = (e: Event) => {
                e.preventDefault();
                this.touchDir.x = x;
                this.touchDir.y = y;
            };
            const off = (e: Event) => {
                e.preventDefault();
                this.touchDir.x = 0;
                this.touchDir.y = 0;
            };
            b.addEventListener('pointerdown', on);
            b.addEventListener('pointerup', off);
            b.addEventListener('pointerleave', off);
            dpad.append(b);
        }
        const a = el('button', 'w3d-abtn', 'A');
        a.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            this.onTouchAction();
        });
        pad.append(dpad, a);

        this.root.append(this.place, mapWrap, this.banner, this.dialog, this.toast, bar, this.help, this.travel, pad, this.fade);
        parent.append(this.root);
        if (matchMedia('(pointer: coarse)').matches) this.root.classList.add('w3d-touchscreen');
        this.help.classList.toggle('hidden', innerWidth < 900);
    }

    setLocation(name: string, sub: string) {
        if (this.placeName.textContent !== name) this.placeName.textContent = name;
        if (this.placeSub.textContent !== sub) this.placeSub.textContent = sub;
    }

    showBanner(title: string, sub = '') {
        this.banner.innerHTML = '<div class="w3d-banner-title"></div><div class="w3d-banner-sub"></div>';
        (this.banner.firstChild as HTMLElement).textContent = title;
        (this.banner.lastChild as HTMLElement).textContent = sub;
        this.banner.classList.add('show');
        this.bannerTimer = 3.2;
    }

    showToast(text: string) {
        this.toast.textContent = text;
        this.toast.classList.add('show');
        this.toastTimer = 2.6;
    }

    get talking(): boolean {
        return this.lines.length > 0;
    }

    say(name: string, lines: string[]) {
        this.lines = lines.length ? lines : [ '…' ];
        this.lineIndex = 0;
        this.dialogName.textContent = name;
        this.dialogName.style.display = name ? '' : 'none';
        this.startLine();
        this.dialog.classList.add('show');
    }

    private startLine() {
        this.full = this.lines[this.lineIndex].replace(/\\n/g, '\n');
        this.shown = 0;
        this.dialogText.textContent = '';
    }

    /** Advances the dialogue; returns false once it has closed. */
    advance(): boolean {
        if (!this.talking) return false;
        if (this.shown < this.full.length) {
            this.shown = this.full.length;
            this.dialogText.textContent = this.full;
            return true;
        }
        this.lineIndex++;
        if (this.lineIndex >= this.lines.length) {
            this.lines = [];
            this.dialog.classList.remove('show');
            return false;
        }
        this.startLine();
        return true;
    }

    update(dt: number) {
        if (this.talking && this.shown < this.full.length) {
            this.shown = Math.min(this.full.length, this.shown + dt * 60);
            this.dialogText.textContent = this.full.slice(0, Math.floor(this.shown));
        }
        if (this.bannerTimer > 0) {
            this.bannerTimer -= dt;
            if (this.bannerTimer <= 0) this.banner.classList.remove('show');
        }
        if (this.toastTimer > 0) {
            this.toastTimer -= dt;
            if (this.toastTimer <= 0) this.toast.classList.remove('show');
        }
    }

    setButton(id: string, label: string, active?: boolean) {
        const b = this.root.querySelector<HTMLButtonElement>(`.w3d-btn[data-id="${id}"]`);
        if (!b) return;
        b.textContent = label;
        if (active !== undefined) b.classList.toggle('active', active);
    }

    hideButton(id: string) {
        this.root.querySelector<HTMLButtonElement>(`.w3d-btn[data-id="${id}"]`)?.remove();
    }

    hideHelpIfShown() {
        this.help.classList.add('hidden');
    }

    toggleHelp() {
        this.help.classList.toggle('hidden');
    }

    get travelOpen(): boolean {
        return this.travel.classList.contains('show');
    }

    setPlaces(places: Place[]) {
        this.places = places;
    }

    showTravel(show: boolean) {
        this.travel.classList.toggle('show', show);
        if (show) {
            this.travelSearch.value = '';
            this.renderTravel();
            setTimeout(() => {
                this.travelSearch.focus();
            }, 30);
        }
    }

    private renderTravel() {
        const q = this.travelSearch.value.trim().toLowerCase();
        this.travelList.innerHTML = '';
        const groups = new Map<string, Place[]>();
        for (const p of this.places) {
            if (q && !`${p.name} ${p.sub} ${p.region}`.toLowerCase().includes(q)) continue;
            const g = groups.get(p.region) ?? [];
            g.push(p);
            groups.set(p.region, g);
        }
        groups.forEach((list, region) => {
            this.travelList.append(el('div', 'w3d-travel-region', region));
            const grid = el('div', 'w3d-travel-grid');
            for (const p of list) {
                const b = el('button', 'w3d-travel-item');
                b.append(el('span', 'n', p.name), el('span', 's', p.sub));
                b.addEventListener('click', () => {
                    this.showTravel(false);
                    this.onTravel(p);
                });
                grid.append(b);
            }
            this.travelList.append(grid);
        });
        if (!groups.size) this.travelList.append(el('div', 'w3d-travel-empty', 'Nothing by that name in Aelmoor.'));
    }

    drawMinimap(src: HTMLCanvasElement, heroRow: number, heroCol: number, overworld: boolean, markers: { row: number; col: number; color: string }[]) {
        const ctx = this.minimap.getContext('2d')!;
        const S = this.minimap.width;
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#05070c';
        ctx.fillRect(0, 0, S, S);
        const span = overworld ? 64 : Math.max(src.width, src.height);
        const scale = S / span;
        const r0 = overworld ? heroRow - span / 2 : (src.height - span) / 2;
        const c0 = overworld ? heroCol - span / 2 : (src.width - span) / 2;
        ctx.drawImage(src, -c0 * scale, -r0 * scale, src.width * scale, src.height * scale);
        for (const m of markers) {
            ctx.fillStyle = m.color;
            ctx.fillRect((m.col - c0) * scale - 1.5, (m.row - r0) * scale - 1.5, 3, 3);
        }
        const hx = (heroCol + 0.5 - c0) * scale;
        const hy = (heroRow + 0.5 - r0) * scale;
        ctx.fillStyle = '#fff3c4';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hx, hy, 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fill();
    }
}
