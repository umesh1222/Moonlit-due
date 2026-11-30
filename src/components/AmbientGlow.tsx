import { RELATIONSHIP_MODES, type RelationshipMode } from '../types';

interface AmbientGlowProps {
  mode: RelationshipMode;
}

export function AmbientGlow({ mode }: AmbientGlowProps) {
  const theme = RELATIONSHIP_MODES[mode];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
    >
      {/* Top atmospheric mood radial glow */}
      <div
        className="absolute -top-36 left-1/2 -translate-x-1/2 w-[620px] h-[440px] rounded-full blur-[110px] transition-all duration-700 ease-out"
        style={{
          background: `radial-gradient(circle, ${theme.glowRgba} 0%, ${theme.glowSoftRgba} 45%, rgba(14, 12, 18, 0) 75%)`,
        }}
      />

      {/* Subtle lower ambient wash for late-night depth */}
      <div
        className="absolute -bottom-48 left-1/2 -translate-x-1/2 w-[540px] h-[360px] rounded-full blur-[120px] opacity-75 transition-all duration-700 ease-out"
        style={{
          background: `radial-gradient(circle, ${theme.glowSoftRgba} 0%, rgba(14, 12, 18, 0) 72%)`,
        }}
      />
    </div>
  );
}
