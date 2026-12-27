/* Scene "profile" – the signed-in person: photo and cover, what they recorded in the last 14 days, and their settings.
   The owner (and an admin, for staff) can open another member's profile: S.viewId. The numbers are that person's
   stock records only (S.records, from data.js). */
export default function profileScene(api) {
  const { S, L, P, esc, pn, U, fq, ic, isMgr, roleName, who, dayStr, canSee } = api;

  const verb = (t, own) => (own
    ? { receive: L('You received', 'Anda terima'), usage: L('You used', 'Anda guna'), waste: L('You wasted', 'Anda buang') }
    : { receive: L('Received', 'Terima'), usage: L('Used', 'Guna'), waste: L('Wasted', 'Buang') })[t];
  const when = (m) => {
    const d = new Date(m.at), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
    return days === 0 ? L(`Today, ${time}`, `Hari ini, ${time}`) : days === 1 ? L('Yesterday', 'Semalam') : dayStr(d.toLocaleDateString('en-CA'));
  };

  function cover(photos, own) {
    const fruit = P.filter((p) => p.imgUrl).slice(0, 3).map((p, i) => `<img class="fr f${i}" src="${esc(p.imgUrl)}" alt="">`).join('');
    return `<div class="pf-cover">${photos.cover ? `<img class="full" src="${esc(photos.cover)}" alt="">` : fruit}
      ${own ? `<button class="pf-cam" data-pf="cover" aria-label="${L('Change cover photo', 'Tukar gambar cover')}">${ic('camera', 18)}</button>`
        : `<button class="pf-cam back" data-pf="back" aria-label="${L('Back to my profile', 'Kembali ke profil saya')}">${ic('back', 20)}</button>`}</div>`;
  }

  function feed(mine, own) {
    if (!mine.length) return `<p class="pf-empty">${L('Nothing recorded in the last 14 days.', 'Tiada rekod dalam 14 hari lepas.')}${own ? ` ${L('Try saying “we used 1 kg”.', 'Cuba sebut “guna 1 kilo”.')}` : ''}</p>`;
    return mine.slice(0, 8).map((m) => {
      const p = P.find((x) => x.id === m.p);
      if (!p) return '';
      return `<div class="pf-post">${p.imgUrl ? `<img src="${esc(p.imgUrl)}" alt="">` : '<i></i>'}
        <div><p>${verb(m.type, own)} ${esc(pn(p))}</p><small>${when(m)}${m.note === 'Live Watch' ? ' · Live Watch' : ''}</small></div>
        <em class="${m.type}">${m.type === 'receive' ? '+' : '−'}${fq(m.q)} ${U(p.unit)}</em></div>`;
    }).join('');
  }

  const row = (title, sub, end = '', act = '') => `<${act ? `button data-pf="${act}"` : 'div'} class="pf-row"><span>${title}<small>${sub}</small></span>${end}</${act ? 'button' : 'div'}>`;

  /* the switch moves as soon as it is tapped; S.pushBusy holds the wanted value until the phone is really registered */
  function pushRow() {
    const busy = S.pushBusy !== undefined, on = busy ? S.pushBusy : S.push === 'on', stuck = S.push === 'blocked' || S.push === 'unsupported';
    const title = L('Notifications on this phone', 'Notifikasi di telefon ini');
    if (stuck) return row(title, S.push === 'blocked' ? L('Blocked in your phone or browser settings', 'Disekat dalam tetapan telefon atau browser') : L('On iPhone, add SmartStock to the Home Screen first', 'Di iPhone, tambah SmartStock ke Home Screen dulu'));
    const sub = busy ? (on ? L('Turning on…', 'Sedang dihidupkan…') : L('Turning off…', 'Sedang dimatikan…'))
      : on ? L('On. You will get alerts here.', 'Hidup. Amaran akan sampai di sini.') : L('Off', 'Mati');
    return `<button class="pf-row" data-pf="push" role="switch" aria-checked="${on}" aria-busy="${busy}"><span>${title}<small aria-live="polite">${sub}</small></span><i class="sw" aria-checked="${on}"></i></button>`;
  }

  function settings(me, email) {
    return `<div class="pf-set">
      ${S.live && S.push ? pushRow() : ''}
      ${S.live && S.push === 'on' ? row(L('Send a test', 'Hantar ujian'), L('Arrives in a few seconds', 'Sampai dalam beberapa saat'), `<b>${L('Send', 'Hantar')}</b>`, 'pushtest') : ''}
      ${row(L('Full name', 'Nama penuh'), esc(who()), `<b>${L('Edit', 'Edit')}</b>`, 'name')}
      ${S.photos ? row('Username', S.photos.username ? '@' + esc(S.photos.username) : L('Not set', 'Belum diisi'), `<b>${L('Edit', 'Edit')}</b>`, 'name') : ''}
      ${row(L('Language', 'Bahasa'), S.lang === 'ms' ? 'Bahasa Melayu' : 'English', `<b>${S.lang === 'ms' ? 'English' : 'Melayu'}</b>`, 'lang')}
      ${email ? row('Email', esc(email)) : ''}
      ${row(L('Company', 'Syarikat'), esc(me.company || 'SmartStock'))}
      ${S.photos && (S.photos.avatar || S.photos.cover) ? row(L('Photos', 'Gambar'), L('Go back to the default', 'Kembali kepada asal'), `<b>${L('Remove', 'Buang')}</b>`, 'rmphoto') : ''}
    </div>
    <button class="pf-out" data-pf="logout">${L('Log out', 'Log keluar')}</button>`;
  }

  return {
    profile: () => {
      const me = S.me || {}, team_ = S.team || [];
      const other = team_.find((m) => m.id === S.viewId), seen = canSee(other) ? other : null, own = !seen;
      const member = seen || team_.find((m) => m.id === me.id);
      const photos = own ? S.photos || {} : { avatar: seen.photo, cover: seen.cover, username: seen.username };
      const name = (own ? who() : seen.name) || '?';
      const mine = (S.records || []).filter((r) => r.uid === (own ? me.id : seen.id));
      const count = (t) => mine.filter((m) => m.type === t).length;
      /* one square per day, oldest first */
      const days = Array.from({ length: 14 }, (_, i) => {
        const d = new Date(); d.setDate(d.getDate() - 13 + i);
        const k = d.toLocaleDateString('en-CA'), n = mine.filter((m) => new Date(m.at).toLocaleDateString('en-CA') === k).length;
        return `<i class="${n > 2 ? 'b' : n ? 'a' : ''}" title="${n}"></i>`;
      }).join('');
      const team = own && isMgr() ? `<div class="pf-team">${(S.team || []).filter((m) => m.id !== me.id && m.active).map((m) =>
        `<${canSee(m) ? `button data-pf="see:${esc(m.id)}"` : 'span'}><b>${m.photo ? `<img src="${esc(m.photo)}" alt="">` : esc((m.name || '?')[0].toUpperCase())}</b>${esc(m.name.split(' ')[0])}</${canSee(m) ? 'button' : 'span'}>`).join('')}
        <button class="add" data-pp="invite"><b>+</b>${L('Invite', 'Jemput')}</button></div>` : '';
      const tab = S.pfTab === 'set' ? 'set' : 'act';
      const tabBtn = (id, t) => `<button role="tab" aria-selected="${tab === id}" data-pf="tab-${id}">${t}</button>`;
      return `<div class="pf">${cover(photos, own)}
        <div class="pf-head">${own ? `<button class="pf-av" data-pf="avatar" aria-label="${L('Change profile photo', 'Tukar gambar profil')}">` : '<div class="pf-av">'}
          <b>${photos.avatar ? `<img src="${esc(photos.avatar)}" alt="">` : esc(name[0].toUpperCase())}</b>${own ? `<i>${ic('camera', 15)}</i></button>` : '</div>'}
          <span class="pf-role">${roleName(own ? S.role : seen.role)}</span></div>
        <h1>${esc(name)}</h1><p class="pf-sub">${photos.username ? `@${esc(photos.username)}, ` : ''}${esc(me.company || 'SmartStock')}</p>
        <div class="pf-stats"><div><b>${count('receive')}</b><span>${L('received', 'terima')}</span></div><div><b>${count('usage')}</b><span>${L('used', 'guna')}</span></div><div><b>${count('waste')}</b><span>${L('wasted', 'buang')}</span></div></div>
        <div class="pf-days"><div>${days}</div><p>${own ? L('Your last 14 days. Brighter means more records.', '14 hari lepas. Lebih terang, lebih banyak rekod.') : L('Last 14 days. Brighter means more records.', '14 hari lepas. Lebih terang, lebih banyak rekod.')}</p></div>
        ${team}
        ${own ? `<div class="pf-tabs" role="tablist">${tabBtn('act', L('Activity', 'Aktiviti'))}${tabBtn('set', L('Settings', 'Tetapan'))}</div>
        ${tab === 'set' ? settings(me, member && member.email) : feed(mine, true)}`
          : `<div class="pf-set">${row(L('Full name', 'Nama penuh'), esc(seen.name))}${row('Username', seen.username ? '@' + esc(seen.username) : L('Not set', 'Belum diisi'))}
          ${row('Email', esc(seen.email || '-'))}${row(L('Role', 'Peranan'), roleName(seen.role))}${row('Status', seen.active ? L('Active', 'Aktif') : L('Deactivated', 'Dinyahaktifkan'))}</div>
        <h2 class="h2">${L('Activity', 'Aktiviti')}</h2>${feed(mine, false)}`}</div>`;
    },
  };
}
