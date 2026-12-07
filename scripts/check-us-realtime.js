// 미국 장중에 Yahoo 시세가 실시간인지 네이버(실시간)와 나란히 비교한다.
// 사용: npm run check:us   (미국 정규장: 한국 시간 23:30~06:00, 서머타임 중 22:30~05:00)
const SAMPLES = Number(process.env.SAMPLES) || 13;
const GAP_MS = 5000;
const UA = { 'User-Agent': 'Mozilla/5.0' };

async function yahoo(sym) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=1d`, { headers: UA });
  const m = (await r.json()).chart.result[0].meta;
  return { price: m.regularMarketPrice, at: m.regularMarketTime * 1000 };
}

async function naver(code) {
  const r = await fetch(`https://polling.finance.naver.com/api/realtime/worldstock/stock/${code}`, { headers: UA });
  const d = (await r.json()).datas[0];
  return { price: Number(d.closePrice.replace(/,/g, '')), at: Date.parse(d.localTradedAt), status: d.marketStatus };
}

const sec = (ms) => `${Math.round(ms / 1000)}초 전`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const first = await naver('NVDA.O');
  if (first.status && first.status !== 'OPEN' && !process.env.FORCE) {
    console.log(`지금은 미국 장이 열려 있지 않습니다 (네이버 상태: ${first.status}). 장중에 다시 실행하세요.`);
    return;
  }
  const lags = []; // 네이버(실시간) 체결 시각보다 Yahoo가 얼마나 뒤처졌나
  let same = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const now = Date.now();
    const [y, n] = await Promise.all([yahoo('NVDA'), naver('NVDA.O')]);
    lags.push(n.at - y.at);
    if (Math.abs(y.price - n.price) < 0.015) same++;
    console.log(`${new Date(now).toTimeString().slice(0, 8)}  Yahoo $${y.price} (${sec(now - y.at)})  |  네이버 $${n.price} (${sec(now - n.at)})`);
    if (i < SAMPLES - 1) await sleep(GAP_MS);
  }
  const maxLag = Math.max(0, ...lags) / 1000;
  console.log(`\nYahoo가 네이버보다 최대 ${Math.round(maxLag)}초 뒤처짐, 같은 가격: ${same}/${SAMPLES}회`);
  console.log(maxLag > 60
    ? '→ Yahoo가 지연 시세입니다. 미국 주식도 네이버로 바꾸는 게 좋습니다.'
    : '→ Yahoo도 실시간에 가깝습니다. 그대로 써도 됩니다.');
})().catch((e) => { console.error('측정 실패:', e.message); process.exit(1); });
