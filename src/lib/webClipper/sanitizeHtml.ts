import DOMPurify from "dompurify";
import { ALLOWED_ATTR, ALLOWED_TAGS } from "./sanitizeHtmlConfig";

export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...ALLOWED_TAGS],
    ALLOWED_ATTR: [...ALLOWED_ATTR],
    ALLOW_DATA_ATTR: false,
  });
}
