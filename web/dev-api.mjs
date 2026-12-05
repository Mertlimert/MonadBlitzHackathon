// Yerel geliştirme için /api/state ve /api/fund sunucusu (Vercel'de buna gerek yok).
// Kullanım:  node dev-api.mjs            -> yerel zincir (contracts: npm run node + npm run deploy:local)
//            node dev-api.mjs testnet    -> Monad testnet (TREASURY_KEY ortamdan gelmeli)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2] === 'testnet' ? 'monadTestnet' : 'localhost';
const dep = JSON.parse(
  fs.readFileSync(path.join(here, '..', 'contracts', 'deployments', `${mode}.json`), 'utf8')
);

process.env.CONTRACT_ADDRESS ||= dep.address;
if (mode === 'localhost') {
  process.env.RPC_URLS ||= 'http://127.0.0.1:8545';
  // Hardhat'in herkesçe bilinen 0 numaralı deneme hesabı; yalnızca yerel zincirde değeri var.
  process.env.TREASURY_KEY ||= '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
}

const handlers = {
  '/api/state': (await import('./api/state.js')).default,
  '/api/fund': (await import('./api/fund.js')).default,
};

const port = Number(process.env.API_PORT || 8787);
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const h = handlers[url.pathname];
    if (!h) {
      res.statusCode = 404;
      return res.end('yok');
    }
    try {
      await h(req, res);
    } catch (e) {
      res.statusCode = 500;
      res.end(String(e?.message || e));
    }
  })
  .listen(port, () => console.log(`API ${mode} · http://localhost:${port} · kontrat ${dep.address}`));
