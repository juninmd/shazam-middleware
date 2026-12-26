import slackAttachment from '../util/slackAttachment';
import telegramAttachment from '../util/telegramAttachment';
import discordAttachment from '../util/discordAttachment';
import { createAlertGate } from '../util/alertGate';
import checkBrowser from '../util/userAgentUtil';
import normalizeError, { type NormalizedError } from '../util/normalizeError';
import resolveExpose, { type Expose } from '../util/expose';
import { Response, NextFunction } from 'express';

const sendResult = (normalized: NormalizedError, req: any, res: Response, expose: Expose) => {
    res.status(normalized.statusCode).send({
        message: {
            developerMessage: expose.developerMessage ? normalized.developerMessage : undefined,
            userMessage: normalized.userMessage,
        },
        details: {
            stack: expose.stack && normalized.stack || undefined,
            route: `${req.method} - ${req.protocol + '://' + req.headers['host'] + req.originalUrl}`,
            date: new Date()
        },
        statusCode: normalized.statusCode,
    });
};

const exceptionMiddleware = (options: any, gate = createAlertGate(options.notify)) => {
    return {
        exception: (err: any, req: any, res: Response, next: NextFunction) => {
            const normalized = normalizeError(err);
            const date = new Date();
            console.error(`[ShazaM] Common Error: ${normalized.developerMessage}`);
            if (normalized.stack && normalized.statusCode >= 500)
                console.error(normalized.stack);

            if (req && req.headers && !req._browserInfo) {
                req._browserInfo = checkBrowser(req.headers['user-agent']);
            }

            const notifiable = (options.slack || options.telegram || options.discord) && (normalized.statusCode >= 500 && normalized.statusCode <= 599);
            const errorType = notifiable
                ? gate.admit('Route', { message: normalized.developerMessage, stack: normalized.stack, statusCode: normalized.statusCode })
                : null;
            if (errorType !== null) {
                const meta = { errorType, color: '#FFFF00' };

                if (options.slack)
                    slackAttachment(err, req, date, meta, options);

                if (options.telegram)
                    telegramAttachment(err, req, date, meta, options);

                if (options.discord)
                    discordAttachment(err, req, date, meta, options);
            }

            if (res.headersSent) {
                return next(err);
            }

            sendResult(normalized, req, res, resolveExpose(options));
        }
    };
};

export default exceptionMiddleware;
