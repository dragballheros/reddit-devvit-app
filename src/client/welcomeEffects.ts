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
  const gradient = ctx.createLinearGradient(x, base, x, base - height);
  gradient.addColorStop(0, `rgba(255, 78, 12, ${alpha})`);
  gradient.addColorStop(0.42, `rgba(255, 156, 36, ${alpha * 0.9})`);
  gradient.addColorStop(1, 'rgba(255, 236, 170, 0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(x - width * 0.5, base);
  ctx.bezierCurveTo(x - width * 0.42, base - height * 0.38, x + sway - width * 0.12, base - height * 0.72, x + sway * 0.3, base - height);
  ctx.bezierCurveTo(x + sway + width * 0.18, base - height * 0.64, x + width * 0.46, base - height * 0.3, x + width * 0.5, base);
  ctx.closePath();
  ctx.fill();
};

const paintEdgeFrame = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
  alpha: number,
) => {
  const depth = Math.max(28, Math.min(width, height) * 0.16);
  const edges: Array<[number, number, number, number]> = [
    [0, 0, 0, depth],
    [0, height, 0, height - depth],
    [0, 0, depth, 0],
    [width, 0, width - depth, 0],
  ];
  for (const [x0, y0, x1, y1] of edges) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    gradient.addColorStop(0, color.replace('ALPHA', String(alpha)));
    gradient.addColorStop(1, color.replace('ALPHA', '0'));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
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
      const fromLeft = Math.random() < 0.5;
      return {
        ...base,
        x: spread ? rand(0, width) : fromLeft ? rand(-12, width * 0.22) : rand(width * 0.78, width + 12),
        y: rand(height * 0.06, height * 0.94),
        vx: (fromLeft ? 1 : -1) * rand(0.55, 1.9) * depth,
        vy: rand(-0.9, 0.9) * depth,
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
      paintEdgeFrame(context, width, height, 'rgba(255, 92, 24, ALPHA)', 0.28 * burst * fade);
      const glow = context.createRadialGradient(width * 0.5, height, 10, width * 0.5, height * 0.55, height * 0.72);
      glow.addColorStop(0, `rgba(255, 118, 28, ${0.55 * burst * fade})`);
      glow.addColorStop(1, 'rgba(255, 60, 0, 0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      const tongues = mode === 'ambient' ? 7 : 12;
      for (let index = 0; index < tongues; index += 1) {
        const x = ((index + 0.5) / tongues) * width;
        const sway = Math.sin(time / 160 + index) * (mode === 'burst' ? 18 : 8);
        const flameHeight = (mode === 'burst' ? height * 0.46 : height * 0.18) * (0.72 + (index % 3) * 0.16) * Math.max(burst, 0.4) * fade;
        drawFlameTongue(context, x, height + 6, flameHeight, (width / tongues) * 1.15, sway, (mode === 'burst' ? 0.82 : 0.34) * fade);
      }
      context.globalAlpha = 0.12 * fade;
      context.strokeStyle = 'rgba(255, 196, 96, 0.9)';
      for (let band = 0; band < 5; band += 1) {
        const y = height * (0.42 + band * 0.1);
        context.beginPath();
        for (let x = 0; x <= width; x += 8) {
          const wave = y + Math.sin(x / 14 + time / 130 + band) * 4;
          if (x === 0) context.moveTo(x, wave);
          else context.lineTo(x, wave);
        }
        context.stroke();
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
      if (mode !== 'ambient') {
        const waveY = height * (1 - easeOut(progress));
        context.strokeStyle = `rgba(206, 242, 255, ${0.7 * (1 - progress * 0.35) * fade})`;
        context.lineWidth = 3;
        context.beginPath();
        for (let x = 0; x <= width; x += 6) {
          const y = waveY + Math.sin(x / 13 + time / 110) * 14;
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
      const streak = context.createLinearGradient(x - 140, height * 0.5, x + 140, height * 0.5);
      streak.addColorStop(0, 'rgba(255,255,255,0)');
      streak.addColorStop(0.5, `rgba(255, 236, 190, ${(mode === 'burst' ? 0.28 : 0.08) * fade})`);
      streak.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = streak;
      context.fillRect(0, height * 0.42, width, height * 0.16);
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
        context.fillStyle = `rgba(220, 240, 255, ${0.2 * (1 - progress / 0.28)})`;
        context.fillRect(0, 0, width, height);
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

    if (particle.layer === 'front') {
      const glow = context.createRadialGradient(0, 0, 0, 0, 0, particle.size * 1.8);
      glow.addColorStop(0, 'rgba(255,255,255,0.28)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(0, 0, particle.size * 1.8, 0, Math.PI * 2);
      context.fill();
    }

    if (effect === 'fire') {
      context.fillStyle = `hsla(${particle.hue}, 100%, ${64 + fade * 18}%, 0.95)`;
      context.beginPath();
      context.ellipse(0, 0, particle.size * 0.38, particle.size, 0, 0, Math.PI * 2);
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
    size = resize();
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
