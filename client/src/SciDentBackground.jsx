import { useEffect, useState } from 'react';

/**
 * SciDentBackground
 * A soothing, premium ambient background designed specifically for SciDentAi.
 * Features soft layered radial gradients, subtle neural pulse nodes,
 * a faint micro-dot matrix with vignette masking, and gentle ambient movement.
 *
 * @param {Object} props
 * @param {'default'|'auth'} [props.variant='default'] - 'auth' adds a focused ambient spotlight behind cards
 * @param {boolean} [props.showNeuralMesh=true] - whether to render the subtle neural AI vector accents
 */
export default function SciDentBackground({ variant = 'default', showNeuralMesh = true }) {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    // Check user preference for reduced motion
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(motionQuery.matches);

    const handleMotionChange = (e) => setPrefersReducedMotion(e.matches);
    motionQuery.addEventListener('change', handleMotionChange);

    // Subtle, gentle mouse parallax for desktop users
    let rAF = null;
    const handleMouseMove = (e) => {
      if (motionQuery.matches) return;
      if (rAF) cancelAnimationFrame(rAF);

      rAF = requestAnimationFrame(() => {
        const { innerWidth, innerHeight } = window;
        // Normalize coordinates to -1 ... 1
        const x = (e.clientX / innerWidth - 0.5) * 2;
        const y = (e.clientY / innerHeight - 0.5) * 2;
        setMousePos({ x, y });
      });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    return () => {
      motionQuery.removeEventListener('change', handleMotionChange);
      window.removeEventListener('mousemove', handleMouseMove);
      if (rAF) cancelAnimationFrame(rAF);
    };
  }, []);

  const parallaxX = prefersReducedMotion ? 0 : mousePos.x * 12;
  const parallaxY = prefersReducedMotion ? 0 : mousePos.y * 12;

  const isAuth = variant === 'auth';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 select-none overflow-hidden bg-[#F8FAFC]"
    >
      {/* 1. Base Calming Mesh Gradients */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#F8FAFC] via-[#F1F6F7] to-[#E9F3F3]" />

      {/* 2. Soft Ambient Luminous Orbs */}
      <div
        className="absolute inset-0 transition-transform duration-1000 ease-out"
        style={{
          transform: `translate3d(${parallaxX}px, ${parallaxY}px, 0)`,
        }}
      >
        {/* Brand Teal Primary Aurora (Top-Right / Center) */}
        <div
          className={`absolute rounded-full blur-[110px] md:blur-[140px] opacity-60 md:opacity-75 transition-all duration-1000 ${
            prefersReducedMotion ? '' : 'scident-orb-1'
          }`}
          style={{
            top: isAuth ? '15%' : '-5%',
            right: isAuth ? '15%' : '-2%',
            width: isAuth ? '450px' : '580px',
            height: isAuth ? '450px' : '580px',
            background:
              'radial-gradient(circle, rgba(11, 110, 110, 0.16) 0%, rgba(45, 212, 191, 0.10) 50%, rgba(11, 110, 110, 0) 70%)',
          }}
        />

        {/* Sky / Cyan Calming Glow (Top-Left) */}
        <div
          className={`absolute rounded-full blur-[100px] md:blur-[130px] opacity-50 md:opacity-65 transition-all duration-1000 ${
            prefersReducedMotion ? '' : 'scident-orb-2'
          }`}
          style={{
            top: isAuth ? '10%' : '5%',
            left: isAuth ? '10%' : '-5%',
            width: isAuth ? '420px' : '520px',
            height: isAuth ? '420px' : '520px',
            background:
              'radial-gradient(circle, rgba(56, 189, 248, 0.14) 0%, rgba(14, 165, 233, 0.08) 45%, rgba(56, 189, 248, 0) 70%)',
          }}
        />

        {/* Mint / Jade Whisper (Bottom-Right / Center) */}
        <div
          className={`absolute rounded-full blur-[120px] md:blur-[150px] opacity-45 md:opacity-55 transition-all duration-1000 ${
            prefersReducedMotion ? '' : 'scident-orb-3'
          }`}
          style={{
            bottom: isAuth ? '5%' : '-10%',
            right: isAuth ? '25%' : '15%',
            width: isAuth ? '460px' : '620px',
            height: isAuth ? '460px' : '620px',
            background:
              'radial-gradient(circle, rgba(45, 212, 191, 0.13) 0%, rgba(20, 184, 166, 0.06) 50%, rgba(20, 184, 166, 0) 75%)',
          }}
        />

        {/* Auth Centered Spotlight */}
        {isAuth && (
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-[100px] opacity-75"
            style={{
              width: '480px',
              height: '480px',
              background:
                'radial-gradient(circle, rgba(11, 110, 110, 0.12) 0%, rgba(56, 189, 248, 0.08) 40%, rgba(255, 255, 255, 0) 70%)',
            }}
          />
        )}
      </div>

      {/* 3. Micro-dot Geometric Matrix with Subtle Vignette Mask */}
      <div
        className="absolute inset-0 opacity-[0.42] mix-blend-multiply"
        style={{
          backgroundImage: `radial-gradient(rgba(11, 110, 110, 0.32) 1px, transparent 1px)`,
          backgroundSize: '28px 28px',
          maskImage:
            'radial-gradient(ellipse 90% 80% at 50% 25%, black 40%, transparent 88%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 90% 80% at 50% 25%, black 40%, transparent 88%)',
        }}
      />

      {/* 4. Elegant SciDent Neural Vector Wave & Ambient Constellations */}
      {showNeuralMesh && (
        <svg
          className="absolute inset-0 h-full w-full opacity-[0.38] md:opacity-[0.48]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="scident-stream" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.3" />
              <stop offset="50%" stopColor="#0B6E6E" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="scident-stream-2" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.25" />
              <stop offset="60%" stopColor="#084F4F" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Smooth flowing organic neural curve 1 */}
          <path
            d="M -100 120 C 300 240, 600 -40, 1100 160 C 1450 300, 1700 80, 2100 220"
            fill="none"
            stroke="url(#scident-stream)"
            strokeWidth="1.5"
            strokeDasharray="4 6"
          />

          {/* Smooth flowing organic neural curve 2 */}
          <path
            d="M -50 350 C 350 480, 750 200, 1250 380 C 1600 500, 1850 320, 2200 420"
            fill="none"
            stroke="url(#scident-stream-2)"
            strokeWidth="1.2"
          />

          {/* Subtle neural constellation nodes */}
          <g className={prefersReducedMotion ? '' : 'scident-nodes-pulse'}>
            <circle cx="300" cy="240" r="3" fill="#38BDF8" fillOpacity="0.5" />
            <circle cx="300" cy="240" r="1.2" fill="#FFFFFF" />

            <circle cx="600" cy="-40" r="2.5" fill="#2DD4BF" fillOpacity="0.4" />

            <circle cx="1100" cy="160" r="3.5" fill="#0B6E6E" fillOpacity="0.4" />
            <circle cx="1100" cy="160" r="1.5" fill="#5EEAD4" />

            <circle cx="1450" cy="300" r="2.8" fill="#38BDF8" fillOpacity="0.4" />

            <circle cx="750" cy="200" r="3" fill="#2DD4BF" fillOpacity="0.4" />
            <circle cx="1250" cy="380" r="2.5" fill="#38BDF8" fillOpacity="0.35" />

            {/* Connecting dashed line segment */}
            <line
              x1="300"
              y1="240"
              x2="380"
              y2="280"
              stroke="#38BDF8"
              strokeWidth="0.8"
              strokeDasharray="2 3"
              strokeOpacity="0.4"
            />
            <line
              x1="1100"
              y1="160"
              x2="1190"
              y2="210"
              stroke="#2DD4BF"
              strokeWidth="0.8"
              strokeDasharray="2 3"
              strokeOpacity="0.35"
            />
          </g>
        </svg>
      )}

      {/* 5. Delicate Top Vignette Light Bevel */}
      <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-brand/20 to-transparent" />
    </div>
  );
}
