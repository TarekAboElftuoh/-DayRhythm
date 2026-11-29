import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { prefersReducedMotion } from '../../app/themeSwitch';

// Existing theme tokens only, so the burst matches the current palette in both themes.
const COLORS = ['var(--dr-aqua)', 'var(--dr-success)', 'var(--dr-warning)', 'var(--dr-aqua-secondary)'];
const PARTICLES = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  angle: (i / 16) * Math.PI * 2,
  dist: 70 + ((i * 37) % 50),
  color: COLORS[i % COLORS.length],
}));

const Burst: React.FC = () => (
  <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
    {PARTICLES.map((p) => (
      <motion.span
        key={p.id}
        className="absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
        style={{ background: p.color }}
        initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
        animate={{ x: Math.cos(p.angle) * p.dist, y: Math.sin(p.angle) * p.dist, opacity: 0, scale: 1 }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
      />
    ))}
  </span>
);

/**
 * One-shot confetti burst on the false → true edge of `active` (e.g. daily goal reached).
 * Silent for reduced-motion users. Place inside a `relative` parent.
 */
export const Celebrate: React.FC<{ active: boolean }> = ({ active }) => {
  const [burstKey, setBurstKey] = useState<number | null>(null);
  const wasActive = useRef(active);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const was = wasActive.current;
    wasActive.current = active;
    if (!active || was || prefersReducedMotion()) return;
    setBurstKey(Date.now());
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setBurstKey(null);
    }, 1300);
  }, [active]);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  return burstKey === null ? null : <Burst key={burstKey} />;
};
