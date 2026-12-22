/** Original lamp-and-kolam line art behind the portrait: rings of petals and dots that turn very slowly. */
export function HeroArt() {
  const ring = (n: number) => Array.from({ length: n }, (_, i) => (360 / n) * i);
  return (
    <svg className="login-art" viewBox="-200 -200 400 400" fill="none" stroke="currentColor" aria-hidden>
      <g className="login-art-slow">
        {ring(24).map((a) => <path key={a} d="M0-196C11-178 11-162 0-148C-11-162-11-178 0-196Z" transform={`rotate(${a})`} />)}
        <circle r="146" />
      </g>
      <g className="login-art-back">
        {ring(48).map((a) => <circle key={a} cy="-134" r="2" fill="currentColor" stroke="none" transform={`rotate(${a})`} />)}
        {ring(12).map((a) => <path key={a} d="M0-128C34-104 34-76 0-52C-34-76-34-104 0-128Z" transform={`rotate(${a})`} />)}
      </g>
    </svg>
  );
}
