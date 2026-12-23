// Daily check of the ward WhatsApp invite links (run by .github/workflows/check-ward-links.yml).
// The repo is public, so this script never prints a link or ward name: only counts.
const ENDPOINT = process.env.SHEET_ENDPOINT, KEY = process.env.CHECKER_KEY;
if (!ENDPOINT || !KEY) { console.error('SHEET_ENDPOINT and CHECKER_KEY secrets are required'); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
 
export function classifyHtml(html) {
  const meta = p => (html.match(new RegExp(`<meta[^>]+property="og:${p}"[^>]+content="([^"]*)"`, 'i')) ||
                     html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="og:${p}"`, 'i')) || [])[1]?.trim() || '';
  const title = meta('title'), image = meta('image');
  const generic = /^(whatsapp( group invite| web)?|share on whatsapp)$/i.test(title);
  if (/pps\.whatsapp\.net/.test(image) || (title && !generic)) return 'OK';
  if (generic || /invite link (was|has been) reset|link (is )?(invalid|revoked)/i.test(html)) return 'Reset or expired';
  return 'Could not check';          // never raise a false alarm on a page we can't read
}
 
async function check(link) {
  if (!/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,}/.test(link)) return 'Reset or expired';
  for (const wait of [0, 10000, 30000]) {
    if (wait) await sleep(wait);
    try {
      const res = await fetch(link, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' }, redirect: 'follow' });
      if (res.status === 429) continue;
      if (res.status === 404 || res.status === 410) return 'Reset or expired';
      if (!res.ok) return 'Could not check';
      return classifyHtml(await res.text());
    } catch { return 'Could not check'; }
  }
  return 'Could not check';
}
 
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const res = await fetch(`${ENDPOINT}?action=links&key=${encodeURIComponent(KEY)}`);
  const data = await res.json();
  if (!data.ok) { console.error('Sheet refused the request: ' + data.error); process.exit(1); }
  const cache = new Map(), results = [];
  for (const r of data.links) {
    if (!r.link) continue;
    if (!cache.has(r.link)) { cache.set(r.link, await check(r.link)); await sleep(1500); }
    results.push({ row: r.row, status: cache.get(r.link) });
  }
  const count = s => results.filter(r => r.status === s).length;
  console.log(`Checked ${cache.size} links: ${count('OK')} OK, ${count('Reset or expired')} reset/expired, ${count('Could not check')} could not check.`);
  const save = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'linkResults', key: KEY, results }) });
  const out = await save.json().catch(() => ({}));
  if (!out.ok) { console.error('Saving results failed: ' + (out.error || save.status)); process.exit(1); }
  console.log('Results saved to the sheet.');
}
 
