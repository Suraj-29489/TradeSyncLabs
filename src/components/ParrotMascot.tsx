'use client';

import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

export type ParrotMood =
  | 'idle'
  | 'happy'
  | 'hyped'
  | 'bully'
  | 'roasting'
  | 'angry'
  | 'side-eye'
  | 'thinking'
  | 'sleeping';

interface ParrotMascotProps {
  mood: ParrotMood;
  size?: number;
  className?: string;
}

export function ParrotMascot({ mood, size = 68, className = '' }: ParrotMascotProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);

  // Subtle eye tracking toward cursor when awake & idle/happy
  useEffect(() => {
    if (mood === 'sleeping' || mood === 'side-eye' || mood === 'thinking') {
      return;
    }
    const handleMove = (e: MouseEvent) => {
      const el = svgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.36;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const max = 2.4;
      setPupilOffset({
        x: (dx / dist) * Math.min(max, dist / 60),
        y: (dy / dist) * Math.min(max, dist / 60),
      });
    };
    window.addEventListener('mousemove', handleMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMove);
  }, [mood]);

  // Natural periodic blinking
  useEffect(() => {
    if (mood === 'sleeping') return;
    const id = setInterval(() => {
      setBlinking(true);
      setTimeout(() => setBlinking(false), 140);
    }, 3400);
    return () => clearInterval(id);
  }, [mood]);

  const isAngry = mood === 'angry' || mood === 'bully' || mood === 'roasting';
  const isHappy = mood === 'happy' || mood === 'hyped';
  const isSleeping = mood === 'sleeping';
  const isSideEye = mood === 'side-eye';
  const isThinking = mood === 'thinking';

  const px = isSideEye ? 3 : isThinking ? 1.5 : pupilOffset.x;
  const py = isThinking ? -2.2 : isSideEye ? 0.2 : pupilOffset.y;

  const bodyAnimate =
    mood === 'hyped' || mood === 'happy'
      ? { y: [0, -7, 0, -4, 0], rotate: [0, -4, 4, -2, 0] }
      : isAngry
        ? { x: [0, -2.5, 2.5, -2, 2, 0], rotate: [0, -3, 3, -2, 0] }
        : isSleeping
          ? { y: [0, 1.5, 0], scaleY: [1, 0.985, 1] }
          : { y: [0, -1.8, 0] };

  const bodyTransition =
    mood === 'hyped' || mood === 'happy'
      ? { duration: 0.75, repeat: Infinity, repeatDelay: 0.6 }
      : isAngry
        ? { duration: 0.42, repeat: Infinity, repeatDelay: 0.35 }
        : { duration: 2.8, repeat: Infinity, ease: 'easeInOut' as const };

  const headAnimate = isThinking
    ? { rotate: -14, y: -1 }
    : isSideEye
      ? { rotate: 8 }
      : isAngry
        ? { rotate: [0, -5, 4, -3, 0] }
        : isSleeping
          ? { rotate: 10, y: 2.5 }
          : { rotate: 0, y: 0 };

  const leftWingAnimate = isHappy
    ? { rotate: [-12, -48, -10, -44, -12] }
    : isAngry
      ? { rotate: [-8, -28, -4, -30, -8] }
      : isSleeping
        ? { rotate: 6 }
        : { rotate: [0, -4, 0] };

  const rightWingAnimate = isHappy
    ? { rotate: [12, 48, 10, 44, 12] }
    : isAngry
      ? { rotate: [8, 28, 4, 30, 8] }
      : isSleeping
        ? { rotate: -6 }
        : { rotate: [0, 4, 0] };

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      style={{ overflow: 'visible' }}
      className={`select-none ${className}`}
      aria-label={`Kiki the trading parrot (${mood})`}
    >
      <defs>
        <linearGradient id="parrotBodyGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#0D9488" />
        </linearGradient>
        <linearGradient id="parrotBellyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#14B8A6" />
        </linearGradient>
        <linearGradient id="parrotWingGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0F766E" />
          <stop offset="60%" stopColor="#065F46" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="parrotBeakGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      {/* Subtle Mood Aura */}
      <circle
        cx="50"
        cy="54"
        r="34"
        fill={isAngry ? '#F43F5E' : isHappy ? '#10B981' : '#14B8A6'}
        opacity={isAngry ? 0.18 : isSleeping ? 0.05 : 0.11}
      />

      {/* Perch Branch */}
      <g>
        <rect x="20" y="84" width="60" height="6" rx="3" fill="#475569" />
        <rect x="22" y="85" width="56" height="2" rx="1" fill="#64748B" opacity="0.6" />
      </g>

      {/* Animated Parrot Body */}
      <motion.g
        style={{ transformOrigin: '50px 84px' }}
        animate={bodyAnimate}
        transition={bodyTransition}
      >
        {/* Tail Feathers */}
        <path
          d="M44 76 L39 98 L49 88 L50 101 L55 88 L61 97 L56 76 Z"
          fill="#0D9488"
        />
        <path d="M47 80 L49 97 L53 80 Z" fill="#F59E0B" opacity="0.9" />

        {/* Left Wing */}
        <motion.g
          style={{ transformOrigin: '31px 54px' }}
          animate={leftWingAnimate}
          transition={{ duration: isHappy ? 0.35 : isAngry ? 0.25 : 2.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M32 48 C18 52, 16 70, 26 78 C30 72, 34 65, 36 56 Z"
            fill="url(#parrotWingGrad)"
          />
          <path d="M23 64 C24 70, 26 74, 28 76" stroke="#34D399" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </motion.g>

        {/* Right Wing */}
        <motion.g
          style={{ transformOrigin: '69px 54px' }}
          animate={rightWingAnimate}
          transition={{ duration: isHappy ? 0.35 : isAngry ? 0.25 : 2.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M68 48 C82 52, 84 70, 74 78 C70 72, 66 65, 64 56 Z"
            fill="url(#parrotWingGrad)"
          />
          <path d="M77 64 C76 70, 74 74, 72 76" stroke="#34D399" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </motion.g>

        {/* Torso */}
        <ellipse cx="50" cy="60" rx="21" ry="24" fill="url(#parrotBodyGrad)" />
        {/* Chest / Belly */}
        <ellipse cx="50" cy="64" rx="13" ry="16" fill="url(#parrotBellyGrad)" opacity="0.85" />

        {/* Gold Collar Accent */}
        <path
          d="M35 47 Q50 54 65 47"
          stroke="#F59E0B"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.7"
        />

        {/* Feet Gripping Perch */}
        <g stroke="#F59E0B" strokeWidth="3.2" strokeLinecap="round">
          <line x1="42" y1="81" x2="40" y2="87" />
          <line x1="45" y1="81" x2="44" y2="87" />
          <line x1="55" y1="81" x2="56" y2="87" />
          <line x1="58" y1="81" x2="60" y2="87" />
        </g>

        {/* Head Group */}
        <motion.g
          style={{ transformOrigin: '50px 44px' }}
          animate={headAnimate}
          transition={
            isAngry
              ? { type: 'tween', ease: 'easeInOut', duration: 0.45, repeat: Infinity, repeatDelay: 0.35 }
              : { type: 'spring', stiffness: 260, damping: 18 }
          }
        >
          {/* Crest Feathers */}
          <motion.g
            style={{ transformOrigin: '50px 18px' }}
            animate={isAngry ? { rotate: [-6, 6, -4] } : isHappy ? { y: [0, -2, 0] } : { rotate: [0, 3, 0] }}
            transition={{ duration: isAngry ? 0.35 : 2.2, repeat: Infinity }}
          >
            <path d="M46 19 C43 7, 36 5, 34 9 C38 11, 41 15, 43 21 Z" fill="#F59E0B" />
            <path d="M49 18 C49 4, 43 2, 42 5 C45 9, 46 14, 47 20 Z" fill="#10B981" />
            <path d="M53 19 C57 6, 64 6, 64 10 C60 12, 56 16, 54 21 Z" fill="#34D399" />
          </motion.g>

          {/* Head */}
          <circle cx="50" cy="34" r="19" fill="url(#parrotBodyGrad)" />

          {/* Cream Face Patches */}
          <ellipse cx="42" cy="33" rx="7.5" ry="6.5" fill="#F8FAFC" opacity="0.95" />
          <ellipse cx="58" cy="33" rx="7.5" ry="6.5" fill="#F8FAFC" opacity="0.95" />

          {/* Eyes */}
          {isSleeping ? (
            <g stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" fill="none">
              <path d="M38 33 Q42 36.5 46 33" />
              <path d="M54 33 Q58 36.5 62 33" />
            </g>
          ) : blinking ? (
            <g stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round">
              <line x1="38" y1="33" x2="46" y2="33" />
              <line x1="54" y1="33" x2="62" y2="33" />
            </g>
          ) : (
            <g>
              {/* Pupils */}
              <circle cx={42 + px} cy={33 + py} r={isHappy ? 3.5 : 3.2} fill="#0F172A" />
              <circle cx={58 + px} cy={33 + py} r={isHappy ? 3.5 : 3.2} fill="#0F172A" />
              {/* Specular Highlights */}
              <circle cx={40.9 + px} cy={31.7 + py} r="1.2" fill="#FFFFFF" />
              <circle cx={56.9 + px} cy={31.7 + py} r="1.2" fill="#FFFFFF" />
            </g>
          )}

          {/* Expressive Brows */}
          {isAngry && (
            <g stroke="#0F172A" strokeWidth="2.6" strokeLinecap="round">
              <line x1="36" y1="26.5" x2="47" y2="30.5" />
              <line x1="64" y1="26.5" x2="53" y2="30.5" />
            </g>
          )}
          {isSideEye && (
            <g stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round">
              <line x1="36" y1="28.5" x2="46" y2="29" />
              <path d="M54 27 Q58 24.5 63 27.5" fill="none" />
            </g>
          )}

          {/* Cheek Blush when Happy/Hyped */}
          {isHappy && (
            <g fill="#F43F5E" opacity="0.32">
              <ellipse cx="35" cy="38" rx="3.2" ry="1.8" />
              <ellipse cx="65" cy="38" rx="3.2" ry="1.8" />
            </g>
          )}

          {/* Curved Parrot Beak */}
          <path
            d="M44 37 C44 34, 56 34, 56 37 C56 43, 52 49, 49.5 51 C48 47, 45 43, 44 37 Z"
            fill="url(#parrotBeakGrad)"
          />
          <path
            d="M46 41 C48.5 43.5, 52.5 43, 54 40.5"
            stroke="#92400E"
            strokeWidth="1.5"
            strokeLinecap="round"
            fill="none"
          />
        </motion.g>
      </motion.g>

      {/* Sleeping Zzz Float */}
      {isSleeping && (
        <motion.g
          initial={{ opacity: 0, y: 0 }}
          animate={{ opacity: [0, 1, 0], y: -14 }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
          fill="#94A3B8"
          fontWeight="800"
          fontFamily="monospace"
        >
          <text x="68" y="24" fontSize="11">z</text>
          <text x="76" y="15" fontSize="14">Z</text>
        </motion.g>
      )}

      {/* Angry Steam / Roast Spark */}
      {isAngry && (
        <motion.g
          initial={{ opacity: 0.4, scale: 0.85 }}
          animate={{ opacity: [0.4, 1, 0.4], scale: [0.85, 1.15, 0.85] }}
          transition={{ duration: 0.6, repeat: Infinity }}
          transform="translate(72, 14)"
        >
          <path d="M0 6 L6 0 M6 0 L12 6 M6 0 L6 12" stroke="#F43F5E" strokeWidth="2.2" strokeLinecap="round" />
        </motion.g>
      )}

      {/* Thinking Dots */}
      {isThinking && (
        <motion.g
          initial={{ opacity: 0.3 }}
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 1.1, repeat: Infinity }}
        >
          <circle cx="72" cy="18" r="2.2" fill="#60A5FA" />
          <circle cx="78" cy="12" r="3.2" fill="#60A5FA" />
        </motion.g>
      )}
    </svg>
  );
}
