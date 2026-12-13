import { forwardRef, type ButtonHTMLAttributes } from 'react';

export const Pressable = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function Pressable({ className = '', type = 'button', ...props }, ref) {
    return <button ref={ref} type={type} className={`dr-press ${className}`.trim()} {...props} />;
  },
);
