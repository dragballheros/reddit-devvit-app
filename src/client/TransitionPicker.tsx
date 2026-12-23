import { useEffect, useState } from 'react';
import {
  resolveWelcomeEffect,
  type WelcomeEffectName,
  type WelcomeTransition,
} from '../shared/subreddit';
import { WelcomeEffectLayer } from './WelcomeEffectLayer';
import { prefersReducedMotion, WELCOME_BURST_MS } from './welcomeEffects';

const OPTIONS: Array<{ id: WelcomeTransition; label: string; detail: string }> = [
  { id: 'default', label: 'Default', detail: 'Current fade' },
  { id: 'fire', label: 'Fire', detail: 'Embers and glow' },
  { id: 'water', label: 'Water', detail: 'Ripples and bubbles' },
  { id: 'petals', label: 'Petals', detail: 'Petals across the card' },
  { id: 'glass', label: 'Glass', detail: 'Soft shatter' },
  { id: 'light', label: 'Light', detail: 'Sweep and sparkles' },
  { id: 'random', label: 'Random', detail: 'A new effect each time' },
];

const previewEffect = (transition: WelcomeTransition): WelcomeEffectName | 'default' =>
  transition === 'random' ? 'light' : resolveWelcomeEffect(transition);

export const TransitionPicker = ({
  value,
  loop,
  gifUrl,
  onChange,
  onLoopChange,
}: {
  value: WelcomeTransition;
  loop: boolean;
  gifUrl?: string;
  onChange: (value: WelcomeTransition) => void;
  onLoopChange: (value: boolean) => void;
}) => {
  const [previewing, setPreviewing] = useState(false);
  const [previewEffectName, setPreviewEffectName] = useState<WelcomeEffectName | 'default'>('default');
  const reduced = prefersReducedMotion();

  useEffect(() => {
    if (!previewing) return;
    const timer = window.setTimeout(() => setPreviewing(false), reduced || previewEffectName === 'default' ? 900 : WELCOME_BURST_MS + 700);
    return () => window.clearTimeout(timer);
  }, [previewing, previewEffectName, reduced]);

  return (
    <div className="effect-picker">
      <div className="effect-grid" role="listbox" aria-label="Welcome transition">
        {OPTIONS.map((option) => {
          const effect = previewEffect(option.id);
          const selected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={selected}
              className={`effect-tile${selected ? ' effect-tile--selected' : ''}`}
              onClick={() => onChange(option.id)}
            >
              <span className={`effect-tile__stage effect-tile__stage--${option.id}`}>
                {effect === 'default' || reduced ? <span className="effect-tile__fade" /> : <WelcomeEffectLayer effect={effect} mode="preview" className="effect-tile__canvas" />}
              </span>
              <strong>{option.label}</strong>
              <small>{option.detail}</small>
            </button>
          );
        })}
      </div>
      <div className="effect-picker__actions">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setPreviewEffectName(resolveWelcomeEffect(value));
            setPreviewing(true);
          }}
        >
          Preview
        </button>
        <label className="effect-loop">
          <input type="checkbox" checked={loop} onChange={(event) => onLoopChange(event.target.checked)} />
          Keep a light effect on the menu
        </label>
      </div>
      <p className="hint">The burst plays over the welcome GIF as the menu appears. The menu loop is optional and stays behind the buttons. Reduced motion uses a simple fade.</p>
      {previewing && (
        <div className="effect-preview" role="dialog" aria-label="Transition preview">
          <div className="effect-preview__plate">
            {gifUrl ? <img src={gifUrl} alt="" /> : <span>Welcome</span>}
          </div>
          {previewEffectName !== 'default' && !reduced && (
            <WelcomeEffectLayer effect={previewEffectName} mode="burst" className="effect-preview__burst" />
          )}
          <button type="button" className="secondary effect-preview__close" onClick={() => setPreviewing(false)}>Close preview</button>
        </div>
      )}
    </div>
  );
};
