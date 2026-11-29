import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, supabaseConfigured } from '../lib/supabaseClient';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '../landing.css';

export const path = '/';
export const title = 'SmartStock Intelligence: know what to order before you run out';

/* Everything the page says, in both languages. Only things the product really does today. */
const T = {
  en: {
    features: 'Features', start: 'Getting started', navFaq: 'Questions', signin: 'Sign in', create: 'Create your company',
    h1: 'Order before you run out.',
    sub: 'SmartStock tracks your stock, forecasts what will run out or spoil, and drafts the purchase orders. Your team updates it by voice.',
    q: 'When will fuji apple run out?', a: 'Fuji apple: about 7.5 days at today’s pace. 32 kg on hand.',
    heroAlt: 'The SmartStock home screen: business health score and live stock levels for each item',
    f1h: 'It tells you what runs out, and when.',
    f1p: 'SmartStock reads your daily usage and the expiry dates on each batch. It forecasts the day an item runs out, how much is likely to spoil first, and drafts the order for the supplier. You see the reason next to every suggestion and approve it with one tap.',
    f1alt: 'An approval card: order 40 kg Sunkist orange for RM 120, forecast to run out in 2 days',
    f2h: 'You decide how much it does on its own.',
    f2p: 'Start by approving every order. When you trust it, let it place small ones itself.',
    t1h: 'Suggest only', t1p: 'Shows what to order. You create every order.',
    t2h: 'Draft orders', t2p: 'Prepares each purchase order and waits for your approval.',
    t3h: 'Auto-order', t3p: 'Places orders up to your limit. Anything bigger waits for you.', t3l: 'RM 100 an order, RM 500 a day',
    f2n: 'Every automatic order is recorded in the activity log as SmartStock AI.',
    f3h: 'Say it. Don’t type it.',
    f3p: 'Staff tap the orb and speak, in English or Bahasa Melayu, with wet hands in the stock room. SmartStock records the movement and asks only when it is not sure.',
    f3alt: 'The staff screen: Use stock, Receive stock, Check freshness and Report waste',
    say: ['We used 2 kg fuji apple', 'Waste 2 kg banana', 'When will fuji apple run out?', 'Show low stock'],
    moreH: 'And the rest of the shop.',
    more: [
      ['Photo freshness check (beta)', 'Photograph apples, bananas or oranges. SmartStock rates them fresh, use soon or spoiled, and a worker confirms anything it is unsure about.'],
      ['Tasks that write themselves', 'Use-first batches, items at risk of spoiling, low stock and deliveries due appear as tasks and close when the problem is gone.'],
      ['Activity log', 'See who did what and when, with old and new values. Owners and admins only.'],
      ['Owner, admin and staff', 'Each role sees what it needs. The owner decides whether admins can see costs.'],
      ['Two languages', 'Every screen and voice command works in English and Bahasa Melayu.'],
      ['Your data stays yours', 'Each company’s data is kept separate. Nobody outside your team can open it.'],
    ],
    stH: 'Getting started takes an afternoon.',
    steps: [
      ['Create your company', 'Sign up with email or Google. Staff join with an invite code from the owner.'],
      ['Add items and suppliers', 'Name each item, set its reorder level and shelf life, and say who supplies it.'],
      ['Record stock as you work', 'Forecasts sharpen with every day of usage you record.'],
    ],
    faqH: 'Questions',
    faq: [
      ['Do I need special hardware?', 'No. It runs in the browser on a phone or a computer.'],
      ['Can SmartStock order without asking me?', 'Only if you turn on Auto-order, and only inside the limits you set. By default every order waits for approval.'],
      ['What does the freshness check cover?', 'Apples, bananas and oranges today. It is an indicator, not a verdict: a worker confirms anything uncertain. Please photograph a few fruit at a time.'],
      ['Who can see my costs?', 'The owner. Admins see costs only if the owner turns that on. Staff never do.'],
      ['What does it cost?', 'Creating an account is free today.'],
    ],
    ctaH: 'See what runs out this week.', ctaP: 'Create your company, add a few items and record today’s stock.',
    foot: 'Made in Malaysia', rights: '© 2026 SmartStock Intelligence',
  },
  ms: {
    features: 'Ciri-ciri', start: 'Mula guna', navFaq: 'Soalan', signin: 'Log masuk', create: 'Cipta syarikat anda',
    h1: 'Pesan sebelum stok habis.',
    sub: 'SmartStock jejak stok anda, ramal apa yang akan habis atau rosak, dan sediakan draf pesanan pembelian. Pasukan anda kemas kini dengan suara.',
    q: 'Bila epal fuji habis?', a: 'Epal fuji: lebih kurang 7.5 hari pada kadar semasa. 32 kg di tangan.',
    heroAlt: 'Skrin utama SmartStock: skor kesihatan perniagaan dan paras stok langsung bagi setiap item',
    f1h: 'Ia beritahu apa yang akan habis, dan bila.',
    f1p: 'SmartStock membaca penggunaan harian dan tarikh luput setiap kelompok. Ia meramal hari sesuatu item habis, berapa banyak mungkin rosak dahulu, dan menyediakan draf pesanan untuk pembekal. Sebab dipaparkan di sebelah setiap cadangan dan anda lulus dengan satu ketikan.',
    f1alt: 'Kad kelulusan: pesan 40 kg oren Sunkist berharga RM 120, ramalan habis dalam 2 hari',
    f2h: 'Anda tentukan setakat mana ia bertindak sendiri.',
    f2p: 'Mula dengan meluluskan setiap pesanan. Bila anda percaya, biar ia buat pesanan kecil sendiri.',
    t1h: 'Cadang sahaja', t1p: 'Tunjuk apa yang perlu dipesan. Anda buat setiap pesanan.',
    t2h: 'Draf pesanan', t2p: 'Sediakan setiap pesanan pembelian dan tunggu kelulusan anda.',
    t3h: 'Auto-order', t3p: 'Buat pesanan sehingga had anda. Yang lebih besar menunggu anda.', t3l: 'RM 100 sepesanan, RM 500 sehari',
    f2n: 'Setiap pesanan automatik direkod dalam log aktiviti sebagai SmartStock AI.',
    f3h: 'Sebut sahaja. Tak perlu menaip.',
    f3p: 'Staf ketik orb dan bercakap, dalam Bahasa Melayu atau English, walaupun tangan basah di bilik stok. SmartStock merekod pergerakan dan bertanya hanya bila tidak pasti.',
    f3alt: 'Skrin staf: Guna stok, Terima stok, Semak kesegaran dan Lapor sisa',
    say: ['Kami guna 2 kilo epal fuji', 'Buang 2 kilo pisang', 'Bila epal fuji habis?', 'Tunjuk stok rendah'],
    moreH: 'Dan selebihnya untuk kedai anda.',
    more: [
      ['Semakan kesegaran melalui foto (beta)', 'Ambil gambar epal, pisang atau oren. SmartStock menilai segar, guna segera atau rosak, dan pekerja mengesahkan apa-apa yang tidak pasti.'],
      ['Tugas yang tercipta sendiri', 'Kelompok guna-dahulu, item berisiko rosak, stok rendah dan penghantaran yang patut tiba muncul sebagai tugas dan tutup bila masalah selesai.'],
      ['Log aktiviti', 'Lihat siapa buat apa dan bila, dengan nilai lama dan baharu. Pemilik dan admin sahaja.'],
      ['Pemilik, admin dan staf', 'Setiap peranan nampak apa yang perlu. Pemilik tentukan sama ada admin boleh lihat kos.'],
      ['Dua bahasa', 'Setiap skrin dan arahan suara berfungsi dalam Bahasa Melayu dan English.'],
      ['Data anda kekal milik anda', 'Data setiap syarikat diasingkan. Orang di luar pasukan anda tidak boleh membukanya.'],
    ],
    stH: 'Mula guna mengambil masa petang sahaja.',
    steps: [
      ['Cipta syarikat anda', 'Daftar dengan emel atau Google. Staf menyertai dengan kod jemputan daripada pemilik.'],
      ['Tambah item dan pembekal', 'Namakan setiap item, tetapkan paras susun semula dan hayat simpanan, dan nyatakan pembekalnya.'],
      ['Rekod stok semasa bekerja', 'Ramalan menjadi lebih tepat dengan setiap hari penggunaan yang direkod.'],
    ],
    faqH: 'Soalan',
    faq: [
      ['Adakah saya perlukan perkakasan khas?', 'Tidak. Ia berjalan dalam pelayar pada telefon atau komputer.'],
      ['Bolehkah SmartStock memesan tanpa bertanya?', 'Hanya jika anda hidupkan Auto-order, dan hanya dalam had yang anda tetapkan. Secara lalai setiap pesanan menunggu kelulusan.'],
      ['Apa yang dicakup semakan kesegaran?', 'Epal, pisang dan oren buat masa ini. Ia penunjuk, bukan keputusan akhir: pekerja mengesahkan apa-apa yang tidak pasti. Sila ambil gambar beberapa buah pada satu masa.'],
      ['Siapa boleh lihat kos saya?', 'Pemilik. Admin hanya nampak kos jika pemilik membenarkan. Staf tidak pernah nampak.'],
      ['Berapa harganya?', 'Mencipta akaun adalah percuma buat masa ini.'],
    ],
    ctaH: 'Lihat apa yang akan habis minggu ini.', ctaP: 'Cipta syarikat anda, tambah beberapa item dan rekod stok hari ini.',
    foot: 'Dibuat di Malaysia', rights: '© 2026 SmartStock Intelligence',
  },
};

const Ring = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="11" fill="none" stroke="#0A84FF" strokeWidth="3" strokeDasharray="52 100" strokeLinecap="round" transform="rotate(-90 14 14)" />
    <circle cx="14" cy="14" r="6" fill="none" stroke="#34C759" strokeWidth="3" strokeDasharray="26 100" strokeLinecap="round" transform="rotate(-90 14 14)" />
  </svg>
);

const reduced = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The one moving thing on the page: a question is typed once, then the answer appears. */
function Exchange({ q, a }) {
  const [n, setN] = useState(reduced() ? q.length : 0);
  const [done, setDone] = useState(reduced());
  useEffect(() => {
    if (reduced()) { setN(q.length); setDone(true); return undefined; }
    setN(0); setDone(false);
    let i = 0, t2;
    const t = setInterval(() => {
      i += 1; setN(i);
      if (i >= q.length) { clearInterval(t); t2 = setTimeout(() => setDone(true), 450); }
    }, 42);
    return () => { clearInterval(t); clearTimeout(t2); };
  }, [q]);
  return (
    <div className="lp-tag lp-exchange" role="img" aria-label={`${q} ${a}`}>
      <p className="lp-q"><span aria-hidden="true">{q.slice(0, n)}</span><i className="lp-caret" aria-hidden="true" /></p>
      <p className={`lp-a ${done ? 'on' : ''}`} aria-hidden="true">{a}</p>
    </div>
  );
}

export default function Landing() {
  const nav = useNavigate();
  const [ready, setReady] = useState(false);
  const [lang, setLang] = useState(() => {
    try { const s = localStorage.getItem('ss-landing-lang'); if (s === 'en' || s === 'ms') return s; } catch { /* private mode */ }
    return (navigator.language || '').toLowerCase().startsWith('ms') ? 'ms' : 'en';
  });
  const t = T[lang];

  /* Signed-in people go straight to the app. A failed Google sign-in is shown on the login page. */
  useEffect(() => {
    const { search, hash } = window.location;
    if (/error_description=/.test(search + hash)) { nav('/login' + search + hash, { replace: true }); return undefined; }
    if (!supabaseConfigured) { setReady(true); return undefined; }
    let off = false;
    supabase.auth.getSession()
      .then(({ data }) => { if (off) return; if (data.session) nav('/app', { replace: true }); else setReady(true); })
      .catch(() => { if (!off) setReady(true); });
    return () => { off = true; };
  }, [nav]);

  useEffect(() => {
    document.documentElement.lang = lang === 'ms' ? 'ms' : 'en';
    try { localStorage.setItem('ss-landing-lang', lang); } catch { /* ignore */ }
  }, [lang]);

  const go = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); };

  if (!ready) return <div className="lp" />;
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <Link to="/" className="lp-brand" aria-label="SmartStock"><Ring /><span>SmartStock</span></Link>
          <nav className="lp-links" aria-label="Sections">
            <a href="#features" onClick={go('features')}>{t.features}</a>
            <a href="#start" onClick={go('start')}>{t.start}</a>
            <a href="#faq" onClick={go('faq')}>{t.navFaq}</a>
          </nav>
          <div className="lp-nav-r">
            <button className="lp-lang" type="button" onClick={() => setLang(lang === 'en' ? 'ms' : 'en')} aria-label={lang === 'en' ? 'Tukar ke Bahasa Melayu' : 'Switch to English'}>{lang === 'en' ? 'BM' : 'EN'}</button>
            <Link to="/login" className="lp-signin">{t.signin}</Link>
            <Link to="/login?new=1" className="lp-btn" data-new="1">{t.create}</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-in">
            <div className="lp-hero-t">
              <h1>{t.h1}</h1>
              <p className="lp-sub">{t.sub}</p>
              <div className="lp-cta">
                <Link to="/login?new=1" className="lp-btn lp-btn-l" data-new="1">{t.create}</Link>
                <Link to="/login" className="lp-ghost">{t.signin}</Link>
              </div>
            </div>
            <div className="lp-hero-v">
              <img className="lp-shot" src="/landing/home.webp" width="1680" height="930" alt={t.heroAlt} fetchpriority="high" />
              <Exchange q={t.q} a={t.a} />
            </div>
          </div>
        </section>

        <section id="features" className="lp-sec">
          <div className="lp-wrap lp-split">
            <div className="lp-copy"><h2>{t.f1h}</h2><p>{t.f1p}</p></div>
            <img className="lp-shot lp-shot-s" src="/landing/approve.webp" width="815" height="820" alt={t.f1alt} loading="lazy" />
          </div>
        </section>

        <section className="lp-sec lp-tint">
          <div className="lp-wrap">
            <div className="lp-copy lp-copy-wide"><h2>{t.f2h}</h2><p>{t.f2p}</p></div>
            <div className="lp-tickets" role="list">
              <div className="lp-tag" role="listitem"><h3>{t.t1h}</h3><p>{t.t1p}</p></div>
              <div className="lp-tag" role="listitem"><h3>{t.t2h}</h3><p>{t.t2p}</p></div>
              <div className="lp-tag lp-tag-on" role="listitem"><h3>{t.t3h}</h3><p>{t.t3p}</p><span className="lp-limit">{t.t3l}</span></div>
            </div>
            <p className="lp-note">{t.f2n}</p>
          </div>
        </section>

        <section className="lp-sec">
          <div className="lp-wrap lp-split lp-split-r">
            <img className="lp-shot lp-phone" src="/landing/phone.webp" width="780" height="1270" alt={t.f3alt} loading="lazy" />
            <div className="lp-copy">
              <h2>{t.f3h}</h2><p>{t.f3p}</p>
              <ul className="lp-say">{t.say.map((s) => <li key={s}>“{s}”</li>)}</ul>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-tint">
          <div className="lp-wrap">
            <h2 className="lp-h-solo">{t.moreH}</h2>
            <dl className="lp-more">
              {t.more.map(([h, p]) => (<div key={h}><dt>{h}</dt><dd>{p}</dd></div>))}
            </dl>
          </div>
        </section>

        <section id="start" className="lp-sec">
          <div className="lp-wrap lp-split lp-split-steps">
            <div className="lp-copy"><h2>{t.stH}</h2></div>
            <ol className="lp-steps">
              {t.steps.map(([h, p]) => (<li key={h}><b>{h}</b><span>{p}</span></li>))}
            </ol>
          </div>
        </section>

        <section id="faq" className="lp-sec lp-tint">
          <div className="lp-wrap lp-split lp-split-steps">
            <div className="lp-copy"><h2>{t.faqH}</h2></div>
            <div className="lp-faq">
              {t.faq.map(([q, a]) => (<details key={q}><summary>{q}</summary><p>{a}</p></details>))}
            </div>
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-wrap lp-final-in">
            <div><h2>{t.ctaH}</h2><p>{t.ctaP}</p></div>
            <Link to="/login?new=1" className="lp-btn lp-btn-w" data-new="1">{t.create}</Link>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <span className="lp-brand"><Ring size={22} /><span>SmartStock</span></span>
          <span>{t.rights}</span>
          <span>{t.foot}</span>
        </div>
      </footer>
    </div>
  );
}
