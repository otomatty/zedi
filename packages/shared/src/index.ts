/**
 * サーバ・クライアント・管理画面で共有するため、React や Node 専用 API に依存させない。
 */
export { TAG_NAME_CHAR_CLASS } from "./tagCharacterClass.js";
export {
  DOMAIN_REGEX,
  FREE_EMAIL_DOMAINS,
  normalizeDomainInput,
  type DomainValidationError,
  type DomainValidationResult,
} from "./freeEmailDomains.js";
