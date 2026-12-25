import exceptionMiddleware from './bin/middleware/exceptionMiddleware';
import logMiddleware from './bin/middleware/logMiddleware';
import handlers from './handler';
import { createAlertGate } from './bin/util/alertGate';

const shazamFactory = (options: any) => {
    const resolvedOptions = options.env === undefined ? { ...options, env: process.env } : options;
    const gate = createAlertGate(resolvedOptions.notify);
    return {
        exception: exceptionMiddleware(resolvedOptions, gate).exception,
        log: logMiddleware(resolvedOptions).log,
        handler: handlers(resolvedOptions, gate)
    };
};

export default shazamFactory;