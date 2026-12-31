'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const connect = window.XetloConnect, soroban = window.XetloSoroban;
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const line = (...children) => {
    const row = el('div', null, 'tool-line');
    row.append(...children);
    return row;
  };

  const modes = [...document.querySelectorAll('[data-sample]')];
  const controls = [...modes, $('trySample'), $('resetSample'), ...$('stagingForm').elements];
  let mode = 'correct';
  const status = $('checkStatus');

  function clearResult() {
    $('trace').hidden = true;
    $('trace').open = false;
    $('payloads').replaceChildren();
    $('comparison').replaceChildren();
    status.replaceChildren();
  }

  function showReady() {
    clearResult();
    status.append(el('h3', 'Expected credits'), el('p', 'Run the sample test, or enter a disposable test endpoint, to compare expected and recorded credits.', 'small muted'));
    comparison(['102.55', '0.93'].map(amount => ({ amount, asset_code: 'XLM', customer_ref: 'customer-42' })));
  }

  function creditCell(rows) {
    const td = el('td');
    for (const row of rows) {
      const item = el('div');
      item.append(el('strong', row.amount + ' ' + row.asset_code), el('code', row.customer_ref));
      if (row.operation_id) item.append(el('div', 'Op ' + row.operation_id, 'operation-ref'));
      td.append(item);
    }
    return td;
  }

  function comparison(expected, actual) {
    const table = el('table', null, 'credit-table');
    table.setAttribute('aria-label','Credits by operation ID');
    const head = table.createTHead().insertRow();
    for (const label of ['Expected', 'Actual']) head.append(el('th', label));
    const body = table.createTBody();
    for (const op of expected) {
      const matches = actual?.filter(c => c.operation_id === op.operation_id);
      const recorded = matches?.length ? creditCell(matches) : el('td', actual ? 'Missing credit' : 'Awaiting run', actual ? 'missing' : 'muted small');
      if (matches?.length && !connect.verdict([op], matches).pass) recorded.classList.add('mismatch');
      body.insertRow().append(creditCell([op]), recorded);
    }
    for (const c of actual || []) {
      if (!expected.some(op => op.operation_id === c.operation_id)) body.insertRow().append(el('td', 'Extra credit', 'missing'), creditCell([c]));
    }
    $('comparison').append(table);
  }

  function inspect(trace, sample) {
    if (!trace.length) return;
    $('trace').hidden = false;
    if (sample) $('payloads').append(el('p', 'SAMPLE · In-browser demo. No network requests.', 'small muted'));
    trace.forEach(({ label, url, body, status, response }) => {
      $('payloads').append(el('h4', label + ' · ' + url));
      if (body) $('payloads').append(el('pre', JSON.stringify(body, null, 2)));
      $('payloads').append(el('strong', status ? 'HTTP ' + status : 'No response', 'small'));
      if (response !== undefined) $('payloads').append(el('pre', response || '(empty body)'));
    });
  }

  async function check(sample) {
    clearResult();
    const trigger = sample ? $('trySample') : $('sendStaging');
    const hadFocus = document.activeElement === trigger;
    controls.forEach(control => control.disabled = true);
    const source = sample ? 'SAMPLE · In-browser demo · ' + ({correct:'Correct', faulty:'Faulty · Hash only', blind:'Blind · No deduplication'})[mode] : 'Staging endpoint';
    const title = el('span', source, 'source');
    const progress = el('p', 'Preparing deposit…', 'small');
    status.append(title, progress);
    const result = await connect.runCheck({
      sample: sample ? mode : null, base: $('baseUrl').value, confirmed: $('stagingConsent').checked,
      onStep: text => progress.textContent = text + '…'
    });
    controls.forEach(control => control.disabled = false);
    status.replaceChildren();
    if (!sample && result.trace.length) title.textContent += ' · ' + new URL(result.trace[0].url).origin;
    if (result.error) {
      status.append(title, el('p', 'Could not verify', 'check-error'), el('p', result.error, 'small'));
    } else {
      const badge = el('span', result.pass ? 'PASS' : 'FAIL', 'verdict ' + (result.pass ? 'pass' : 'fail'));
      status.append(line(title, badge));
      status.append(el('strong', '3 deliveries · ' + result.actual.length + (result.actual.length === 1 ? ' credit' : ' credits') + ' reported · 2 expected', 'delivery-summary'));
      status.append(el('p', result.pass ? 'Both operations credited once. Retrying operation 1 added no extra credit.' : result.issues.join(' '), 'small'));
      comparison(result.expected, result.actual);
    }
    inspect(result.trace, sample);
    if (hadFocus && document.activeElement === document.body) trigger.focus({preventScroll:true});
    const bounds = $('creditPanel').getBoundingClientRect();
    if (bounds.top < 85 || bounds.top > innerHeight - 175) {
      $('creditPanel').scrollIntoView({ block: 'start' });
      $('creditPanel').focus({preventScroll:true});
    }
  }

  modes.forEach(button => button.addEventListener('click', () => {
    if (mode === button.dataset.sample) return;
    mode = button.dataset.sample;
    modes.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    showReady();
  }));
  $('trySample').addEventListener('click', () => check(true));
  $('resetSample').addEventListener('click', () => {
    mode = 'correct';
    modes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sample === mode)));
    showReady();
  });
  $('baseUrl').addEventListener('input', () => {
    $('stagingConsent').checked = false;
    showReady();
  });
  $('stagingForm').addEventListener('submit', event => {
    event.preventDefault();
    check(false);
  });
  showReady();

  const origin = location.origin === 'null' ? 'http://127.0.0.1:4173' : location.origin;
  $('handlerCode').textContent = window.XETLO_HANDLER.replace("'http://127.0.0.1:4173'", JSON.stringify(origin));
  $('corsHelp').textContent = connect.corsGuide(origin);
  $('copyHandler').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('handlerCode').textContent);
      $('copyHandler').textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('handlerCode'));
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      $('copyHandler').textContent = 'Selected · copy manually';
    }
    setTimeout(() => $('copyHandler').textContent = 'Copy code', 2500);
  });

  function renderEvent(event) {
    const row = el('article', null, 'event-row');
    const grid = el('div', null, 'evidence-grid');
    const record = el('div'), topics = el('div'), value = el('div');
    record.append(el('span', 'Transaction hash', 'small muted'), el('code', event.txHash),
      el('span', 'Contract', 'small muted'), el('code', event.contractId));
    topics.append(el('span', 'Topics', 'small muted'), ...event.topic.map(t => el('code', soroban.decode(t))));
    value.append(el('span', 'Value', 'small muted'), el('code', soroban.decode(event.value)));
    grid.append(record, topics, value);
    const raw = el('details', null, 'tool-details');
    raw.append(el('summary', 'Raw event'), el('pre', JSON.stringify(event, null, 2)));
    row.append(line(el('h3', 'Ledger ' + event.ledger), el('span', 'Testnet RPC', 'tag verified')), grid, raw);
    return row;
  }

  let page;
  const message = $('rpcMessage'), more = $('moreEvents'), rows = $('eventRows');
  function resetEvents() {
    page = null;
    message.textContent = '';
    rows.replaceChildren();
    more.hidden = true;
  }
  async function loadEvents(append) {
    if (!append) resetEvents();
    const previousCount = rows.childElementCount;
    const controls = [...$('eventForm').elements, more];
    controls.forEach(control => control.disabled = true);
    message.className = 'small muted';
    message.textContent = append ? 'Loading next page…' : 'Reading Stellar testnet RPC…';
    try {
      page = await soroban.readEvents({
        contract: $('contract').value.trim(), transfers: $('transfers').checked, previous: page
      });
      rows.append(...page.events.map(renderEvent));
      const count = rows.childElementCount;
      const range = ' · Ledgers ' + page.start + '–' + page.end;
      message.textContent = (count ? count + ' matching event' + (count === 1 ? '' : 's') + ' shown' :
        'No matching events in the last ' + (page.end - page.start + 1) + ' ledgers') + range;
      more.hidden = !page.cursor;
      if (append && count > previousCount) {
        const first = rows.children[previousCount];
        first.tabIndex = -1;
        first.focus({preventScroll:true});
        first.scrollIntoView({block:'start'});
      }
    } catch (error) {
      message.className = 'small warning';
      if (append) message.scrollIntoView({block:'center'});
      message.textContent = (append ? 'Could not load more events. ' : '') + error.message;
    } finally {
      controls.forEach(control => control.disabled = false);
    }
  }
  $('contract').value = soroban.NATIVE;
  $('contract').addEventListener('input', () => {
    $('transfers').checked = false;
    resetEvents();
  });
  $('transfers').addEventListener('change', resetEvents);
  $('useNative').addEventListener('click', () => {
    $('contract').value = soroban.NATIVE;
    $('transfers').checked = true;
    resetEvents();
  });
  $('eventForm').addEventListener('submit', event => {
    event.preventDefault();
    loadEvents(false);
  });
  more.addEventListener('click', () => loadEvents(true));
})();
