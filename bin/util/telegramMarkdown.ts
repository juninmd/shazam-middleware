// Telegram MarkdownV2 requires escaping backslash and backtick too; an unescaped one makes
// Telegram reject the whole message with HTTP 400, dropping the alert.
const ESCAPE_REGEX = /[_*[\]()~\x60>#+\-=|{}.!\x5c]/g;

export const escapeMarkdownV2 = (text: any): string =>
    (text || '').toString().replace(ESCAPE_REGEX, '\\$&');

export default escapeMarkdownV2;
