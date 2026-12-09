/**
 * world3d.html: plays the real game in 3D, or (with ?explore, and always in the single-file
 * build) opens the free-roaming world explorer that needs no game engine.
 */
declare const W3D_STANDALONE: boolean;

const fail = (e: unknown) => {
    const box = document.getElementById('w3d-loading');
    if (box) box.textContent = `Could not load the world: ${String(e)}`;
    console.error(e);
};

if (W3D_STANDALONE || new URLSearchParams(location.search).has('explore')) {
    import('./main').then((m) => m.startExplore()).catch(fail);
} else if (!W3D_STANDALONE) {
    import('./play').then((m) => m.startPlay()).catch(fail);
}
