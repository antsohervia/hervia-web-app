import Image from "next/image";

/** Logo recadré (public/hervia-logo-tight.png, sans les marges du fichier d'origine). */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/hervia-logo-tight.png"
      alt="HERVIA"
      width={672}
      height={196}
      priority
      unoptimized
      className={`h-7 w-auto ${className}`}
    />
  );
}
