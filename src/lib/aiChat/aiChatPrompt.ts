import i18n from "@/i18n";
import type { PageContext, ReferencedPage } from "@/types/aiChat";
import { getAiChatActionFormatBlock } from "./aiChatPromptActionFormat";

function buildExistingPageList(titles: string[]): string {
  return titles.map((x) => `- ${x}`).join("\n");
}

function buildContextSection(context: PageContext): string {
  const t = i18n.getFixedT(i18n.language);
  let section = `${t("aiPrompt.context.section")}\n`;

  switch (context.type) {
    case "editor": {
      const title = context.pageTitle || t("common.untitledPage");
      section += `${t("aiPrompt.context.editor", { title })}\n`;
      if (context.pageContent) {
        section += `\n${t("aiPrompt.context.pageBody")}\n${context.pageContent}\n`;
      }
      break;
    }
    case "home": {
      section += `${t("aiPrompt.context.home")}\n`;
      if (context.recentPageTitles && context.recentPageTitles.length > 0) {
        section += `\n${t("aiPrompt.context.recentPages")}\n${context.recentPageTitles.map((x) => `- ${x}`).join("\n")}\n`;
      }
      break;
    }
    case "search":
      section += `${t("aiPrompt.context.search", { query: context.searchQuery || "" })}\n`;
      break;
    default:
      section += `${t("aiPrompt.context.other")}\n`;
  }

  return section;
}

function buildReferencedPagesSection(referencedPages: ReferencedPage[]): string {
  if (referencedPages.length === 0) return "";
  const t = i18n.getFixedT(i18n.language);
  let section = `\n${t("aiPrompt.referenced.section")}\n`;
  section += `${t("aiPrompt.referenced.intro")}\n`;
  for (const page of referencedPages) {
    section += `\n### ${page.title}\n${t("aiPrompt.referenced.pageIdLine", { id: page.id })}\n`;
  }
  return section;
}

function buildSystemCore(existingPageTitles: string[]): string {
  const t = i18n.getFixedT(i18n.language);
  const list = buildExistingPageList(existingPageTitles);
  return `${t("aiPrompt.system.intro")}

${t("aiPrompt.system.role")}
${t("aiPrompt.system.role1")}
${t("aiPrompt.system.role2")}
${t("aiPrompt.system.role3")}

${t("aiPrompt.system.guidelines")}
${t("aiPrompt.system.gl1")}
${t("aiPrompt.system.gl2")}
${t("aiPrompt.system.gl3")}

${getAiChatActionFormatBlock(i18n.language)}

${t("aiPrompt.system.existingCoop")}
${t("aiPrompt.system.existingListLabel")}
${list}

${t("aiPrompt.system.existingListFooter")}

`;
}

export function buildSystemPrompt(
  context: PageContext | null,
  existingPageTitles: string[],
  referencedPages: ReferencedPage[] = [],
): string {
  const core = buildSystemCore(existingPageTitles);
  return `${core}${context ? buildContextSection(context) : ""}${buildReferencedPagesSection(referencedPages)}`;
}
