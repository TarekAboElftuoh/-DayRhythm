package app.dayrhythm.mobile;

import android.os.Bundle;

interface IHardwareChargeLimit {
    Bundle readLimit() = 0;
    Bundle applyLimit(int percent) = 1;
    void destroy() = 16777114;
}
