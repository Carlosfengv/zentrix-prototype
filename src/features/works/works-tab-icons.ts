import BrainIcon from "@hugeicons-pro/core-bulk-rounded/BrainIcon";
import Calendar03Icon from "@hugeicons-pro/core-bulk-rounded/Calendar03Icon";
import Clock01Icon from "@hugeicons-pro/core-bulk-rounded/Clock01Icon";
import ComputerIcon from "@hugeicons-pro/core-bulk-rounded/ComputerIcon";
import Delete02Icon from "@hugeicons-pro/core-bulk-rounded/Delete02Icon";
import File02Icon from "@hugeicons-pro/core-bulk-rounded/File02Icon";
import Folder01Icon from "@hugeicons-pro/core-bulk-rounded/Folder01Icon";
import GridTableIcon from "@hugeicons-pro/core-bulk-rounded/GridTableIcon";
import LayoutTable02Icon from "@hugeicons-pro/core-bulk-rounded/LayoutTable02Icon";
import Shield01Icon from "@hugeicons-pro/core-bulk-rounded/Shield01Icon";
import StarIcon from "@hugeicons-pro/core-bulk-rounded/StarIcon";
import TokenSquareIcon from "@hugeicons-pro/core-bulk-rounded/TokenSquareIcon";
import UserIcon from "@hugeicons-pro/core-bulk-rounded/UserIcon";
import { createHugeIcon } from "@/lib/huge-icon";

const options = { adjustableStrokeWidth: false };

export const worksTabIcons = {
  brain: createHugeIcon(BrainIcon, options),
  calendar: createHugeIcon(Calendar03Icon, options),
  chip: createHugeIcon(TokenSquareIcon, options),
  clock: createHugeIcon(Clock01Icon, options),
  "file-text": createHugeIcon(File02Icon, options),
  folder: createHugeIcon(Folder01Icon, options),
  grid: createHugeIcon(GridTableIcon, options),
  monitor: createHugeIcon(ComputerIcon, options),
  shield: createHugeIcon(Shield01Icon, options),
  star: createHugeIcon(StarIcon, options),
  table: createHugeIcon(LayoutTable02Icon, options),
  trash: createHugeIcon(Delete02Icon, options),
  user: createHugeIcon(UserIcon, options),
};
