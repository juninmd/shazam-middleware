import commonHandler from './bin/handler/commonHandler';
import { createAlertGate } from './bin/util/alertGate';

const handlers = (options: any, gate = createAlertGate(options.notify)) => {
    console.log("[ShazaM] Handlers Activated");

    commonHandler(options, 'Global Error', 'uncaughtException', gate);
    commonHandler(options, 'Promise Error', 'unhandledRejection', gate);
};

export default handlers;