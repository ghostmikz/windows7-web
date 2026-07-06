/**
 * Build an icon render function from a raster image URL (the real Windows 7
 * icon PNGs in src/assets/icons). Matches the AppDefinition icon signature
 * `(size: number) => ReactNode`.
 */
export function rasterIcon(src: string) {
  return function Icon(size: number) {
    return (
      <img
        src={src}
        width={size}
        height={size}
        alt=""
        draggable={false}
        style={{ display: 'block', objectFit: 'contain' }}
      />
    );
  };
}
