/* What a sentence asks a page to do ("add a task…", "stop detecting"). Pure: normalised text in, {a, …} or null out.
   engine.js resolves names, checks the role and presses the same control a finger would. Runs after voiceIntent.js. */
const has = (t, re) => re.test(t);
const num = (t) => { const m = t.match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
const rest = (m) => (m || '').replace(/^(\s*(to|untuk|called|named|bernama|baru|new)\b)+/g, '').trim();
const ON = /\b(turn on|enable|hidupkan|buka)\b/, OFF = /\b(turn off|disable|matikan|tutup|stop|henti|hentikan)\b/;
const QTY = /\d+\s*(kg|kilo|kilos|g|gram|grams|liter|litre|l)\b/;
const DEL = /\b(delete|remove|padam|buang|hapus)\b/, ADD = /\b(add|new|create|tambah|buat)\b/, EDIT = /\b(edit|change|update|ubah|tukar|kemaskini|kemas kini)\b/;
const SUP = /\b(supplier|pembekal)\b/, TASK = /\b(task|tasks|tugas)\b/;

export function action(t) {
  let m;
  if (has(t, /\b(what can (i|you) (say|do)|help|voice commands?|apa (yang )?((aku|saya) )?(boleh|leh) (\w+ )?(cakap|sebut|buat)|bantuan)\b/)) return { a: 'help' };
  if (has(t, /^(close|tutup|dismiss|go back)( (this|it|ni|panel))?$/)) return { a: 'close' };
  if (has(t, /\b(notifications?|notifikasi|notis)\b/)) {
    const want = has(t, OFF) ? false : has(t, /\b(turn on|enable|hidupkan|on kan)\b/) ? true : null;
    if (want !== null) {
      /* "…for fruit taken / low stock / approvals" is the owner's company switch; without it, this phone */
      const key = has(t, /\b(fruit|taken|buah|diambil)\b/) ? 'pushTaken' : has(t, /\b(stock|stok)\b/) ? 'pushLow' : has(t, /\b(approvals?|kelulusan|lulus)\b/) ? 'pushApproval' : null;
      return key ? { a: 'pushRule', key, on: want } : { a: 'push', on: want };
    }
    return { a: 'notes' };
  }
  if (has(t, /\b(csv)\b/)) return { a: 'csv' };
  if (has(t, /\b(calendar|kalendar)\b/)) return { a: 'calendar' };

  /* own profile */
  if (has(t, /\b(change|upload|edit|tukar|ubah|muat naik)\b/)) {
    if (has(t, /\bcover\b/)) return { a: 'photo', kind: 'cover' };
    if (has(t, /\b(profile|profil)\b/) && has(t, /\b(photo|picture|pic|gambar|foto)\b/)) return { a: 'photo', kind: 'avatar' };
    if (has(t, /\b(my (user ?)?name|user ?name|nama (saya|aku|pengguna))\b/)) return { a: 'editName' };
  }

  if (has(t, /\b(profile|profil)\b/) && has(t, /\b(show|open|view|see|tunjuk|lihat|tengok|buka)\b/)) return { a: 'viewProfile' };

  /* rules with a number or a switch */
  if (has(t, /\breset\b.*\bdemo\b/)) return { a: 'resetDemo' };
  if (has(t, /\b(limit|had|cap)\b/) && num(t) != null) {
    if (has(t, /\b(write ?off|tulis ?off|waste|sisa)\b/)) return { a: 'limit', key: 'limit', n: num(t) };
    if (has(t, /\b(daily|harian|spending|belanja)\b/)) return { a: 'limit', key: 'autoCap', n: num(t) };
    if (has(t, /\border\b/)) return { a: 'limit', key: 'autoLimit', n: num(t) };
  }
  if (has(t, ON) || has(t, OFF)) {
    if (has(t, /\b(confirmation|confirm before|pengesahan)\b/)) return { a: 'switch', key: 'confirm', on: !has(t, OFF) };
    if (has(t, /\b(unusual|anomaly|luar biasa)\b/)) return { a: 'switch', key: 'anomaly', on: !has(t, OFF) };
  }

  /* tasks */
  if (has(t, TASK)) {
    if (has(t, DEL)) return { a: 'delTask' };
    if ((m = t.match(/\b(?:add|new|create|tambah|buat)\b.*?\b(?:task|tugas)\b(.*)$/))) return { a: 'addTask', title: rest(m[1]) };
  }
  if (has(t, /\b(mark|tandakan|complete|finish|siapkan)\b/) || (has(t, TASK) && has(t, /\b(done|siap|selesai)\b/))) return { a: 'doneTask' };
  if (has(t, TASK) && has(t, /\b(show|all|list|open|tunjuk|semua|senarai|buka)\b/)) return { a: 'showTasks' };

  /* home */
  if (has(t, /\b(fix (everything|all)|selesaikan semua|baiki semua)\b/)) return { a: 'fixAll' };
  if (has(t, /\b(play|mainkan)\b/)) return { a: 'play' };

  /* suppliers */
  if (has(t, /\b(phone|telefon|nombor|contact)\b/) && !has(t, ADD) && !has(t, EDIT)) return { a: 'phone' };
  if (has(t, /\b(who supplies|who sells us|siapa (pembekal|supplier)|(supplier|pembekal) (of|for|untuk|bagi))\b/)) return { a: 'supplierOf' };
  if (has(t, SUP)) {
    if (has(t, DEL)) return { a: 'delSupplier' };
    if ((m = t.match(/\b(?:add|new|create|tambah)\b.*?\b(?:supplier|pembekal)\b(.*)$/))) return { a: 'addSupplier', name: rest(m[1]) };
    if (has(t, EDIT)) return { a: 'editSupplier' };
  }

  /* people */
  if (has(t, /\b(invite|jemput)\b/)) return { a: 'invite', role: has(t, /\badmin\b/) ? 'admin' : has(t, /\b(staff|staf)\b/) ? 'staff' : '' };
  if (has(t, /\b(deactivate|nyahaktifkan|nyahaktif)\b/)) return { a: 'member', active: false };
  if (has(t, /\b(reactivate|aktifkan semula)\b/)) return { a: 'member', active: true };
  if ((m = t.match(/\b(?:make|jadikan|set)\b.*\b(admin|staff|staf)$/))) return { a: 'member', role: m[1] === 'admin' ? 'admin' : 'staff' };

  /* items and stock forms */
  if (has(t, /\b(manage|urus)\b.*\b(items?|barang|produk|products?)\b/)) return { a: 'manage' };
  if (has(t, /\b(price|harga)\b/) && has(t, /\b(set|change|update|ubah|tukar|jadikan)\b/) && num(t) != null) return { a: 'setPrice', price: num(t) };
  if (!has(t, QTY) && (m = t.match(/\b(?:add|new|create|tambah)\b.*?\b(?:item|product|barang|produk)\b(.*)$/))) return { a: 'addItem', name: rest(m[1]) };
  if (has(t, /\b(write ?off|tulis ?off|hapus kira)\b/) && has(t, /\b(expired|luput)\b/)) return { a: 'writeOff' };
  if (has(t, /\b(stock ?(count|take)|count (the )?stock|kira(an)? stok)\b/)) return { a: 'count' };
  if (has(t, /^(receive|terima) (stock|stok)( form)?$|\b(receive form|borang terima)\b/)) return { a: 'receiveForm' };

  /* freshness */
  if (has(t, /\b(stock ?in|stok masuk|masukkan stok)\b/) && has(t, /\b(scan|result|keputusan|fruit|buah)\b/)) return { a: 'scanStockIn' };
  if (has(t, /\b(clear|padam|buang)\b.*\b(result|keputusan|scan)\b/)) return { a: 'clearScan' };
  if (!has(t, QTY) && has(t, /\b(waste|buang)\b.*\b(spoiled|rosak|busuk|scanned)\b/)) return { a: 'scanWaste' };
  if (has(t, /\b(upload|muat naik)\b/)) return { a: 'upload' };
  if (has(t, /\b(capture|snap|take (a |the )?(photo|picture)|ambil gambar)\b/)) return { a: 'snap' };
  if (has(t, /\b(scan|imbas)\b/)) return { a: 'scan' };
  if (num(t) != null && has(t, /\b(there (are|is)|ada|set|tukar)\b.*\d+ (pieces?|biji)\b/)) return { a: 'pieces', n: num(t) };

  /* live watch and cameras */
  if (has(t, OFF) && has(t, /\b(camera|kamera|cctv)\b/)) return { a: 'cameraOff' };
  if (has(t, /\b(detect|detecting|detection|pengesanan|mengesan|kesan)\b/)) return { a: 'detect', on: !has(t, OFF) };
  if (has(t, /\b(viewer|penonton)\b/)) return { a: 'watchRole', role: 'view' };
  if (has(t, /\b(camera mode|mod kamera)\b/)) return { a: 'watchRole', role: 'cam' };
  if (has(t, /\b(disconnect|putuskan|putus)\b/)) return { a: 'disconnect' };
  if (has(t, /^(start watching|watch camera|mula tonton|tonton)$/)) return { a: 'connect' };
  if (has(t, /\b(how many|berapa)\b.*\b(shelf|rak)\b/)) return { a: 'shelfCount' };

  /* lists, charts, dates */
  if (has(t, /\b(show more|tunjuk lagi)\b/)) return { a: 'more' };
  if (has(t, /\b(compare|banding|bandingkan)\b/)) return { a: 'toggle', key: 'cmp', on: !has(t, OFF) };
  if (has(t, /\b(forecast|ramalan)\b/)) return { a: 'toggle', key: 'fc', on: !has(t, OFF) && !has(t, /\b(hide|sorok)\b/) };
  if (has(t, /\b(trend|graph|graf|chart|carta)\b/)) {
    const metric = has(t, /\b(waste|sisa|pembaziran)\b/) ? 'waste' : has(t, /\b(usage|penggunaan|guna)\b/) ? 'usage' : has(t, /\b(value|nilai)\b/) ? 'stock' : has(t, /\b(cost|kos)\b/) ? 'cost' : '';
    if (metric) return { a: 'metric', metric };
  }
  if ((m = t.match(/\b(\d+|seven|thirty|sixty|tujuh|tiga puluh|enam puluh) ?(d\b|days?|hari)\b/))) {
    const n = Number(m[1]) || { seven: 7, tujuh: 7, thirty: 30, 'tiga puluh': 30, sixty: 60, 'enam puluh': 60 }[m[1]];
    if (has(t, /\b(show|tunjuk|last|lepas|range|julat|cost|kos|analytics|analitik)\b/)) return { a: 'range', n };
  }
  if (has(t, /\b(show|tunjuk|activity|aktiviti)\b/)) {
    if (has(t, /\b(yesterday|semalam|kelmarin)\b/)) return { a: 'day', back: 1 };
    if (has(t, /\b(today|hari ini)\b/) && has(t, /\b(activity|aktiviti)\b/)) return { a: 'day', back: 0 };
    if (has(t, /\b(week|minggu)\b/)) return { a: 'period', period: 'week' };
    if (has(t, /\b(month|bulan)\b/)) return { a: 'period', period: 'month' };
  }
  if (has(t, /\b(all items|semua item)\b/)) return { a: 'allItems' };
  if (has(t, /\b(analytics|analitik)\b/)) return { a: 'focus' };

  /* about one item (the caller ignores these when no item is named) */
  if (has(t, DEL) && has(t, /\b(item|product|barang|produk)\b/) && !has(t, QTY)) return { a: 'delItem' };
  if (has(t, /\b(edit|ubah|kemaskini|kemas kini)\b/)) return { a: 'editItem' };
  return null;
}
