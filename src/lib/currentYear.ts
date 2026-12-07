/**
 * フッターの著作権表示に使う年。描画のたびに求めず、モジュール読み込み時に一度だけ決める。
 * Year for copyright footers, computed once at module load rather than on every render.
 */
export const CURRENT_YEAR = new Date().getFullYear();
