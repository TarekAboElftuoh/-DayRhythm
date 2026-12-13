const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Rolling Western digits; anything else stays still. Screen readers get the plain text. */
export function GlassCounter({ text, className = '' }: { text: string; className?: string }) {
  const chars = Array.from(text);
  return (
    <bdi dir="ltr" className={`glass-counter font-mono-tabular ${className}`.trim()}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex">
        {chars.map((char, index) => {
          // Keyed from the end, so units stay units when 9 becomes 10.
          const key = chars.length - index;
          if (!DIGITS.includes(char)) return <span key={key}>{char}</span>;
          return (
            <span key={key} className="glass-counter__col">
              <span className="glass-counter__strip" style={{ transform: `translateY(-${Number(char) * 10}%)` }}>
                {DIGITS.map((digit) => <span key={digit}>{digit}</span>)}
              </span>
            </span>
          );
        })}
      </span>
    </bdi>
  );
}
