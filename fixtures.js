'use strict';

// Selected fields from Horizon /payments?join=transactions. All parties are synthetic.
const pool = 'GAFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWYPX';
const sender = 'GALBMFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMKWB';
const other = 'GAQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCB5Q';
const mux = 'MAFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWCYLBMFQWAAAAAAAAAAAFIA4M';
const circle = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const demoHash = '716696d9565e3d993f35c90078128022ec1a97d406faf97a1d911f07df597011';
const customers = [
  {id: 'Customer A', text: '0007', numeric: '9007199254740993', muxed: '17'},
  {id: 'Customer B', text: '7', numeric: '9007199254740992', muxed: '42'}
];
const defaults = {
  numeric: 'credit', missing: 'review', unknown: 'review',
  issuer: 'reject', unsupported: 'reject'
};

function policy(overrides = {}) {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides))
    throw Error('Policy must be a JSON object');
  for (const [key, value] of Object.entries(overrides)) {
    const allowed = key === 'numeric' ? ['credit','review','reject'] : ['review','reject'];
    if (!Object.hasOwn(defaults, key) || !allowed.includes(value))
      throw Error('Invalid policy setting: ' + key);
  }
  return {...defaults, ...overrides};
}

const usd = {asset_type: 'credit_alphanum4', asset_code: 'USDC', asset_issuer: circle};
function payment(n, amount, fields = {}, memo = '0007', memo_type = 'text') {
  const hash = n.toString(16).padStart(64, '0');
  const id = String(283000000000000001n + BigInt(n) * 4096n);
  return {
    id, paging_token: id, transaction_hash: hash, transaction_successful: true,
    source_account: sender, created_at: '2026-12-17T14:05:30Z',
    type: 'payment', type_i: 1, from: sender, to: pool, amount, asset_type: 'native',
    transaction: {hash, successful: true, memo_type, ...(memo_type === 'none' ? {} : {memo})},
    ...fields
  };
}

// Retain the verified public operation IDs, amounts, time, issuer and hash.
// Replace the original accounts and memo, including in joined metadata.
function pair(amount, id) {
  const op = payment(9, amount, usd);
  op.transaction.hash = demoHash;
  op.transaction.operation_count = 2;
  return {...op, id, paging_token: id, transaction_hash: demoHash};
}

function scenarios(p) {
  const credit = (amount, asset = 'XLM', customer = 'Customer A') =>
    ({status: 'credit', customer, asset, issuer: asset === 'XLM' ? null : circle, amount, reason: 'CREDIT_POSTED'});
  const one = (name, op, outcome) => ({name, events: [op], expected: [outcome]});
  const again = payment(10, '50.0000000', usd);
  const merge = payment(12, '0');
  for (const key of ['amount','asset_type','to','from']) delete merge[key];
  Object.assign(merge, {type: 'account_merge', type_i: 8, account: sender, into: pool});
  return [
    one('Standard XLM', payment(1, '1.0000001'), credit('1.0000001')),
    one('Circle USDC', payment(2, '12.3400000', usd), credit('12.34', 'USDC')),
    one('Other USDC issuer', payment(3, '5.0000000', {...usd, asset_issuer: other}), {status: p.issuer, reason: 'ISSUER_NOT_ALLOWED'}),
    {name: 'Text memo 0007 vs 7', events: [payment(4, '7.0000000'), payment(14, '7.0000000', {}, '7')], expected: [credit('7'), credit('7', 'XLM', 'Customer B')]},
    {name: 'Numeric memo precision', events: [payment(5, '2.0000000', {}, '9007199254740993', 'id'), payment(15, '2.0000000', {}, '9007199254740992', 'id')], expected: p.numeric === 'credit' ? [credit('2'),credit('2', 'XLM', 'Customer B')] : Array.from({length:2},()=>({status: p.numeric, reason:'NUMERIC_MEMO_POLICY'}))},
    one('Missing memo', payment(6, '3.0000000', {}, null, 'none'), {status: p.missing, reason: 'MISSING_REFERENCE'}),
    one('Unknown reference', payment(7, '4.0000000', {}, 'absent'), {status: p.unknown, reason: 'UNKNOWN_REFERENCE'}),
    one('Muxed destination', payment(8, '5.0000000', {to_muxed: mux, to_muxed_id: '42'}, null, 'none'),
      credit('5', 'XLM', 'Customer B')),
    {name: 'Two operations / one hash', events: [
      pair('102.5500000', '283661119359664129'), pair('0.9300000', '283661119359664130')],
      expected: [credit('102.55', 'USDC'), credit('0.93', 'USDC')]},
    {name: 'Repeated delivery', events: [again, again],
      expected: [credit('50', 'USDC'), {status: 'duplicate', reason: 'OPERATION_ALREADY_CREDITED'}]},
    {name: 'Strict send + receive', events: [
      payment(11, '8.7200000', {...usd, type: 'path_payment_strict_send', type_i: 13,
        source_asset_type: 'native', source_amount: '25.0000000', destination_min: '8.5000000', path: []}),
      payment(13, '13.0100000', {type: 'path_payment_strict_receive', type_i: 2,
        source_asset_type: 'credit_alphanum4', source_asset_code: 'USDC', source_asset_issuer: circle,
        source_amount: '4.8000000', source_max: '5.0000000', path: []}, '7')],
      expected: [credit('8.72', 'USDC'), credit('13.01', 'XLM', 'Customer B')]},
    one('Account merge', merge, {status: p.unsupported, reason: 'UNSUPPORTED_OPERATION'})
  ].map((scenario,index)=>({...scenario,id:index+1,group: [4,5,6,7,8].includes(index+1)?'Identify':[1,2,3,11,12].includes(index+1)?'Validate':'Protect'}));
}
module.exports = {pool, circle, customers, demoHash, policy, scenarios};
