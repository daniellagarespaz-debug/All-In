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
    <div className={`flex items-center gap-2 ${className}`}>
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-gold text-[#1a1408] font-black text-lg shadow-[0_0_20px_rgba(242,193,78,0.25)]">
        A
      </span>
      <Logo className="text-2xl" />
    </div>
  );
}
