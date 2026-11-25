import ArrowReloadHorizontalIcon from "@hugeicons-pro/core-bulk-rounded/ArrowReloadHorizontalIcon";
import Copy01Icon from "@hugeicons-pro/core-bulk-rounded/Copy01Icon";
import PinIcon from "@hugeicons-pro/core-bulk-rounded/PinIcon";
import PinOffIcon from "@hugeicons-pro/core-bulk-rounded/PinOffIcon";
import SwatchBookIcon from "@hugeicons-pro/core-bulk-rounded/SwatchBookIcon";
import { createHugeIcon } from "@/lib/huge-icon";

const options = { adjustableStrokeWidth: false };

export const RefreshTabIcon = createHugeIcon(ArrowReloadHorizontalIcon, options);
export const CopyTabIcon = createHugeIcon(Copy01Icon, options);
export const PinTabIcon = createHugeIcon(PinIcon, options);
export const UnpinTabIcon = createHugeIcon(PinOffIcon, options);
export const AllTabsIcon = createHugeIcon(SwatchBookIcon, options);
