import React from 'react';

export const ShiftAmount: React.FC<{ min: number }> = ({ min }) => {
  const hours = Math.floor(min / 60);
  const minutes = min % 60;
  return (
    <span className="font-mono-tabular whitespace-nowrap">
      <bdi dir="ltr">+{hours || minutes}</bdi> {hours ? 'س' : 'د'}
      {hours > 0 && minutes > 0 && <> <bdi dir="ltr">{minutes}</bdi> د</>}
    </span>
  );
};
