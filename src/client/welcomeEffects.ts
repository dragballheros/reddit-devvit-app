import type { WelcomeEffectName } from '../shared/subreddit';

export const WELCOME_BURST_MS = 2800;

type Mode = 'burst' | 'ambient' | 'preview';
type Layer = 'back' | 'mid' | 'front';

type Particle = {
  layer: Layer;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  spin: number;
  angle: number;
  tumble: number;
  hue: number;
  seed: number;
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

const budget = (mode: Mode) => {
  if (mode === 'burst') return { back: 28, mid: 36, front: 12 };
  if (mode === 'preview') return { back: 10, mid: 14, front: 5 };
  return { back: 12, mid: 16, front: 6 };
};

const drawPetal = (ctx: CanvasRenderingContext2D, size: number, hue: number) => {
  ctx.fillStyle = `hsla(${hue}, 82%, 78%, 0.94)`;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.9);
  ctx.bezierCurveTo(size * 0.78, size * 0.38, size * 0.66, -size * 0.5, 0, -size * 0.12);
  ctx.bezierCurveTo(-size * 0.66, -size * 0.5, -size * 0.78, size * 0.38, 0, size * 0.9);
  ctx.fill();
  ctx.fillStyle = `hsla(${hue - 10}, 74%, 64%, 0.5)`;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.12, size * 0.14, size * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
};

const drawFlameTongue = (
  ctx: CanvasRenderingContext2D,
  x: number,
  base: number,
  height: number,
  width: number,
  sway: number,
  alpha: number,
) => {
  const gradient = ctx.createLinearGradient(x, base, x + sway * 0.2, base - height);
  gradient.addColorStop(0, `rgba(255, 72, 8, ${alpha})`);
  gradient.addColorStop(0.38, `rgba(255, 148, 28, ${alpha * 0.92})`);
  gradient.addColorStop(0.78, `rgba(255, 214, 96, ${alpha * 0.45})`);
  gradient.addColorStop(1, 'rgba(255, 244, 196, 0)');
  ctx.fillStyle = gradient;
  const tipX = x + sway * 0.7;
  const tipY = base - height;
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.bezierCurveTo(x - width * 0.62, base - height * 0.08, x - width * 0.58, base - height * 0.42, x - width * 0.22, base - height * 0.68);
  ctx.bezierCurveTo(x - width * 0.08, base - height * 0.82, tipX - width * 0.06, tipY + height * 0.16, tipX, tipY);
  ctx.bezierCurveTo(tipX + width * 0.1, tipY + height * 0.18, x + width * 0.16, base - height * 0.78, x + width * 0.28, base - height * 0.64);
  ctx.bezierCurveTo(x + width * 0.6, base - height * 0.4, x + width * 0.64, base - height * 0.08, x, base);
  ctx.closePath();
  ctx.fill();
};

const drawCrack = (
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  width: number,
  height: number,
  progress: number,
  fade: number,
) => {
  const reach = 0.35 + 0.65 * easeOut(Math.min(1, progress * 3.2));
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const rays = 12;
  for (let ray = 0; ray < rays; ray += 1) {
    const angle = (ray / rays) * Math.PI * 2 + 0.18;
    const length = Math.min(width, height) * (0.55 + (ray % 3) * 0.18) * reach;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    let x = originX;
    let y = originY;
    for (let step = 1; step <= 4; step += 1) {
      const wobble = Math.sin(ray * 1.7 + step) * 10;
      x = originX + Math.cos(angle) * length * (step / 4) + Math.cos(angle + 1.2) * wobble;
      y = originY + Math.sin(angle) * length * (step / 4) + Math.sin(angle + 1.2) * wobble;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(12, 28, 58, ${0.7 * fade})`;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.96 * fade})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
};

const paintEdgeFrame = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
  alpha: number,
) => {
  const depth = Math.max(28, Math.min(width, height) * 0.16);
  const bands: Array<[number, number, number, number, number, number, number, number]> = [
    [0, 0, 0, depth, 0, 0, width, depth],
    [0, height, 0, height - depth, 0, height - depth, width, depth],
    [0, 0, depth, 0, 0, 0, depth, height],
    [width, 0, width - depth, 0, width - depth, 0, depth, height],
  ];
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of bands) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    gradient.addColorStop(0, color.replace('ALPHA', String(alpha)));
    gradient.addColorStop(1, color.replace('ALPHA', '0'));
    ctx.fillStyle = gradient;
    ctx.fillRect(rx, ry, rw, rh);
  }
};

export const startWelcomeEffect = (
  canvas: HTMLCanvasElement,
  effect: WelcomeEffectName,
  mode: Mode,
  onDone?: () => void,
) => {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) {
    onDone?.();
    return () => undefined;
  }

  let frame = 0;
  let running = true;
  let hidden = document.hidden;
  let started = performance.now();
  let pausedAt = 0;
  let seeded = false;
  const particles: Particle[] = [];
  const limits = budget(mode);

  const resize = () => {
    const parent = canvas.parentElement;
    const width = Math.max(1, parent?.clientWidth ?? canvas.clientWidth);
    const height = Math.max(1, parent?.clientHeight ?? canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.floor(width * dpr);
    const pixelHeight = Math.floor(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width, height };
  };

  let size = resize();
  let lastWidth = size.width;
  let lastHeight = size.height;

  const syncSize = () => {
    const parent = canvas.parentElement;
    const width = Math.max(1, parent?.clientWidth ?? canvas.clientWidth);
    const height = Math.max(1, parent?.clientHeight ?? canvas.clientHeight);
    if (width !== lastWidth || height !== lastHeight) {
      size = resize();
      lastWidth = size.width;
      lastHeight = size.height;
    }
    return size;
  };

  const spawn = (layer: Layer, spread: boolean): Particle => {
    const { width, height } = size;
    const depth = layer === 'front' ? 1.85 : layer === 'back' ? 0.62 : 1;
    const edgeBias = !spread || Math.random() < 0.45;
    const x = edgeBias
      ? (Math.random() < 0.5 ? rand(-16, width * 0.18) : rand(width * 0.82, width + 16))
      : rand(0, width);
    const y = spread ? rand(-12, height + 12) : rand(height * 0.7, height + 18);
    const base: Particle = {
      layer,
      x,
      y,
      vx: rand(-0.35, 0.35) * depth,
      vy: rand(-0.25, 0.35) * depth,
      size: rand(7, 15) * depth,
      life: spread ? rand(0, 24) : 0,
      maxLife: rand(80, 170),
      spin: rand(-0.05, 0.05),
      angle: rand(0, Math.PI * 2),
      tumble: rand(0, Math.PI * 2),
      hue: 0,
      seed: Math.random() * 100,
    };

    if (effect === 'fire') {
      return {
        ...base,
        x: rand(width * 0.02, width * 0.98),
        y: spread ? rand(height * 0.15, height + 10) : height + rand(0, 20),
        vx: rand(-0.45, 0.45) * depth,
        vy: rand(-2.8, -0.9) * depth,
        size: rand(3.5, 9) * depth,
        hue: rand(14, 44),
      };
    }
    if (effect === 'water') {
      return {
        ...base,
        x: edgeBias ? x : rand(0, width),
        y: rand(height * 0.2, height + 12),
        vx: rand(-0.25, 0.25),
        vy: rand(-1.35, -0.28) * depth,
        size: rand(4, 12) * depth,
        hue: rand(186, 208),
      };
    }
    if (effect === 'petals') {
      return {
        ...base,
        x: rand(-24, width + 24),
        y: spread ? rand(-20, height) : rand(-30, height * 0.2),
        vx: rand(0.25, 1.15) * depth,
        vy: rand(0.55, 1.35) * depth,
        size: rand(11, 22) * depth,
        hue: rand(328, 350),
        spin: rand(-0.05, 0.05),
      };
    }
    if (effect === 'glass') {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.7, 2.4) * depth;
      return {
        ...base,
        x: spread ? rand(0, width) : width * 0.5 + Math.cos(angle) * rand(0, 18),
        y: spread ? rand(0, height) : height * 0.48 + Math.sin(angle) * rand(0, 18),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: rand(12, 26) * depth,
        hue: rand(196, 220),
      };
    }
    return {
      ...base,
      x: rand(0, width),
      y: rand(0, height),
      vx: rand(-0.18, 0.18),
      vy: rand(-0.28, 0.1),
      size: rand(1.6, 3.6) * depth,
      hue: rand(42, 54),
    };
  };

  const paintAtmosphere = (progress: number, time: number) => {
    const { width, height } = size;
    const burst = mode === 'burst' ? easeOut(Math.min(1, progress * 1.35)) : mode === 'preview' ? 0.7 : 0.42;
    const fade = mode === 'burst' ? 1 - clamp01((progress - 0.72) / 0.28) : 1;
    context.save();
    context.globalCompositeOperation = 'lighter';

    if (effect === 'fire') {
      paintEdgeFrame(context, width, height, 'rgba(255, 92, 24, ALPHA)', 0.34 * burst * fade);
      const glow = context.createRadialGradient(width * 0.5, height, 8, width * 0.5, height * 0.82, height * 0.38);
      glow.addColorStop(0, `rgba(255, 118, 28, ${0.28 * burst * fade})`);
      glow.addColorStop(1, 'rgba(255, 60, 0, 0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      const bed = context.createLinearGradient(0, height, 0, height * (mode === 'burst' ? 0.52 : 0.82));
      bed.addColorStop(0, `rgba(255, 86, 12, ${0.22 * burst * fade})`);
      bed.addColorStop(0.55, `rgba(255, 140, 32, ${0.08 * burst * fade})`);
      bed.addColorStop(1, 'rgba(255, 80, 0, 0)');
      context.fillStyle = bed;
      context.fillRect(0, 0, width, height);
      const tongues = mode === 'ambient' ? 7 : 11;
      for (let index = 0; index < tongues; index += 1) {
        const phase = index * 1.37;
        const x = ((index + 0.5) / tongues) * width + Math.sin(time / 220 + phase) * 10;
        const sway = Math.sin(time / 150 + phase) * (mode === 'burst' ? 22 : 10);
        const reach = 0.62 + ((index * 5) % 7) * 0.05;
        const flameHeight = (mode === 'burst' ? height * 0.42 : height * 0.18) * reach * Math.max(burst, 0.5) * fade;
        const tongueWidth = (width / tongues) * (1.35 + (index % 2) * 0.12);
        drawFlameTongue(context, x, height + 12, flameHeight, tongueWidth, sway, (mode === 'burst' ? 0.72 : 0.32) * fade);
        drawFlameTongue(context, x + sway * 0.08, height + 12, flameHeight * 0.58, tongueWidth * 0.42, sway * 0.3, (mode === 'burst' ? 0.55 : 0.22) * fade);
      }
      const sideCount = mode === 'ambient' ? 3 : 5;
      for (let index = 0; index < sideCount; index += 1) {
        const y = height * (0.28 + index * 0.14);
        const lick = (mode === 'burst' ? 54 : 22) * Math.max(burst, 0.45) * fade;
        drawFlameTongue(context, 8, y + lick, lick, 28, Math.sin(time / 180 + index) * 10, 0.34 * fade);
        drawFlameTongue(context, width - 8, y + lick, lick, 28, Math.sin(time / 190 + index) * -10, 0.34 * fade);
      }
    } else if (effect === 'water') {
      paintEdgeFrame(context, width, height, 'rgba(64, 170, 230, ALPHA)', 0.26 * burst * fade);
      const wash = context.createLinearGradient(0, 0, 0, height);
      wash.addColorStop(0, `rgba(40, 120, 190, ${0.08 * burst * fade})`);
      wash.addColorStop(1, `rgba(20, 80, 140, ${0.22 * burst * fade})`);
      context.fillStyle = wash;
      context.fillRect(0, 0, width, height);
      for (let index = 0; index < 8; index += 1) {
        const cx = width * (0.08 + index * 0.12) + Math.sin(time / 480 + index) * 22;
        const cy = height * (0.18 + (index % 4) * 0.18) + Math.cos(time / 620 + index) * 12;
        const caustic = context.createRadialGradient(cx, cy, 2, cx, cy, 58);
        caustic.addColorStop(0, `rgba(186, 236, 255, ${0.28 * burst * fade})`);
        caustic.addColorStop(1, 'rgba(40, 120, 180, 0)');
        context.fillStyle = caustic;
        context.fillRect(cx - 62, cy - 62, 124, 124);
      }
      for (let ribbon = 0; ribbon < 3; ribbon += 1) {
        const drift = time / 420 + ribbon * 1.4;
        context.strokeStyle = `rgba(170, 226, 255, ${(mode === 'burst' ? 0.34 : 0.16) * fade})`;
        context.lineWidth = 10 - ribbon * 2;
        context.beginPath();
        context.moveTo(-20, height * (0.22 + ribbon * 0.18) + Math.sin(drift) * 18);
        context.bezierCurveTo(
          width * 0.28,
          height * (0.08 + ribbon * 0.2) + Math.cos(drift) * 26,
          width * 0.62,
          height * (0.42 + ribbon * 0.16) + Math.sin(drift + 1) * 22,
          width + 20,
          height * (0.18 + ribbon * 0.22) + Math.cos(drift + 0.6) * 16,
        );
        context.stroke();
      }
      if (mode !== 'ambient') {
        const waveY = height * (1 - easeOut(Math.min(1, progress * 1.15)));
        context.beginPath();
        context.moveTo(0, height);
        for (let x = 0; x <= width; x += 8) {
          const y = waveY + Math.sin(x / 16 + time / 120) * 16 + Math.sin(x / 7 + time / 90) * 5;
          context.lineTo(x, y);
        }
        context.lineTo(width, height);
        context.closePath();
        const body = context.createLinearGradient(0, waveY, 0, height);
        body.addColorStop(0, `rgba(150, 220, 255, ${0.28 * fade})`);
        body.addColorStop(1, `rgba(20, 80, 150, ${0.42 * fade})`);
        context.fillStyle = body;
        context.fill();
        context.strokeStyle = `rgba(220, 246, 255, ${0.78 * (1 - progress * 0.3) * fade})`;
        context.lineWidth = 2.5;
        context.beginPath();
        for (let x = 0; x <= width; x += 8) {
          const y = waveY + Math.sin(x / 16 + time / 120) * 16 + Math.sin(x / 7 + time / 90) * 5;
          if (x === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
      }
    } else if (effect === 'light') {
      paintEdgeFrame(context, width, height, 'rgba(255, 226, 160, ALPHA)', 0.22 * burst * fade);
      const x = width * (mode === 'burst' ? easeOut(progress) : 0.5 + Math.sin(time / 900) * 0.28);
      const beam = context.createLinearGradient(x - 70, 0, x + 70, 0);
      beam.addColorStop(0, 'rgba(255,255,255,0)');
      beam.addColorStop(0.5, `rgba(255, 244, 214, ${(mode === 'burst' ? 0.42 : 0.14) * fade})`);
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = beam;
      context.fillRect(0, 0, width, height);
      const core = context.createRadialGradient(x, height * 0.48, 4, x, height * 0.48, 120);
      core.addColorStop(0, `rgba(255, 250, 230, ${(mode === 'burst' ? 0.46 : 0.16) * fade})`);
      core.addColorStop(1, 'rgba(255, 220, 140, 0)');
      context.fillStyle = core;
      context.fillRect(x - 130, height * 0.28, 260, height * 0.4);
      for (let flare = 0; flare < 6; flare += 1) {
        const fx = x + (flare - 2.5) * 26;
        const fy = height * (0.22 + (flare % 4) * 0.16);
        const glow = context.createRadialGradient(fx, fy, 1, fx, fy, 18 + flare * 3);
        glow.addColorStop(0, `rgba(255, 250, 230, ${0.62 * fade})`);
        glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
        context.fillStyle = glow;
        context.fillRect(fx - 28, fy - 28, 56, 56);
      }
    } else if (effect === 'glass') {
      paintEdgeFrame(context, width, height, 'rgba(186, 220, 255, ALPHA)', 0.3 * burst * fade);
      const shineX = width * (mode === 'burst' ? easeOut(progress) : 0.35 + Math.sin(time / 1100) * 0.2);
      const shine = context.createLinearGradient(shineX - 50, 0, shineX + 80, height);
      shine.addColorStop(0, 'rgba(255,255,255,0)');
      shine.addColorStop(0.5, `rgba(230, 244, 255, ${(mode === 'burst' ? 0.22 : 0.08) * fade})`);
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = shine;
      context.fillRect(0, 0, width, height);
      if (mode === 'burst' && progress < 0.28) {
        context.fillStyle = `rgba(220, 240, 255, ${0.12 * (1 - progress / 0.28)})`;
        context.fillRect(0, 0, width, height);
      }
      if (mode !== 'ambient') {
        context.save();
        context.globalCompositeOperation = 'source-over';
        drawCrack(context, width * 0.5, height * 0.48, width, height, progress, fade);
        context.restore();
      }
    } else if (effect === 'petals') {
      paintEdgeFrame(context, width, height, 'rgba(255, 170, 200, ALPHA)', 0.2 * burst * fade);
      const sun = context.createRadialGradient(width * 0.84, height * 0.08, 2, width * 0.84, height * 0.08, 90);
      sun.addColorStop(0, `rgba(255, 214, 230, ${0.34 * burst * fade})`);
      sun.addColorStop(1, 'rgba(255, 180, 210, 0)');
      context.fillStyle = sun;
      context.fillRect(0, 0, width, height);
    }

    context.restore();
  };

  const drawParticle = (particle: Particle, time: number) => {
    const fade = Math.max(0, 1 - particle.life / particle.maxLife);
    const depthAlpha = particle.layer === 'front' ? 0.5 : particle.layer === 'back' ? 0.72 : 0.95;
    context.save();
    context.translate(particle.x, particle.y);
    context.rotate(particle.angle);
    context.globalAlpha = fade * depthAlpha * (mode === 'ambient' ? 0.78 : 1);
    context.globalCompositeOperation = particle.layer === 'front' || effect === 'light' || effect === 'fire' ? 'lighter' : 'source-over';

    if (particle.layer === 'front' && effect !== 'petals' && effect !== 'glass') {
      context.fillStyle = 'rgba(255,255,255,0.1)';
      context.beginPath();
      context.arc(0, 0, particle.size * 0.7, 0, Math.PI * 2);
      context.fill();
    }

    if (effect === 'fire') {
      const ember = context.createRadialGradient(0, 0, 0, 0, 0, particle.size);
      ember.addColorStop(0, `hsla(${particle.hue + 8}, 100%, 86%, 0.95)`);
      ember.addColorStop(0.45, `hsla(${particle.hue}, 100%, 58%, 0.7)`);
      ember.addColorStop(1, 'rgba(255, 80, 0, 0)');
      context.fillStyle = ember;
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.fill();
    } else if (effect === 'water') {
      context.strokeStyle = `hsla(${particle.hue}, 92%, 84%, 0.95)`;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = 'rgba(255,255,255,0.62)';
      context.beginPath();
      context.arc(-particle.size * 0.28, -particle.size * 0.28, Math.max(1.2, particle.size * 0.2), 0, Math.PI * 2);
      context.fill();
    } else if (effect === 'petals') {
      const tumble = Math.cos(particle.tumble + time / 260);
      context.scale(Math.max(0.2, Math.abs(tumble)), 1);
      drawPetal(context, particle.size, particle.hue);
    } else if (effect === 'glass') {
      const shard = context.createLinearGradient(-particle.size, -particle.size, particle.size, particle.size);
      shard.addColorStop(0, 'rgba(255,255,255,0.82)');
      shard.addColorStop(0.45, 'rgba(176, 214, 255, 0.34)');
      shard.addColorStop(1, 'rgba(255,255,255,0.1)');
      context.fillStyle = shard;
      context.strokeStyle = 'rgba(255,255,255,0.88)';
      context.lineWidth = 1.2;
      context.beginPath();
      context.moveTo(0, -particle.size);
      context.lineTo(particle.size * 0.74, particle.size * 0.18);
      context.lineTo(particle.size * 0.12, particle.size * 0.72);
      context.lineTo(-particle.size * 0.68, particle.size * 0.3);
      context.closePath();
      context.fill();
      context.stroke();
    } else {
      context.strokeStyle = `hsla(${particle.hue}, 100%, 88%, 0.95)`;
      context.fillStyle = `hsla(${particle.hue}, 100%, 94%, 0.95)`;
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.moveTo(-particle.size * 2.6, 0);
      context.lineTo(particle.size * 2.6, 0);
      context.moveTo(0, -particle.size * 2.6);
      context.lineTo(0, particle.size * 2.6);
      context.stroke();
    }
    context.restore();
  };

  const fillLayer = (layer: Layer, count: number, spread: boolean) => {
    let present = particles.filter((particle) => particle.layer === layer).length;
    while (present < count) {
      particles.push(spawn(layer, spread));
      present += 1;
    }
  };

  const tick = (now: number) => {
    if (!running) return;
    if (hidden) {
      frame = requestAnimationFrame(tick);
      return;
    }
    size = syncSize();
    const { width, height } = size;
    const elapsed = now - started;
    const progress = mode === 'burst' ? Math.min(1, elapsed / WELCOME_BURST_MS) : (elapsed % 3200) / 3200;
    context.clearRect(0, 0, width, height);
    paintAtmosphere(progress, elapsed);

    const spread = !seeded;
    fillLayer('back', limits.back, spread);
    fillLayer('mid', limits.mid, spread);
    fillLayer('front', limits.front, spread);
    seeded = true;

    const wind = Math.sin(elapsed / 700) * 0.18;
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index]!;
      particle.life += 1;
      particle.vx += wind * (particle.layer === 'front' ? 0.04 : 0.02);
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.angle += particle.spin;
      particle.tumble += 0.045;
      if (effect === 'fire') particle.vx += Math.sin((particle.life + particle.seed) / 9) * 0.035;
      if (effect === 'petals') particle.vx += Math.sin(particle.life / 16 + particle.seed) * 0.025;
      drawParticle(particle, elapsed);
      const expired =
        particle.life >= particle.maxLife ||
        particle.y < -60 ||
        particle.y > height + 60 ||
        particle.x < -60 ||
        particle.x > width + 60;
      if (expired) particles.splice(index, 1);
    }

    if (mode === 'burst' && elapsed >= WELCOME_BURST_MS) {
      running = false;
      context.clearRect(0, 0, width, height);
      onDone?.();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  const onVisibility = () => {
    hidden = document.hidden;
    if (hidden) pausedAt = performance.now();
    else if (pausedAt) {
      started += performance.now() - pausedAt;
      pausedAt = 0;
    }
  };

  frame = requestAnimationFrame(tick);
  const onResize = () => {
    size = resize();
    lastWidth = size.width;
    lastHeight = size.height;
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    running = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
  };
};

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
