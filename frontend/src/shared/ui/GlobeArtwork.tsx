import { useId } from "react";

export function GlobeArtwork() {
  const id = useId();
  return (
    <svg viewBox="0 0 480 400" fill="none" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-shade`} cx="0.35" cy="0.28" r="0.8">
          <stop stopColor="#334335" />
          <stop offset="1" stopColor="#121a1c" />
        </radialGradient>
        <clipPath id={`${id}-clip`}><circle cx="240" cy="200" r="145" /></clipPath>
      </defs>
      <circle cx="240" cy="200" r="184" stroke="#cefa69" strokeOpacity="0.08" strokeDasharray="3 8" />
      <circle cx="240" cy="200" r="164" stroke="#cefa69" strokeOpacity="0.1" />
      <path d="M30 200h35m350 0h35M240 5v25m0 340v25" stroke="#cefa69" strokeOpacity="0.5" />
      <g className="globe-drift" style={{ transformOrigin: "240px 200px" }}>
        <circle cx="240" cy="200" r="145" fill={`url(#${id}-shade)`} stroke="#cefa69" strokeOpacity="0.45" />
        <g clipPath={`url(#${id}-clip)`}>
          <g stroke="#cefa69" strokeOpacity="0.13">
            <ellipse cx="240" cy="200" rx="52" ry="145" />
            <ellipse cx="240" cy="200" rx="108" ry="145" />
            <ellipse cx="240" cy="200" rx="145" ry="52" />
            <ellipse cx="240" cy="200" rx="145" ry="108" />
            <path d="M95 200h290M240 55v290" />
          </g>
          <g fill="#769c53" fillOpacity="0.6" stroke="#b0d778" strokeWidth="1.2" strokeLinejoin="round">
            <path d="m94 130 23-26 24-5 11 15 23-9 16 17-11 20-23 4-5 21-22 8-7 22-18-14-17-12Z" />
            <path d="m147 211 22-9 20 17 8 26-11 19 2 21-20 33-11-18 2-23-16-26-8-23Z" />
            <path d="m212 74 28-12 15 12-10 29-19 9-17-17Z" />
            <path d="m229 145 17-20 19 4 9-14 32-9 18 10 30-7 24 28-5 22-23 8-15-12-17 17-20 2-1 24-20-4-7-25-24-1-8 12-17-6-4-15-18-1Z" />
            <path d="m236 183 32 1 17 22 17 2-8 29-15 17-9 31-20-11-9-27-17-19-4-25Z" />
            <path d="m324 264 21-12 26 8 14 29-17 10-18-6-21 7-13-15Z" />
            <path d="m313 198 10 13-1 20-8-9-5-17Zm32 28 16 7 11 14-21-3Z" />
          </g>
          <path d="M135 157Q224 86 301 161" stroke="#cefa69" strokeWidth="1.5" strokeDasharray="5 5" />
          <circle cx="135" cy="157" r="4" fill="#cefa69" />
          <circle cx="301" cy="161" r="12" stroke="#cefa69" strokeOpacity="0.5" />
          <circle cx="301" cy="161" r="5" fill="#cefa69" />
        </g>
      </g>
      <path d="M54 282c23 19 111-6 209-49s176-93 158-112" stroke="#cefa69" strokeOpacity="0.5" />
      <rect x="309" y="71" width="127" height="35" rx="8" fill="#cefa69" />
      <circle cx="324" cy="88.5" r="3" fill="#17200c" />
      <text x="335" y="92" fill="#17200c" fontSize="9" fontFamily="monospace" fontWeight="700" letterSpacing="1">NEXT STOP: ?</text>
      <rect x="35" y="291" width="133" height="43" rx="9" fill="#1c2526" stroke="#424d3b" />
      <text x="49" y="309" fill="#9da899" fontSize="8" fontFamily="monospace" letterSpacing="1.5">NO GPS. JUST YOU.</text>
      <text x="49" y="323" fill="#cefa69" fontSize="10" fontFamily="monospace">48° ??′  02° ??′</text>
    </svg>
  );
}
