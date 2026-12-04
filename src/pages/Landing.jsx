import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, supabaseConfigured } from '../lib/supabaseClient';
import '../landing.css';

export const path = '/';
export const title = 'SmartStock Intelligence: know what to order before you run out';

/* Everything the page says, in both languages. Only things the product really does today. */
const T = {
  en: {
    features: 'How it works', start: 'Get started', navFaq: 'Questions', signin: 'Sign in', create: 'Create your company',
    createShort: 'Start free',
    lvd: ['SmartStock only shows what to order. You decide everything.', 'SmartStock prepares the purchase order. You approve it with one tap.', 'SmartStock places small orders itself, inside your limits, and tells you.'],
    resp: ['Recorded: fuji apple, 2 kg used. Stock left: 18 kg.', 'Recorded: banana, 2 kg waste. Reason asked: expired?', 'Fuji apple runs out in about 7.5 days. Draft order ready.', '2 items low: Sunkist orange (2 days) and Banana (out).', 'Recorded: fuji apple, 20 kg received. Batch expiry asked.', 'Open the camera and photograph a few fruit. A worker confirms.'],
    tapHint: 'Tap a phrase to see the reply',
    badge: 'For food shops and grocers',
    h1a: 'Order before', h1b: 'you run out.',
    sub: 'SmartStock tracks your stock, forecasts what will run out or spoil, and drafts the purchase orders. Your team updates it by voice.',
    heroAlt: 'The staff screen in SmartStock: Use stock, Receive stock, Check freshness and Report waste',
    howH: 'How it works',
    b1h: 'Know when it runs out', b1p: 'Forecasts from your daily usage and the expiry date of every batch.',
    b2h: 'Say it, don’t type it', b2p: 'English or Bahasa Melayu. SmartStock records it and asks only when unsure.',
    b3h: 'You set the autonomy', b3p: 'Suggest, draft or auto-order, inside the limits you choose.',
    b4h: 'Tasks that write themselves', b4p: 'Use-first batches, spoilage risks, low stock and deliveries due appear on their own, and close when the problem is gone.',
    b5h: 'Every action on record', b5p: 'Who did what and when, with the old and new values.',
    items: ['Fuji apple', 'Sunkist orange', 'Banana'], days: ['7.5 days', '2 days', 'Out'],
    said: 'We used 2 kg fuji apple', recorded: 'Recorded',
    lv: ['Suggest', 'Draft', 'Auto'], lvl: 'Up to RM 100 an order',
    tasks: ['Use first: 6 kg Sunkist orange', 'Low stock: Banana', 'Delivery due: PO #41 Fuji apple'],
    log: [['Syahmi approved an order', '10:02'], ['SmartStock AI placed PO #42', '09:41'], ['Syafiq received 20 kg', '09:15']],
    demo: 'Examples use demo data.',
    voiceH: 'Just say what happened.',
    voiceP: 'Staff tap the orb and speak, in English or Bahasa Melayu, even with wet hands in the stock room. SmartStock records the movement and asks only when it is not sure.',
    phoneAlt: 'The staff home screen on a phone',
    say: ['We used 2 kg fuji apple', 'Waste 2 kg banana', 'When will fuji apple run out?', 'Show low stock', 'Receive 20 kg fuji apple', 'Check freshness'],
    teamH: 'One system for the whole team.',
    teamP: 'Owners approve and set the rules. Admins manage. Staff record stock from their phones and see only their own tasks. The owner decides who sees costs.',
    roles: ['Owner', 'Admin', 'Staff'],
    appH: 'Approve with one tap.',
    appP: 'Every suggestion shows its reason: what runs out, when, and which supplier. Approve it, reject it, or let SmartStock place small orders itself.',
    appAlt: 'An approval card: order 40 kg Sunkist orange for RM 120, forecast to run out in 2 days',
    extra: [
      ['Photo freshness check (beta)', 'Apples, bananas and oranges. A worker confirms anything uncertain.'],
      ['English and Bahasa Melayu', 'Every screen and every voice command.'],
      ['Your data stays yours', 'Each company is kept separate from every other.'],
    ],
    startH: 'Get started in an afternoon.',
    steps: [
      ['Create your company', 'Sign up with email or Google. Staff join with an invite code.'],
      ['Add items and suppliers', 'Set each reorder level and shelf life.'],
      ['Record stock as you work', 'Forecasts sharpen with every day you record.'],
    ],
    faqH: 'Questions',
    faq: [
      ['Do I need special hardware?', 'No. It runs in the browser on a phone or a computer.'],
      ['Can SmartStock order without asking me?', 'Only if you turn on Auto-order, and only inside the limits you set. By default every order waits for approval.'],
      ['What does the freshness check cover?', 'Apples, bananas and oranges today. It is an indicator, not a verdict: a worker confirms anything uncertain. Photograph a few fruit at a time.'],
      ['Who can see my costs?', 'The owner. Admins see costs only if the owner turns that on. Staff never do.'],
      ['What does it cost?', 'Creating an account is free today.'],
    ],
    ctaH: 'See what runs out this week.', ctaP: 'Create your company, add a few items and record today’s stock.',
    foot: 'Made in Malaysia', rights: '© 2026 SmartStock Intelligence',
  },
  ms: {
    features: 'Cara ia berfungsi', start: 'Mula guna', navFaq: 'Soalan', signin: 'Log masuk', create: 'Cipta syarikat anda',
    createShort: 'Mula percuma',
    lvd: ['SmartStock hanya tunjuk apa yang perlu dipesan. Anda tentukan semuanya.', 'SmartStock sediakan pesanan pembelian. Anda lulus dengan satu ketikan.', 'SmartStock buat pesanan kecil sendiri, dalam had anda, dan memberitahu anda.'],
    resp: ['Direkod: epal fuji, 2 kg digunakan. Baki: 18 kg.', 'Direkod: pisang, 2 kg sisa. Sebab ditanya: luput?', 'Epal fuji habis dalam lebih kurang 7.5 hari. Draf pesanan sedia.', '2 item rendah: Oren Sunkist (2 hari) dan Pisang (habis).', 'Direkod: epal fuji, 20 kg diterima. Tarikh luput kelompok ditanya.', 'Buka kamera dan ambil gambar beberapa buah. Pekerja mengesahkan.'],
    tapHint: 'Ketik satu frasa untuk lihat jawapan',
    badge: 'Untuk kedai makanan dan runcit',
    h1a: 'Pesan sebelum', h1b: 'stok habis.',
    sub: 'SmartStock jejak stok anda, ramal apa yang akan habis atau rosak, dan sediakan draf pesanan pembelian. Pasukan anda kemas kini dengan suara.',
    heroAlt: 'Skrin staf SmartStock: Guna stok, Terima stok, Semak kesegaran dan Lapor sisa',
    howH: 'Cara ia berfungsi',
    b1h: 'Tahu bila stok habis', b1p: 'Ramalan daripada penggunaan harian dan tarikh luput setiap kelompok.',
    b2h: 'Sebut, jangan taip', b2p: 'Bahasa Melayu atau English. SmartStock merekod dan bertanya hanya bila tidak pasti.',
    b3h: 'Anda tetapkan autonomi', b3p: 'Cadang, draf atau auto-order, dalam had yang anda pilih.',
    b4h: 'Tugas yang tercipta sendiri', b4p: 'Kelompok guna-dahulu, risiko rosak, stok rendah dan penghantaran yang patut tiba muncul sendiri, dan tutup bila masalah selesai.',
    b5h: 'Setiap tindakan direkod', b5p: 'Siapa buat apa dan bila, dengan nilai lama dan baharu.',
    items: ['Epal Fuji', 'Oren Sunkist', 'Pisang'], days: ['7.5 hari', '2 hari', 'Habis'],
    said: 'Kami guna 2 kilo epal fuji', recorded: 'Direkod',
    lv: ['Cadang', 'Draf', 'Auto'], lvl: 'Sehingga RM 100 sepesanan',
    tasks: ['Guna dahulu: 6 kg oren Sunkist', 'Stok rendah: Pisang', 'Penghantaran: PO #41 Epal Fuji'],
    log: [['Syahmi lulus satu pesanan', '10:02'], ['SmartStock AI buat PO #42', '09:41'], ['Syafiq terima 20 kg', '09:15']],
    demo: 'Contoh menggunakan data demo.',
    voiceH: 'Sebut sahaja apa yang berlaku.',
    voiceP: 'Staf ketik orb dan bercakap, dalam Bahasa Melayu atau English, walaupun tangan basah di bilik stok. SmartStock merekod pergerakan dan bertanya hanya bila tidak pasti.',
    phoneAlt: 'Skrin utama staf pada telefon',
    say: ['Kami guna 2 kilo epal fuji', 'Buang 2 kilo pisang', 'Bila epal fuji habis?', 'Tunjuk stok rendah', 'Terima 20 kilo epal fuji', 'Semak kesegaran'],
    teamH: 'Satu sistem untuk seluruh pasukan.',
    teamP: 'Pemilik meluluskan dan menetapkan peraturan. Admin mengurus. Staf merekod stok daripada telefon dan hanya nampak tugas sendiri. Pemilik tentukan siapa boleh lihat kos.',
    roles: ['Pemilik', 'Admin', 'Staf'],
    appH: 'Lulus dengan satu ketikan.',
    appP: 'Setiap cadangan menunjukkan sebabnya: apa yang akan habis, bila, dan pembekal mana. Lulus, tolak, atau biar SmartStock buat pesanan kecil sendiri.',
    appAlt: 'Kad kelulusan: pesan 40 kg oren Sunkist berharga RM 120, ramalan habis dalam 2 hari',
    extra: [
      ['Semakan kesegaran foto (beta)', 'Epal, pisang dan oren. Pekerja mengesahkan apa-apa yang tidak pasti.'],
      ['Bahasa Melayu dan English', 'Setiap skrin dan setiap arahan suara.'],
      ['Data anda kekal milik anda', 'Setiap syarikat diasingkan daripada yang lain.'],
    ],
    startH: 'Mula guna dalam satu petang.',
    steps: [
      ['Cipta syarikat anda', 'Daftar dengan emel atau Google. Staf sertai dengan kod jemputan.'],
      ['Tambah item dan pembekal', 'Tetapkan paras susun semula dan hayat simpanan.'],
      ['Rekod stok semasa bekerja', 'Ramalan makin tepat dengan setiap hari yang direkod.'],
    ],
    faqH: 'Soalan',
    faq: [
      ['Adakah saya perlukan perkakasan khas?', 'Tidak. Ia berjalan dalam pelayar pada telefon atau komputer.'],
      ['Bolehkah SmartStock memesan tanpa bertanya?', 'Hanya jika anda hidupkan Auto-order, dan hanya dalam had yang anda tetapkan. Secara lalai setiap pesanan menunggu kelulusan.'],
      ['Apa yang dicakup semakan kesegaran?', 'Epal, pisang dan oren buat masa ini. Ia penunjuk, bukan keputusan akhir: pekerja mengesahkan apa-apa yang tidak pasti. Ambil gambar beberapa buah pada satu masa.'],
      ['Siapa boleh lihat kos saya?', 'Pemilik. Admin hanya nampak kos jika pemilik membenarkan. Staf tidak pernah nampak.'],
      ['Berapa harganya?', 'Mencipta akaun adalah percuma buat masa ini.'],
    ],
    ctaH: 'Lihat apa yang akan habis minggu ini.', ctaP: 'Cipta syarikat anda, tambah beberapa item dan rekod stok hari ini.',
    foot: 'Dibuat di Malaysia', rights: '© 2026 SmartStock Intelligence',
  },
};

const Ring = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="11" fill="none" stroke="#0F1B3D" strokeWidth="3" strokeDasharray="52 100" strokeLinecap="round" transform="rotate(-90 14 14)" />
    <circle cx="14" cy="14" r="6" fill="none" stroke="#FF3D8B" strokeWidth="3" strokeDasharray="26 100" strokeLinecap="round" transform="rotate(-90 14 14)" />
  </svg>
);
const Arrow = () => (<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9l6-6M4 3h5v5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const Check = () => (<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5l2.5 2.5 4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>);

const reduced = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Floating decoration in the hero: a lime tile and a little trend line, like the stock moving. Purely decorative. */
const CHIPS = [
  { x: 6, y: 30, d: 0, l: 'M0 14 L8 8 L14 12 L22 4 L30 9' },
  { x: 20, y: 12, d: 1.2, l: 'M0 6 L7 12 L14 7 L22 13 L30 10' },
  { x: 38, y: 14, d: .6, l: 'M0 12 L8 10 L15 4 L22 8 L30 3' },
  { x: 62, y: 16, d: 1.8, l: 'M0 5 L8 9 L14 3 L22 10 L30 6' },
  { x: 80, y: 22, d: .3, l: 'M0 12 L8 6 L16 11 L23 5 L30 8' },
  { x: 90, y: 40, d: 1.5, l: 'M0 8 L7 13 L14 6 L22 9 L30 4' },
  { x: 11, y: 52, d: .9, l: 'M0 10 L8 4 L15 9 L22 5 L30 11' },
  { x: 74, y: 52, d: 2.1, l: 'M0 6 L8 12 L15 5 L22 10 L30 7' },
];
const Chip = ({ x, y, d, l }) => (
  <span className="lp-chip" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }} aria-hidden="true">
    <i><svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 7.5l2.6 2.6L11 4.5" fill="none" stroke="#0F1B3D" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></i>
    <svg width="34" height="18" viewBox="0 0 30 18"><path d={l} fill="none" stroke="#0F1B3D" strokeWidth="1.2" strokeLinejoin="round" /></svg>
  </span>
);

function Phone({ src, alt, w, h }) {
  return (<div className="lp-phone"><span className="lp-notch" aria-hidden="true" /><img src={src} width={w} height={h} alt={alt} loading="lazy" /></div>);
}

export default function Landing() {
  const nav = useNavigate();
  const root = useRef(null);
  const [ready, setReady] = useState(false);
  const [lang, setLang] = useState(() => {
    try { const s = localStorage.getItem('ss-landing-lang'); if (s === 'en' || s === 'ms') return s; } catch { /* private mode */ }
    return (navigator.language || '').toLowerCase().startsWith('ms') ? 'ms' : 'en';
  });
  const t = T[lang];
  const [lv, setLv] = useState(2);
  const [sel, setSel] = useState(0);
  const [navHide, setNavHide] = useState(false);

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

  /* Elements marked .rv ease in once as they scroll into view. */
  useEffect(() => {
    if (!ready || !root.current) return undefined;
    const els = [...root.current.querySelectorAll('.rv')];
    if (reduced() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return undefined; }
    const io = new IntersectionObserver((list) => list.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [ready]);

  /* The bar slides away while you read down and returns as soon as you scroll up. */
  useEffect(() => {
    let last = window.scrollY; let tick = false;
    const on = () => {
      if (tick) return; tick = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (Math.abs(y - last) > 8) { setNavHide(y > last && y > 120); last = y; }
        tick = false;
      });
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  const go = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); };

  if (!ready) return <div className="lp" />;
  return (
    <div className="lp" ref={root}>
      <header className={`lp-nav${navHide ? ' is-hidden' : ''}`}>
        <div className="lp-navbar">
          <Link to="/" className="lp-brand" aria-label="SmartStock"><Ring /><span>SmartStock</span></Link>
          <nav className="lp-links" aria-label="Sections">
            <a href="#how" onClick={go('how')}>{t.features}</a>
            <a href="#start" onClick={go('start')}>{t.start}</a>
            <a href="#faq" onClick={go('faq')}>{t.navFaq}</a>
          </nav>
          <div className="lp-nav-r">
            <button className="lp-lang" type="button" onClick={() => setLang(lang === 'en' ? 'ms' : 'en')} aria-label={lang === 'en' ? 'Tukar ke Bahasa Melayu' : 'Switch to English'}>{lang === 'en' ? 'BM' : 'EN'}</button>
            <Link to="/login" className="lp-signin">{t.signin}</Link>
            <Link to="/login?new=1" className="lp-btn" data-new="1"><span className="lp-full">{t.create}</span><span className="lp-short">{t.createShort}</span></Link>
          </div>
        </div>
      </header>

      <main>
        {/* 1. hero */}
        <section className="lp-hero">
          {CHIPS.map((c) => <Chip key={c.x + '-' + c.y} {...c} />)}
          <div className="lp-hero-in">
            <p className="lp-badge">{t.badge}</p>
            <h1><span>{t.h1a}</span> <span className="lp-dim">{t.h1b}</span></h1>
            <p className="lp-sub">{t.sub}</p>
            <Link to="/login?new=1" className="lp-btn lp-btn-l" data-new="1">{t.create}</Link>
          </div>
          <div className="lp-rise">
            <div className="lp-phone lp-phone-hero"><span className="lp-notch" aria-hidden="true" /><img src="/landing/phone.webp" width="780" height="1270" alt={t.heroAlt} fetchpriority="high" /></div>
          </div>
        </section>

        {/* 2. how it works: bento on charcoal */}
        <section id="how" className="lp-white lp-stack">
          <div className="lp-inner">
            <h2 className="lp-h2 lp-center rv">{t.howH}</h2>
            <div className="lp-bento">
              <article className="lp-card rv" style={{ '--i': 0 }}>
                <h3>{t.b1h}</h3><p>{t.b1p}</p>
                <ul className="lp-mini">
                  {t.items.map((n, i) => (<li key={n}><span>{n}</span><i className={`bar b${i}`} /><b className={`d${i}`}>{t.days[i]}</b></li>))}
                </ul>
              </article>
              <article className="lp-card rv" style={{ '--i': 1 }}>
                <h3>{t.b2h}</h3><p>{t.b2p}</p>
                <div className="lp-chat"><span className="lp-me">{t.said}</span><span className="lp-ai"><Check /> {t.recorded}</span></div>
              </article>
              <article className="lp-card rv" style={{ '--i': 2 }}>
                <h3>{t.b3h}</h3><p>{t.b3p}</p>
                <div className="lp-seg" role="radiogroup" aria-label={t.b3h}>{t.lv.map((x, i) => <button key={x} type="button" role="radio" aria-checked={lv === i} className={lv === i ? 'on' : ''} onClick={() => setLv(i)}>{x}</button>)}</div>
                <small className="lp-limit" aria-live="polite">{t.lvd[lv]}{lv === 2 ? ' ' + t.lvl + '.' : ''}</small>
              </article>
              <article className="lp-card lp-wide rv" style={{ '--i': 3 }}>
                <div><h3>{t.b4h}</h3><p>{t.b4p}</p></div>
                <ul className="lp-todo">{t.tasks.map((x) => (<li key={x}><i><Check /></i>{x}</li>))}</ul>
              </article>
              <article className="lp-card rv" style={{ '--i': 4 }}>
                <h3>{t.b5h}</h3><p>{t.b5p}</p>
                <ul className="lp-log">{t.log.map(([a, b]) => (<li key={a}><span>{a}</span><time>{b}</time></li>))}</ul>
              </article>
            </div>
            <p className="lp-demo rv">{t.demo}</p>
          </div>
        </section>

        {/* 3. voice: phone with floating commands */}
        <section className="lp-dark lp-dark2 lp-stack">
          <div className="lp-inner lp-voice">
            <div className="lp-pills lp-pills-l">{t.say.slice(0, 3).map((x, i) => (<button type="button" key={x} className={`lp-pill rv${sel === i ? ' on' : ''}`} style={{ '--i': i }} onClick={() => setSel(i)} aria-pressed={sel === i}>{x}<i><Arrow /></i></button>))}</div>
            <div className="lp-voice-c rv"><Phone src="/landing/phone.webp" alt={t.phoneAlt} w={780} h={1270} /></div>
            <div className="lp-pills lp-pills-r">{t.say.slice(3).map((x, i) => (<button type="button" key={x} className={`lp-pill rv${sel === i + 3 ? ' on' : ''}`} style={{ '--i': i + 3 }} onClick={() => setSel(i + 3)} aria-pressed={sel === i + 3}>{x}<i><Arrow /></i></button>))}</div>
          </div>
          <div className="lp-inner lp-center lp-voice-t rv">
            <div className="lp-reply" aria-live="polite"><small>{t.tapHint}</small><p key={sel}><b>{t.say[sel]}</b><span>{t.resp[sel]}</span></p></div>
            <h2 className="lp-h2">{t.voiceH}</h2>
            <p className="lp-lead">{t.voiceP}</p>
          </div>
        </section>

        {/* 4. team: lime */}
        <section className="lp-lime lp-stack">
          <div className="lp-inner lp-center">
            <div className="lp-bubbles" aria-hidden="true">
              {t.roles.map((r, i) => (<span key={r} className={`lp-bub bub${i}`}><b>{r[0]}</b><em>{r}</em></span>))}
              <span className="lp-bub bub3"><b>S</b><em>{t.roles[2]}</em></span>
              <span className="lp-bub bub4"><b>A</b><em>{t.roles[1]}</em></span>
            </div>
            <h2 className="lp-h2 lp-ink rv">{t.teamH}</h2>
            <p className="lp-lead lp-ink rv">{t.teamP}</p>
            <Link to="/login?new=1" className="lp-btn lp-btn-dark rv" data-new="1">{t.create}</Link>
          </div>
        </section>

        {/* 5. approve */}
        <section className="lp-off lp-stack">
          <div className="lp-inner lp-split">
            <div className="lp-copy rv"><h2 className="lp-h2 lp-ink">{t.appH}</h2><p className="lp-lead">{t.appP}</p></div>
            <div className="lp-frame rv"><img src="/landing/approve.webp" width="815" height="820" alt={t.appAlt} loading="lazy" /></div>
          </div>
          <div className="lp-inner">
            <dl className="lp-extra">
              {t.extra.map(([h, p]) => (<div key={h} className="rv"><dt>{h}</dt><dd>{p}</dd></div>))}
            </dl>
          </div>
        </section>

        {/* 6. start + questions on charcoal */}
        <section className="lp-dark lp-dark3 lp-stack">
          <div className="lp-inner lp-close">
            <div className="lp-card lp-faq rv" id="faq">
              <h3 className="lp-card-h">{t.faqH}</h3>
              {t.faq.map(([q, a]) => (<details key={q}><summary>{q}</summary><p>{a}</p></details>))}
            </div>
            <div className="lp-side">
              <div className="lp-card rv" id="start" style={{ '--i': 1 }}>
                <h3 className="lp-card-h">{t.startH}</h3>
                <ol className="lp-steps">{t.steps.map(([h, p]) => (<li key={h}><b>{h}</b><span>{p}</span></li>))}</ol>
              </div>
              <div className="lp-card lp-card-lime rv" style={{ '--i': 2 }}>
                <svg className="lp-ribbon" viewBox="0 0 200 80" aria-hidden="true"><path d="M-10 60 C 30 10, 70 90, 110 40 S 190 20, 215 50" fill="none" stroke="#0F1B3D" strokeWidth="2" strokeLinecap="round" /></svg>
                <h3 className="lp-card-h">{t.ctaH}</h3>
                <p>{t.ctaP}</p>
                <Link to="/login?new=1" className="lp-btn lp-btn-dark" data-new="1">{t.create}</Link>
              </div>
            </div>
          </div>
          <footer className="lp-foot">
            <span className="lp-brand"><Ring size={22} /><span>SmartStock</span></span>
            <span>{t.rights}</span>
            <span>{t.foot}</span>
          </footer>
        </section>
      </main>
    </div>
  );
}
