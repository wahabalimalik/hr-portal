'use client';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
}

const HEIGHTS: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'text-lg',
  md: 'text-xl',
  lg: 'text-2xl',
};

export function Logo({ size = 'md' }: LogoProps) {
  return (
    <div className="flex items-center gap-2 select-none">
      <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center text-white font-bold">
        HR
      </div>
      <span className={`${HEIGHTS[size]} font-semibold text-foreground`}>
        HR Portal
      </span>
    </div>
  );
}
