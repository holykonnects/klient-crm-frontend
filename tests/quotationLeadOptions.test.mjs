import test from 'node:test';
import assert from 'node:assert/strict';
import { filterQuotationLeads, normalizeQuotationLead, quotationMetaForLead, findQuotationLead, resolveQuotationContactPayload } from '../src/utils/quotationLeadOptions.js';

const leads = [
  { value: 'Celebration Sports | Asha Rao | 9999999999', display: 'Celebration Sports | Asha Rao | 9999999999', company: 'Celebration Sports', contactName: 'Asha Rao', mobile: '9999999999', email: 'asha@example.test', leadId: 'LEAD-24', billingAddress: 'Solapur, Maharashtra', gstNumber: '27AAAAA0000A1Z5', leadSourceName: 'Mina Das', leadSourceEmail: 'mina@ridosports.com' },
  { value: 'Metro School | Ravi Shah | 8888888888', display: 'Metro School | Ravi Shah | 8888888888', company: 'Metro School', contactName: 'Ravi Shah', mobile: '8888888888', leadId: 'LEAD-25' },
];

test('quotation lead search matches company, contact, phone, email and ID with multiple terms', () => {
  assert.deepEqual(filterQuotationLeads(leads, 'celebration asha').map(lead => lead.leadId), ['LEAD-24']);
  assert.deepEqual(filterQuotationLeads(leads, '999999').map(lead => lead.leadId), ['LEAD-24']);
  assert.deepEqual(filterQuotationLeads(leads, 'asha@example').map(lead => lead.leadId), ['LEAD-24']);
  assert.deepEqual(filterQuotationLeads(leads, 'lead-25').map(lead => lead.leadId), ['LEAD-25']);
});

test('legacy lead strings remain selectable', () => {
  assert.deepEqual(normalizeQuotationLead('Example Co | Mina Das | 7777777777'), {
    value: 'Example Co | Mina Das | 7777777777', display: 'Example Co | Mina Das | 7777777777',
    company: 'Example Co', contactName: 'Mina Das', mobile: '7777777777', email: '', billingAddress: '', gstNumber: '', leadId: '', leadSourceName: '', leadSourceEmail: '',
  });
});

test('lead selection populates client name and only fills blank supporting fields', () => {
  assert.deepEqual(quotationMetaForLead(leads[0], { clientName: '', clientBillingAddress: '', clientGstNumber: '', preparedBy: '', notes: 'Keep' }), {
    leadId: 'LEAD-24', leadAttached: true, clientName: 'Celebration Sports', clientEmail: 'asha@example.test', clientBillingAddress: 'Solapur, Maharashtra', clientGstNumber: '27AAAAA0000A1Z5', leadSourceName: 'Mina Das', leadSourceEmail: 'mina@ridosports.com', preparedBy: 'mina@ridosports.com', notes: 'Keep',
  });
  assert.deepEqual(quotationMetaForLead(leads[0], { clientName: 'Old', clientBillingAddress: 'Manual address', clientGstNumber: 'Manual GST' }), {
    leadId: 'LEAD-24', leadAttached: true, clientName: 'Celebration Sports', clientEmail: 'asha@example.test', clientBillingAddress: 'Manual address', clientGstNumber: 'Manual GST', leadSourceName: 'Mina Das', leadSourceEmail: 'mina@ridosports.com', preparedBy: 'mina@ridosports.com',
  });
});

 test('selecting exact Lead ID prevents duplicate display names from printing the wrong owner', () => {
  const second = { ...leads[0], leadId: 'LEAD-99', leadSourceName: 'Second Owner', leadSourceEmail: 'second@example.test' };
  const rows = [leads[0], second];
  assert.equal(findQuotationLead(rows, 'LEAD-99', leads[0].value).leadSourceEmail, 'second@example.test');
  assert.equal(findQuotationLead(rows, '', leads[0].value), null);
  assert.equal(findQuotationLead(rows, 'missing', leads[0].value), null);
  const payload = resolveQuotationContactPayload({meta:{leadId:'LEAD-99',clientEmail:'customer@example.test',leadSourceEmail:'old@example.test'},attach:{leadDisplay:leads[0].value,leadId:'LEAD-99'}}, rows);
  assert.equal(payload.meta.leadSourceEmail,'second@example.test');
  assert.equal(payload.meta.clientEmail,'customer@example.test');
  assert.equal(payload.attach.leadId,'LEAD-99');
  assert.throws(()=>resolveQuotationContactPayload({attach:{leadDisplay:leads[0].value}},rows),{status:409});
  assert.throws(()=>resolveQuotationContactPayload({attach:{leadDisplay:leads[1].value}},leads),{status:422});
  const detached=resolveQuotationContactPayload({meta:{leadId:'LEAD-99',leadSourceEmail:'old@example.test',leadAttached:true}},[]);
  assert.equal(detached.meta.leadId,'');assert.equal(detached.meta.leadSourceEmail,'');assert.equal(detached.meta.leadAttached,false);
});
