/* Scroll journey. Scroll position lowers a lantern basket from a summit to an
   underground lake behind the page, and moves a marker down the corner map. */
(function () {
    'use strict';

    const root = document.documentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const SECTIONS = ['hero', 'about', 'projects', 'skills', 'experience', 'education', 'contact'];
    const SECTION_NAMES = ['Start', 'About', 'Projects', 'Skills', 'Experience', 'Education', 'Contact'];
    const LAST = SECTIONS.length - 1;

    /* ===== HELPERS ===== */
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const css = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
    const shade = (c, k) => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
    /* Deterministic, so the same tree is always in the same place */
    const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

    /* Turn '#rrggbb' fields into triples once, then blend zones by position */
    function palette(zones) {
        const parsed = zones.map((z) => {
            const out = {};
            Object.keys(z).forEach((k) => {
                out[k] = typeof z[k] === 'string' && z[k][0] === '#' ? hex(z[k]) : z[k];
            });
            return out;
        });
        return function (u) {
            const i = clamp(Math.floor(u), 0, LAST);
            const a = parsed[i];
            const f = u - i;
            if (f < 0.001 || i === LAST) return a;
            const b = parsed[i + 1];
            const out = {};
            Object.keys(a).forEach((k) => {
                if (Array.isArray(a[k]) && typeof a[k][0] === 'number') out[k] = mix(a[k], b[k], f);
                else if (typeof a[k] === 'number') out[k] = lerp(a[k], b[k], f);
                else out[k] = f < 0.5 ? a[k] : b[k];
            });
            return out;
        };
    }

    /* ===== PAGE GEOMETRY ===== */
    let W = 0, H = 0, maxScroll = 1;
    let tops = [];
    let gaps = [];

    function measure() {
        const y = window.scrollY;
        maxScroll = Math.max(1, root.scrollHeight - window.innerHeight);
        tops = SECTIONS.map((id) => document.getElementById(id).getBoundingClientRect().top + y - 72);
        tops[0] = 0;
        tops[LAST] = maxScroll;
        gaps = Array.from(document.querySelectorAll('.section-divider')).slice(0, LAST).map((el) => {
            const r = el.getBoundingClientRect();
            return {top: r.top + y, h: r.height};
        });
    }

    /* Route position: moves with every pixel of scroll */
    function routeAt(s) {
        for (let i = 0; i < LAST; i++) {
            if (s < tops[i + 1]) return i + clamp((s - tops[i]) / (tops[i + 1] - tops[i]), 0, 1);
        }
        return LAST;
    }

    /* Scenery position: steady within a section, changes over the open gap */
    function zoneAt(s) {
        for (let i = 0; i < gaps.length; i++) {
            const mid = gaps[i].top + gaps[i].h / 2 - H / 2;
            const from = mid - H * 0.55;
            const to = mid + H * 0.45;
            if (s < from) return i;
            if (s < to) return i + smooth((s - from) / (to - from));
        }
        return gaps.length;
    }

    function gapCentre(i) {
        return gaps[i].top + gaps[i].h / 2 - H / 2;
    }

    function openness(s) {
        let best = 0;
        gaps.forEach((g) => {
            const seen = Math.min(g.top + g.h, s + H) - Math.max(g.top, s);
            best = Math.max(best, seen / Math.min(g.h, H));
        });
        return smooth((best - 0.45) / 0.5);
    }

    /* ===== SHARED DRAWING ===== */
    function ridge(ctx, base, amp, shift, seed, fill, snow) {
        const step = Math.max(6, W / 160);
        const pts = [];
        for (let x = -step; x <= W + step; x += step) {
            const q = (x + shift) / 1000 + seed;
            const n = Math.abs(Math.sin(q * 3.1)) * 0.55 + Math.abs(Math.sin(q * 7.3 + 1.7)) * 0.3 +
                Math.sin(q * 23) * 0.06 + Math.sin(q * 41 + 2) * 0.03;
            pts.push([x, base - n * amp, n]);
        }
        ctx.fillStyle = css(fill);
        ctx.beginPath();
        ctx.moveTo(-step, base + 4);
        pts.forEach((p) => ctx.lineTo(p[0], p[1]));
        ctx.lineTo(W + step, base + 4);
        ctx.fill();
        if (!snow) return;
        ctx.fillStyle = css([232, 240, 246], snow);
        ctx.beginPath();
        ctx.moveTo(-step, pts[0][1]);
        pts.forEach((p) => ctx.lineTo(p[0], p[1]));
        for (let i = pts.length - 1; i >= 0; i--) {
            const p = pts[i];
            const line = base - amp * (0.52 + 0.07 * Math.sin((p[0] + shift) / 13) + 0.04 * Math.sin((p[0] + shift) / 5));
            ctx.lineTo(p[0], Math.max(p[1], line));
        }
        ctx.fill();
    }

    function stars(ctx, alpha, bottom, drift) {
        if (alpha < 0.02) return;
        for (let i = 0; i < 150; i++) {
            const y = hash(i + 9) * bottom - drift;
            if (y < 0) continue;
            ctx.fillStyle = 'rgba(255,255,240,' + alpha * (0.3 + 0.7 * hash(i + 77)) + ')';
            const r = 0.8 + hash(i + 40) * 1.3;
            ctx.fillRect(hash(i) * W, y, r, r);
        }
    }

    function glow(ctx, x, y, r, color, a) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, css(color, a));
        g.addColorStop(1, css(color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    function poly(ctx, fill, p) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
        ctx.fill();
    }

    function disc(ctx, x, y, rx, ry) {
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry === undefined ? rx : ry, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    /* Unit-height sprites: x,y is the foot, h the height in pixels */
    function pine(ctx, x, y, h, c) {
        ctx.fillStyle = css(shade(c, 0.5));
        ctx.fillRect(x - h * 0.025, y - h * 0.14, h * 0.05, h * 0.14);
        for (let i = 0; i < 3; i++) {
            const b = y - h * (0.1 + i * 0.25);
            const w = h * (0.25 - i * 0.055);
            poly(ctx, css(shade(c, 0.86 + i * 0.12)), [x - w, b, x, b - h * 0.42, x + w, b]);
        }
    }

    /* ===== SCENE ===== */
    const scene = (function () {
        const K = 0.55;           /* scene pixels per scrolled pixel */

        const at = palette([
            {bg: '#1d3a63', wall: '#51617a', edge: 0, star: 1, kinds: 'none'},
            {bg: '#5a86a6', wall: '#5c6c78', edge: 0.02, star: 0.1, kinds: 'cloud'},
            {bg: '#2f6b5a', wall: '#3a4a35', edge: 0.1, star: 0, kinds: 'pine'},
            {bg: '#1f6576', wall: '#33474a', edge: 0.12, star: 0, kinds: 'fern'},
            {bg: '#4a3122', wall: '#2b1b13', edge: 0.16, star: 0, kinds: 'root'},
            {bg: '#33205c', wall: '#170f2c', edge: 0.17, star: 0, kinds: 'crystal'},
            {bg: '#0b3f4c', wall: '#06181f', edge: 0.12, star: 0, kinds: 'mushroom'}
        ]);

        const sceneToScroll = (y, pos, par) => pos + (y - H / 2) / (K * par);

        function wallEdge(world, s, side) {
            const e = at(zoneAt(s)).edge;
            if (e < 0.004) return -20;
            return W * e + (26 * Math.sin(world / 61 + side * 2) + 15 * Math.sin(world / 23 + side) + 7 * Math.sin(world / 9)) * Math.min(1, e * 12);
        }

        function wallThing(ctx, kind, x, y, dir, r, p) {
            /* dir is 1 on the left wall and -1 on the right: "into the shaft" */
            if (kind === 'pine') {
                ctx.fillStyle = css(shade(p.wall, 0.8));
                poly(ctx, css(shade(p.wall, 1.25)), [x - dir * 60, y, x + dir * (70 + r * 60), y, x + dir * 20, y + 34, x - dir * 60, y + 60]);
                pine(ctx, x + dir * (20 + r * 30), y + 1, 110 + r * 90, [46, 104, 72]);
                pine(ctx, x + dir * (62 + r * 40), y + 1, 60 + r * 50, [62, 126, 82]);
            } else if (kind === 'fern') {
                poly(ctx, css(shade(p.wall, 1.3)), [x - dir * 60, y, x + dir * (50 + r * 50), y, x + dir * 10, y + 26, x - dir * 60, y + 44]);
                ctx.strokeStyle = '#6fb27a';
                ctx.lineWidth = 3;
                ctx.beginPath();
                for (let i = -3; i <= 3; i++) {
                    ctx.moveTo(x + dir * 26, y);
                    ctx.quadraticCurveTo(x + dir * 26 + i * 8, y - 34 - r * 16, x + dir * 26 + i * 17, y - 18 + Math.abs(i) * 4);
                }
                ctx.stroke();
            } else if (kind === 'root') {
                ctx.strokeStyle = '#7d5a3c';
                ctx.lineCap = 'round';
                ctx.lineWidth = 5 + r * 6;
                ctx.beginPath();
                ctx.moveTo(x - dir * 20, y);
                ctx.bezierCurveTo(x + dir * 60, y - 10, x + dir * 50, y + 50, x + dir * (90 + r * 60), y + 70 + r * 40);
                ctx.stroke();
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(x + dir * 46, y + 22);
                ctx.quadraticCurveTo(x + dir * 40, y + 60, x + dir * 62, y + 92);
                ctx.stroke();
            } else if (kind === 'crystal') {
                const c = r > 0.5 ? [186, 124, 255] : [104, 214, 255];
                glow(ctx, x + dir * 24, y, 120 + r * 60, c, 0.4);
                [[-0.5, 46], [0, 84], [0.45, 58]].forEach((k) => {
                    const l = k[1] * (0.7 + r * 0.6);
                    const ex = x + dir * l * Math.cos(k[0]), ey = y + l * Math.sin(k[0]);
                    const nx = -Math.sin(k[0]) * 9, ny = Math.cos(k[0]) * 9;
                    poly(ctx, css(c), [x - dir * 14, y - 9, ex - dir * 12 + nx, ey - 12 + ny, ex, ey, x - dir * 14, y + 9]);
                    poly(ctx, css(mix(c, [255, 255, 255], 0.5)), [x - dir * 14, y - 9, ex - dir * 12, ey - 9, ex, ey]);
                });
            } else if (kind === 'mushroom') {
                const h = 22 + r * 26;
                glow(ctx, x + dir * 18, y - h, 90, [90, 240, 200], 0.4);
                ctx.fillStyle = '#d7efe2';
                ctx.fillRect(x + dir * 18 - 3, y - h, 6, h + 6);
                ctx.fillStyle = '#58e0b8';
                ctx.beginPath();
                ctx.ellipse(x + dir * 18, y - h, h * 0.62, h * 0.42, 0, Math.PI, 0);
                ctx.fill();
            }
        }

        function basket(ctx, x, y, u, swing) {
            ctx.save();
            ctx.translate(x, -60);
            ctx.rotate(swing);
            const d = y + 60;
            ctx.strokeStyle = '#d9c391';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, d - 74 * u);
            ctx.lineTo(-26 * u, d - 24 * u);
            ctx.moveTo(0, d - 74 * u);
            ctx.lineTo(26 * u, d - 24 * u);
            ctx.stroke();
            glow(ctx, 0, d - 20 * u, 190 * u, [255, 204, 110], 0.42);
            ctx.fillStyle = '#2f5d8a';
            ctx.fillRect(-10 * u, d - 34 * u, 20 * u, 20 * u);
            ctx.fillStyle = '#e8b48e';
            disc(ctx, 0, d - 42 * u, 9 * u);
            ctx.fillStyle = '#d2412f';
            ctx.beginPath();
            ctx.arc(0, d - 44 * u, 10 * u, Math.PI, 0);
            ctx.fill();
            ctx.fillRect(-13 * u, d - 45 * u, 26 * u, 3 * u);
            poly(ctx, '#9a6a3a', [-30 * u, d - 24 * u, 30 * u, d - 24 * u, 24 * u, d + 10 * u, -24 * u, d + 10 * u]);
            ctx.fillStyle = '#c08a50';
            ctx.fillRect(-32 * u, d - 27 * u, 64 * u, 6 * u);
            ctx.fillStyle = '#ffe39a';
            disc(ctx, 38 * u, d - 10 * u, 6 * u, 8 * u);
            ctx.restore();
        }

        function draw(ctx, st) {
            const pos = st.pos;
            const g = ctx.createLinearGradient(0, 0, 0, H);
            for (let i = 0; i <= 8; i++) {
                g.addColorStop(i / 8, css(at(zoneAt(sceneToScroll(H * i / 8, pos, 1))).bg));
            }
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);

            const here = at(zoneAt(pos));
            stars(ctx, here.star, H * 0.7, pos * 0.1);

            /* Distant peaks rise past as the basket drops */
            const lift = pos * 0.22;
            if (lift < H * 1.4) {
                ridge(ctx, H * 0.86 - lift * 0.8, H * 0.5, 300, 0.4, [86, 116, 150], 0.95);
                const b = ctx.createLinearGradient(0, H * 0.86 - lift * 0.8, 0, H * 1.6 - lift * 0.8);
                b.addColorStop(0, css([86, 116, 150]));
                b.addColorStop(1, css([86, 116, 150], 0));
                ctx.fillStyle = b;
                ctx.fillRect(0, H * 0.86 - lift * 0.8, W, H * 0.74);
                ridge(ctx, H * 0.98 - lift, H * 0.36, 1200, 2.3, [58, 86, 116], 0.7);
                const f = ctx.createLinearGradient(0, H * 0.98 - lift, 0, H * 1.5 - lift);
                f.addColorStop(0, css([58, 86, 116]));
                f.addColorStop(1, css([58, 86, 116], 0));
                ctx.fillStyle = f;
                ctx.fillRect(0, H * 0.98 - lift, W, H * 0.52);
            }

            /* Drifting layers in the open air, specks underground */
            [0.45, 0.8].forEach((par, layer) => {
                const row = 120;
                const top = pos * K * par;
                for (let i = Math.floor(top / row) - 2; i * row < top + H + 160; i++) {
                    const y = i * row - top;
                    const q = at(zoneAt(sceneToScroll(y, pos, par)));
                    const x = hash(i * 7 + layer * 91) * W;
                    if (q.kinds === 'cloud') {
                        const s = 50 + hash(i + 5) * 70 + layer * 30;
                        ctx.fillStyle = 'rgba(236,243,247,' + (0.24 + layer * 0.2) + ')';
                        disc(ctx, x, y, s * 1.9, s * 0.42);
                        disc(ctx, x - s * 0.5, y - s * 0.3, s * 0.75, s * 0.5);
                        disc(ctx, x + s * 0.45, y - s * 0.22, s * 0.6, s * 0.4);
                    } else if (q.kinds === 'pine') {
                        pine(ctx, x, y + 120, 200 + hash(i) * 120, mix([40, 92, 70], q.bg, layer ? 0.35 : 0.65));
                    } else if (q.kinds !== 'none') {
                        ctx.fillStyle = css(mix(q.bg, [255, 255, 255], 0.35), 0.5);
                        for (let k = 0; k < 4; k++) disc(ctx, hash(i * 9 + k + layer) * W, y + k * 29, 1.5 + hash(i + k) * 2.5);
                    }
                }
            });

            /* Waterfall through the river zone */
            const z = zoneAt(pos);
            const fall = clamp(1 - Math.abs(z - 3) * 1.6, 0, 1);
            if (fall > 0) {
                const fx = W * 0.3;
                ctx.fillStyle = 'rgba(190,230,238,' + 0.32 * fall + ')';
                ctx.fillRect(fx, 0, W * 0.09, H);
                ctx.fillStyle = 'rgba(240,252,255,' + 0.5 * fall + ')';
                for (let i = 0; i < 22; i++) {
                    const y = (hash(i) * H * 1.4 + pos * (0.5 + hash(i + 3))) % (H * 1.2) - H * 0.1;
                    ctx.fillRect(fx + hash(i + 60) * W * 0.086, y, 3, 40 + hash(i + 8) * 90);
                }
            }

            /* Rock walls and what grows on them */
            const worldTop = pos * K;
            [1, -1].forEach((dir) => {
                const edgeX = (y) => {
                    const e = wallEdge(worldTop + y, sceneToScroll(y, pos, 1), dir);
                    return dir > 0 ? e : W - e;
                };
                const wg = ctx.createLinearGradient(0, 0, 0, H);
                for (let i = 0; i <= 6; i++) wg.addColorStop(i / 6, css(at(zoneAt(sceneToScroll(H * i / 6, pos, 1))).wall));
                ctx.fillStyle = wg;
                ctx.beginPath();
                ctx.moveTo(dir > 0 ? -30 : W + 30, -10);
                for (let y = -10; y <= H + 10; y += 8) ctx.lineTo(edgeX(y), y);
                ctx.lineTo(dir > 0 ? -30 : W + 30, H + 10);
                ctx.fill();

                const row = 150;
                for (let i = Math.floor(worldTop / row) - 1; i * row < worldTop + H + 200; i++) {
                    const y = i * row - worldTop + (dir > 0 ? 0 : 70);
                    const q = at(zoneAt(sceneToScroll(y, pos, 1)));
                    if (q.edge < 0.06) continue;
                    wallThing(ctx, q.kinds, edgeX(y), y, dir, hash(i * 3 + dir), q);
                }
            });

            /* The lake at the bottom of the shaft */
            const wy = H * 0.84 + (maxScroll - pos) * K;
            const x = W * (W > 999 ? 0.58 : 0.5);
            const u = Math.min(1.5, Math.max(0.95, H / 640));
            if (wy < H) {
                const lg = ctx.createLinearGradient(0, wy, 0, H);
                lg.addColorStop(0, '#2fa9a6');
                lg.addColorStop(1, '#073039');
                ctx.fillStyle = lg;
                ctx.fillRect(0, wy, W, H - wy);
                ctx.fillStyle = 'rgba(255,220,140,0.5)';
                for (let i = 0; i < 9; i++) {
                    const w = (70 - i * 6) * u;
                    ctx.fillRect(x - w / 2 + 6 * Math.sin(i * 2 + pos / 40), wy + 5 + i * 10, w, 2);
                }
            }
            basket(ctx, x, H * 0.62 + smooth((pos - maxScroll + H * 0.4) / (H * 0.4)) * H * 0.2, u,
                Math.sin(pos / 210) * 0.025 * Math.min(1, 0.3 + st.speed / 1500));
        }

        const pts = [];
        const ys = [30, 74, 118, 162, 206, 250, 294];
        const xs = [95, 108, 84, 104, 82, 106, 92];
        ys.forEach((y, i) => {
            pts.push([xs[i], y, i]);
            if (i < LAST) pts.push([(xs[i] + xs[i + 1]) / 2 + (i % 2 ? 9 : -9), y + 22]);
        });

        return {
            draw: draw,
            places: ['The summit', 'Cloud line', 'Pine ledges', 'Waterfall', 'Root caves', 'Crystal hall', 'Hidden lake'],
            gauge: (st) => [Math.round(lerp(2700, -600, st.route / LAST)).toLocaleString('en').replace('-', '−'), 'metres'],
            map: {
                ink: '#fff', halo: '#14202a', road: '#e6d3a1', edge: '#14202a', done: '#ffcf6b',
                pts: pts,
                labels: [[11, 3, 'start'], [11, 3, 'start'], [-11, 3, 'end'], [11, 3, 'start'], [-11, 3, 'end'], [11, 3, 'start'], [11, 3, 'start']],
                art: '<rect width="190" height="322" fill="#1d3a63"/><rect y="52" width="190" height="46" fill="#5a86a6"/>' +
                    '<path d="M0 96L34 62L58 84L95 22L128 72L150 56L190 100V140H0Z" fill="#6f8296"/><path d="M95 22L79 49L90 44L98 52L112 47Z" fill="#edf3f6"/>' +
                    '<path d="M0 100Q50 88 95 96T190 98V146H0Z" fill="#2f6b4c"/><path d="M0 142Q50 134 95 142T190 140V190H0Z" fill="#1f6576"/>' +
                    '<path d="M0 184Q40 176 95 186T190 182V234H0Z" fill="#5a3b28"/><path d="M0 228Q60 220 110 230T190 226V276H0Z" fill="#3b2569"/>' +
                    '<path d="M0 272Q60 264 110 274T190 270V322H0Z" fill="#0b3f4c"/><path d="M0 300Q48 294 95 300T190 299V322H0Z" fill="#2fa9a6"/>' +
                    '<g fill="#214f39"><path d="M18 128l8-20 8 20zM36 132l6-15 6 15zM146 130l8-20 8 20zM166 134l6-15 6 15z"/></g>' +
                    '<g fill="#ba7cff"><path d="M22 262l5-18 6 18zM32 264l4-12 5 12zM158 262l5-18 6 18z"/></g>',
                marker: '<circle r="13" fill="#ffcf6b" opacity=".35"/><circle r="6.5" fill="#d2412f" stroke="#fff" stroke-width="2"/>'
            }
        };
    })();

    /* ===== DOM ===== */
    const canvas = document.createElement('canvas');
    canvas.className = 'journey-scene';
    canvas.setAttribute('aria-hidden', 'true');
    const dim = document.createElement('div');
    dim.className = 'journey-dim';
    document.body.prepend(canvas, dim);
    const ctx = canvas.getContext('2d');

    const hud = document.createElement('aside');
    hud.className = 'hud';
    hud.setAttribute('role', 'navigation');
    hud.setAttribute('aria-label', 'Section map');
    hud.innerHTML = '<svg class="hud-map" viewBox="0 0 190 322"></svg>' +
        '<p class="hud-hint">Pick a stop to jump there</p>' +
        '<div class="hud-track" aria-hidden="true">' +
        SECTIONS.map((s, i) => '<i style="left:' + i / LAST * 100 + '%"></i>').join('') + '<b></b></div>' +
        '<div class="hud-info"><div><div class="hud-place"></div><div class="hud-section"></div></div>' +
        '<div class="hud-gauge"><b></b><span></span></div></div>';
    /* Ahead of the content, so the keyboard reaches it first */
    document.getElementById('navbar').after(hud);

    const svg = hud.querySelector('svg');
    const place = hud.querySelector('.hud-place');
    const section = hud.querySelector('.hud-section');
    const gauge = hud.querySelector('.hud-gauge b');
    const gaugeUnit = hud.querySelector('.hud-gauge span');
    const trackDots = Array.from(hud.querySelectorAll('.hud-track i'));
    const trackMarker = hud.querySelector('.hud-track b');

    let route = null;

    function buildMap(m) {
        /* Catmull-Rom through every point, one cubic per leg */
        let d = 'M' + m.pts[0][0] + ' ' + m.pts[0][1];
        const legEnd = [];
        const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const stops = [];
        m.pts.forEach((p, i) => {
            if (i > 0) {
                const a = m.pts[Math.max(0, i - 2)], b = m.pts[i - 1], c = m.pts[Math.min(m.pts.length - 1, i + 1)];
                d += 'C' + (b[0] + (p[0] - a[0]) / 6) + ' ' + (b[1] + (p[1] - a[1]) / 6) + ' ' +
                    (p[0] - (c[0] - b[0]) / 6) + ' ' + (p[1] - (c[1] - b[1]) / 6) + ' ' + p[0] + ' ' + p[1];
                probe.setAttribute('d', d);
            }
            if (p[2] !== undefined) {
                stops.push(p);
                legEnd.push(i === 0 ? 0 : probe.getTotalLength());
            }
        });

        svg.innerHTML = m.art +
            '<path d="' + d + '" fill="none" stroke="' + m.edge + '" stroke-width="6.5" stroke-linecap="round"/>' +
            '<path d="' + d + '" fill="none" stroke="' + m.road + '" stroke-width="4" stroke-linecap="round"/>' +
            '<path class="done" d="' + d + '" fill="none" stroke="' + m.done + '" stroke-width="4" stroke-linecap="round"/>' +
            stops.map((p, i) => {
                const l = m.labels[i];
                return '<a class="hud-stop" href="#' + SECTIONS[i] + '" aria-label="' + SECTION_NAMES[i] + '">' +
                    '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="12" fill="transparent"/>' +
                    '<circle class="pin" cx="' + p[0] + '" cy="' + p[1] + '" r="4.5" fill="#fff" stroke="' + m.edge + '" stroke-width="2"/>' +
                    '<text x="' + (p[0] + l[0]) + '" y="' + (p[1] + l[1]) + '" text-anchor="' + l[2] + '" fill="' + m.ink + '" stroke="' + m.halo + '">' +
                    SECTION_NAMES[i] + '</text></a>';
            }).join('') + '<g class="marker" pointer-events="none">' + m.marker + '</g>';

        const done = svg.querySelector('.done');
        const total = done.getTotalLength();
        done.style.strokeDasharray = total + ' ' + total;
        route = {done: done, total: total, lengths: legEnd, marker: svg.querySelector('.marker'), stops: Array.from(svg.querySelectorAll('.hud-stop')), pins: Array.from(svg.querySelectorAll('.pin')), color: m.done};
    }

    function goTo(i) {
        const y = i === 0 ? 0 : document.getElementById(SECTIONS[i]).getBoundingClientRect().top + window.scrollY - 72;
        window.scrollTo({top: y, behavior: reduce.matches ? 'auto' : 'smooth'});
    }

    svg.addEventListener('click', (e) => {
        const a = e.target.closest('.hud-stop');
        if (!a) return;
        e.preventDefault();
        goTo(SECTIONS.indexOf(a.getAttribute('href').slice(1)));
    });

    /* ===== FRAME ===== */
    const st = {pos: 0, speed: 0, route: 0};
    let frame = null;
    let last = 0;
    let shownStop = -1;

    function paintHud() {
        st.route = routeAt(st.pos);
        const i = Math.min(LAST - 1, Math.floor(st.route));
        const len = lerp(route.lengths[i], route.lengths[i + 1], st.route - i);
        const p = route.done.getPointAtLength(len);
        route.marker.setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ')');
        route.done.style.strokeDashoffset = route.total - len;
        trackMarker.style.left = st.route / LAST * 100 + '%';

        const read = scene.gauge(st);
        gauge.textContent = read[0];
        gaugeUnit.textContent = read[1];

        const stop = Math.round(zoneAt(st.pos));
        if (stop === shownStop) return;
        shownStop = stop;
        place.textContent = SECTION_NAMES[stop];
        section.textContent = scene.places[stop] + ', ' + (stop + 1) + ' of ' + (LAST + 1);
        route.stops.forEach((a, k) => {
            if (k === stop) a.setAttribute('aria-current', 'true');
            else a.removeAttribute('aria-current');
        });
        route.pins.forEach((pin, k) => pin.setAttribute('fill', k <= stop ? route.color : '#fff'));
        trackDots.forEach((dot, k) => dot.classList.toggle('seen', k <= stop));
    }

    function paint() {
        scene.draw(ctx, st);
        dim.style.opacity = st.pos < H * 0.5 ? 0 : 0.56 * (1 - openness(st.pos));
        paintHud();
    }

    function tick(now) {
        const dt = clamp((now - last) / 1000, 0.001, 0.5);
        last = now;
        const goal = clamp(window.scrollY, 0, maxScroll);
        const before = st.pos;
        st.pos += (goal - st.pos) * (1 - Math.exp(-dt * 9));
        if (Math.abs(goal - st.pos) < 0.3) st.pos = goal;
        const v = Math.abs(st.pos - before) / dt;
        const eased = st.speed + (v - st.speed) * (1 - Math.exp(-dt * 7));
        st.speed = eased < 6 ? 0 : eased;
        if (st.pos === goal && st.speed === 0) {
            frame = null;
        } else {
            frame = requestAnimationFrame(tick);
        }
        paint();
    }

    function wake() {
        if (reduce.matches) {
            /* No travelling scenery: hold one still view per stop */
            const stop = Math.round(zoneAt(window.scrollY));
            const still = stop === 0 ? 0 : stop === LAST ? maxScroll : gapCentre(stop - 1) + H * 0.5;
            if (st.pos !== still || shownStop !== stop) {
                st.pos = still;
                st.speed = 0;
                paint();
            }
            dim.style.opacity = window.scrollY < H * 0.5 ? 0 : 0.56 * (1 - openness(window.scrollY));
            return;
        }
        if (frame !== null) return;
        last = performance.now();
        frame = requestAnimationFrame(tick);
    }

    function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        measure();
        paint();
        wake();
    }

    buildMap(scene.map);
    W = window.innerWidth;
    H = window.innerHeight;
    measure();
    st.pos = clamp(window.scrollY, 0, maxScroll);
    resize();

    window.addEventListener('scroll', wake, {passive: true});
    window.addEventListener('resize', resize);
    reduce.addEventListener('change', wake);
    /* Project filters and late fonts change the page height */
    new ResizeObserver(() => {
        measure();
        paint();
        wake();
    }).observe(document.getElementById('main'));
})();
