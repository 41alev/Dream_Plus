/**
 * Üretim (Production) — React'e kademeli geçişin bir sonraki ekranı.
 * Items/Counts/Lots ile aynı desen — bkz. o dosyalardaki üst açıklamalar.
 */
import { useEffect, useState, useRef } from 'react';

const DEFAULT_FILTERS = { page: 1, status: '' };

export default function ProductionView() {
  const { t, esc, num, dt, table, pager, loading, modal, closeModal,
          field, input, select, val, numVal, intVal, can } = UI;

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [phase, setPhase] = useState({ status: 'loading', res: null, error: null });
  const hostRef = useRef(null);
  const itemsRef = useRef([]);
  const warehousesRef = useRef([]);
  const firstLoadRef = useRef(true);

  function reload() { setFilters(f => ({ ...f })); }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (firstLoadRef.current) {
        try {
          const [it, wh] = await Promise.all([
            Api.items({ hasBom: true, pageSize: 50 }), Api.warehouses()
          ]);
          if (cancelled) return;
          itemsRef.current = it.data; warehousesRef.current = wh;
          firstLoadRef.current = false;
        } catch (e) {
          if (!cancelled) setPhase({ status: 'error', res: null, error: e });
          return;
        }
      }
      if (cancelled) return;
      let res;
      try { res = await Api.production({ ...filters, pageSize: 25 }); } catch (e) { if (!cancelled) setPhase({ status: 'error', res: null, error: e }); return; }
      if (cancelled) return;
      setPhase({ status: 'ready', res, error: null });
    })();
    return () => { cancelled = true; };
  }, [filters]);

  useEffect(() => {
    if (phase.status !== 'ready') return;
    document.getElementById('pStatus').onchange = e => setFilters(f => ({ ...f, status: /** @type {FormField} */ (e.target).value, page: 1 }));
    document.getElementById('pNew')?.addEventListener('click', () => newProd());
    hostRef.current.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openProd(b.dataset.open));
    hostRef.current.querySelectorAll('[data-complete]').forEach(b => b.onclick = () => completeDialog(b.dataset.complete));
    hostRef.current.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      UI.confirmDialog(t('confirmDelete'), async () => {
        try { await Api.deleteProduction(b.dataset.del); UI.ok(t('deleted')); reload(); } catch (e) { UI.err(e); }
      }, { danger: true, confirmLabel: t('del') });
    });
  }, [phase]);

  function newProd() {
    const items = itemsRef.current, warehouses = warehousesRef.current;
    const producible = items.filter(i => i.bom && i.bom.length);
    if (!producible.length) {
      return UI.toast(t('noBomWarn'), 'err');
    }
    modal({
      title: t('newProd'), size: 'wide',
      body: `
        <div class="field-row">
          ${field(t('prodItem'), select('prItem', producible.map(i => ({ v: i.id, l: `${i.name} (${i.unit})` })), undefined, { search: 'itemsWithBom' }))}
          ${field(t('prodQty'), input('prQty', { type: 'number', min: 0.0001, step: '0.0001', value: 1 }))}
        </div>
        <div class="field-row three">
          ${field(t('warehouse'), select('prWh', warehouses.map(w => ({ v: w.id, l: w.name }))))}
          ${field(t('prodLot'), input('prLot'))}
          ${field(t('date'), input('prDate', { type: 'date', value: UI.today() }))}
        </div>
        <div class="field-row">
          ${field(t('laborCost') + ' (₺)', input('prLabor', { type: 'number', min: 0, step: '0.01', value: 0 }))}
          ${field(t('overheadCost') + ' (₺)', input('prOh', { type: 'number', min: 0, step: '0.01', value: 0 }))}
        </div>
        ${field(t('notes'), input('prNote'))}
        <div class="section-title">${t('requirements')}</div>
        <div id="prReq">${loading()}</div>`,
      footer: `<button class="btn btn-ghost" data-close>${t('cancel')}</button>
               <button class="btn btn-primary" id="prGo">${t('save')}</button>`,
      onOpen: (box) => {
        const target = box.querySelector('#prReq');
        let revision = 0;
        const requestPreview = UI.debounce(async (current, itemId, qty, warehouseId) => {
          try {
            const r = await Api.requirementsPreview(itemId, qty, warehouseId);
            if (current === revision && target.isConnected) target.innerHTML = reqTable(r.requirements || r);
          } catch (e) {
            if (current === revision) UI.errorState(target, e, refresh);
          }
        }, 250);
        const refresh = () => {
          target.innerHTML = loading();
          requestPreview(++revision, val('prItem'), numVal('prQty'), intVal('prWh') || undefined);
        };
        box.querySelector('#prItem').onchange = refresh;
        box.querySelector('#prQty').oninput = refresh;
        box.querySelector('#prWh').onchange = refresh;
        refresh();

        const save = /** @type {HTMLButtonElement} */ (box.querySelector('#prGo'));
        save.onclick = async () => {
          if (save.disabled) return;
          save.disabled = true;
          try {
            await Api.createProduction({
              itemId: val('prItem'), qty: numVal('prQty'), warehouseId: intVal('prWh'),
              lotNo: val('prLot') || undefined, date: val('prDate'),
              laborCost: numVal('prLabor'), overheadCost: numVal('prOh'), note: val('prNote')
            });
            closeModal(); UI.ok(t('saved')); reload();
          } catch (e) { UI.err(e); } finally { save.disabled = false; }
        };
      }
    });
  }

  const reqTable = (reqs) => {
    if (!reqs || !reqs.length) return `<div class="empty" style="padding:16px">${t('noBom')}</div>`;
    return table([
      { key: 'componentName', label: t('bomComponent'), render: r => esc(r.componentName || r.name) },
      { key: 'needed', label: t('needed'), num: true, render: r => `${num(r.needed ?? r.qtyNeeded, 4)} ${esc(r.unit || '')}` },
      { key: 'available', label: t('available'), num: true, render: r => num(r.available, 4) },
      { key: 'ok', label: t('status'), render: r => (r.available >= (r.needed ?? r.qtyNeeded) - 1e-9)
          ? `<span class="badge ok">${t('enough')}</span>` : `<span class="badge crit">${t('short')}</span>` }
    ], reqs);
  };

  async function openProd(id) {
    let p;
    try { p = await Api.productionOrder(id); } catch (e) { UI.errorState(null, e, typeof reload === 'function' ? reload : null); return; }
    modal({
      title: p.orderNo, sub: `${p.itemName} · ${num(p.qty)}`,
      size: 'wide',
      body: `
        <div style="margin-bottom:12px">${UI.prodStatusBadge(p.status)} ${p.lotNo ? `<span class="badge plain mono">${esc(p.lotNo)}</span>` : ''}</div>
        <div class="kv-grid">
          <div class="kv"><div class="k">${t('producedQty')}</div><div class="v">${num(p.producedQty || 0)}</div></div>
          <div class="kv"><div class="k">${t('scrapQty')}</div><div class="v">${num(p.scrapQty || 0)}</div></div>
          <div class="kv"><div class="k">${t('materialCost')}</div><div class="v">₺${num(p.materialCost || 0, 0)}</div></div>
          <div class="kv"><div class="k">${t('laborCost')}</div><div class="v">₺${num(p.laborCost || 0, 0)}</div></div>
          <div class="kv"><div class="k">${t('overheadCost')}</div><div class="v">₺${num(p.overheadCost || 0, 0)}</div></div>
          <div class="kv"><div class="k">${t('totalCost')}</div><div class="v">₺${num(p.totalCost || 0, 0)}</div></div>
          <div class="kv"><div class="k">${t('unitCostLabel')}</div><div class="v">₺${num(p.unitCost || 0, 2)}</div></div>
          <div class="kv"><div class="k">${t('date')}</div><div class="v">${dt(p.date)}</div></div>
        </div>
        ${p.note ? `<div style="font-size:12.5px;color:var(--text-muted);margin-bottom:14px">${esc(p.note)}</div>` : ''}

        <div class="section-title">${t('requirements')}</div>
        ${table([
          { key: 'componentName', label: t('bomComponent') },
          { key: 'qtyUsed', label: t('needed'), num: true, render: r => num(r.qtyUsed, 4) }
        ], p.components || [])}

        ${p.consumption && p.consumption.length ? `
          <div class="section-title">${t('consumedLots')}</div>
          ${table([
            { key: 'componentName', label: t('bomComponent') },
            { key: 'lotNo', label: t('lotNo'), render: r => `<span class="mono">${esc(r.lotNo || '—')}</span>` },
            { key: 'qty', label: t('qty'), num: true, render: r => num(r.qty, 4) },
            { key: 'unitCost', label: t('unitCost'), num: true, render: r => '₺' + num(r.unitCost, 2) }
          ], p.consumption)}` : ''}`,
      footer: `<button class="btn btn-ghost" data-close>${t('close')}</button>
               ${p.status === 'Planlandı' && can('write') ? `<button class="btn btn-primary" id="pComp">${t('completeProd')}</button>` : ''}
               ${p.outputLotId ? `<button class="btn btn-ghost" id="pTrace">${t('traceability')}</button>` : ''}`,
      onOpen: (box) => {
        box.querySelector('#pComp')?.addEventListener('click', () => { closeModal(); completeDialog(p.id); });
        box.querySelector('#pTrace')?.addEventListener('click', () => { closeModal(); App.traceLot(p.outputLotId); });
      }
    });
  }

  async function completeDialog(id) {
    let p, reqs;
    try {
      p = await Api.productionOrder(id);
      reqs = await Api.productionRequirements(id).then(r => r.requirements || r);
    } catch (e) { UI.errorState(null, e, typeof reload === 'function' ? reload : null); return; }

    modal({
      title: t('completeProd'), sub: `${p.orderNo} · ${p.itemName}`,
      size: 'wide',
      body: `
        <div class="field-row three">
          ${field(t('producedQty'), input('coProd', { type: 'number', min: 0, step: '0.0001', value: p.qty }))}
          ${field(t('scrapQty'), input('coScrap', { type: 'number', min: 0, step: '0.0001', value: 0 }))}
          ${field(t('reworkQty'), input('coRework', { type: 'number', min: 0, step: '0.0001', value: 0 }))}
        </div>
        <div class="field-row">
          ${field(t('prodLot'), input('coLot', { value: p.lotNo || '' }))}
          ${field(t('laborCost') + ' (₺)', input('coLabor', { type: 'number', min: 0, step: '0.01', value: p.laborCost || 0 }))}
        </div>
        ${field(t('overheadCost') + ' (₺)', input('coOh', { type: 'number', min: 0, step: '0.01', value: p.overheadCost || 0 }))}
        <div class="section-title">${t('requirements')}</div>
        <div id="coRequirements"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${t('cancel')}</button>
               <button class="btn btn-primary" id="coGo">${t('completeProd')}</button>`,
      onOpen: (box) => {
        const submit = /** @type {HTMLButtonElement} */ (box.querySelector('#coGo'));
        const quantities = ['coProd', 'coScrap'].map(id => /** @type {HTMLInputElement} */ (box.querySelector('#' + id)));
        let pending = false;
        function refresh() {
          const valid = quantities.every(input => input.value !== '' && input.validity.valid);
          const scale = (numVal('coProd') + numVal('coScrap')) / p.qty;
          const actual = reqs.map(r => ({ ...r, needed: (r.needed ?? r.qtyNeeded) * scale }));
          submit.disabled = pending || !valid || actual.some(r => r.available < r.needed - 1e-9);
          box.querySelector('#coRequirements').innerHTML = reqTable(actual);
        }
        quantities.forEach(input => input.oninput = refresh);
        refresh();
        submit.onclick = async () => {
          if (submit.disabled) return;
          pending = true;
          refresh();
          try {
            await Api.completeProduction(id, {
              producedQty: numVal('coProd'), scrapQty: numVal('coScrap'), reworkQty: numVal('coRework'),
              lotNo: val('coLot') || undefined, laborCost: numVal('coLabor'), overheadCost: numVal('coOh')
            });
            closeModal(); UI.ok(t('saved')); reload();
          } catch (e) { UI.err(e); } finally { pending = false; if (submit.isConnected) refresh(); }
        };
      }
    });
  }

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
      <div><h2>${t('prodTitle')}</h2><div class="sub">${t('prodSub')}</div></div>
      <div class="topbar-actions">
        ${can('write') ? `<button class="btn btn-primary btn-sm" id="pNew">${UI.icon(UI.ICONS.plus)}${t('newProd')}</button>` : ''}
      </div>
    </div>

    <div class="filters">
      ${select('pStatus', [{ v: '', l: t('all') },
        { v: 'Planlandı', l: t('prodPlanned') }, { v: 'Devam Ediyor', l: t('prodInProgress') },
        { v: 'Tamamlandı', l: t('prodDone') }, { v: 'İptal Edildi', l: t('prodCancelled') }], filters.status)}
    </div>

    <div class="card">
      ${table([
        { key: 'orderNo', label: t('prodOrderNo'), render: r => `<button class="link-btn" data-open="${esc(r.id)}">${esc(r.orderNo)}</button>
            <div class="sub-line">${esc(r.itemName)}</div>` },
        { key: 'qty', label: t('prodQty'), num: true, render: r => num(r.qty) },
        { key: 'producedQty', label: t('producedQty'), num: true, render: r => r.producedQty ? num(r.producedQty) : '—' },
        { key: 'scrapQty', label: t('scrapQty'), num: true, render: r => r.scrapQty ? `<span style="color:var(--danger)">${num(r.scrapQty)}</span>` : '—' },
        { key: 'yield', label: t('yieldPct'), num: true, render: r => {
            const tot = (r.producedQty || 0) + (r.scrapQty || 0);
            return tot > 0 ? num((r.producedQty / tot) * 100, 1) + '%' : '—';
          } },
        { key: 'lotNo', label: t('prodLot'), render: r => r.lotNo ? `<span class="mono">${esc(r.lotNo)}</span>` : '—' },
        { key: 'unitCost', label: t('unitCostLabel'), num: true, render: r => r.unitCost ? '₺' + num(r.unitCost, 2) : '—' },
        { key: 'status', label: t('status'), render: r => UI.prodStatusBadge(r.status) },
        { key: 'date', label: t('date'), render: r => dt(r.date), cls: 'nowrap' },
        { key: 'act', label: t('actions'), render: r => `<div class="row-actions">
            ${r.status === 'Planlandı' && can('write') ? `<button class="btn btn-primary btn-sm" data-complete="${esc(r.id)}">${t('complete')}</button>` : ''}
            ${r.status !== 'Tamamlandı' && can('delete') ? `<button class="icon-btn danger" data-del="${esc(r.id)}">${UI.icon(UI.ICONS.trash)}</button>` : ''}
          </div>` }
      ], rows)}
      ${res.totalPages ? pager(res, p => setFilters(f => ({ ...f, page: p }))) : ''}
    </div>`;

  return <div ref={hostRef} dangerouslySetInnerHTML={{ __html: html }} />;
}
