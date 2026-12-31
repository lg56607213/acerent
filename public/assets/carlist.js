import { api, $, $$, esc, won, classImage } from './common.js';
import { quote } from './longcalc.js';

// 장기렌트 차량 목록 — 신차장기렌트 · 중고장기렌트 · 영업정보(에이전트용) 공용
const W = (n) => won(n) + '원';
const depText = (n) => (n ? W(n) : '없음');

// 기간별 금액 줄: 대표 줄과 같은 상품만, 짧은 기간부터. 이용금액 줄이 없는 차량은 대표 금액 한 줄
export function priceRows(v) {
  if (v.plans && v.plans.length) {
    const main = v.plans.find((p) => p.is_main) || v.plans[0];
    return v.plans.filter((p) => p.product === main.product).sort((a, b) => a.term - b.term);
  }
  if (v.mainPlan && v.mainPlan.monthly) return [v.mainPlan];
  if (!v.bases || !v.bases.length) return [];
  return [...v.bases].sort((a, b) => a.term - b.term).map((b) => ({ term: b.term, deposit: 0, monthly: quote(v, v.pricing, v.bases, { term: b.term }).monthly }));
}
const lowest = (v) => Math.min(...v.rows.map((r) => r.monthly), Infinity);
const stText = (v) => (v.status === 'reserved' ? '계약 진행 중' : v.status === 'soon' ? '출고 예정' + (v.avail_note ? ' · ' + v.avail_note : '') : '');

// 신차 · 중고를 한 번에 불러옴. 이름 · 연식 · 상태 · 금액이 모두 같은 신차는 한 장으로 묶음
export async function loadCars() {
  const [n, u] = await Promise.all([api('/api/long?kind=new'), api('/api/long')]);
  const cars = [...n.vehicles.map((v) => ({ ...v, kind: 'new' })), ...u.vehicles.map((v) => ({ ...v, kind: 'used' }))].map((v) => ({ ...v, rows: priceRows(v), plates: v.plate ? [v.plate] : [], count: 1 }));
  const groups = new Map();
  for (const v of cars) {
    const key = v.kind === 'new' ? JSON.stringify([v.name, v.year, v.status, v.avail_note, v.plans, v.mainPlan]) : 'u' + v.id;
    const g = groups.get(key);
    if (g) { g.count += 1; g.plates.push(...v.plates); } else groups.set(key, v);
  }
  return [...groups.values()];
}

const card = (v) => {
  const rows = v.rows.slice(-2);
  const kmYear = rows.length && rows[rows.length - 1].km_year;
  return `<a class="lc" href="/car?id=${v.id}">
<span class="lc-photo">${v.photo ? `<img src="${esc(v.photo)}" alt="${esc(v.name)} 실차 사진" loading="lazy">` : `<img src="${classImage(v.class)}" alt="" style="object-fit:contain">`}<em class="${v.kind}">${v.kind === 'new' ? '신차' : '중고'}</em></span>
<strong class="lc-name">${esc(v.name)}</strong>
<span class="lc-meta">${[v.year ? v.year + '년식' : '', won(v.km) + 'km', v.count > 1 ? `같은 차 ${v.count}대` : ''].filter(Boolean).join(', ')}${stText(v) ? ` <b class="red">${esc(stText(v))}</b>` : ''}</span>
${rows.length
  ? `<table><thead><tr><th scope="col">기간</th><th scope="col">보증금</th><th scope="col">월납입금</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.term}개월</td><td>${depText(r.deposit)}</td><td><strong>${W(r.monthly)}</strong></td></tr>`).join('')}</tbody></table>`
  : '<span class="lc-meta">월납입금은 상담으로 안내해 드립니다.</span>'}
${kmYear ? `<span class="lc-meta small">연 ${won(kmYear)}km 기준</span>` : ''}</a>`;
};

const KINDS = [['all', '전체'], ['new', '신차'], ['used', '중고']];
// 차급: 관리자 차량 등록의 '차종' 값을 묶음. 목록에 없는 값(화물 등)은 '전체'에서만 보임
const SIZES = [['light', '경차', ['경차']], ['compact', '준중형차', ['준중형']], ['mid', '중형차', ['중형']], ['large', '대형', ['대형']], ['rv', 'RV', ['SUV', '승합']]];
const sizeIdx = (v) => { const i = SIZES.findIndex((s) => s[2].includes(v.class)); return i < 0 ? SIZES.length : i; };
const sizeOf = (v) => (SIZES[sizeIdx(v)] || [''])[0];
const bySize = (a, b) => sizeIdx(a) - sizeIdx(b) || lowest(a) - lowest(b);
const total = (l) => l.reduce((s, v) => s + v.count, 0);
const radios = (name, items, cur) => items.map(([val, label]) => `<label><input type="radio" name="${name}" value="${val}"${String(val) === String(cur) ? ' checked' : ''}>${label}${name === 'lfSize' ? '<span class="lf-n"></span>' : ''}</label>`).join('');

// opts: { kind: 처음 보여 줄 구분('new' | 'used'), root }
export function mountCarList({ kind, root }) {
  const st = { kind, size: 'all', list: [] };
  const box = $(root);
  box.innerHTML = `<div class="lf"><fieldset><legend>구분</legend>${radios('lfKind', KINDS, st.kind)}</fieldset><fieldset><legend>차급</legend>${radios('lfSize', [['all', '전체'], ...SIZES], st.size)}</fieldset></div>
<p class="l-count" aria-live="polite"></p><div class="l-grid"><p class="loading">차량을 불러오는 중…</p></div><div class="l-more" hidden><h2>바로 출고되는 중고차</h2><div class="l-grid"></div></div>`;
  const draw = () => {
    const inSize = (v, size) => size === 'all' || sizeOf(v) === size;
    const ofKind = st.list.filter((v) => st.kind === 'all' || v.kind === st.kind);
    const list = ofKind.filter((v) => inSize(v, st.size)).sort(bySize);
    $$('[name=lfSize]', box).forEach((i) => { const n = total(ofKind.filter((v) => inSize(v, i.value))); i.parentElement.classList.toggle('none', !n); $('.lf-n', i.parentElement).textContent = n || ''; });
    $('.l-count', box).innerHTML = `총 <strong class="red">${total(list)}</strong>대`;
    $('.l-grid', box).innerHTML = list.length ? list.map(card).join('') : `<p class="empty" style="grid-column:1/-1">지금 바로 출고할 수 있는 ${st.kind === 'new' ? '신차' : st.kind === 'used' ? '중고차' : '차량'} 중에는 없습니다. 1644-8891로 문의하시면 찾아 드립니다.</p>`;
    // 신차가 몇 대 없을 때는 중고차도 아래에 함께 보여 줌
    const more = st.kind === 'new' && list.length < 3 ? st.list.filter((v) => v.kind === 'used' && inSize(v, st.size)).sort(bySize).slice(0, 3) : [];
    $('.l-more', box).hidden = !more.length;
    $('.l-more .l-grid', box).innerHTML = more.map(card).join('');
  };
  $$('input', box).forEach((i) => i.addEventListener('change', () => { if (i.name === 'lfKind') st.kind = i.value; else st.size = i.value; draw(); }));
  loadCars()
    .then((l) => { st.list = l; draw(); })
    .catch((e) => ($('.l-grid', box).innerHTML = `<p class="empty" style="grid-column:1/-1">${esc(e.message)}</p>`));
}

// ── 카톡으로 보낼 문구 (차량 상세 · 영업정보 공용) ──
export function shareText(v, plans) {
  const prods = [...new Set(plans.map((p) => p.product || ''))];
  const lines = prods.flatMap((pr) => [
    ...(pr ? [`[${pr}]`] : []),
    ...plans.filter((p) => (p.product || '') === pr).sort((a, b) => a.term - b.term).map((p) => `${p.term}개월 월 ${W(p.monthly)}, 보증금 ${depText(p.deposit)}`),
  ]);
  const kmYear = plans.length && plans[0].km_year;
  return [`[에이스렌터카] ${v.name} (${v.kind === 'new' ? '신차' : '중고'})`, `${v.year ? v.year + '년식, ' : ''}${won(v.km)}km`, ...lines, `부가세, 보험료, 자동차세 포함${kmYear ? `, 연 ${won(kmYear)}km 기준` : ''}`, `https://www.acerentcar.co.kr/car?id=${v.id}`].join('\n');
}
export async function copyText(btn, text) {
  const label = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = '복사했습니다'; setTimeout(() => (btn.textContent = label), 1600); } catch { window.prompt('아래 내용을 복사하세요.', text); }
}
