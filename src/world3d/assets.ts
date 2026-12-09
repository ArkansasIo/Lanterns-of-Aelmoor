import { WorldDef } from './types';

declare global {
    interface Window {
        /** Set by the single-file build: data URLs (and the gzipped world as base64). */
        w3dEmbed?: Record<string, string>;
    }
}

const urlFor = (key: string, path: string): string => window.w3dEmbed?.[key] ?? path;

export const loadImage = (key: string, path: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
        resolve(img);
    };
    img.onerror = () => {
        reject(new Error(`Could not load ${path}`));
    };
    img.src = urlFor(key, path);
});

/** Copies a sprite sheet to a canvas, turning the teal key colour transparent (as gtp does). */
export const keyed = (img: HTMLImageElement): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const [ kr, kg, kb ] = [ data.data[0], data.data[1], data.data[2] ];
    for (let i = 0; i < data.data.length; i += 4) {
        if (data.data[i] === kr && data.data[i + 1] === kg && data.data[i + 2] === kb) {
            data.data[i + 3] = 0;
        }
    }
    ctx.putImageData(data, 0, 0);
    return c;
};

export const loadWorld = async(): Promise<WorldDef> => {
    const embedded = window.w3dEmbed?.world;
    if (embedded) {
        const bytes = Uint8Array.from(atob(embedded), (ch) => ch.charCodeAt(0));
        const stream = new Blob([ bytes ]).stream().pipeThrough(new DecompressionStream('gzip'));
        return JSON.parse(await new Response(stream).text()) as WorldDef;
    }
    const res = await fetch('res/world3d/world3d.json');
    return await res.json() as WorldDef;
};

export const loadFont = async(): Promise<void> => {
    try {
        const face = new FontFace('Aelmoor', `url(${urlFor('font', 'res/dw-font.ttf')})`);
        document.fonts.add(await face.load());
    } catch {
        // the fallback monospace font is fine
    }
};

/** Whether the game's music files can be played (they are left out of the single-file build). */
export const hasMusic = (): boolean => !window.w3dEmbed;
