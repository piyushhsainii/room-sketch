import Image from "next/image";

const variants = {
  horizontal: { src: "/brand/roomsketch-horizontal.png", width: 255, height: 60 },
  mark: { src: "/brand/roomsketch-mark.png", width: 135, height: 144 },
};

export function RoomSketchLogo({
  variant = "horizontal",
  width = 128,
  alt = "RoomSketch",
  className = "",
}: {
  variant?: keyof typeof variants;
  width?: number;
  alt?: string;
  className?: string;
}) {
  const asset = variants[variant];

  return (
    <Image
      src={asset.src}
      alt={alt}
      width={width}
      height={Math.round(width * asset.height / asset.width)}
      className={`h-auto shrink-0 select-none ${className}`}
      loading="eager"
      unoptimized
    />
  );
}
