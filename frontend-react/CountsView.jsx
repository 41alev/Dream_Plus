/**
 * Sayımlar (Counts) — React'e kademeli geçişin bir sonraki ekranı.
 *
 * Items/Dashboard ile aynı disiplin: iş mantığı YENİDEN YAZILMADI, bu
 * dosya `public/js/views/counts.js`'nin (artık silindi) neredeyse birebir
 * portu. Diyaloglar (yeni sayım, sayım detayı/onay) `UI.modal()` gibi
 * global bir overlay sistemini kullandığı için değişmeden taşındı.
 * Filtre/sayfa durumu yok (Items'taki gibi bir "korunmalı mı" sorusu
 * gerektirmiyor) — her navigasyonda taze veri çekilir (bkz. mountView.jsx).
 */
import { useEffect, useState, useRef, useCallback } from 'react';

export default function CountsView() {
  const { t, esc, num, ts, table, pager, loading, modal, closeModal,
          field, input, select, val, intVal, can } = UI;

  const [reloadToken, setReloadToken] = useState(0);
  const [phase, setPhase] = useState({ status: 'loading', res: null, error: null });
  const hostRef = useRef(null);
  const warehousesRef = useRef([]);
  const firstLoadRef = useRef(true);
  // T08: each list keeps its own page; the pager used to always reload page 1.
  const pagesRef = useRef({});

  const reload = useCallback(() => setReloadToken(x => x + 1), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (firstLoadRef.current) {
        try {
          warehousesRef.current = await Api.warehouses();
          firstLoadRef.current = false;
        } catch (error) {
          if (!cancelled) setPhase({ status: 'error', res: null, error });
          return;
        }
      }
      if (cancelled) return;
      let res;
      try { res = await Api.counts({ page: pagesRef.current.counts || 1, pageSize: 25 }); } catch (e) { if (!cancelled) setPhase({ status: 'error', res: null, error: e }); return; }
      if (cancelled) return;
      setPhase({ status: 'ready', res, error: null });
    })();
    return () => { cancelled = true; };
  }, [reloadToken]);

  useEffect(() => {
    if (phase.status !== 'ready') return;
    document.getElementById('cNew')?.addEventListener('click', () => newCount());
    hostRef.current.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openCount(b.dataset.open));
  }, [phase]);

  const statusBadge = (s) => {
    const m = { open: ['info', t('countOpen')], counted: ['warn', t('countCounted')], approved: ['ok', t('countApproved')], cancelled: ['plain', t('countCancelled')] };
    const [c, l] = m[s] || ['plain', s];
    return `<span class="badge ${esc(c)}">${esc(l)}</span>`;
  };

  function newCount() {
    const warehouses = warehousesRef.current;
    modal({
      title: t('newCount'),
      body: `${field(t('warehouse'), select('nWh', warehouses.map(w => ({ v: w.id, l: w.name }))))}
             ${field(t('notes'), input('nNote'))}
             <div class="alert crit" id="nError" role="alert" tabindex="-1" hidden></div>`,
      footer: `<button class="btn btn-ghost" data-close>${t('cancel')}</button>
               <button class="btn btn-primary" id="nGo">${t('confirm')}</button>`,
      onOpen: (box) => {
        const submit = /** @type {HTMLButtonElement} */ (box.querySelector('#nGo'));
        const error = /** @type {HTMLElement} */ (box.querySelector('#nError'));
        submit.onclick = async () => {
          if (submit.disabled) return;
          error.hidden = true;
          submit.disabled = true;
          try {
            const c = await Api.createCount({ warehouseId: intVal('nWh'), notes: val('nNote') });
            pagesRef.current.counts = 1;
            reload(); UI.ok(t('saved'));
            if (submit.isConnected && submit.closest('#modalOverlay.show')) openCount(c.id, submit);
          } catch (e) { UI.err(e, error); } finally { submit.disabled = false; }
        };
      }
    });
  }

  async function openCount(id, originatingButton = null) {
    let c;
    const isCurrent = () => !originatingButton || originatingButton.closest('#modalOverlay.show');
    try { c = await Api.count(id); } catch (e) { if (isCurrent()) UI.errorState(null, e, reload); return; }
    if (!isCurrent()) return;
    const editable = can('count') && (c.status === 'open' || c.status === 'counted');
    const tr = UI.getLang() === 'tr';
    const reasonLabel = tr ? 'Gerekçe' : 'Reason';
    const searchLabel = tr ? 'Ürün veya parti ara' : 'Find item or lot';

    modal({
      title: c.countNo, sub: c.warehouse || '',
      size: 'xwide',
      body: `
        <div style="margin-bottom:12px">${statusBadge(c.status)}</div>
        ${c.status === 'approved' ? `<div class="alert ok">${UI.getLang() === 'tr' ? 'Bu sayım onaylanmış ve farklar stoğa işlenmiştir.' : 'This count is approved and variances have been posted.'}</div>` : ''}
        ${editable ? `<p class="operation-hint">${tr ? 'Saymadığınız satırları boş bırakın. Stokta ürün yoksa 0 girin. Miktarlar onaydan sonra stoğa işlenir.' : 'Leave uncounted lines blank. Enter 0 if there is no stock. Quantities are posted after approval.'}</p>` : ''}
        ${c.lines.length ? field(searchLabel, input('cntSearch', { type: 'search', attrs: 'autocomplete="off" aria-controls="cntBody"' })) : ''}
        <p id="cntNoMatch" class="operation-hint" role="status" hidden>${tr ? 'Eşleşen ürün veya parti yok.' : 'No matching items or lots.'}</p>
        ${!c.lines.length ? `<p class="operation-hint">${tr ? 'Bu depoda sayılacak parti yok.' : 'This warehouse has no lots to count.'}</p>` : ''}
        <div class="table-wrap" ${c.lines.length ? '' : 'hidden'}><table class="operation-table">
          <thead><tr>
            <th>${t('itemName')}</th><th>${t('lotNo')}</th>
            <th class="num">${t('systemQty')}</th><th class="num">${t('countedQty')}</th>
            <th class="num">${t('difference')}</th><th>${reasonLabel}</th>
          </tr></thead>
          <tbody id="cntBody">
            ${c.lines.map(l => `
              <tr data-id="${esc(l.id)}">
                <td>${esc(l.itemName)}</td>
                <td class="mono" data-caption="${esc(t('lotNo'))}">${esc(l.lotNo || '—')}</td>
                <td class="num" data-caption="${esc(t('systemQty'))}">${num(l.systemQty)}</td>
                <td class="num" data-caption="${esc(t('countedQty'))}">${editable
                  ? `<input type="number" min="0" step="any" inputmode="decimal" class="cnt-q" data-id="${esc(l.id)}" aria-label="${esc(t('countedQty') + ' · ' + l.itemName + ' · ' + (l.lotNo || '—'))}" value="${l.countedQty ?? ''}">`
                  : l.countedQty == null ? '—' : num(l.countedQty)}</td>
                <td class="num diff" data-caption="${esc(t('difference'))}" data-id="${esc(l.id)}">${l.difference == null ? '—' : diffHtml(l.difference)}</td>
                <td data-caption="${esc(reasonLabel)}">${editable
                  ? `<input type="text" class="cnt-r" data-id="${esc(l.id)}" aria-label="${esc(reasonLabel + ' · ' + l.itemName + ' · ' + (l.lotNo || '—'))}" value="${esc(l.reason || '')}">`
                  : esc(l.reason || '—')}</td>
              </tr>`).join('')}
          </tbody>
        </table></div>
        <div class="totals-row" id="cntTotals"></div>
        <div class="alert crit" id="cntError" role="alert" tabindex="-1" hidden></div>
        ${editable && can('approve') ? `<div class="alert warn" id="cntConfirm" hidden>
          <p>${esc(t('countWarning'))}</p>
          <button type="button" class="btn btn-danger" id="cfmYes">${t('approve')}</button>
          <button type="button" class="btn btn-ghost" id="cntBack">${t('cancel')}</button>
        </div>` : ''}`,
      footer: `<button class="btn btn-ghost" data-close>${t('close')}</button>
               ${editable && c.lines.length ? `<button class="btn ${can('approve') ? 'btn-ghost' : 'btn-primary'}" id="cntSave">${t('saveCounts')}</button>` : ''}
               ${editable && c.lines.length && can('approve') ? `<button class="btn btn-primary" id="cntApprove">${t('approveCount')}</button>` : ''}`,
      onOpen: (box) => {
        const originalLines = new Map(c.lines.map(line => [String(line.id), line]));
        const search = /** @type {HTMLInputElement} */ (box.querySelector('#cntSearch'));
        if (search) {
          const rows = [...box.querySelectorAll('#cntBody tr')].map(el => /** @type {HTMLElement} */ (el));
          const fold = value => value.toLocaleLowerCase(UI.locale());
          const names = rows.map(row => {
            const line = originalLines.get(row.dataset.id);
            return fold(`${line.itemName} ${line.lotNo || ''}`);
          });
          const empty = /** @type {HTMLElement} */ (box.querySelector('#cntNoMatch'));
          search.oninput = () => {
            const query = fold(search.value.trim());
            rows.forEach((row, i) => { row.hidden = !names[i].includes(query); });
            empty.hidden = rows.some(row => !row.hidden);
          };
        }
        function enteredLines() {
          return [...box.querySelectorAll('.cnt-q')].flatMap(input => {
            const qty = /** @type {HTMLInputElement} */ (input).value;
            const previous = originalLines.get(input.dataset.id);
            if (qty === '' && previous.countedQty == null) return [];
            const reason = /** @type {FormField} */ (box.querySelector(`.cnt-r[data-id="${input.dataset.id}"]`))?.value || '';
            return [{ id: Number(input.dataset.id), countedQty: qty === '' ? null : Number(qty), reason }];
          });
        }
        const recalc = () => {
          let totalDiffValue = 0, counted = 0;
          if (!editable) {
            box.querySelector('#cntTotals').textContent = `${t('countedQty')}: ${c.lines.filter(line => line.countedQty != null).length}/${c.lines.length}`;
            return;
          }
          box.querySelectorAll('.cnt-q').forEach(inp => {
            const line = originalLines.get(inp.dataset.id);
            const cell = box.querySelector(`.diff[data-id="${inp.dataset.id}"]`);
            if (/** @type {FormField} */ (inp).value === '') { cell.innerHTML = '—'; return; }
            counted++;
            const d = Number(/** @type {FormField} */ (inp).value) - line.systemQty;
            cell.innerHTML = diffHtml(d);
            totalDiffValue += d * (line.unitCost || 0);
          });
          box.querySelector('#cntTotals').innerHTML =
            `<span class="total-chip">${t('countedQty')}: ${counted}/${c.lines.length}</span>
             <span class="total-chip ${totalDiffValue < 0 ? 'crit' : 'ok'}">${t('totalDiffValue')}: ₺${num(totalDiffValue, 0)}</span>`;
        };
        box.querySelectorAll('.cnt-q').forEach(i => i.oninput = recalc);
        recalc();

        const error = /** @type {HTMLElement} */ (box.querySelector('#cntError'));
        const confirm = /** @type {HTMLElement} */ (box.querySelector('#cntConfirm'));
        const approve = /** @type {HTMLButtonElement} */ (box.querySelector('#cntApprove'));
        const save = /** @type {HTMLButtonElement} */ (box.querySelector('#cntSave'));
        if (!save) return;
        const yes = /** @type {HTMLButtonElement} */ (box.querySelector('#cfmYes'));
        let saving = false;
        async function persist(postToStock) {
          if (saving) return;
          error.hidden = true;
          if (confirm) confirm.hidden = true;
          const invalid = [...box.querySelectorAll('.cnt-q')].find(el => !/** @type {HTMLInputElement} */ (el).validity.valid);
          if (invalid) {
            if (search && /** @type {HTMLElement} */ (invalid.closest('tr')).hidden) {
              search.value = '';
              search.dispatchEvent(new Event('input'));
            }
            /** @type {HTMLInputElement} */ (invalid).reportValidity();
            return;
          }
          const lines = enteredLines();
          if (!lines.length || (postToStock && !lines.some(line => line.countedQty !== null))) {
            return UI.err(UI.getLang() === 'tr' ? 'En az bir sayım miktarı girin.' : 'Enter at least one counted quantity.', error);
          }
          saving = save.disabled = true;
          if (approve) approve.disabled = true;
          try {
            await Api.saveCountLines(c.id, lines);
            if (postToStock) await Api.approveCount(c.id);
            if (save.isConnected) closeModal();
            UI.ok(t('saved')); reload();
          } catch (e) { UI.err(e, error); }
          finally { saving = save.disabled = false; if (approve) approve.disabled = false; }
        }
        save.onclick = () => persist(false);
        if (approve) approve.onclick = () => { confirm.hidden = false; yes.focus(); };
        if (yes) {
          box.querySelector('#cntBack').onclick = () => { confirm.hidden = true; approve.focus(); };
          yes.onclick = () => persist(true);
        }
      }
    });
  }

  const diffHtml = (d) => {
    if (Math.abs(d) < 1e-9) return `<span style="color:var(--success)">0</span>`;
    return `<span style="color:${d < 0 ? 'var(--danger)' : 'var(--accent)'}">${d > 0 ? '+' : ''}${num(d)}</span>`;
  };

  if (phase.status === 'error') {
    return <div ref={hostRef} role="alert" className="empty">{phase.error.message}
      <button className="btn btn-primary" onClick={reload}>{t('retry')}</button>
    </div>;
  }

  if (phase.status === 'loading') {
    return <div ref={hostRef} dangerouslySetInnerHTML={{ __html: loading() }} />;
  }

  const { res } = phase;
  const rows = res.data || res;
  const html = `
    <div class="topbar">
      <div><h2>${t('countsTitle')}</h2><div class="sub">${t('countsSub')}</div></div>
      <div class="topbar-actions">
        ${can('count') ? `<button class="btn btn-primary btn-sm" id="cNew">${UI.icon(UI.ICONS.plus)}${t('newCount')}</button>` : ''}
      </div>
    </div>
    <div class="card">
      ${table([
        { key: 'countNo', label: t('countNo'), render: r => `<button class="link-btn" data-open="${esc(r.id)}">${esc(r.countNo)}</button>` },
        { key: 'warehouse', label: t('warehouse'), render: r => esc(r.warehouse || '—') },
        { key: 'status', label: t('status'), render: r => statusBadge(r.status) },
        { key: 'lineCount', label: UI.getLang() === 'tr' ? 'Satır' : 'Lines', num: true, render: r => num(r.lineCount || 0) },
        { key: 'startedAt', label: t('date'), render: r => ts(r.startedAt) },
        { key: 'approvedAt', label: t('countApproved'), render: r => r.approvedAt ? ts(r.approvedAt) : '—' }
      ], rows)}
      ${pager(res, p => { pagesRef.current.counts = p; reload(); })}
    </div>`;

  return <div ref={hostRef} dangerouslySetInnerHTML={{ __html: html }} />;
}
