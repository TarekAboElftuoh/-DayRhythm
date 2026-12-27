import type { ButtonHTMLAttributes, Ref } from 'react';

export type PressableProps = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

export function Pressable({ className = '', type = 'button', ref, ...props }: PressableProps) {
  return <button ref={ref} type={type} className={`dr-press ${className}`.trim()} {...props} />;
}
