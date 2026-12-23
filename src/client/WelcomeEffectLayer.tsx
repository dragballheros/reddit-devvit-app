import { useEffect, useRef } from 'react';
import type { WelcomeEffectName } from '../shared/subreddit';
import { startWelcomeEffect } from './welcomeEffects';

type WelcomeEffectLayerProps = {
  effect: WelcomeEffectName;
  mode: 'burst' | 'ambient' | 'preview';
  className?: string;
  onDone?: () => void;
};

export const WelcomeEffectLayer = ({ effect, mode, className, onDone }: WelcomeEffectLayerProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return startWelcomeEffect(canvas, effect, mode, () => onDoneRef.current?.());
  }, [effect, mode]);

  return (
    <div className={className} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
};
