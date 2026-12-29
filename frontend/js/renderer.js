// HiDPI Canvas 2D renderer: cached neon grid, smooth spline snake, sculpted head, shiny apples, and FX

import { GRID_SIZE, SNAKE_GRADIENT_STOPS } from './constants.js';

function interpolateSnakeColor(u) {
  const clamped = Math.max(0, Math.min(1, u));
  for (let i = 0; i < SNAKE_GRADIENT_STOPS.length - 1; i++) {
    const a = SNAKE_GRADIENT_STOPS[i];
    const b = SNAKE_GRADIENT_STOPS[i + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const local = (clamped - a.t) / (b.t - a.t);
      const r = Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * local);
      const g = Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * local);
      const bl = Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * local);
      return `rgb(${r}, ${g}, ${bl})`;
    }
  }
  return 'rgb(168, 85, 247)';
}

export function createRenderer({
  canvas,
  stageWrap,
  renderMetrics,
  state,
  getStepInterval,
  getReducedMotion,
  onResizeRatio
}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const boardCacheCanvas = document.createElement('canvas');
  const boardCacheCtx = boardCacheCanvas.getContext('2d', { alpha: false });

  // Pre-render static dark gradient and faint neon grid onto an offscreen canvas
  function buildBoardCache() {
    const { cssSize, cellSize, dpr } = renderMetrics;
    boardCacheCanvas.width = Math.round(cssSize * dpr);
    boardCacheCanvas.height = Math.round(cssSize * dpr);

    boardCacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bgGrad = boardCacheCtx.createRadialGradient(
      cssSize * 0.5, cssSize * 0.45, cssSize * 0.05,
      cssSize * 0.5, cssSize * 0.5, cssSize * 0.78
    );
    bgGrad.addColorStop(0, '#0f1832');
    bgGrad.addColorStop(0.6, '#091024');
    bgGrad.addColorStop(1, '#050915');
    boardCacheCtx.fillStyle = bgGrad;
    boardCacheCtx.fillRect(0, 0, cssSize, cssSize);

    // Subtle neon grid lines
    boardCacheCtx.strokeStyle = 'rgba(80, 225, 255, 0.06)';
    boardCacheCtx.lineWidth = 1;
    boardCacheCtx.beginPath();
    for (let i = 1; i < GRID_SIZE; i++) {
      const pos = Math.round(i * cellSize) + 0.5;
      boardCacheCtx.moveTo(pos, 0);
      boardCacheCtx.lineTo(pos, cssSize);
      boardCacheCtx.moveTo(0, pos);
      boardCacheCtx.lineTo(cssSize, pos);
    }
    boardCacheCtx.stroke();

    // Faint glowing dots at major intersections
    boardCacheCtx.fillStyle = 'rgba(34, 255, 170, 0.13)';
    for (let y = 2; y < GRID_SIZE; y += 2) {
      for (let x = 2; x < GRID_SIZE; x += 2) {
        boardCacheCtx.beginPath();
        boardCacheCtx.arc(x * cellSize, y * cellSize, 1.15, 0, Math.PI * 2);
        boardCacheCtx.fill();
      }
    }
  }

  function resizeCanvas() {
    const prevSize = renderMetrics.cssSize;
    const rect = stageWrap.getBoundingClientRect();
    const available = Math.min(rect.width - 16, rect.height - 16, 660);
    // Snap board CSS size to an exact multiple of GRID_SIZE for razor-sharp grid seams
    const snappedSize = Math.max(GRID_SIZE * 12, Math.floor(available / GRID_SIZE) * GRID_SIZE);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    if (prevSize > 0 && prevSize !== snappedSize) {
      onResizeRatio?.(snappedSize / prevSize);
    }

    renderMetrics.cssSize = snappedSize;
    renderMetrics.cellSize = snappedSize / GRID_SIZE;
    renderMetrics.dpr = dpr;

    canvas.style.width = `${snappedSize}px`;
    canvas.style.height = `${snappedSize}px`;
    canvas.width = Math.round(snappedSize * dpr);
    canvas.height = Math.round(snappedSize * dpr);

    buildBoardCache();
    renderGame(0);
  }

  // Build continuous constant-arc-length gliding spine with Bezier-rounded 90-degree corners
  function buildSnakeSpine(stepProgress) {
    const segs = state.segments;
    const prev = state.prevSegments;
    const cell = renderMetrics.cellSize;
    if (segs.length === 0) return [];

    const t = Math.max(0, Math.min(1, stepProgress));
    const raw = [];

    const prevHead = prev[0] || segs[0];
    raw.push({
      x: (prevHead.x + (segs[0].x - prevHead.x) * t + 0.5) * cell,
      y: (prevHead.y + (segs[0].y - prevHead.y) * t + 0.5) * cell
    });

    for (let i = 1; i < segs.length; i++) {
      raw.push({
        x: (segs[i].x + 0.5) * cell,
        y: (segs[i].y + 0.5) * cell
      });
    }

    if (!state.grewThisTick && prev.length > 0) {
      const prevTail = prev[prev.length - 1];
      const currTail = segs[segs.length - 1];
      raw.push({
        x: (prevTail.x + (currTail.x - prevTail.x) * t + 0.5) * cell,
        y: (prevTail.y + (currTail.y - prevTail.y) * t + 0.5) * cell
      });
    }

    const deduped = [raw[0]];
    for (let i = 1; i < raw.length; i++) {
      const last = deduped[deduped.length - 1];
      if (Math.hypot(raw[i].x - last.x, raw[i].y - last.y) > 0.05) {
        deduped.push(raw[i]);
      }
    }
    if (deduped.length < 2) return deduped;

    // Keep only true turn vertices so fillets apply cleanly at corners
    const corners = [deduped[0]];
    for (let i = 1; i < deduped.length - 1; i++) {
      const p0 = corners[corners.length - 1];
      const p1 = deduped[i];
      const p2 = deduped[i + 1];
      const cross = Math.abs((p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x));
      if (cross > 0.05) {
        corners.push(p1);
      }
    }
    corners.push(deduped[deduped.length - 1]);

    // Round corners using non-overlapping quadratic Bezier fillets
    const filleted = [corners[0]];
    const maxFillet = cell * 0.34;
    for (let i = 1; i < corners.length - 1; i++) {
      const prevPt = corners[i - 1];
      const currPt = corners[i];
      const nextPt = corners[i + 1];
      const dPrev = Math.hypot(currPt.x - prevPt.x, currPt.y - prevPt.y);
      const dNext = Math.hypot(nextPt.x - currPt.x, nextPt.y - currPt.y);
      const r = Math.min(maxFillet, dPrev * 0.45, dNext * 0.45);

      if (r < 0.8) {
        filleted.push(currPt);
        continue;
      }

      const ax = currPt.x + ((prevPt.x - currPt.x) / dPrev) * r;
      const ay = currPt.y + ((prevPt.y - currPt.y) / dPrev) * r;
      const bx = currPt.x + ((nextPt.x - currPt.x) / dNext) * r;
      const by = currPt.y + ((nextPt.y - currPt.y) / dNext) * r;

      const curveSteps = 5;
      for (let s = 0; s <= curveSteps; s++) {
        const u = s / curveSteps;
        const inv = 1 - u;
        filleted.push({
          x: inv * inv * ax + 2 * inv * u * currPt.x + u * u * bx,
          y: inv * inv * ay + 2 * inv * u * currPt.y + u * u * by
        });
      }
    }
    filleted.push(corners[corners.length - 1]);

    // Resample uniformly along arc length for smooth gradient & tail taper
    const cumLen = [0];
    for (let i = 1; i < filleted.length; i++) {
      cumLen.push(cumLen[i - 1] + Math.hypot(filleted[i].x - filleted[i - 1].x, filleted[i].y - filleted[i - 1].y));
    }
    const totalLen = cumLen[cumLen.length - 1];
    if (totalLen < 0.5) return filleted;

    const sampleCount = Math.min(320, Math.max(28, Math.ceil(totalLen / (cell * 0.14))));
    const resampled = [];
    let segIdx = 0;

    for (let k = 0; k <= sampleCount; k++) {
      const targetDist = (k / sampleCount) * totalLen;
      while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < targetDist) {
        segIdx++;
      }
      const span = cumLen[segIdx + 1] - cumLen[segIdx] || 1;
      const frac = (targetDist - cumLen[segIdx]) / span;
      const pA = filleted[segIdx];
      const pB = filleted[segIdx + 1];
      resampled.push({
        x: pA.x + (pB.x - pA.x) * frac,
        y: pA.y + (pB.y - pA.y) * frac
      });
    }
    return resampled;
  }

  function drawApple(gridX, gridY, { isBonus, remainingRatio = 1 }) {
    const reduced = getReducedMotion();
    const cell = renderMetrics.cellSize;
    const cx = (gridX + 0.5) * cell;
    const cy = (gridY + 0.5) * cell;

    const pulseAmp = reduced ? 0.015 : (isBonus ? 0.095 : 0.065);
    const pulseSpeed = isBonus ? 0.0068 : 0.0046;
    const urgencyBoost = isBonus && remainingRatio < 0.3 && !reduced
      ? Math.sin(state.elapsedMs * 0.022) * 0.05
      : 0;
    const scale = 1 + Math.sin(state.elapsedMs * pulseSpeed) * pulseAmp + urgencyBoost;
    const r = cell * (isBonus ? 0.34 : 0.38) * scale;

    ctx.save();
    ctx.translate(cx, cy);

    // Golden bonus countdown ring & orbiting sparkles
    if (isBonus) {
      const ringR = cell * 0.43;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.18)';
      ctx.lineWidth = Math.max(2, cell * 0.08);
      ctx.stroke();

      ctx.beginPath();
      const startAng = -Math.PI / 2;
      ctx.arc(0, 0, ringR, startAng, startAng + Math.PI * 2 * Math.max(0, remainingRatio));
      ctx.strokeStyle = remainingRatio < 0.3 ? '#ff4d6d' : '#ffe066';
      ctx.lineWidth = Math.max(2, cell * 0.085);
      ctx.lineCap = 'round';
      if (!reduced) {
        ctx.shadowColor = remainingRatio < 0.3 ? '#ff4d6d' : '#ffd166';
        ctx.shadowBlur = 10;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (!reduced) {
        const rot = state.elapsedMs * 0.0022;
        ctx.fillStyle = '#fff8d6';
        for (let i = 0; i < 4; i++) {
          const ang = rot + (Math.PI / 2) * i;
          const dist = cell * 0.45 + Math.sin(state.elapsedMs * 0.008 + i) * 1.5;
          const starSize = 1.8 + 0.9 * Math.sin(state.elapsedMs * 0.01 + i * 1.7);
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist, Math.max(0.8, starSize), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Soft neon aura beneath apple
    const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.15);
    if (isBonus) {
      aura.addColorStop(0, 'rgba(255, 215, 70, 0.45)');
      aura.addColorStop(1, 'rgba(255, 180, 0, 0)');
    } else {
      aura.addColorStop(0, 'rgba(255, 46, 99, 0.42)');
      aura.addColorStop(1, 'rgba(255, 46, 99, 0)');
    }
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.15, 0, Math.PI * 2);
    ctx.fill();

    // Glossy dual-lobe apple body
    const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.1, 0, r * 0.1, r * 1.25);
    if (isBonus) {
      bodyGrad.addColorStop(0, '#fff7b2');
      bodyGrad.addColorStop(0.45, '#ffd166');
      bodyGrad.addColorStop(1, '#d97706');
    } else {
      bodyGrad.addColorStop(0, '#ff8aa3');
      bodyGrad.addColorStop(0.45, '#ff2a55');
      bodyGrad.addColorStop(1, '#9e0b31');
    }

    ctx.beginPath();
    ctx.moveTo(0, -r * 0.68);
    ctx.bezierCurveTo(r * 0.55, -r * 1.18, r * 1.22, -r * 0.55, r * 0.96, r * 0.25);
    ctx.bezierCurveTo(r * 0.78, r * 0.95, r * 0.25, r * 1.08, 0, r * 0.86);
    ctx.bezierCurveTo(-r * 0.25, r * 1.08, -r * 0.78, r * 0.95, -r * 0.96, r * 0.25);
    ctx.bezierCurveTo(-r * 1.22, -r * 0.55, -r * 0.55, -r * 1.18, 0, -r * 0.68);
    ctx.closePath();

    if (!reduced) {
      ctx.shadowColor = isBonus ? 'rgba(255, 209, 102, 0.7)' : 'rgba(255, 46, 99, 0.7)';
      ctx.shadowBlur = cell * 0.45;
    }
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Specular highlights
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.36, -r * 0.24, r * 0.22, r * 0.36, -0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.52, r * 0.09, 0, Math.PI * 2);
    ctx.fill();

    // Stem & glowing leaf
    ctx.strokeStyle = isBonus ? '#b45309' : '#7c4a2d';
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.68);
    ctx.quadraticCurveTo(r * 0.08, -r * 1.08, r * 0.24, -r * 1.18);
    ctx.stroke();

    ctx.fillStyle = isBonus ? '#34ffb8' : '#22ff88';
    ctx.beginPath();
    ctx.ellipse(r * 0.36, -r * 0.96, r * 0.34, r * 0.16, -0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawSnakeHead(headPos) {
    const reduced = getReducedMotion();
    const cell = renderMetrics.cellSize;
    const headRadius = cell * 0.43;

    ctx.save();
    ctx.translate(headPos.x, headPos.y);
    ctx.rotate(state.headAngle);

    // Animated forked tongue (flicks more actively when close to food)
    let nearFood = false;
    if (state.food && state.segments.length > 0) {
      if (Math.hypot(state.food.x - state.segments[0].x, state.food.y - state.segments[0].y) <= 3.5) {
        nearFood = true;
      }
    }
    if (state.bonusFood && state.segments.length > 0) {
      if (Math.hypot(state.bonusFood.x - state.segments[0].x, state.bonusFood.y - state.segments[0].y) <= 4.2) {
        nearFood = true;
      }
    }

    const cyclePeriod = nearFood ? 680 : 1850;
    const cyclePos = (state.tonguePhase % cyclePeriod) / cyclePeriod;
    const tongueActiveWindow = nearFood ? 0.58 : 0.28;
    if (cyclePos < tongueActiveWindow && state.mode !== 'gameover') {
      const env = Math.sin((cyclePos / tongueActiveWindow) * Math.PI);
      const tongueLen = headRadius * (0.55 + 0.72 * env);
      const wiggle = reduced ? 0 : Math.sin(state.tonguePhase * 0.045) * (headRadius * 0.16) * env;

      ctx.strokeStyle = '#ff2e63';
      ctx.lineWidth = Math.max(1.5, cell * 0.075);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(headRadius * 0.82, 0);
      ctx.quadraticCurveTo(
        headRadius * 0.82 + tongueLen * 0.5,
        wiggle * 0.6,
        headRadius * 0.82 + tongueLen,
        wiggle
      );
      const tipX = headRadius * 0.82 + tongueLen;
      const forkLen = headRadius * 0.28;
      ctx.moveTo(tipX, wiggle);
      ctx.lineTo(tipX + forkLen, wiggle - forkLen * 0.75);
      ctx.moveTo(tipX, wiggle);
      ctx.lineTo(tipX + forkLen, wiggle + forkLen * 0.75);
      ctx.stroke();
    }

    // Sculpted neon head
    const headGrad = ctx.createRadialGradient(-headRadius * 0.15, -headRadius * 0.2, headRadius * 0.1, 0, 0, headRadius * 1.25);
    headGrad.addColorStop(0, '#7dffce');
    headGrad.addColorStop(0.55, '#22ffaa');
    headGrad.addColorStop(1, '#00c9a7');

    if (!reduced) {
      ctx.shadowColor = 'rgba(34, 255, 170, 0.65)';
      ctx.shadowBlur = cell * 0.45;
    }
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(headRadius * 0.08, 0, headRadius * 1.08, headRadius * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Dorsal sheen and subtle snout nostrils
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-headRadius * 0.12, 0, headRadius * 0.44, headRadius * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(5, 45, 38, 0.55)';
    ctx.beginPath();
    ctx.arc(headRadius * 0.78, -headRadius * 0.2, Math.max(1, headRadius * 0.08), 0, Math.PI * 2);
    ctx.arc(headRadius * 0.78, headRadius * 0.2, Math.max(1, headRadius * 0.08), 0, Math.PI * 2);
    ctx.fill();

    // Directional eyes facing forward
    const eyeX = headRadius * 0.32;
    const eyeY = headRadius * 0.44;
    const eyeR = Math.max(2.6, headRadius * 0.29);

    [-1, 1].forEach((side) => {
      const ey = side * eyeY;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(eyeX, ey, eyeR, 0, Math.PI * 2);
      ctx.fill();

      if (state.mode === 'gameover' && !state.boardCleared) {
        const xr = eyeR * 0.52;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = Math.max(1.3, cell * 0.06);
        ctx.beginPath();
        ctx.moveTo(eyeX - xr, ey - xr);
        ctx.lineTo(eyeX + xr, ey + xr);
        ctx.moveTo(eyeX + xr, ey - xr);
        ctx.lineTo(eyeX - xr, ey + xr);
        ctx.stroke();
      } else {
        const pupilOffset = eyeR * 0.34;
        ctx.fillStyle = '#07111f';
        ctx.beginPath();
        ctx.arc(eyeX + pupilOffset, ey, eyeR * 0.56, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(eyeX + pupilOffset + eyeR * 0.18, ey - eyeR * 0.22, eyeR * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    ctx.restore();
  }

  function drawSnake(stepProgress) {
    const spine = buildSnakeSpine(stepProgress);
    if (spine.length < 2) return;

    const reduced = getReducedMotion();
    const cell = renderMetrics.cellSize;
    const baseWidth = cell * 0.72;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Soft outer glow pass
    ctx.beginPath();
    ctx.moveTo(spine[0].x, spine[0].y);
    for (let i = 1; i < spine.length; i++) {
      ctx.lineTo(spine[i].x, spine[i].y);
    }
    if (!reduced) {
      ctx.shadowColor = 'rgba(0, 235, 210, 0.55)';
      ctx.shadowBlur = cell * 0.65;
    }
    ctx.strokeStyle = 'rgba(0, 230, 215, 0.22)';
    ctx.lineWidth = baseWidth * 1.28;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Head-to-tail neon color gradient & tapering tail
    const bands = Math.min(28, spine.length - 1);
    for (let b = bands - 1; b >= 0; b--) {
      const startIdx = Math.floor((b / bands) * (spine.length - 1));
      const endIdx = Math.ceil(((b + 1) / bands) * (spine.length - 1));
      const u = (b + 0.5) / bands;

      const taperStart = 0.62;
      let widthFactor = 1;
      if (u > taperStart) {
        const t = (u - taperStart) / (1 - taperStart);
        const smooth = t * t * (3 - 2 * t);
        widthFactor = 1 - smooth * 0.62;
      }

      ctx.beginPath();
      ctx.moveTo(spine[startIdx].x, spine[startIdx].y);
      for (let i = startIdx + 1; i <= endIdx; i++) {
        ctx.lineTo(spine[i].x, spine[i].y);
      }
      ctx.strokeStyle = interpolateSnakeColor(u);
      ctx.lineWidth = Math.max(2, baseWidth * widthFactor);
      ctx.stroke();
    }

    // Subtle specular spine highlight
    const highlightEnd = Math.floor(spine.length * 0.85);
    if (highlightEnd > 1) {
      ctx.beginPath();
      ctx.moveTo(spine[0].x, spine[0].y);
      for (let i = 1; i <= highlightEnd; i++) {
        ctx.lineTo(spine[i].x, spine[i].y);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = Math.max(1.5, baseWidth * 0.2);
      ctx.stroke();
    }

    ctx.restore();
    drawSnakeHead(spine[0]);
  }

  function drawParticles() {
    if (state.particles.length === 0) return;

    ctx.save();
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const progress = p.life / p.maxLife;
      const alpha = Math.max(0, 1 - progress);
      const radius = Math.max(0.5, p.radius * (1 - progress * 0.65));

      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      if (p.shape === 'diamond') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.PI / 4 + progress * 2);
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawFloatingTexts() {
    if (state.floatingTexts.length === 0) return;

    const reduced = getReducedMotion();
    const fontSize = Math.round(Math.max(13, renderMetrics.cellSize * 0.62));
    ctx.save();
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      const progress = ft.life / ft.maxLife;
      const alpha = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.2) / 0.8);
      const scale = reduced
        ? 1
        : (progress < 0.18 ? 0.82 + (progress / 0.18) * 0.28 : 1.1 - progress * 0.12);

      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;

      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(5, 10, 24, 0.85)';
      ctx.strokeText(ft.text, 0, 0);

      if (!reduced) {
        ctx.shadowColor = ft.color;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawCollisionEffects() {
    if (state.shockwave) {
      const sw = state.shockwave;
      const progress = sw.life / sw.maxLife;
      const radius = renderMetrics.cellSize * (0.3 + progress * 2.1);

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.strokeStyle = '#ff2e63';
      ctx.lineWidth = Math.max(1.5, 4 * (1 - progress));
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (state.mode === 'gameover' && state.gameOverFade > 0) {
      const size = renderMetrics.cssSize;
      ctx.save();
      ctx.fillStyle = state.boardCleared
        ? `rgba(34, 255, 170, ${0.14 * state.gameOverFade})`
        : `rgba(255, 36, 86, ${0.18 * state.gameOverFade})`;
      ctx.fillRect(0, 0, size, size);

      const fadeGrad = ctx.createRadialGradient(
        size * 0.5, size * 0.5, size * 0.15,
        size * 0.5, size * 0.5, size * 0.72
      );
      fadeGrad.addColorStop(0, `rgba(6, 10, 22, ${0.18 * state.gameOverFade})`);
      fadeGrad.addColorStop(1, `rgba(4, 7, 16, ${0.52 * state.gameOverFade})`);
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
    }
  }

  function renderGame(accumulatorMs) {
    const { cssSize, dpr } = renderMetrics;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(boardCacheCanvas, 0, 0, cssSize, cssSize);

    let stepProgress = 1;
    if (state.mode === 'playing') {
      stepProgress = Math.min(1, (state.moveTimer + accumulatorMs) / getStepInterval());
    } else if (state.mode === 'paused') {
      stepProgress = Math.min(1, state.moveTimer / getStepInterval());
    }

    if (state.food) {
      drawApple(state.food.x, state.food.y, { isBonus: false });
    }
    if (state.bonusFood) {
      drawApple(state.bonusFood.x, state.bonusFood.y, {
        isBonus: true,
        remainingRatio: state.bonusFood.remainingMs / state.bonusFood.durationMs
      });
    }

    drawSnake(stepProgress);
    drawParticles();
    drawFloatingTexts();
    drawCollisionEffects();
  }

  return {
    resizeCanvas,
    renderGame
  };
}
