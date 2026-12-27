import { useMemo } from "react";
import { encode } from "uqr";

/** The QR drawn as one SVG path in the text's colour; its box leaves the quiet zone around it. */
export function QrImage({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className: string;
}) {
  const path = useMemo(() => {
    const { data, size } = encode(value, { ecc: "M", border: 0 });
    let d = "";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (data[y]?.[x]) d += `M${x} ${y}h1v1h-1z`;
    }
    return { d, size };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${path.size} ${path.size}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <path d={path.d} fill="currentColor" />
    </svg>
  );
}
