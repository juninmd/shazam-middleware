// Shows the log lines and the alert that Slack would receive. Nothing leaves this machine: the webhook is a local server.
// Run: bun examples/local-alert.ts
import express from 'express';
import shazamFactory from '../app';

const userAgent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

const webhook = express().use(express.json()).post('/hook', (req, res) => {
    const [alert] = req.body.attachments;
    console.log(`\nWebhook got an alert for #${req.body.channel}: ${req.body.text}`);
    console.log(`  ${alert.title}`);
    for (const field of alert.fields) console.log(`  ${`${field.title}:`.padEnd(13)} ${field.value}`);
    console.log(`  ${alert.pretext.split('\n')[1].trim().replace(process.cwd(), '.')}`);
    res.send('ok');
}).listen(0);

const port = (server: any): number => server.address().port;
const shazam = shazamFactory({
    api: { name: 'Shop API', version: 1 },
    env: { NODE_ENV: 'staging' },
    slack: { urlHook: `http://localhost:${port(webhook)}/hook`, channel: 'alerts' },
});

const app = express();
app.use(shazam.log);
app.get('/products', (_req, res) => { res.json([]); });
app.get('/orders/:id', (_req, _res) => { throw new Error('orders table is locked'); });
app.get('/coupons/:code', (_req, _res, next) => next({ statusCode: 404, message: { userMessage: 'Coupon not found' } }));
app.use(shazam.exception);

const server = app.listen(0);
for (const path of ['/products', '/coupons/XMAS', '/orders/42']) {
    const response = await fetch(`http://localhost:${port(server)}${path}`, { headers: { 'User-Agent': userAgent } });
    await response.text();
}
setTimeout(() => process.exit(0), 300); // time for the alert to arrive
