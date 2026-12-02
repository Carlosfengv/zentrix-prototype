import AnthropicMono from "@lobehub/icons/es/Anthropic/components/Mono";
import BAAIMono from "@lobehub/icons/es/BAAI/components/Mono";
import ChatGLMColor from "@lobehub/icons/es/ChatGLM/components/Color";
import DeepSeekColor from "@lobehub/icons/es/DeepSeek/components/Color";
import FluxMono from "@lobehub/icons/es/Flux/components/Mono";
import GeminiColor from "@lobehub/icons/es/Gemini/components/Color";
import MoonshotMono from "@lobehub/icons/es/Moonshot/components/Mono";
import OpenAIMono from "@lobehub/icons/es/OpenAI/components/Mono";
import QwenColor from "@lobehub/icons/es/Qwen/components/Color";
import BubbleChatIcon from "@hugeicons-pro/core-bulk-rounded/BubbleChatIcon";
import DashboardSquare01Icon from "@hugeicons-pro/core-bulk-rounded/DashboardSquare01Icon";
import Image01Icon from "@hugeicons-pro/core-bulk-rounded/Image01Icon";
import Mic01Icon from "@hugeicons-pro/core-bulk-rounded/Mic01Icon";
import Sorting05Icon from "@hugeicons-pro/core-bulk-rounded/Sorting05Icon";
import VectorSquareIcon from "@hugeicons-pro/core-bulk-rounded/VectorSquareIcon";
import Video01Icon from "@hugeicons-pro/core-bulk-rounded/Video01Icon";
import ViewIcon from "@hugeicons-pro/core-bulk-rounded/ViewIcon";
import { createHugeIcon } from "@/lib/huge-icon";

const options = { adjustableStrokeWidth: false };

export const modelTypeIcons = {
  all: createHugeIcon(DashboardSquare01Icon, options),
  Chat: createHugeIcon(BubbleChatIcon, options),
  Vision: createHugeIcon(ViewIcon, options),
  Image: createHugeIcon(Image01Icon, options),
  Embedding: createHugeIcon(VectorSquareIcon, options),
  Rerank: createHugeIcon(Sorting05Icon, options),
  Speech: createHugeIcon(Mic01Icon, options),
  Video: createHugeIcon(Video01Icon, options),
};

export const modelProviderIcons = {
  "Z.ai": ChatGLMColor,
  "Moonshot AI": MoonshotMono,
  DeepSeek: DeepSeekColor,
  "Alibaba Cloud": QwenColor,
  OpenAI: OpenAIMono,
  Anthropic: AnthropicMono,
  Google: GeminiColor,
  "Black Forest Labs": FluxMono,
  BAAI: BAAIMono,
};

export function getModelProviderIcon(provider?: string) {
  return provider && Object.hasOwn(modelProviderIcons, provider) ? modelProviderIcons[provider as keyof typeof modelProviderIcons] : undefined;
}
