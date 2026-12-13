/** Shared look of the icon-only top-bar buttons; `lit` marks an active mode. */
export const topBarIconClass = (lit = false): string =>
  `relative min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] sm:w-10 sm:h-10 rounded-xl flex items-center justify-center dr-press dr-press--chip cursor-pointer shrink-0 ${
    lit
      ? 'text-[var(--dr-ink-on-wash)] bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/35'
      : 'text-zinc-400 hover:text-[var(--dr-aqua)] hover:bg-ink/[0.05]'
  }`;
