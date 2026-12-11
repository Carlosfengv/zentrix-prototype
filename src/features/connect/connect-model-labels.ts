import type { ConnectModelCatalogItem, OpenRouterModelReference } from "@/lib/api/connect-models";

export const connectModelTypeLabels: Readonly<Record<string, string>> = {
  Chat: "对话",
  Vision: "视觉理解",
  Image: "图像生成",
  Embedding: "嵌入",
  Rerank: "重排序",
  Speech: "语音",
  Video: "视频",
};

const modalityLabels: Readonly<Record<string, string>> = {
  text: "文本",
  image: "图片",
  file: "文件",
  audio: "音频",
  video: "视频",
  embeddings: "向量",
};

export const connectModelUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 });

export function formatConnectModelModality(modality: string) {
  return modalityLabels[modality] ?? modality;
}

export function formatConnectModelModalities(modalities: readonly string[]) {
  return modalities.map(formatConnectModelModality).join("、");
}

export function formatConnectModelPrice(price: OpenRouterModelReference["textPricePerMillion"]) {
  if (!price) return undefined;
  const input = `输入 ${connectModelUsd.format(price.input)}`;
  return price.output === undefined ? input : `${input} / 输出 ${connectModelUsd.format(price.output)}`;
}

const modelDescriptions: Readonly<Record<string, string>> = {
  "glm-5.2": "面向智能体工程的长上下文推理模型，适用于工具调用与多步骤任务。",
  "kimi-k2": "面向编程与智能体任务的模型，适用于持续开发、代码实现和仓库分析。",
  "deepseek-v3": "高效的通用模型，适用于分析、代码生成和多语言问答。",
  "qwen-max": "兼顾中英文对话与结构化输出，适用于企业应用。",
  "gpt-4o": "面向交互式助手和业务流程的多模态模型。",
  "claude-3-7-sonnet": "具备复杂推理和代码审查能力，适用于需要精确遵循指令的任务。",
  "gemini-2.5-pro": "支持长文档、代码库、图像与研究资料的多模态分析。",
  "flux-1.1-pro": "高质量图像生成模型，适用于产品概念设计和视觉迭代。",
  "text-embedding-3-large": "生成高维语义向量，适用于搜索、检索、聚类和推荐。",
  "bge-reranker-v2": "对检索结果进行重排序，提升检索增强生成的相关性。",
  "qwen-audio": "支持语音理解和转写，适用于音频对话处理。",
  "wan-2.1": "视频生成模型，适用于产品短片和分镜创作。",
  "glm-4.6": "通用语言模型，适用于中文任务、工具调用和企业知识问答。",
  "kimi-thinking": "面向研究、规划和多步骤技术问题的深度推理模型。",
  "deepseek-r1": "以推理为核心，适用于复杂分析、数学和代码生成。",
  "qwen-plus": "支持快速对话、结构化回复和中英文任务。",
  "gpt-4-1": "适用于编程、分析和长上下文指令执行。",
  "claude-3-5-haiku": "低延迟语言模型，适用于简短问答、分类和高并发处理。",
  "gemini-2-5-flash": "快速多模态模型，适用于文档提取、图像理解和日常任务。",
  "flux-kontext-pro": "支持参考图像的生成与编辑，适用于视觉内容制作。",
  "qwen-image": "文生图模型，适用于产品概念、营销素材和视觉探索。",
  "text-embedding-3-small": "轻量语义向量模型，适用于检索、分组、推荐和意图匹配。",
  "bge-m3": "多语言嵌入模型，适用于混合检索和企业知识库。",
  "qwen-vl-max": "视觉语言模型，可从截图、文档和图表中提取信息。",
  "gemini-embedding-001": "生成语义向量，支持多模态知识发现与长文档检索。",
  "gpt-4o-mini-tts": "自然语音合成模型，适用于交互式助手、报告播报和客服场景。",
  "qwen-omni": "统一理解语音和文本，适用于实时对话。",
  "wan-2-2": "支持分镜的视频生成模型，适用于产品演示和创意短片。",
  "bge-reranker-large": "高精度段落重排序模型，适用于研究助手和检索增强问答。",
  "glm-4v-plus": "支持截图、图表、扫描文档与界面内容的视觉理解。",
  "claude-opus-4": "适用于深度分析、复杂编码和需要细致审查的智能体任务。",
  "deepseek-ocr": "识别文档文字和版面结构，将扫描资料转换为结构化内容。",
};

// Extra capabilities declared by the prototype's model catalog descriptions.
const additionalCapabilities: Readonly<Record<string, readonly string[]>> = {
  "glm-5.2": ["推理", "工具调用"],
  "qwen-max": ["结构化输出"],
  "qwen-plus": ["结构化输出"],
  "gpt-4o": ["多模态"],
  "gemini-2.5-pro": ["多模态"],
  "gemini-2.5-flash": ["多模态"],
  "kimi-thinking": ["推理"],
  "deepseek-r1": ["推理"],
  "flux-kontext-pro": ["图像编辑"],
  "qwen-audio": ["语音理解", "语音转写"],
  "gpt-4o-mini-tts": ["语音合成"],
  "qwen-omni": ["语音理解", "文本理解"],
  "deepseek-ocr": ["文字识别"],
};

export function connectModelCapabilities({ id, typeLabel, openRouter }: Pick<ConnectModelCatalogItem, "id" | "typeLabel" | "openRouter">): readonly string[] {
  const capabilities = openRouter?.capabilities ?? additionalCapabilities[id] ?? [];
  return [...new Set([connectModelTypeLabels[typeLabel] ?? typeLabel, ...capabilities])];
}

export function connectModelDescription({ id, displayDescription, openRouter }: Pick<ConnectModelCatalogItem, "id" | "displayDescription" | "openRouter">): string {
  return displayDescription ?? openRouter?.markdown ?? modelDescriptions[id] ?? "通过 Zentrix Connect 统一接入和调用模型服务。";
}

export function connectModelSummary(markdown: string): string {
  const firstLine = markdown.split(/\r?\n/)
    .find(line => /\S/.test(line) && !/^(?:\t| {4}| {0,3}(?:#{1,6}(?:\s|$)|```|~~~))/.test(line))
    ?.trim() ?? "";
  return firstLine.replace(/^(?:[-+*>]|\d+\.)\s+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2").trim();
}
