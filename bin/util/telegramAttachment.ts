import telegramApi from '../api/telegramApi';
import checkBrowser, { describeBrowser } from '../util/userAgentUtil';
import normalizeError from '../util/normalizeError';
import environmentName from './environment';
import { redactPath, requestUrl } from './requestUrl';
import escape from './telegramMarkdown';
import { MAX_URL_LENGTH, TELEGRAM_MAX_MESSAGE, truncate, truncateEscaped } from './truncate';

const telegramAttachment = (err: any, req: any, date: Date, meta: { errorType?: string; color?: string }, options: any) => {
    let browserN = req._browserInfo || checkBrowser(req.headers['user-agent']);
    const normalized = normalizeError(err);
    const browser = describeBrowser(browserN);

    let message = `*${escape(truncate(normalized.developerMessage, 500))}*\n\n`;
    message += `*Link:* ${escape(truncate(requestUrl(req, options), MAX_URL_LENGTH))}\n`;
    message += `*Error Type:* ${escape(meta.errorType || 'Unknown')}\n`;
    message += `*Environment:* ${escape(environmentName(options))}
`;
    message += `*Agent:* ${escape(browser.agent)}
`;
    message += `*O\\.S\\.:* ${escape(browser.os)}
`;
    message += `*Mobile:* ${escape(browser.mobile)}
`;
    message += `*Method:* ${escape(req.method)}\n`;
    message += `*Url:* ${escape(truncate(redactPath(req.originalUrl, options), MAX_URL_LENGTH))}\n`;

    if (normalized.stack) {
        const open = '\n```\n';
        const close = '\n```';
        const budget = TELEGRAM_MAX_MESSAGE - message.length - open.length - close.length;
        if (budget > 0) message += open + truncateEscaped(escape(normalized.stack), budget) + close;
    }

    telegramApi(options, message);
};

export default telegramAttachment;
