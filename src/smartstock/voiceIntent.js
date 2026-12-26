/* Commands the single-keyword rules in run() would read wrongly ("cancel order 12" is not a new order, "log out" is not the log).
   Pure: takes the normalised sentence, returns what was asked or null. Item and role checks stay in engine.js. */
const ORDER = /\b(order|orders|po|tempahan)\b/;
const SET = /\b(set|change|switch|tukar|ubah|jadikan|turn|hidupkan|matikan|enable|disable|use|guna)\b/;
const OFF = /\b(turn off|off|disable|matikan|tutup|stop)\b/;
const QTY = /\d+\s*(kg|kilo|kilos|g|gram|grams|biji|pcs|liter|litre|l)\b/;

export function special(t) {
  let m;
  if (/\b(log ?out|sign ?out|log keluar|daftar keluar)\b/.test(t)) return { k: 'logout' };

  if (SET.test(t)) {
    const level = /\bauto ?-?order\b|\bauto order\b/.test(t) ? 'auto' : /\b(draft|draf) orders?\b/.test(t) ? 'draft' : /\b(suggest only|cadang sahaja)\b/.test(t) ? 'suggest' : '';
    if (level) return { k: 'autonomy', level };
    if ((m = t.match(/\b(?:expiry|expiring|luput)\b.*?\b(\d+)\s*(?:days?|hari)\b/))) return { k: 'expDays', days: +m[1] };
  }
  if (/\b(turn|enable|disable|matikan|hidupkan|tutup)\b/.test(t)) {
    if (/\b(low ?-?stock alerts?|amaran stok rendah)\b/.test(t)) return { k: 'rule', rule: 'lowAlert', on: !OFF.test(t) };
    if (/\b(expiry alerts?|amaran luput)\b/.test(t)) return { k: 'rule', rule: 'expAlert', on: !OFF.test(t) };
  }
  if (/\b(let|allow|benarkan|bagi|stop|jangan|don t|dont|hide|sorok)\b/.test(t) && /\badmins?\b/.test(t) && /\b(costs?|kos)\b/.test(t))
    return { k: 'rule', rule: 'adminFinance', on: !/\b(stop|jangan|don t|dont|hide|sorok|tak)\b/.test(t) };

  if (/\b(activity|aktiviti|history|sejarah)\b/.test(t) && /\b(order|orders|stock|stok|rules?|tetapan|tasks?|tugas)\b/.test(t))
    return { k: 'activity', filter: ORDER.test(t) ? 'orders' : /\b(rules?|tetapan)\b/.test(t) ? 'rules' : /\b(tasks?|tugas)\b/.test(t) ? 'tasks' : 'stock' };
  if (/\b(who|siapa)\b.*\b(receive|received|terima|masukkan)\b/.test(t)) return { k: 'activity', filter: 'stock' };

  if (ORDER.test(t) && !QTY.test(t)) {
    const no = (t.match(/\b(?:order|po|tempahan)\s*(?:number|nombor|no)?\s*#?\s*(\d+)\b/) || [])[1];
    if (/\b(cancel|batal|batalkan)\b/.test(t)) return { k: 'cancelPO', no: no ? +no : null };
    if (/\b(where|status|mana|arrived?|sampai|bila)\b/.test(t) && !/\b(receive|terima)\b/.test(t)) return { k: 'orderStatus' };
    if (/\b(receive|received|terima)\b/.test(t)) return { k: 'receivePO', no: no ? +no : null };
  }

  if (/\b(start|mula|mulakan|hidupkan|buka|open)\b.*\b(kamera|camera|cctv)\b/.test(t)) return { k: 'startCamera' };

  /* questions about one item; the caller ignores these when no item is named */
  if (!SET.test(t) && !QTY.test(t) && !/\b(buang|waste|terima|receive|order|tempah)\b/.test(t)) {
    if (/\b(kos|cost|modal|harga beli|buying price)\b/.test(t) && !/\b(why|kenapa|mengapa|today|hari ini)\b/.test(t)) return { k: 'itemCost' };
    if (/\b(harga|price|per kilo|per kg|sekilo)\b/.test(t)) return { k: 'itemPrice' };
    if (/\b(expire|expires|expiry|luput|tamat tempoh)\b/.test(t)) return { k: 'itemExpiry' };
  }
  return null;
}
