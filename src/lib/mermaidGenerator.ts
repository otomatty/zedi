// Mermaid Generator - AIによるダイアグラム生成機能

import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { AISettings } from "@/types/ai";
import { loadAISettings } from "./aiSettings";
import i18n from "@/i18n";

// ダイアグラムタイプの定義
export type MermaidDiagramType =
  | "flowchart"
  | "sequence"
  | "classDiagram"
  | "stateDiagram"
  | "erDiagram"
  | "gantt"
  | "pie"
  | "mindmap";

export interface DiagramTypeInfo {
  id: MermaidDiagramType;
  name: string;
  description: string;
  example: string;
}

export const MERMAID_DIAGRAM_TYPE_ORDER: readonly MermaidDiagramType[] = [
  "flowchart",
  "sequence",
  "classDiagram",
  "stateDiagram",
  "erDiagram",
  "gantt",
  "pie",
  "mindmap",
] as const;

export function getMermaidDiagramTypes(): DiagramTypeInfo[] {
  const t = i18n.getFixedT(i18n.language);
  return MERMAID_DIAGRAM_TYPE_ORDER.map((id) => ({
    id,
    name: t(`mermaid.diagramTypes.${id}.name`),
    description: t(`mermaid.diagramTypes.${id}.description`),
    example: t(`mermaid.diagramTypes.${id}.example`),
  }));
}

export function buildMermaidGeneratorUserPrompt(
  selectedDiagramTypes: MermaidDiagramType[],
  sourceText: string,
): string {
  const t = i18n.getFixedT(i18n.language);
  const all = getMermaidDiagramTypes();
  const diagramTypesList = selectedDiagramTypes
    .map((type) => {
      const info = all.find((d) => d.id === type);
      return info ? `- ${info.name} (${info.id}): ${info.description}` : "";
    })
    .filter(Boolean)
    .join("\n");
  const withTypes = t("mermaid.generatorPrompt", {
    diagramTypes: diagramTypesList,
  });
  // `sourceText` は i18n 展開に渡さない（`{{` を含みうる） / Do not pass sourceText to i18n.
  return withTypes.replace("__ZEDI_MERMAID_SOURCE__", sourceText);
}

export interface MermaidGeneratorResult {
  code: string;
  diagramType: MermaidDiagramType;
}

export interface MermaidGeneratorCallbacks {
  onComplete: (result: MermaidGeneratorResult) => void;
  onError: (error: Error) => void;
}

/** api_server モードではシステムプロバイダーが使えるため常に OK。 */
export async function getAISettingsOrThrow(): Promise<AISettings> {
  const settings = await loadAISettings();

  // 設定がない場合はデフォルト(api_server)を使用
  if (!settings) {
    const { DEFAULT_AI_SETTINGS } = await import("@/types/ai");
    return { ...DEFAULT_AI_SETTINGS, isConfigured: true };
  }

  // api_serverモードならAPIキー不要 / api_server needs no user API key.
  // apiMode未設定時はapi_serverをデフォルトとする / Default to api_server when apiMode is unset.
  const effectiveMode = settings.apiMode ?? "api_server";
  if (effectiveMode === "api_server") {
    return { ...settings, isConfigured: true };
  }

  // user_api_keyモードではAPIキーが必要
  if (!settings.isConfigured || !settings.apiKey) {
    throw new Error("AI_NOT_CONFIGURED");
  }
  return settings;
}

async function generateWithOpenAI(
  settings: AISettings,
  text: string,
  diagramTypes: MermaidDiagramType[],
  callbacks: MermaidGeneratorCallbacks,
): Promise<void> {
  const client = new OpenAI({
    apiKey: settings.apiKey,
    dangerouslyAllowBrowser: true,
  });

  const prompt = buildMermaidGeneratorUserPrompt(diagramTypes, text);

  try {
    const response = await client.chat.completions.create({
      model: settings.model,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
    });

    const code = response.choices[0]?.message?.content?.trim() || "";

    // 生成されたコードからダイアグラムタイプを検出
    const detectedType = detectDiagramType(code, diagramTypes);

    callbacks.onComplete({
      code,
      diagramType: detectedType,
    });
  } catch (error) {
    callbacks.onError(error instanceof Error ? error : new Error("OpenAI API error"));
  }
}

async function generateWithAnthropic(
  settings: AISettings,
  text: string,
  diagramTypes: MermaidDiagramType[],
  callbacks: MermaidGeneratorCallbacks,
): Promise<void> {
  const client = new Anthropic({
    apiKey: settings.apiKey,
  });

  const prompt = buildMermaidGeneratorUserPrompt(diagramTypes, text);

  try {
    const response = await client.messages.create({
      model: settings.model,
      max_tokens: 2000,
      messages: [{ role: "user", content: prompt }],
    });

    const textBlock = response.content.find((block) => block.type === "text");
    const code = textBlock && textBlock.type === "text" ? textBlock.text.trim() : "";

    const detectedType = detectDiagramType(code, diagramTypes);

    callbacks.onComplete({
      code,
      diagramType: detectedType,
    });
  } catch (error) {
    callbacks.onError(error instanceof Error ? error : new Error("Anthropic API error"));
  }
}

async function generateWithGoogle(
  settings: AISettings,
  text: string,
  diagramTypes: MermaidDiagramType[],
  callbacks: MermaidGeneratorCallbacks,
): Promise<void> {
  const client = new GoogleGenAI({ apiKey: settings.apiKey });

  const prompt = buildMermaidGeneratorUserPrompt(diagramTypes, text);

  try {
    const response = await client.models.generateContent({
      model: settings.model,
      contents: prompt,
      config: {
        temperature: 0.3,
      },
    });

    const code = (response.text ?? "").trim();

    const detectedType = detectDiagramType(code, diagramTypes);

    callbacks.onComplete({
      code,
      diagramType: detectedType,
    });
  } catch (error) {
    callbacks.onError(error instanceof Error ? error : new Error("Google AI API error"));
  }
}

function detectDiagramType(code: string, requestedTypes: MermaidDiagramType[]): MermaidDiagramType {
  const lowerCode = code.toLowerCase();

  if (lowerCode.startsWith("flowchart") || lowerCode.startsWith("graph")) {
    return "flowchart";
  }
  if (lowerCode.startsWith("sequencediagram")) {
    return "sequence";
  }
  if (lowerCode.startsWith("classdiagram")) {
    return "classDiagram";
  }
  if (lowerCode.startsWith("statediagram")) {
    return "stateDiagram";
  }
  if (lowerCode.startsWith("erdiagram")) {
    return "erDiagram";
  }
  if (lowerCode.startsWith("gantt")) {
    return "gantt";
  }
  if (lowerCode.startsWith("pie")) {
    return "pie";
  }
  if (lowerCode.startsWith("mindmap")) {
    return "mindmap";
  }

  // デフォルトは最初にリクエストされたタイプ
  return requestedTypes[0] || "flowchart";
}

/** api_server モードは callAIService 経由でサーバーに委譲し、user_api_key モードは SDK を直接呼ぶ。 */
export async function generateMermaidDiagram(
  text: string,
  diagramTypes: MermaidDiagramType[],
  callbacks: MermaidGeneratorCallbacks,
): Promise<void> {
  const settings = await getAISettingsOrThrow();
  // apiMode未設定時はapi_serverをデフォルトとする / Default to api_server when apiMode is unset.
  const effectiveMode = settings.apiMode ?? "api_server";

  // api_server: 統一された callAIService 経由
  if (effectiveMode === "api_server") {
    try {
      const { callAIService } = await import("@/lib/aiService");
      const prompt = buildMermaidGeneratorUserPrompt(diagramTypes, text);

      await callAIService(
        settings,
        {
          provider: settings.provider,
          model: settings.model,
          messages: [{ role: "user", content: prompt }],
          options: {
            maxTokens: 2000,
            temperature: 0.3,
            stream: false,
            feature: "mermaid_generation",
          },
        },
        {
          onComplete: (response) => {
            const code = response.content.trim();
            const detectedType = detectDiagramType(code, diagramTypes);
            callbacks.onComplete({ code, diagramType: detectedType });
          },
          onError: (error) => {
            callbacks.onError(error);
          },
        },
      );
    } catch (error) {
      callbacks.onError(error instanceof Error ? error : new Error("Unknown error"));
    }
    return;
  }

  // user_api_keyモード: 既存の直接SDK呼び出し
  const provider = settings.provider;
  switch (provider) {
    case "openai":
      return generateWithOpenAI(settings, text, diagramTypes, callbacks);
    case "anthropic":
      return generateWithAnthropic(settings, text, diagramTypes, callbacks);
    case "google":
      return generateWithGoogle(settings, text, diagramTypes, callbacks);
    default: {
      const _exhaustive: never = provider;
      callbacks.onError(new Error(`Unknown provider: ${_exhaustive}`));
    }
  }
}
