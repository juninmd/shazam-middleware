import exceptionMiddleware from './bin/middleware/exceptionMiddleware';
import logMiddleware from './bin/middleware/logMiddleware';
import handlers from './handler';

const shazamFactory = (options: any) => {
    const resolvedOptions = options.env === undefined ? { ...options, env: process.env } : options;
    return {
        exception: exceptionMiddleware(resolvedOptions).exception,
        log: logMiddleware(resolvedOptions).log,
        handler: handlers(resolvedOptions)
    };
};

export default shazamFactory;