/** A kuthuvilakku, the standing oil lamp lit before a gathering begins. Original drawing; the flame sways gently and grows as the form is filled. */
export function Lamp() {
  return (
    <svg viewBox="0 0 64 80" className="lamp" aria-hidden>
      <circle className="lamp-glow" cx="32" cy="17" r="17" />
      <g className="lamp-fire">
      <path className="lamp-flame" d="M32 4c5 7 8 11 8 16a8 8 0 0 1-16 0c0-5 3-9 8-16Z" />
      <path className="lamp-core" d="M32 15c2.4 3.4 3.8 5.4 3.8 7.6a3.8 3.8 0 0 1-7.6 0c0-2.2 1.4-4.2 3.8-7.6Z" />
      </g>
      <path className="lamp-brass" d="M12 31c4 1 8 1.4 12 0 2.500 2.600 13.500 2.600 16 0 4 1.400 8 1 12 0-3 8-10 11-20 11S15 39 12 31ZM29 42h6l-1 7c3 1 3 5 0 6l1 11c6 1 11 4 12 9H17c1-5 6-8 12-9l1-11c-3-1-3-5 0-6Z" />
    </svg>
  );
}
