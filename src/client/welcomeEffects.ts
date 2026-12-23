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

const budget = (mode: Mode) => {
  if (mode === 'burst') return { back: 18, mid: 28, front: 10 };
  if (mode === 'preview') return { back: 6, mid: 10, front: 4 };
  return { back: 8, mid: 10, front: 4 };
};

const edgePoint = (width: number, height: number) => {
  const side = Math.floor(Math.random() * 4);
  if (side === 0) return { x: rand(0, width), y: rand(-20, height * 0.16) };
  if (side === 1) return { x: rand(0, width), y: rand(height * 0.84, height + 20) };
  if (side === 2) return { x: rand(-20, width * 0.16), y: rand(0, height) };
  return { x: rand(width * 0.84, width + 20), y: rand(0, height) };
};

const spawn = (effect: WelcomeEffectName, width: number, height: number, mode: Mode, layer: Layer): Particle => {
  const depth = layer === 'front' ? 1.7 : layer === 'back' ? 0.55 : 1;
  const edge = edgePoint(width, height);
  const base: Particle = {
    layer,
    x: edge.x,
    y: edge.y,
    vx: rand(-0.3, 0.3) * depth,
    vy: rand(-0.2, 0.4) * depth,
    size: rand(6, 14) * depth,
    life: 0,
    maxLife: rand(70, 150),
    spin: rand(-0.04, 0.04),
    angle: rand(0, Math.PI * 2),
    tumble: rand(0, Math.PI * 2),
    hue: 0,
    seed: Math.random() * 100,
  };

  if (effect === 'fire') {
    return {
      ...base,
      x: rand(width * 0.04, width * 0.96),
      y: height + rand(0, 24),
      vx: rand(-0.35, 0.35) * depth,
      vy: rand(-2.4, -0.8) * depth,
      size: rand(3, 8) * depth,
      hue: rand(16, 42),
    };
  }
  if (effect === 'water') {
    return {
      ...base,
      x: layer === 'front' ? (Math.random() < 0.5 ? rand(0, width * 0.18) : rand(width * 0.82, width)) : rand(0, width),
      y: rand(height * 0.45, height + 16),
      vx: rand(-0.2, 0.2),
      vy: rand(-1.1, -0.25) * depth,
      size: rand(3, 9) * depth,
      hue: rand(188, 206),
    };
  }
  if (effect === 'petals') {
    return {
      ...base,
      x: rand(-30, width + 30),
      y: rand(-20, height * 0.9),
      vx: rand(0.35, 1.3) * depth,
      vy: rand(0.45, 1.15) * depth,
      size: rand(7, 16) * depth,
      hue: rand(328, 348),
      spin: rand(-0.06, 0.06),
    };
  }
  if (effect === 'glass') {
    const fromLeft = Math.random() < 0.5;
    return {
      ...base,
      x: fromLeft ? rand(-10, width * 0.2) : rand(width * 0.8, width + 10),
      y: rand(height * 0.1, height * 0.9),
      vx: (fromLeft ? 1 : -1) * rand(0.4, 1.6) * depth,
      vy: rand(-0.8, 0.8) * depth,
      size: rand(8, 18) * depth,
      hue: rand(196, 220),
    };
  }
  return {
    ...base,
    x: rand(0, width),
    y: rand(0, height),
    vx: rand(-0.15, 0.15),
    vy: rand(-0.25, 0.08),
    size: rand(1.4, 3.2) * depth,
    hue: rand(44, 52),
  };
};

const drawPetal = (ctx: CanvasRenderingContext2D, size: number, hue: number) => {
  ctx.fillStyle = `hsla(${hue}, 78%, 78%, 0.92)`;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.85);
  ctx.bezierCurveTo(size * 0.72, size * 0.35, size * 0.62, -size * 0.45, 0, -size * 0.08);
  ctx.bezierCurveTo(-size * 0.62, -size * 0.45, -size * 0.72, size * 0.35, 0, size * 0.85);
  ctx.fill();
  ctx.fillStyle = `hsla(${hue - 8}, 70%, 62%, 0.55)`;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.15, size * 0.12, size * 0.42, 0, 0, Math.PI * 2);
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
  gradient.addColorStop(0, `rgba(255, 92, 16, ${alpha})`);
  gradient.addColorStop(0.45, `rgba(255, 168, 48, ${alpha * 0.85})`);
  gradient.addColorStop(1, `rgba(255, 236, 170, 0)`);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(x - width * 0.5, base);
  ctx.bezierCurveTo(x - width * 0.45, base - height * 0.35, x + sway - width * 0.1, base - height * 0.7, x + sway * 0.25, base - height);
  ctx.bezierCurveTo(x + sway + width * 0.15, base - height * 0.62, x + width * 0.48, base - height * 0.28, x + width * 0.5, base);
  ctx.closePath();
  ctx.fill();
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

  const paintAtmosphere = (progress: number, time: number) => {
    const { width, height } = size;
    const burst = mode === 'burst' ? easeOut(Math.min(1, progress * 1.4)) : 0.35;
    context.save();
    context.globalCompositeOperation = 'lighter';

    if (effect === 'fire') {
      const glow = context.createRadialGradient(width * 0.5, height, 8, width * 0.5, height, height * 0.38);
      glow.addColorStop(0, `rgba(255, 120, 32, ${0.38 * burst})`);
      glow.addColorStop(1, 'rgba(255, 60, 0, 0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      const tongues = mode === 'ambient' ? 5 : 9;
      for (let index = 0; index < tongues; index += 1) {
        const x = ((index + 0.5) / tongues) * width;
        const sway = Math.sin(time / 180 + index) * (mode === 'burst' ? 16 : 8);
        const flameHeight = (mode === 'burst' ? height * 0.34 : height * 0.14) * (0.75 + (index % 3) * 0.18) * Math.max(burst, 0.35);
        drawFlameTongue(context, x, height + 4, flameHeight, width / tongues * 1.05, sway, mode === 'burst' ? 0.72 : 0.28);
      }
      context.globalAlpha = 0.08;
      context.strokeStyle = 'rgba(255, 190, 90, 0.8)';
      for (let band = 0; band < 4; band += 1) {
        const y = height * (0.55 + band * 0.1);
        context.beginPath();
        for (let x = 0; x <= width; x += 10) {
          const wave = y + Math.sin(x / 16 + time / 140 + band) * 3;
          if (x === 0) context.moveTo(x, wave);
          else context.lineTo(x, wave);
        }
        context.stroke();
      }
    } else if (effect === 'water') {
      for (let index = 0; index < 5; index += 1) {
        const cx = width * (0.15 + index * 0.18) + Math.sin(time / 500 + index) * 18;
        const cy = height * (0.25 + (index % 3) * 0.18);
        const caustic = context.createRadialGradient(cx, cy, 2, cx, cy, 46);
        caustic.addColorStop(0, `rgba(170, 230, 255, ${0.16 * burst})`);
        caustic.addColorStop(1, 'rgba(40, 120, 180, 0)');
        context.fillStyle = caustic;
        context.fillRect(cx - 50, cy - 50, 100, 100);
      }
      if (mode === 'burst') {
        const waveY = height * (1 - easeOut(progress));
        context.strokeStyle = `rgba(190, 235, 255, ${0.45 * (1 - progress * 0.4)})`;
        context.lineWidth = 2;
        context.beginPath();
        for (let x = 0; x <= width; x += 8) {
          const y = waveY + Math.sin(x / 14 + time / 120) * 12;
          if (x === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
      }
    } else if (effect === 'light') {
      const x = width * (mode === 'burst' ? easeOut(progress) : 0.5 + Math.sin(time / 900) * 0.2);
      const beam = context.createLinearGradient(x - 36, 0, x + 36, 0);
      beam.addColorStop(0, 'rgba(255,255,255,0)');
      beam.addColorStop(0.5, `rgba(255, 244, 214, ${mode === 'burst' ? 0.34 : 0.1})`);
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = beam;
      context.fillRect(0, 0, width, height);
      if (mode === 'burst') {
        for (let flare = 0; flare < 4; flare += 1) {
          const fx = x + (flare - 1.5) * 28;
          const fy = height * (0.28 + flare * 0.12);
          const glow = context.createRadialGradient(fx, fy, 1, fx, fy, 16 + flare * 4);
          glow.addColorStop(0, 'rgba(255, 250, 230, 0.55)');
          glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
          context.fillStyle = glow;
          context.fillRect(fx - 24, fy - 24, 48, 48);
        }
      }
    } else if (effect === 'glass' && mode === 'burst' && progress < 0.22) {
      context.fillStyle = `rgba(220, 240, 255, ${0.18 * (1 - progress / 0.22)})`;
      context.fillRect(0, 0, width, height);
    } else if (effect === 'petals') {
      const sun = context.createRadialGradient(width * 0.82, height * 0.06, 2, width * 0.82, height * 0.06, 54);
      sun.addColorStop(0, `rgba(255, 214, 230, ${0.22 * burst})`);
      sun.addColorStop(1, 'rgba(255, 180, 210, 0)');
      context.fillStyle = sun;
      context.fillRect(0, 0, width, height);
    }

    context.restore();
  };

  const drawParticle = (particle: Particle, time: number) => {
    const fade = Math.max(0, 1 - particle.life / particle.maxLife);
    const depthAlpha = particle.layer === 'front' ? 0.42 : particle.layer === 'back' ? 0.7 : 0.9;
    context.save();
    context.translate(particle.x, particle.y);
    context.rotate(particle.angle);
    context.globalAlpha = fade * depthAlpha * (mode === 'ambient' ? 0.7 : 1);
    context.globalCompositeOperation = particle.layer === 'front' ? 'lighter' : 'source-over';

    if (particle.layer === 'front') {
      context.filter = 'blur(1.4px)';
    }

    if (effect === 'fire') {
      context.fillStyle = `hsla(${particle.hue}, 100%, ${62 + fade * 16}%, 0.95)`;
      context.beginPath();
      context.ellipse(0, 0, particle.size * 0.35, particle.size, 0, 0, Math.PI * 2);
      context.fill();
    } else if (effect === 'water') {
      context.strokeStyle = `hsla(${particle.hue}, 90%, 82%, 0.95)`;
      context.lineWidth = 1.3;
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = 'rgba(255,255,255,0.55)';
      context.beginPath();
      context.arc(-particle.size * 0.28, -particle.size * 0.28, Math.max(1, particle.size * 0.18), 0, Math.PI * 2);
      context.fill();
    } else if (effect === 'petals') {
      const tumble = Math.cos(particle.tumble + time / 280);
      context.scale(Math.max(0.18, Math.abs(tumble)), 1);
      drawPetal(context, particle.size, particle.hue);
    } else if (effect === 'glass') {
      const shard = context.createLinearGradient(-particle.size, -particle.size, particle.size, particle.size);
      shard.addColorStop(0, 'rgba(255,255,255,0.72)');
      shard.addColorStop(0.45, 'rgba(170, 210, 255, 0.28)');
      shard.addColorStop(1, 'rgba(255,255,255,0.08)');
      context.fillStyle = shard;
      context.strokeStyle = 'rgba(255,255,255,0.8)';
      context.beginPath();
      context.moveTo(0, -particle.size);
      context.lineTo(particle.size * 0.72, particle.size * 0.2);
      context.lineTo(particle.size * 0.1, particle.size * 0.7);
      context.lineTo(-particle.size * 0.66, particle.size * 0.28);
      context.closePath();
      context.fill();
      context.stroke();
    } else {
      context.strokeStyle = `hsla(${particle.hue}, 100%, 88%, 0.95)`;
      context.fillStyle = `hsla(${particle.hue}, 100%, 92%, 0.95)`;
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.moveTo(-particle.size * 2.2, 0);
      context.lineTo(particle.size * 2.2, 0);
      context.moveTo(0, -particle.size * 2.2);
      context.lineTo(0, particle.size * 2.2);
      context.stroke();
    }
    context.restore();
  };

  const fillLayer = (layer: Layer, count: number) => {
    const { width, height } = size;
    let present = particles.filter((particle) => particle.layer === layer).length;
    while (present < count) {
      particles.push(spawn(effect, width, height, mode, layer));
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

    fillLayer('back', limits.back);
    fillLayer('mid', limits.mid);
    fillLayer('front', limits.front);

    const wind = Math.sin(elapsed / 700) * 0.18;
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index]!;
      particle.life += 1;
      particle.vx += wind * (particle.layer === 'front' ? 0.04 : 0.02);
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.angle += particle.spin;
      particle.tumble += 0.045;
      if (effect === 'fire') particle.vx += Math.sin((particle.life + particle.seed) / 9) * 0.03;
      if (effect === 'petals') particle.vx += Math.sin(particle.life / 16 + particle.seed) * 0.02;
      drawParticle(particle, elapsed);
      const expired =
        particle.life >= particle.maxLife ||
        particle.y < -50 ||
        particle.y > height + 50 ||
        particle.x < -50 ||
        particle.x > width + 50;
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
