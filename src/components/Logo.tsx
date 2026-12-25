import Image from "next/image";
import Link from "next/link";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`font-black tracking-tight select-none ${className}`}>
      <span className="text-white">Al</span>
      <span className="text-gold">l</span>
      <span className="text-white"> In</span>
    </span>
  );
}

export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-center ${className}`} aria-label="All In inicio">
      <Image
        src="/Logo.png"
        alt="All In"
        width={420}
        height={140}
        priority
        className="h-12 w-auto sm:h-14"
      />
    </Link>
  );
}
