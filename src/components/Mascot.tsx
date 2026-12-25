// "Kamp", the seismograph drum. Small, quiet, and only speaks in the footer.
export default function Mascot({ spinning = false }: { spinning?: boolean }) {
  return (
    <svg className="mascot" viewBox="0 0 40 40" fill="none" aria-hidden>
      <rect x="7" y="6" width="26" height="22" rx="3" stroke="rgba(255,176,58,0.55)" strokeWidth="1.2" />
      <g style={spinning ? { transformOrigin: '20px 17px', animation: 'spin 2.6s linear infinite' } : undefined}>
        <circle cx="20" cy="17" r="7.4" stroke="rgba(255,176,58,0.35)" strokeWidth="1" strokeDasharray="1.6 2.2" />
        <path d="M12.8 17h2.4l1.6-4 2.2 8 1.8-5.4 1.4 2.4h4" stroke="#ffb03a" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M14 33h12M17 28v5M23 28v5" stroke="rgba(255,176,58,0.45)" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
