// Gany « Yeux » : la forme `eyes` de la garde-robe (src/renderer/wardrobe.js).
// Deux yeux blancs, très expressifs, sans bouche, posés sur une sphère noire
// (invisible sur le noir de l'îlot, elle le détache ailleurs : icône, Réglages).
// gany.js garde tout le reste (humeurs, regard, « ! », « ? », Zzz, accessoires…)
// et ne délègue ici que la tête.
//
// Script simple (pas de module ES) : `import './gany-eyes.js'` puis
// globalThis.AmbrosiaEyes côté pages, `require` côté tests (tests/gany-eyes.test.js).
//
// Chaque œil est un vecteur de paramètres (largeur, hauteur, ovale, pente,
// paupière, sourire, fermeture…) qui glisse vers la cible de l'humeur : changer
// d'humeur ne saute jamais, l'œil se déforme. Le regard fait tourner la sphère
// (l'œil qui part vers le bord s'amincit, regarder en haut tasse le haut des
// yeux) ; le clignement replie l'œil sur lui-même, sans paupière.

(function (root) {
  const TAU = Math.PI * 2;

  // Unités : R (le rayon de l'ancien corps, taille * 0.27). w/h = demi-largeur / demi-hauteur,
  // n = exposant de la superellipse (2 = ovale), rot = inclinaison vers l'extérieur.
  const BASE = { w: 0.33, h: 0.47, n: 2.15, rot: 0.1, lid: 0, slant: 0, happy: 0, closed: 0, dx: 0, dy: 0, glint: 0 };

  // D'après la forme d'œil de l'humeur (MOODS[].eye dans gany.js).
  const BY_EYE = {
    wide: { w: 0.37, h: 0.55, n: 2 },
    happy: { happy: 1 },
    closed: { closed: 1 },
    squint: { lid: 0.42, slant: 0.55 },
    sad: { lid: 0.3, slant: -0.55, dy: 0.05 },
    tired: { lid: 0.5, dy: 0.04 },
  };

  // Ce que la bouche disait passe dans les yeux.
  const BY_MOUTH = {
    o: { n: 2 },
    frown: { slant: -0.3 },
    pout: { slant: 0.35, lid: 0.2 },
  };

  // Retouches propres à une humeur : objet, ou (side, s) => objet (side -1 = œil gauche).
  const BY_MOOD = {
    working: (side, s) => ({ lid: 0.2, dx: Math.sin(s * 2.2) * 0.1 }),
    thinking: (side) => (side < 0 ? { lid: 0.34, slant: 0.15 } : { h: 0.5 }),
    question: (side) => (side < 0 ? { h: 0.54, w: 0.36 } : { h: 0.36, lid: 0.24, slant: -0.35 }),
    waiting: (side, s) => ({ lid: 0.3 + Math.sin(s * 1.2) * 0.06 }),
    sleeping: (side, s) => ({ dy: 0.1 + Math.sin(s * 1.4) * 0.02 }),
    ratelimit: { slant: -0.2 },
    'meeting-late': { slant: -0.35 },
    'meeting-call': { happy: 0.5, h: 0.4, dy: 0.05 },
    wink: (side) => (side > 0 ? { happy: 1 } : {}),
    relief: { happy: 1, h: 0.38, dy: 0.05 },
    surprised: { w: 0.4, h: 0.58, n: 2, rot: 0 },
    shy: { happy: 0.85, dy: 0.08 },
    hungry: { w: 0.4, h: 0.56, n: 2, glint: 1 },
    listen: (side) => (side > 0 ? { h: 0.54, w: 0.37 } : { h: 0.44 }),
    read: { lid: 0.22 },
    soar: { lid: 0.25 },
    focus: { dy: 0.04 },
  };

  // La sphère : son rayon (en R) et l'angle maximal du regard (radians).
  const SPHERE = 1.6;
  const YAW = 0.45;
  const PITCH = 0.38;

  // Les accessoires tenus descendent sous les yeux (plus de corps devant lequel les tenir) :
  // [x, y] en R, échelle. gany.js s'en sert aussi pour cupLip().
  const HELD = { envelope: [0, 0.42, 0.8], hourglass: [0.55, 0.45, 0.8], cup: [-0.1, 0.4, 0.8], bowl: [0, 0, 1], lens: [0.15, 0.4, 0.85] };

  /** Formes qui ne se déforment pas : on passe de l'œil au glyphe en fondu. */
  function glyphOf(mood, p) {
    if (p.eye === 'spiral') return 'spiral';
    if (p.eye === 'heart') return 'heart';
    if (p.mouth === 'yawn' || mood === 'stretch') return 'squeeze';
    return null;
  }

  /** La cible d'un œil pour une humeur (paramètres de gany.js `p`). */
  function target(mood, p, side, s, { imp = 0, energy = 'normal' } = {}) {
    const eye = p.eye === 'wink' ? (side > 0 ? 'happy' : 'open') : p.eye;
    const extra = BY_MOOD[mood];
    const t = { ...BASE, ...(BY_EYE[eye] || {}), ...(BY_MOUTH[p.mouth] || {}), ...(typeof extra === 'function' ? extra(side, s) : extra || {}) };
    if (energy === 'tired' && !t.closed && !t.happy) t.lid += 0.16;
    if (imp) {
      // Une approbation qui attend : le regard se durcit.
      t.slant += imp * 0.15;
      t.lid = Math.max(t.lid, imp * 0.1);
    }
    return t;
  }

  /**
   * Un point posé « à plat » sur la sphère (px, py en px, depuis son centre) vu de
   * face, la sphère tournée de yaw (vers la droite) et pitch (vers le bas) :
   * projection orthographique.
   */
  function project(px, py, Rs, yaw, pitch) {
    const lon = px / Rs + yaw;
    const lat = py / Rs + pitch;
    return [Rs * Math.cos(lat) * Math.sin(lon), Rs * Math.sin(lat)];
  }

  /** Ce que la sphère fait à une petite forme posée en (px, py) : [aplati en x, en y]. */
  function squash(px, py, Rs, yaw, pitch) {
    const lon = px / Rs + yaw;
    const lat = py / Rs + pitch;
    return [Math.cos(lat) * Math.cos(lon), Math.cos(lat)];
  }

  /** La sphère noire, dans le repère du corps (déjà centré, penché, écrasé par gany.js). */
  function drawHead(ctx, R) {
    ctx.beginPath();
    ctx.arc(0, 0, R * SPHERE, 0, TAU);
    ctx.fillStyle = '#000';
    ctx.fill();
  }

  /** Un accessoire tenu (envelope, hourglass, cup, bowl, lens) : fn le dessine. */
  function hold(ctx, kind, R, fn) {
    const [x, y, k] = HELD[kind] || [0, 0, 1];
    ctx.save();
    ctx.translate(x * R, y * R);
    ctx.scale(k, k);
    fn();
    ctx.restore();
  }

  /**
   * Les deux yeux, dans le repère du corps. g : l'instance de Gany (lookNow,
   * eyeScaleNow, mood, impatience, energy, voiceNow, fps ; son état d'yeux vit
   * dans g.eyeKit). S : la taille du dessin en px.
   */
  function draw(g, ctx, R, s, p, S) {
    const k = (g.eyeKit ||= { eyes: {}, glyph: null, glyphK: 0, saccade: { x: 0, y: 0, tx: 0, ty: 0, next: 0 }, t: 0, blinkAt: 0, twice: false, layer: null });
    const now = performance.now();
    const dt = Math.min(0.25, (now - (k.t || now)) / 1000);
    k.t = now;
    const ease = 1 - Math.exp(-dt * 14);
    const imp = /^(approval|question)$/.test(g.mood) ? g.impatience : 0;

    // Clignement à l'horloge, parfois double. Au moins deux images, même quand
    // l'îlot replié ne dessine que 20 images par seconde.
    const dur = Math.max(170, 2200 / (g.fps || 60));
    if (!k.blinkAt) k.blinkAt = now + 1200 + Math.random() * 3000;
    if (now > k.blinkAt + dur) {
      k.twice = !k.twice && Math.random() < 0.2;
      k.blinkAt = now + (k.twice ? 120 : 2400 + Math.random() * 3600);
    }
    const bt = (now - k.blinkAt) / dur;
    const blinkK = bt >= 0 && bt <= 1 ? Math.sin(bt * Math.PI) : 0;

    // Petits mouvements d'œil au repos (saccades) : vivant même quand la souris ne bouge pas.
    const sc = k.saccade;
    if (now > sc.next) {
      const calm = g.mood === 'idle';
      sc.tx = calm ? (Math.random() - 0.5) * 0.1 : 0;
      sc.ty = calm ? (Math.random() - 0.5) * 0.06 : 0;
      sc.next = now + 900 + Math.random() * 2600;
    }
    sc.x += (sc.tx - sc.x) * Math.min(1, ease * 2.5);
    sc.y += (sc.ty - sc.y) * Math.min(1, ease * 2.5);

    // Glyphe : on éteint l'œil, on change de forme, on rallume.
    const want = glyphOf(g.mood, p);
    if (want !== k.glyph) {
      k.glyphK = Math.max(0, k.glyphK - dt * 6);
      if (k.glyphK === 0) k.glyph = want;
    } else k.glyphK = Math.min(1, k.glyphK + (want ? dt * 6 : -dt * 6));
    const glyphK = k.glyph ? k.glyphK : 0;

    const es = (1 + (g.eyeScaleNow - 1) * 0.5) * 1.12; // sans corps, les yeux prennent plus de place
    const props = p.envelope || p.hourglass || p.cup || p.bowl || p.lens;
    const glow = S >= 40;
    const voice = g.mood === 'speak' ? g.voiceNow : 0;

    // Le regard fait tourner la sphère.
    const Rs = R * SPHERE;
    const yaw = g.lookNow.x * YAW + sc.x * 1.5;
    const pitch = g.lookNow.y * PITCH + sc.y * 1.5;
    const sphere = (px, py) => project(px, py, Rs, yaw, pitch);

    // Les yeux se dessinent d'abord à part (paupières et sourire y découpent la
    // forme), puis sont posés d'un coup avec leur halo : il suit la forme découpée.
    const oc = layer(k, ctx);

    for (const side of [-1, 1]) {
      const tg = target(g.mood, p, side, s, { imp, energy: g.energy });
      const e = (k.eyes[side] ||= { ...tg });
      for (const key of Object.keys(tg)) e[key] += (tg[key] - e[key]) * ease;

      // Position et taille « à plat » sur la sphère
      const fx = side * R * 0.62 + e.dx * R;
      let fy = (-0.08 + e.dy - (props ? 0.12 : 0) - voice * 0.06) * R;
      const w = e.w * R * es;
      let h = e.h * R * es;
      if (g.mood === 'speak') h *= 0.82 + voice * 0.36; // la voix fait battre les yeux
      // Fermé : l'œil devient un trait, un peu plus bas.
      const hOpen = h;
      h += (R * 0.06 - h) * e.closed;
      fy += (hOpen - h) * 0.35;
      h *= 1 - e.happy * 0.12;
      h = Math.max(h, R * 0.035);
      const n = e.n + e.closed * 3; // ovale ; fermé, il devient une pilule

      // Repère de l'œil (u, v) → à plat → sphère → écran.
      const blink = e.closed < 0.6 ? Math.max(0.02, 1 - blinkK) : 1;
      const sq = 1 - glyphK * 0.4;
      const ang = side * e.rot * (1 - e.closed);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const T = (u, v) => {
        u *= sq;
        v *= sq * blink;
        return sphere(fx + u * ca - v * sa, fy + u * sa + v * ca);
      };

      // Joues : seulement quand il rougit.
      if (p.blush || p.blushHot || g.mood === 'love' || g.mood === 'purr') {
        ctx.save();
        ctx.fillStyle = p.blushHot ? 'rgba(255,90,110,0.6)' : 'rgba(255,120,150,0.45)';
        const bx = fx + side * w * 0.3;
        const by = fy + h + R * 0.14;
        trace(ctx, ellipsePoints(0, 0, w * 0.75, R * 0.07, 32).map(([u, v]) => sphere(bx + u, by + v)));
        ctx.fill();
        ctx.restore();
      }

      // L'œil
      if (glyphK < 1) {
        oc.save();
        oc.globalAlpha = 1 - glyphK;
        clip(oc, T, w, h, e, side);
        trace(oc, ovalPoints(w, h, n).map(([u, v]) => T(u, v)));
        oc.fillStyle = '#FFFFFF';
        oc.fill();
        // Reflets (yeux qui supplient : faim)
        if (e.glint > 0.05 && e.closed < 0.3 && e.happy < 0.5 && h > R * 0.25) {
          oc.globalCompositeOperation = 'destination-out';
          oc.globalAlpha = (1 - glyphK) * e.glint;
          trace(oc, ellipsePoints(-w * 0.34, -h * 0.42, w * 0.17, w * 0.17, 20).map(([u, v]) => T(u, v)));
          oc.fill();
          trace(oc, ellipsePoints(w * 0.3, h * 0.3, w * 0.07, w * 0.07, 12).map(([u, v]) => T(u, v)));
          oc.fill();
        }
        oc.restore();
      }
      if (k.glyph && glyphK > 0) {
        ctx.save();
        ctx.globalAlpha = glyphK;
        if (glow) {
          ctx.shadowColor = 'rgba(255,255,255,0.55)';
          ctx.shadowBlur = R * 0.22;
        }
        const z = 0.6 + 0.4 * glyphK;
        const [gx, gy] = sphere(fx, fy);
        const [kx, ky] = squash(fx, fy, Rs, yaw, pitch);
        ctx.translate(gx, gy);
        ctx.scale(z * kx, z * ky);
        drawGlyph(ctx, k.glyph, side, R * 0.34 * es, R * 0.46 * es, s);
        ctx.restore();
      }
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (glow) {
      ctx.shadowColor = 'rgba(255,255,255,0.55)';
      ctx.shadowBlur = R * 0.22;
    }
    ctx.drawImage(oc.canvas, 0, 0);
    ctx.restore();
  }

  /** Un calque de la taille du canvas, vidé, avec la même transformation que ctx. */
  function layer(k, ctx) {
    const c = (k.layer ||= document.createElement('canvas'));
    if (c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) {
      c.width = ctx.canvas.width;
      c.height = ctx.canvas.height;
    }
    const oc = c.getContext('2d');
    oc.setTransform(1, 0, 0, 1, 0, 0);
    oc.clearRect(0, 0, c.width, c.height);
    oc.setTransform(ctx.getTransform());
    return oc;
  }

  /**
   * Paupière (une ligne penchée rabote le haut) et sourire (une ellipse rabote le
   * bas : « ^ »), dans le repère de l'œil ; T projette sur la sphère.
   */
  function clip(ctx, T, w, h, e, side) {
    const W = w * 1.4;
    const H = h * 1.5;
    if (e.lid > 0.01 || Math.abs(e.slant) > 0.01) {
      const lidAt = (u) => -h + 2 * h * e.lid + e.slant * h * 0.7 * (u / w) * -side;
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const u = -W + (2 * W * i) / 12;
        pts.push([u, lidAt(u)]);
      }
      pts.push([W, H], [0, H], [-W, H]);
      trace(ctx, pts.map(([u, v]) => T(u, v)));
      ctx.clip();
    }
    if (e.happy > 0.01) {
      const eh = h * 1.1;
      const top = h - e.happy * h * 1.4;
      const box = [[-W, -H], [0, -H], [W, -H], [W, 0], [W, H], [0, H], [-W, H], [-W, 0]];
      ctx.beginPath();
      addPoly(ctx, box.map(([u, v]) => T(u, v)));
      addPoly(ctx, ellipsePoints(0, top + eh, w * 1.05, eh, 40).map(([u, v]) => T(u, v)));
      ctx.clip('evenodd');
    }
  }

  function drawGlyph(ctx, kind, side, w, h, s) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    if (kind === 'heart') {
      const k = w * 1.25 * (1 + Math.sin(s * 8) * 0.08);
      ctx.shadowColor = 'rgba(255,110,140,0.8)';
      ctx.beginPath();
      ctx.moveTo(0, k * 0.8);
      ctx.bezierCurveTo(-k * 1.4, -k * 0.2, -k * 0.6, -k * 1.2, 0, -k * 0.45);
      ctx.bezierCurveTo(k * 0.6, -k * 1.2, k * 1.4, -k * 0.2, 0, k * 0.8);
      ctx.fillStyle = '#FF8FA6';
      ctx.fill();
    } else if (kind === 'spiral') {
      ctx.lineWidth = w * 0.26;
      ctx.beginPath();
      for (let i = 0; i < 48; i++) {
        const a = i * 0.42 + s * 6 * side;
        const r = (i / 48) * w * 1.05;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.stroke();
    } else if (kind === 'squeeze') {
      // > <  (les yeux plissés très fort : bâillement, étirement)
      ctx.lineWidth = w * 0.42;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.55, -h * 0.55);
      ctx.lineTo(-side * w * 0.5, 0);
      ctx.lineTo(side * w * 0.55, h * 0.55);
      ctx.stroke();
    }
  }

  /**
   * Le contour d'un œil en superellipse centrée sur (0, 0), demi-axes w et h :
   * n = 2 un vrai ovale, plus grand vers le rectangle arrondi (n ≈ 5 : une pilule).
   */
  function ovalPoints(w, h, n) {
    const e = 2 / Math.max(2, n);
    const pts = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pts.push([Math.sign(c) * Math.abs(c) ** e * w, Math.sign(s) * Math.abs(s) ** e * h]);
    }
    return pts;
  }

  function ellipsePoints(x, y, rx, ry, k) {
    const pts = [];
    for (let i = 0; i < k; i++) {
      const a = (i / k) * TAU;
      pts.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]);
    }
    return pts;
  }

  function addPoly(ctx, pts) {
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }

  function trace(ctx, pts) {
    ctx.beginPath();
    addPoly(ctx, pts);
  }

  const api = { BASE, BY_EYE, BY_MOUTH, BY_MOOD, SPHERE, YAW, PITCH, HELD, glyphOf, target, project, squash, ovalPoints, drawHead, hold, draw };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AmbrosiaEyes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
