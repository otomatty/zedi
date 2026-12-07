import type { TFunction } from "i18next";

export interface SeedTutorialPage {
  title: string;
  content: string;
}

export function buildSeedTutorialPages(t: TFunction): SeedTutorialPage[] {
  return [
    {
      title: t("seedData.welcome.title"),
      content: JSON.stringify({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: t("seedData.welcome.p1") }] },
          { type: "paragraph", content: [{ type: "text", text: t("seedData.welcome.p2") }] },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: t("seedData.welcome.hBasics") }],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.welcome.li1") }],
                  },
                ],
              },
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.welcome.li2") }],
                  },
                ],
              },
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.welcome.li3") }],
                  },
                ],
              },
            ],
          },
        ],
      }),
    },
    {
      title: t("seedData.links.title"),
      content: JSON.stringify({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: t("seedData.links.p1") }] },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: t("seedData.links.hTypes") }],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.links.liInternal") }],
                  },
                ],
              },
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.links.liGhost") }],
                  },
                ],
              },
            ],
          },
          { type: "paragraph", content: [{ type: "text", text: t("seedData.links.p2") }] },
        ],
      }),
    },
    {
      title: t("seedData.capture.title"),
      content: JSON.stringify({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: t("seedData.capture.p1") }] },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: t("seedData.capture.hTips") }],
          },
          {
            type: "orderedList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.capture.o1") }],
                  },
                ],
              },
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.capture.o2") }],
                  },
                ],
              },
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: t("seedData.capture.o3") }],
                  },
                ],
              },
            ],
          },
          {
            type: "blockquote",
            content: [
              { type: "paragraph", content: [{ type: "text", text: t("seedData.capture.quote") }] },
            ],
          },
        ],
      }),
    },
  ];
}
