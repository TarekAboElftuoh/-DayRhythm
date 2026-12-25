/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppMinuteEffects } from './app/AppMinuteEffects';
import { AppShell } from './app/AppShell';
import { useAppController } from './app/useAppController';

export default function App() {
  const a = useAppController();
  return (
    <>
      <AppShell a={a} />
      <AppMinuteEffects input={a.minuteEffects} />
    </>
  );
}
