export function createWikiLinkContent(links: string[]): string {
  const content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: links.map((title) => ({
          type: "text",
          text: `[[${title}]]`,
          marks: [
            {
              type: "wikiLink",
              attrs: {
                title,
                exists: false,
                referenced: false,
              },
            },
          ],
        })),
      },
    ],
  };
  return JSON.stringify(content);
}

export function createPlainTextContent(text: string): string {
  const content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text,
          },
        ],
      },
    ],
  };
  return JSON.stringify(content);
}
