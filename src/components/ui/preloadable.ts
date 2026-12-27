import { createElement, lazy, useState, type ComponentType, type FC } from 'react';

/**
 * `React.lazy` suspends on its first render even when the chunk is already downloaded, which
 * flashes the fallback. After `preload()` resolves, this renders the component synchronously.
 */
export function preloadable<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let loaded: ComponentType<P> | null = null;
  const preload = () => load().then((module) => {
    loaded = module.default;
    return module;
  });
  const Lazy = lazy(preload);
  const Component: FC<P> = (props) => {
    // Latched per mount: swapping component type later would remount and drop view state.
    const [Impl] = useState<ComponentType<P>>(() => loaded ?? (Lazy as unknown as ComponentType<P>));
    return createElement(Impl, props);
  };
  return { Component, preload };
}
