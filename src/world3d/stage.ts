/**
 * The 3D stage shared by the explorer (main.ts) and the playable game (play.ts): renderer,
 * the tile-atlas materials, lights, camera rig, lighting by time of day and region, weather,
 * and the see-through cut-out around the hero.
 */
import * as THREE from 'three';
import { Actor, Sheet } from './actors';
import { keyed } from './assets';
import { BIOME_TINT, Lighting, Particles, dungeonLighting, glowTexture, lightingAt, weatherFor } from './atmosphere';
import { MapScene, SharedResources } from './mapScene';
import { chestParts } from './models';
import { tileColors } from './tiles';
import { WorldDef, ZoneDef } from './types';

const HALF_PI = Math.PI / 2;

export interface FrameOptions {
    dt: number;
    elapsed: number;
    current: MapScene;
    hero: Actor;
    npcs: Actor[];
    /** 0..1, 0 = midnight. */
    worldTime: number;
    yaw: number;
    dist: number;
    mapMode: boolean;
    biome: string;
    /** Strength of the hero's lantern in dark places (0 none .. 1 full), and its reach. */
    lanternReach?: number;
    /** Forces dungeon lighting (dark maps). */
    dark?: boolean;
}

export type Stage = ReturnType<typeof createStage>;

export const pixelTexture = (src: TexImageSource): THREE.Texture => {
    const t = new THREE.Texture(src);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
};

export const createStage = (host: HTMLElement, atlasImg: HTMLImageElement, npcImg: HTMLImageElement, heroImg: HTMLImageElement) => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const lowPower = matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
    renderer.setSize(innerWidth, innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.prepend(renderer.domElement);

    const atlas = pixelTexture(atlasImg);
    const timeUniform = { value: 0 };
    const material = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
    // Anything standing between the camera and the hero (mountains, walls, trees) dithers away.
    const seeThrough = { uHero: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uCut: { value: 1 } };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, seeThrough);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform vec3 uHero;\nuniform vec3 uCam;\nuniform float uCut;')
            .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
                if (uCut > 0.5 && vW.y > uHero.y - 0.35) {
                    vec3 toHero = uHero - uCam;
                    float len = length(toHero);
                    vec3 dirH = toHero / len;
                    float t = dot(vW - uCam, dirH);
                    if (t < len - 0.02) {
                        float d = length(vW - (uCam + dirH * t));
                        float r = max(0.2, 0.9 * t / len);
                        if (d < r && (d < r * 0.6 || mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0)) discard;
                    }
                }`);
    };
    const waterMaterial = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, emissive: 0x0a1a3a });
    waterMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = timeUniform;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(uTime * 1.6 + position.x * 1.9 + position.z * 1.3) * 0.03;');
    };
    const lavaMaterial = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, color: 0xffc0a0 });
    const glowTex = glowTexture();
    const res: SharedResources = { atlas, material, waterMaterial, lavaMaterial, glowTexture: glowTex, tileColors: tileColors(atlasImg) };
    const npcSheet: Sheet = { texture: pixelTexture(keyed(npcImg)), width: npcImg.width, height: npcImg.height };
    const heroSheet: Sheet = { texture: pixelTexture(keyed(heroImg)), width: heroImg.width, height: heroImg.height };
    const chestModel = chestParts();
    const chestBaseGeo = chestModel.base.build();
    const chestLidGeo = chestModel.lid.build();

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x000000, 20, 70);
    const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 800);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x404060, 1);
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 120 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    const lantern = new THREE.PointLight(0xffb060, 0, 10, 1.4);
    scene.add(hemi, sun, sun.target, lantern);
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-HALF_PI), new THREE.MeshLambertMaterial({ color: 0x0f2350 }));
    ocean.position.y = -0.3;
    scene.add(ocean);
    const particles = new Particles(glowTex);
    scene.add(particles.points);
    const camTarget = new THREE.Vector3();
    const tint = new THREE.Color();
    let snapCamera = true;

    const resize = () => {
        renderer.setSize(innerWidth, innerHeight);
        camera.aspect = innerWidth / innerHeight;
        camera.updateProjectionMatrix();
    };
    addEventListener('resize', resize);

    /** Places the camera, lights the scene and draws one frame. */
    const frame = (o: FrameOptions): Lighting => {
        const { current, hero, mapMode } = o;
        const heroPos = hero.worldPos();
        const pitch = mapMode ? 1.18 : 0.74;
        const d = mapMode ? Math.max(o.dist, 90) : o.dist;
        const goal = mapMode ? new THREE.Vector3(heroPos.x, 0, heroPos.z) : new THREE.Vector3(heroPos.x, heroPos.y + 0.5, heroPos.z);
        if (snapCamera) {
            camTarget.copy(goal);
            snapCamera = false;
        } else {
            camTarget.lerp(goal, Math.min(1, o.dt * (mapMode ? 3 : 7)));
        }
        camera.position.set(camTarget.x + Math.sin(o.yaw) * Math.cos(pitch) * d, camTarget.y + Math.sin(pitch) * d,
            camTarget.z + Math.cos(o.yaw) * Math.cos(pitch) * d);
        camera.lookAt(camTarget);
        const fx = -Math.sin(o.yaw);
        const fz = -Math.cos(o.yaw);
        timeUniform.value = o.elapsed;

        const outdoor = current.outdoor && !o.dark;
        const lighting = outdoor ? lightingAt(o.worldTime) : dungeonLighting();
        const fogColor = lighting.fog.clone();
        const tintHex = BIOME_TINT[o.biome];
        if (tintHex !== undefined) fogColor.lerp(new THREE.Color(tintHex), 0.3);
        scene.background = outdoor ? lighting.sky.clone().lerp(fogColor, 0.35) : lighting.sky;
        const fog = scene.fog as THREE.Fog;
        fog.color.copy(fogColor);
        fog.near = mapMode ? 400 : outdoor ? d * 1.6 : d * 1.2;
        fog.far = mapMode ? 900 : outdoor ? d * 4.6 : d * 2.6;
        hemi.color.copy(lighting.amb);
        hemi.groundColor.copy(lighting.amb).multiplyScalar(0.45);
        hemi.intensity = lighting.ambI * 1.4 * (outdoor ? 1 : 0.55 + 0.45 * (o.lanternReach ?? 1));
        sun.color.copy(lighting.sun);
        sun.intensity = lighting.sunI * 1.6;
        const sunAngle = o.worldTime * Math.PI * 2;
        sun.position.set(camTarget.x + Math.cos(sunAngle) * 18 + 8, camTarget.y + 26, camTarget.z + 14);
        sun.target.position.copy(camTarget);
        sun.castShadow = !mapMode;
        seeThrough.uHero.value.set(heroPos.x, heroPos.y + 0.55, heroPos.z);
        seeThrough.uCam.value.copy(camera.position);
        seeThrough.uCut.value = mapMode ? 0 : 1;
        const reach = o.lanternReach ?? 1;
        lantern.position.set(heroPos.x, heroPos.y + 1.1, heroPos.z + 0.2);
        lantern.intensity = outdoor ? lighting.night * 4 : 3 + reach * 5;
        lantern.distance = outdoor ? 9 : 4 + reach * 8;
        ocean.visible = current.overworld;
        waterMaterial.emissive.setHex(lighting.night > 0.5 ? 0x08142e : 0x0a1a3a);
        const flicker = 0.88 + Math.sin(o.elapsed * 9) * 0.05 + Math.sin(o.elapsed * 23) * 0.04;
        current.glowMaterials.forEach((m) => {
            m.opacity = (0.35 + lighting.night * 0.65) * flicker;
        });
        const dome = current.group.getObjectByName('duskDome') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
        if (dome) dome.material.uniforms.uTime.value = o.elapsed;
        tint.copy(lighting.sprite);
        if (!outdoor) tint.setHex(0xd8d0c8);
        for (const a of [ hero, ...o.npcs ]) {
            a.setTint(tint);
            a.sync(fx, fz, o.yaw);
        }
        particles.setKind(current.overworld ? weatherFor(o.biome, lighting.night) : 'none', camTarget);
        particles.update(o.dt, camTarget, o.elapsed);
        for (const l of current.labels) {
            const dd = Math.hypot(l.row - hero.row, l.col - hero.col);
            l.sprite.visible = mapMode ? l.major || o.dist < 160 : dd < (l.major ? 18 : 9);
        }
        renderer.render(scene, camera);
        return lighting;
    };

    return {
        renderer, scene, camera, res, npcSheet, heroSheet, chestBaseGeo, chestLidGeo, material, frame,
        /** Jump the camera straight to the hero (after a map change). */
        snap: () => {
            snapCamera = true;
        },
    };
};

/** Lookups on the exported world: zones, regions and which landmark a map belongs to. */
export const worldInfo = (world: WorldDef) => {
    const regionOf = (id: string) => world.regions.find((r) => r.id === id);
    const zoneCache = new Map<number, ZoneDef>();
    const zoneAt = (row: number, col: number): ZoneDef => {
        const key = Math.round(row) * 1000 + Math.round(col);
        const hit = zoneCache.get(key);
        if (hit) return hit;
        let best = world.zones[0];
        let bestD = Infinity;
        for (const z of world.zones) {
            const d = (z.row - row) ** 2 + (z.col - col) ** 2;
            if (d < bestD) {
                bestD = d;
                best = z;
            }
        }
        zoneCache.set(key, best);
        return best;
    };
    const originOf = (mapName: string): { name: string; region: string; row: number; col: number } | undefined => {
        const base = mapName.replace(/_f\d+$/, '_f1');
        const lm = world.landmarks.find((l) => l.map === mapName || l.map === base);
        if (lm) return lm;
        const site = world.sites.find((s) => s.map === mapName || s.map === base);
        if (site) return site;
        const dungeonPrefix = /^(.*Dungeon)\d+$/.exec(mapName)?.[1];
        return dungeonPrefix ? world.landmarks.find((l) => l.map.startsWith(dungeonPrefix)) : undefined;
    };
    return { regionOf, zoneAt, originOf };
};
