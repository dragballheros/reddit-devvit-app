import type { WelcomeEffectName } from '../shared/subreddit';

export const WELCOME_BURST_MS = 1600;

type Mode = 'burst' | 'ambient' | 'preview';

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  spin: number;
  hue: number;
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);

const spawn = (effect: WelcomeEffectName, width: number, height: number, mode: Mode): Particle => {
  const ambient = mode !== 'burst';
  if (effect === 'fire') {
    return {
      x: rand(0, width),
      y: height + rand(0, 18),
      vx: rand(-0.25, 0.25),
      vy: rand(ambient ? -0.7 : -1.8, ambient ? -0.25 : -0.7),
      size: rand(ambient ? 1.6 : 3.4, ambient ? 3.4 : 9),
      life: 0,
      maxLife: rand(40, ambient ? 90 : 70),
      spin: 0,
      hue: rand(18, 42),
    };
  }
  if (effect === 'water') {
    return {
      x: rand(0, width),
      y: rand(height * 0.35, height + 10),
      vx: rand(-0.15, 0.15),
      vy: rand(ambient ? -0.35 : -0.9, ambient ? -0.08 : -0.25),
      size: rand(ambient ? 2 : 3, ambient ? 5 : 9),
      life: 0,
      maxLife: rand(50, 110),
      spin: 0,
      hue: rand(190, 210),
    };
  }
  if (effect === 'petals') {
    return {
      x: rand(-10, width + 10),
      y: rand(-10, height * 0.85),
      vx: rand(ambient ? 0.15 : 0.6, ambient ? 0.7 : 1.8),
      vy: rand(ambient ? 0.25 : 0.5, ambient ? 0.7 : 1.4),
      size: rand(ambient ? 5 : 8, ambient ? 9 : 16),
      life: 0,
      maxLife: rand(70, 140),
      spin: rand(-0.08, 0.08),
      hue: rand(320, 350),
    };
  }
  if (effect === 'glass') {
    const angle = rand(0, Math.PI * 2);
    const speed = ambient ? rand(0.05, 0.2) : rand(0.8, 2.6);
    return {
      x: width / 2 + rand(-width * 0.2, width * 0.2),
      y: height / 2 + rand(-height * 0.2, height * 0.2),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: rand(ambient ? 3 : 8, ambient ? 7 : 18),
      life: 0,
      maxLife: rand(36, ambient ? 120 : 64),
      spin: rand(-0.12, 0.12),
      hue: rand(190, 220),
    };
  }
  return {
    x: rand(0, width),
    y: rand(0, height),
    vx: rand(-0.15, 0.15),
    vy: rand(-0.2, 0.05),
    size: rand(ambient ? 1.2 : 2.2, ambient ? 2.4 : 4.6),
    life: 0,
    maxLife: rand(24, ambient ? 70 : 48),
    spin: 0,
    hue: rand(42, 54),
  };
};

const countFor = (mode: Mode) => (mode === 'burst' ? 56 : mode === 'preview' ? 18 : 14);

export const startWelcomeEffect = (
  canvas: HTMLCanvasElement,
  effect: WelcomeEffectName,
  mode: Mode,
  onDone?: () => void,
) => {
  const context = canvas.getContext('2d');
  if (!context) {
    onDone?.();
    return () => undefined;
  }

  let frame = 0;
  let running = true;
  let started = performance.now();
  const particles: Particle[] = [];

  const resize = () => {
    const parent = canvas.parentElement;
    const width = Math.max(1, parent?.clientWidth ?? canvas.clientWidth);
    const height = Math.max(1, parent?.clientHeight ?? canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width, height };
  };

  let size = resize();

  const drawParticle = (particle: Particle) => {
    const fade = 1 - particle.life / particle.maxLife;
    context.save();
    context.translate(particle.x, particle.y);
    context.rotate(particle.spin * particle.life);
    context.globalAlpha = Math.max(0, fade) * (mode === 'ambient' ? 0.55 : 0.9);
    if (effect === 'fire') {
      context.fillStyle = `hsla(${particle.hue}, 100%, ${58 + fade * 18}%, 0.95)`;
      context.beginPath();
      context.ellipse(0, 0, particle.size * 0.45, particle.size, 0, 0, Math.PI * 2);
      context.fill();
    } else if (effect === 'water') {
      context.strokeStyle = `hsla(${particle.hue}, 90%, 78%, 0.9)`;
      context.lineWidth = 1.2;
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.stroke();
    } else if (effect === 'petals') {
      context.fillStyle = `hsla(${particle.hue}, 80%, 78%, 0.92)`;
      context.beginPath();
      context.ellipse(0, 0, particle.size * 0.45, particle.size, 0.6, 0, Math.PI * 2);
      context.fill();
    } else if (effect === 'glass') {
      context.fillStyle = `hsla(${particle.hue}, 40%, 92%, 0.55)`;
      context.strokeStyle = 'rgba(255,255,255,0.7)';
      context.beginPath();
      context.moveTo(0, -particle.size);
      context.lineTo(particle.size * 0.7, particle.size * 0.4);
      context.lineTo(-particle.size * 0.6, particle.size * 0.5);
      context.closePath();
      context.fill();
      context.stroke();
    } else {
      context.fillStyle = `hsla(${particle.hue}, 100%, 86%, 1)`;
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  };

  const paintWash = (progress: number) => {
    const { width, height } = size;
    if (effect === 'fire') {
      const glow = context.createLinearGradient(0, height, 0, height * (mode === 'burst' ? 0.15 : 0.55));
      glow.addColorStop(0, `rgba(255, 120, 32, ${mode === 'burst' ? 0.62 * (1 - progress * 0.25) : 0.16})`);
      glow.addColorStop(1, 'rgba(255, 80, 0, 0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
    } else if (effect === 'water') {
      context.strokeStyle = `rgba(140, 210, 255, ${mode === 'burst' ? 0.28 : 0.12})`;
      context.lineWidth = 1.5;
      const waveY = height * (mode === 'burst' ? 1 - progress : 0.82);
      context.beginPath();
      for (let x = 0; x <= width; x += 8) {
        const y = waveY + Math.sin(x / 18 + progress * 8) * (mode === 'burst' ? 10 : 4);
        if (x === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    } else if (effect === 'light' && mode === 'burst') {
      const x = width * (0.18 + progress * 0.64);
      const beam = context.createLinearGradient(x - 40, 0, x + 40, height);
      beam.addColorStop(0, 'rgba(255,255,255,0)');
      beam.addColorStop(0.5, 'rgba(255, 244, 210, 0.62)');
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = beam;
      context.fillRect(0, 0, width, height);
    } else if (effect === 'glass' && mode === 'burst' && progress < 0.18) {
      context.fillStyle = `rgba(255,255,255,${0.22 * (1 - progress / 0.18)})`;
      context.fillRect(0, 0, width, height);
    }
  };

  const tick = (now: number) => {
    if (!running) return;
    size = resize();
    const { width, height } = size;
    const elapsed = now - started;
    const progress = mode === 'burst' ? Math.min(1, elapsed / WELCOME_BURST_MS) : (elapsed % 2400) / 2400;
    context.clearRect(0, 0, width, height);
    paintWash(progress);

    const target = countFor(mode);
    while (particles.length < target) particles.push(spawn(effect, width, height, mode));

    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index]!;
      particle.life += 1;
      particle.x += particle.vx;
      particle.y += particle.vy;
      if (effect === 'fire') particle.vx += Math.sin((particle.life + particle.x) / 8) * 0.02;
      drawParticle(particle);
      const expired = particle.life >= particle.maxLife || particle.y < -24 || particle.y > height + 30 || particle.x < -30 || particle.x > width + 30;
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

  frame = requestAnimationFrame(tick);
  const onResize = () => {
    size = resize();
  };
  window.addEventListener('resize', onResize);

  return () => {
    running = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', onResize);
  };
};

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
