"use strict";
// Projection formulas and geometry adapted from /data/troie.vip/pages/fun/tetris.html (Unlicense).
/** Supply the projection catalog and independent renderers for boards and previews. */
const TetrisProjections=(()=>{
  const solveMollweide = (phi) => {
    const target = Math.PI * Math.sin(phi);
    let t = phi;
    for (let i = 0; i < 40; i++) {
      const f = 2 * t + Math.sin(2 * t) - target;
      const fp = 2 + 2 * Math.cos(2 * t);
      const d = f / fp;
      t -= d;
      if (Math.abs(d) < 1e-12) break;
    }
    return t;
  };

  const PROJECTIONS = {
    equirectangular: {
      label: 'Equirectangular', mode: 'rect', maxLat: 80,
      yOf: phi => phi, widthOf: () => 1
    },
    mercator: {
      label: 'Mercator', mode: 'rect', maxLat: 80,
      yOf: phi => Math.log(Math.tan(Math.PI / 4 + phi / 2)), widthOf: () => 1
    },
    gallPeters: {
      label: 'Gall–Peters', mode: 'rect', maxLat: 80,
      yOf: phi => Math.sin(phi), widthOf: () => 1
    },
    mollweide: {
      label: 'Mollweide', mode: 'tapered', maxLat: 80,
      yOf: phi => Math.SQRT2 * Math.sin(solveMollweide(phi)),
      widthOf: phi => Math.cos(solveMollweide(phi))
    },
    collignon: {
      label: 'Collignon', mode: 'tapered', maxLat: 80,
      yOf: phi => Math.sign(phi) * (Math.PI - Math.sqrt(Math.PI * Math.PI - 4 * phi * phi)),
      widthOf: phi => Math.sqrt(Math.PI * Math.PI - 4 * phi * phi) / Math.PI
    },
    sinusoidal: {
      // Pseudocylindrical: straight horizontal parallels (linear yOf, same
      // as equirectangular) but meridians drawn as actual sine curves
      // (cos(phi) width) that taper to points at the poles. Closed-form,
      // no iterative solve needed the way Mollweide requires.
      label: 'Sinusoidal', mode: 'tapered', maxLat: 80,
      yOf: phi => phi,
      widthOf: phi => Math.cos(phi)
    },
    azimuthalEquidistant: {
      // Polar family: ring radius is linear in colatitude, so distances
      // measured outward from the center match true distances.
      label: 'Azimuthal equidistant', mode: 'polar',
      radiusOf: t => t
    },
    orthographic: {
      // Same polar family as azimuthal equidistant, but rings compress
      // sharply toward the rim (radius ∝ sin(colatitude)) — the "view of a
      // globe from space" look, where the outer edge behaves like a hard
      // horizon rather than just another ring.
      label: 'Orthographic', mode: 'polar',
      radiusOf: (() => {
        const maxLatRad = 80 * Math.PI / 180;
        const norm = Math.sin(maxLatRad);
        return t => Math.sin(t * maxLatRad) / norm;
      })()
    },
    craigRetroazimuthal: {
      // A genuine retroazimuthal projection, unlike the "hammerRetroazimuthal"
      // entry this replaces (that one was actually just an azimuthal
      // equidistant projection wearing a retroazimuthal label — same math
      // as the azimuthalEquidistant entry above, just in rectangular
      // instead of polar form). Craig's projection preserves *bearing*
      // toward a fixed reference point rather than distance: meridians are
      // straight, equally-spaced vertical lines (x = lambda - lambda0), and
      // y is solved so that the straight line from any point toward the
      // reference point on the map matches the true great-circle bearing
      // toward that point on the sphere. Derived here directly from that
      // definition plus the standard great-circle bearing formula:
      //   tan(bearing) = -sin(dLambda) / (cos(phi) tan(phi1) - sin(phi) cos(dLambda))
      // rather than transcribed from a published table, since the
      // reference formula is only available as a non-machine-readable
      // image — this reproduces the same defining properties (straight
      // equally-spaced meridians, and a removable singularity exactly at
      // dLambda = 0, both confirmed against descriptions of the real
      // projection) rather than a literal copy of Snyder's coefficients.
      label: 'Craig retroazimuthal', mode: 'custom',
      project: (function () {
        const phi1 = 30 * Math.PI / 180; // arbitrary reference-point latitude
        const tanPhi1 = Math.tan(phi1);
        const EPS = 1e-6;
        return function (u, v) {
          const lamMax = 150 * Math.PI / 180; // short of the true edge singularity at 180°
          const latMax = 80 * Math.PI / 180;
          const dLam = -lamMax + 2 * lamMax * u;
          const phi = latMax - 2 * latMax * v;
          const f = Math.cos(phi) * tanPhi1 - Math.sin(phi) * Math.cos(dLam);
          const y = Math.abs(dLam) < EPS
            ? Math.cos(phi) * tanPhi1 - Math.sin(phi) // removable limit at dLam = 0
            : dLam * f / Math.sin(dLam);
          return { x: dLam, y };
        };
      })()
    },
    wiechel: {
      label: 'Wiechel', mode: 'custom',
      project: function (u, v) {
        const lamMax = Math.PI;
        const latMax = 80 * Math.PI / 180;
        const lam = -lamMax + 2 * lamMax * u;
        const phi = latMax - 2 * latMax * v;
        const x = Math.sin(lam) * Math.cos(phi) - (1 - Math.sin(phi)) * Math.cos(lam);
        const y = -(Math.cos(lam) * Math.cos(phi) + (1 - Math.sin(phi)) * Math.sin(lam));
        return { x, y };
      }
    },
    equidistantConic: {
      label: 'Equidistant conic', mode: 'custom',
      project: (function () {
        const phi1 = 20 * Math.PI / 180;
        const phi2 = 60 * Math.PI / 180;
        const phi0 = 40 * Math.PI / 180;
        const lam0 = 0;
        const n = (Math.cos(phi1) - Math.cos(phi2)) / (phi2 - phi1);
        const G = Math.cos(phi1) / n + phi1;
        const rho0 = G - phi0;
        return function (u, v) {
          const lamMax = Math.PI;
          const latMax = 85 * Math.PI / 180;
          const lam = -lamMax + 2 * lamMax * u;
          const phi = latMax - 2 * latMax * v;
          const rho = G - phi;
          const theta = n * (lam - lam0);
          const x = rho * Math.sin(theta);
          const y = rho0 - rho * Math.cos(theta);
          return { x, y };
        };
      })()
    },
    bonne: {
      // Pseudoconic: concentric circular-arc parallels (like a conic)
      // combined with curved converging meridians (like a pseudocylindrical)
      // — a genuine hybrid of the two families, with the classic heart-shaped
      // outline. Standard spherical Bonne formulas with an arbitrary
      // standard parallel; rho stays comfortably positive across the whole
      // latitude range used here, so there's no singularity to guard against.
      label: 'Bonne', mode: 'custom',
      project: (function () {
        const phi1 = 40 * Math.PI / 180;
        const cotPhi1 = 1 / Math.tan(phi1);
        return function (u, v) {
          const lamMax = Math.PI;
          const latMax = 80 * Math.PI / 180;
          const lam = -lamMax + 2 * lamMax * u;
          const phi = latMax - 2 * latMax * v;
          const rho = cotPhi1 + phi1 - phi;
          const E = lam * Math.cos(phi) / rho;
          const x = rho * Math.sin(E);
          const y = cotPhi1 - rho * Math.cos(E);
          return { x, y };
        };
      })()
    },
    vanDerGrinten: {
      // Whole world crammed into a circle, with both parallels and
      // meridians bowing outward into arcs toward the rim — the old
      // National Geographic look. Standard spherical forward formulas
      // (Snyder), with the phi=0 / lambda=0 / pole special cases handled
      // explicitly since the general formula divides by each of them.
      label: 'Van der Grinten', mode: 'custom',
      project: function (u, v) {
        const lamMax = Math.PI;
        const latMax = 85 * Math.PI / 180; // stay short of the poles
        const lam = -lamMax + 2 * lamMax * u;
        const phi = latMax - 2 * latMax * v;
        const EPS = 1e-6;
        const halfPi = Math.PI / 2;
        if (Math.abs(phi) < EPS) return { x: lam, y: 0 };
        const sinTheta = Math.min(1, Math.abs(phi / halfPi));
        const theta = Math.asin(sinTheta);
        if (Math.abs(lam) < EPS || Math.abs(Math.abs(phi) - halfPi) < EPS) {
          return { x: 0, y: Math.sign(phi) * Math.PI * Math.tan(theta / 2) };
        }
        const cosTheta = Math.cos(theta);
        const A = Math.abs(Math.PI / lam - lam / Math.PI) / 2;
        const A2 = A * A;
        const G = cosTheta / (sinTheta + cosTheta - 1);
        const G2 = G * G;
        const P = G * (2 / sinTheta - 1);
        const P2 = P * P;
        const P2A2 = P2 + A2;
        const Q = A2 + G;
        const x = Math.sign(lam) * Math.PI * (A * (G - P2) +
          Math.sqrt(Math.max(0, A2 * (G - P2) * (G - P2) - P2A2 * (G2 - P2)))) / P2A2;
        const y = Math.sign(phi) * Math.PI * (P * Q -
          A * Math.sqrt(Math.max(0, (A2 + 1) * P2A2 - Q * Q))) / P2A2;
        return { x, y };
      }
    },
    peirceQuincuncial: {
      // Conformal, four-fold symmetric, square outline — the exotic option.
      // The real projection maps the sphere (via a stereographic step) into
      // a square using an elliptic integral; rather than an exact elliptic
      // function implementation, this numerically integrates that same
      // integral (∫ dt / sqrt(1 - t⁴), complex-valued) along a straight
      // path per grid vertex, which is cheap here since it only runs once
      // per projection switch on a 41x11 grid. The stereographic radius is
      // clamped just below the unit circle (and colatitude kept off both
      // the pole and the equator) so the integrand never actually reaches
      // its branch-point singularities — an approximation, not a literal
      // transcription of the closed-form elliptic-function solution, but it
      // reproduces the real projection's characteristic folded, alien
      // four-fold pattern.
      label: 'Peirce quincuncial (approx.)', mode: 'custom',
      project: function (u, v) {
        const lamMax = Math.PI;
        const colatMin = 2 * Math.PI / 180;
        const colatMax = 88 * Math.PI / 180;
        const lam = -lamMax + 2 * lamMax * u;
        const colat = colatMin + (colatMax - colatMin) * v;
        const r = Math.min(Math.tan(colat / 2), 0.98);
        const wr = r * Math.cos(lam);
        const wi = r * Math.sin(lam);
        const STEPS = 24;
        let Sr = 0, Si = 0;
        for (let k = 0; k < STEPS; k++) {
          const s = (k + 0.5) / STEPS;
          const tr = wr * s, ti = wi * s;
          const t2r = tr * tr - ti * ti, t2i = 2 * tr * ti;
          const t4r = t2r * t2r - t2i * t2i, t4i = 2 * t2r * t2i;
          const dr = 1 - t4r, di = -t4i;
          const mag = Math.pow(dr * dr + di * di, 0.25);
          const ang = Math.atan2(di, dr) / 2;
          const sr = mag * Math.cos(ang), si = mag * Math.sin(ang);
          const denom = sr * sr + si * si;
          Sr += sr / denom;
          Si += -si / denom;
        }
        Sr /= STEPS;
        Si /= STEPS;
        const x = wr * Sr - wi * Si;
        const y = wr * Si + wi * Sr;
        return { x, y };
      }
    }
  };
  PROJECTIONS.classic={label:"Classic",mode:"rect",maxLat:80,yOf:phi=>phi,widthOf:()=>1};
  PROJECTIONS.cylinder3d={label:"Cylinder 3D",mode:"cylinder3d"};
  PROJECTIONS.hemisphere3d={label:"Hemisphere 3D",mode:"hemisphere3d"};
  PROJECTIONS.flower3d={label:"Flower Tower 3D",mode:"flower3d"};
  /** Own one canvas and convert CSS wire weights into the selected projection's backing units. */
  function renderer(canvas){
    let cssWidth=0;
    /** Remember the displayed width independently of changes in the backing resolution. */
    function resize(width){cssWidth=width;}
    /** Scale only line widths and dashes, leaving all occupied cells and coordinates intact. */
    function wire(front,weight,opacity){
      const k=cssWidth>0?canvas.width/cssWidth:1;
      ctx.globalAlpha=opacity;ctx.lineWidth=k*weight;
      ctx.setLineDash(front?[]:[2.5*k,3.5*k]);
    }
    const ctx=canvas.getContext("2d");
    const COLS=10,ROWS=40,CELL=30,RECT_W=COLS*CELL,RECT_H=ROWS*CELL,POLAR_SIZE=700,CUSTOM_LONG_EDGE=900;
    const KEYS=Object.keys(PROJECTIONS);let keyIndex=0,boundaries=[],viewCenter=5,viewPitch=0;
  function computeCylindricalGeometry() {
    const p = PROJECTIONS[KEYS[keyIndex]];
    const maxLatRad = p.maxLat * Math.PI / 180;
    const ys = [], wfs = [];
    for (let i = 0; i <= ROWS; i++) {
      const phi = maxLatRad - (i / ROWS) * 2 * maxLatRad;
      ys.push(-p.yOf(phi));
      wfs.push(p.widthOf(phi));
    }
    const yMin = Math.min(...ys), yMax = Math.max(...ys);
    const yRange = yMax - yMin || 1;
    const wfMax = Math.max(...wfs) || 1;
    boundaries = [];
    for (let i = 0; i <= ROWS; i++) {
      const y = (ys[i] - yMin) / yRange * canvas.height;
      const wf = wfs[i] / wfMax;
      const w = wf * RECT_W;
      boundaries.push({ y, left: (RECT_W - w) / 2, width: w, cw: w / COLS });
    }
  }

  let polarRings = [];
  let polarCX = 0, polarCY = 0, polarMinR = 0, polarMaxR = 0;
  function computePolarGeometry() {
    const p = PROJECTIONS[KEYS[keyIndex]];
    const radiusOf = p.radiusOf || (t => t);
    canvas.width = POLAR_SIZE;
    canvas.height = POLAR_SIZE;
    polarCX = POLAR_SIZE / 2;
    polarCY = POLAR_SIZE / 2;
    polarMinR = 10;
    polarMaxR = POLAR_SIZE / 2 - 8;
    polarRings = [];
    for (let i = 0; i < ROWS; i++) {
      const tIn = radiusOf(i / ROWS);
      const tOut = radiusOf((i + 1) / ROWS);
      const rIn = polarMinR + tIn * (polarMaxR - polarMinR);
      const rOut = polarMinR + tOut * (polarMaxR - polarMinR);
      polarRings.push({ rIn, rOut });
    }
  }

  let gridPoints = [];
  function computeCustomGeometry() {
    const p = PROJECTIONS[KEYS[keyIndex]];
    const raw = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i <= ROWS; i++) {
      raw[i] = [];
      for (let j = 0; j <= COLS; j++) {
        const pt = p.project(j / COLS, i / ROWS);
        if (!isFinite(pt.x) || !isFinite(pt.y)) { raw[i][j] = { x: NaN, y: NaN }; continue; }
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
        raw[i][j] = pt;
      }
    }
    if (!isFinite(minX) || !isFinite(minY)) {
      canvas.width = RECT_W; canvas.height = RECT_H;
      gridPoints = [];
      return;
    }
    const w = maxX - minX, h = maxY - minY;
    const aspect = w / h;
    if (aspect >= 1) {
      canvas.width = CUSTOM_LONG_EDGE;
      canvas.height = Math.max(1, Math.round(CUSTOM_LONG_EDGE / aspect));
    } else {
      canvas.height = CUSTOM_LONG_EDGE;
      canvas.width = Math.max(1, Math.round(CUSTOM_LONG_EDGE * aspect));
    }
    const pad = 16;
    const s = Math.min((canvas.width - 2 * pad) / w, (canvas.height - 2 * pad) / h);
    const ox = (canvas.width - w * s) / 2 - minX * s;
    const oy = (canvas.height - h * s) / 2 - minY * s;
    gridPoints = raw.map(row => row.map(pt => ({
      x: isFinite(pt.x) ? pt.x * s + ox : 0,
      y: isFinite(pt.y) ? pt.y * s + oy : 0
    })));
  }

  // ---------- Piece + game loop ----------

    function select(key){
      keyIndex=Math.max(0,KEYS.indexOf(key));const mode=PROJECTIONS[KEYS[keyIndex]].mode;
      if(mode==="cylinder3d"){canvas.width=440;canvas.height=840;viewCenter=5;viewPitch=0;}else if(mode==="hemisphere3d"){canvas.width=680;canvas.height=570;viewCenter=5;viewPitch=0;}else if(mode==="flower3d"){canvas.width=570;canvas.height=860;viewCenter=5;viewPitch=0;}else if(mode==="polar")computePolarGeometry();else if(mode==="custom")computeCustomGeometry();else{canvas.width=RECT_W;canvas.height=RECT_H;computeCylindricalGeometry();}
    }
    function point(x,y){
      const p=PROJECTIONS[KEYS[keyIndex]];
      if(p.mode==="hemisphere3d"){
        // Northern hemisphere, pole at row 0 and equator at row 40.
        // Equal-area latitude bands retain useful cell area near the pole.
        const a=(x-viewCenter)/COLS*Math.PI*2,t=Math.max(0,Math.min(1,y/ROWS));
        const vertical=-320*(1-t),radial=320*Math.sqrt(t*(2-t));
        const z=radial*Math.cos(a),pitch=(14+viewPitch)*Math.PI/180;
        return {x:340+radial*Math.sin(a),y:342+vertical*Math.cos(pitch)+z*Math.sin(pitch),
          depth:z*Math.cos(pitch)-vertical*Math.sin(pitch)};
      }
      if(p.mode==="flower3d"){
        // Five petals fixed to the board, not the camera. Two columns per
        // petal, a narrow waist, and a flared, level bottom resting rim.
        const theta=x/COLS*Math.PI*2,a=theta-viewCenter/COLS*Math.PI*2;
        const t=Math.max(0,Math.min(1,y/ROWS)),height=600;
        const base=145+50*Math.cos(Math.PI*t)**2+12*t;
        const petal=1+.22*Math.cos(5*theta),radial=base*petal;
        const vertical=(t-.5)*height,z=radial*Math.cos(a);
        const pitch=(14+viewPitch)*Math.PI/180;
        // Surface normal determines which side faces the viewer even in
        // the recessed valleys; the projected position alone cannot.
        const dTheta=-1.1*base*Math.sin(5*theta);
        const dHeight=(-50*Math.PI*Math.sin(2*Math.PI*t)+12)*petal/height;
        const nz=Math.cos(a)+dTheta/radial*Math.sin(a);
        return {x:285+radial*Math.sin(a),y:430+vertical*Math.cos(pitch)+z*Math.sin(pitch),
          depth:nz*Math.cos(pitch)+dHeight*Math.sin(pitch),
          distance:z*Math.cos(pitch)-vertical*Math.sin(pitch)};
      }
      if(p.mode==="cylinder3d"){
        const a=(x-viewCenter)/COLS*Math.PI*2;
        const p=(9.2+viewPitch)*Math.PI/180;
        return {x:220+206*Math.sin(a),y:420+(y/ROWS-.5)*720*Math.cos(p)+206*Math.sin(p)*Math.cos(a)};
      }
      if(p.mode==="polar"){
        const ring=polarRings[Math.min(ROWS-1,Math.floor(y))],r=ring.rIn+(ring.rOut-ring.rIn)*(y-Math.min(ROWS-1,Math.floor(y))),a=-Math.PI/2+x/COLS*Math.PI*2;
        return {x:polarCX+Math.cos(a)*r,y:polarCY+Math.sin(a)*r};
      }
      const row=Math.min(ROWS-1,Math.floor(y)),t=y-row;
      if(p.mode==="custom"){
        const col=Math.min(COLS-1,Math.floor(x)),s=x-col;
        const a=gridPoints[row][col],b=gridPoints[row][col+1],c=gridPoints[row+1][col],d=gridPoints[row+1][col+1];
        return {x:(1-t)*(a.x*(1-s)+b.x*s)+t*(c.x*(1-s)+d.x*s),y:(1-t)*(a.y*(1-s)+b.y*s)+t*(c.y*(1-s)+d.y*s)};
      }
      const a=boundaries[row],b=boundaries[row+1];return {x:(a.left+x*a.cw)*(1-t)+(b.left+x*b.cw)*t,y:a.y*(1-t)+b.y*t};
    }
    function path(points){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));}
    // Orthographic 3D cylinder: front faces are filled, rear faces are
    // outlined, with the camera following the falling piece's longitude.
    // Split cells at the silhouette, so wraparound remains continuous.
    /** Clip cylindrical cells at the silhouette and paint the rear grid first. */
    function drawCylinder(cells,palette,grid,center,pitch){
      viewPitch=Number.isFinite(pitch)?Math.max(-24,Math.min(24,pitch)):0;
      viewCenter=Number.isFinite(center)?((center%COLS)+COLS)%COLS:5;
      ctx.fillStyle=palette.bg;ctx.fillRect(0,0,canvas.width,canvas.height);
      function arc(x0,x1,y){return Array.from({length:41},(_,i)=>point(x0+(x1-x0)*i/40,y));}
      /** Paint a single hemisphere with stable grid and ghost weights. */
      function pass(front){
        const lo=viewCenter+(front?-2.5:2.5),hi=lo+5;
        if(grid){
          ctx.strokeStyle=palette.fg||palette.muted;wire(front,front?.65:.55,front?.7:.28);
          for(let y=0;y<=ROWS;y++){path(arc(lo,hi,y));ctx.stroke();}
          for(let x=Math.ceil(lo);x<=hi;x++){path([point(x,0),point(x,ROWS)]);ctx.stroke();}
          ctx.setLineDash([]);ctx.globalAlpha=1;
        }
        for(const {x,y,ghost} of cells){
          if(y<0||y>=ROWS)continue;
          for(let shift=-COLS;shift<=2*COLS;shift+=COLS){
            const left=Math.max(lo,x+.06+shift),right=Math.min(hi,x+.94+shift);
            if(right<=left)continue;
            const pts=[];
            for(let i=0;i<=8;i++)pts.push(point(left+(right-left)*i/8,y+.06));
            for(let i=8;i>=0;i--)pts.push(point(left+(right-left)*i/8,y+.94));
            path(pts);ctx.closePath();
            if(front&&!ghost){ctx.fillStyle=palette.accent;ctx.fill();}
            else{ctx.strokeStyle=palette.fg||palette.muted;wire(front,.8,front?.65:.4);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;}
          }
        }
      }
      pass(false);pass(true);
    }
    // Curved 3D surfaces: clip sampled curves/faces where their normals
    // turn away from the viewer. Rear outlines keep hidden cells legible.
    /** Project a flower or hemisphere with separate visible and hidden edge passes. */
    function drawCurvedSurface(cells,palette,grid,center,pitch){
      const flower=KEYS[keyIndex]==="flower3d";
      viewPitch=Number.isFinite(pitch)?Math.max(-24,Math.min(24,pitch)):0;
      viewCenter=Number.isFinite(center)?((center%COLS)+COLS)%COLS:5;
      ctx.fillStyle=palette.bg;ctx.fillRect(0,0,canvas.width,canvas.height);
      const sample=(x0,y0,x1,y1,n)=>Array.from({length:n+1},(_,i)=>point(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n));
      const inside=(p,front)=>front?p.depth>=0:p.depth<=0;
      function horizon(a,b){
        const t=a.depth/(a.depth-b.depth);
        return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,depth:0};
      }
      function line(points,front){
        for(let i=1;i<points.length;i++){
          let a=points[i-1],b=points[i],ia=inside(a,front),ib=inside(b,front);
          if(!ia&&!ib)continue;
          if(!ia)a=horizon(a,b);else if(!ib)b=horizon(a,b);
          ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
        }
      }
      function clip(points,front){
        const out=[];
        for(let i=0;i<points.length;i++){
          const a=points[(i+points.length-1)%points.length],b=points[i],ia=inside(a,front),ib=inside(b,front);
          if(ia!==ib)out.push(horizon(a,b));
          if(ib)out.push(b);
        }
        return out;
      }
      const curves=[];
      if(grid){
        for(let y=flower?0:1;y<=ROWS;y++)curves.push(sample(0,y,COLS,y,flower?160:80));
        for(let x=0;x<COLS;x++)curves.push(sample(x,0,x,ROWS,80));
      }
      // Faces use curved boundaries; inset in board coordinates, so the
      // wrap seam and piece geometry remain identical to other projections.
      const faces=cells.filter(c=>c.y>=0&&c.y<ROWS).map(({x,y,ghost})=>({ghost,
        distance:point(x+.5,y+.5).distance||0,points:[
        ...sample(x+.06,y+.06,x+.94,y+.06,8),
        ...sample(x+.94,y+.06,x+.94,y+.94,3).slice(1),
        ...sample(x+.94,y+.94,x+.06,y+.94,8).slice(1),
        ...sample(x+.06,y+.94,x+.06,y+.06,3).slice(1,-1)
      ]}));
      if(flower)faces.sort((a,b)=>a.distance-b.distance);
      for(const front of [false,true]){
        if(grid){
          ctx.strokeStyle=palette.fg||palette.muted;wire(front,front?.65:.55,front?.7:.28);
          ctx.beginPath();for(const curve of curves)line(curve,front);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
        }
        if(flower){
          ctx.strokeStyle=palette.fg||palette.muted;wire(front,front?.8:.55,front?.8:.28);ctx.beginPath();
          line(sample(0,ROWS,COLS,ROWS,160),front);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
        }
        for(const {ghost,points} of faces){
          const pts=clip(points,front);if(pts.length<3)continue;
          path(pts);ctx.closePath();
          if(front&&!ghost){ctx.fillStyle=palette.accent;ctx.fill();}
          else{ctx.strokeStyle=palette.fg||palette.muted;wire(front,.8,front?.65:.4);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;}
        }
      }
    }
    function draw(cells,palette,grid,center=5,pitch=0){
      if(PROJECTIONS[KEYS[keyIndex]].mode==="cylinder3d"){drawCylinder(cells,palette,grid,center,pitch);return;}
      if(["hemisphere3d","flower3d"].includes(PROJECTIONS[KEYS[keyIndex]].mode)){drawCurvedSurface(cells,palette,grid,center,pitch);return;}
      if(KEYS[keyIndex]==="classic"){
        const cw=canvas.width/COLS,ch=canvas.height/ROWS;
        ctx.fillStyle=palette.bg;ctx.fillRect(0,0,canvas.width,canvas.height);
        if(grid){ctx.strokeStyle=palette.fg||palette.muted;ctx.globalAlpha=.5;ctx.lineWidth=.65;ctx.beginPath();for(let x=1;x<COLS;x++){ctx.moveTo(x*cw+.5,0);ctx.lineTo(x*cw+.5,canvas.height);}for(let y=1;y<ROWS;y++){ctx.moveTo(0,y*ch+.5);ctx.lineTo(canvas.width,y*ch+.5);}ctx.stroke();ctx.globalAlpha=1;}
        for(const {x,y,ghost} of cells){if(y<0||y>=ROWS)continue;if(ghost){ctx.strokeStyle=palette.fg||palette.muted;ctx.lineWidth=.8;ctx.strokeRect(x*cw+2.5,y*ch+2.5,cw-5,ch-5);}else{ctx.fillStyle=palette.accent;ctx.fillRect(x*cw+1,y*ch+1,cw-2,ch-2);}}
        return;
      }
      ctx.fillStyle=palette.bg;ctx.fillRect(0,0,canvas.width,canvas.height);
      if(grid){ctx.strokeStyle=palette.fg||palette.muted;ctx.globalAlpha=.5;ctx.lineWidth=.65;
        const polar=PROJECTIONS[KEYS[keyIndex]].mode==="polar";
        for(let y=0;y<=ROWS;y++){path(Array.from({length:(polar?100:COLS)+1},(_,i)=>point(i/(polar?100:COLS)*COLS,y)));ctx.stroke();}
        for(let x=0;x<=COLS;x++){path(Array.from({length:ROWS+1},(_,y)=>point(x,y)));ctx.stroke();}
        ctx.globalAlpha=1;
      }
      for(const {x,y,ghost} of cells){
        if(y<0||y>=ROWS)continue;
        const a=.06,b=.94,polar=PROJECTIONS[KEYS[keyIndex]].mode==="polar",n=polar?8:1,pts=[];
        for(let i=0;i<=n;i++)pts.push(point(x+a+(b-a)*i/n,y+a));
        for(let i=n;i>=0;i--)pts.push(point(x+a+(b-a)*i/n,y+b));
        path(pts);ctx.closePath();if(ghost){ctx.strokeStyle=palette.fg||palette.muted;ctx.lineWidth=.8;ctx.stroke();}else{ctx.fillStyle=palette.accent;ctx.fill();}
      }
    }
    select("equirectangular");return {select,draw,point,resize};
  }
  return {options:[{key:"classic",label:"Classic"},...Object.entries(PROJECTIONS).filter(([key])=>key!=="classic").map(([key,p])=>({key,label:p.label}))],renderer};
})();
