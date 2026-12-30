import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerSales } from '../src/sales.js';
import { demoLimit, messageOnlyPrompt, strategyFor, messageRules, MESSAGE_RULES } from '../src/message.js';

test('first generation and rewrite share the same strategy', () => {
  const groups = [1,2,3,4].map(strategyFor);
  assert.deepEqual(new Set(groups), new Set(['demo','short']));
  assert.equal(strategyFor(1), strategyFor('1'));
  assert.equal(messageRules('legacy'), MESSAGE_RULES);
  for (const strategy of groups) {
    const [prompt] = messageOnlyPrompt('', {name:'Test'}, 'Shop', {strategy});
    assert.ok(prompt.content.includes(messageRules(strategy)));
    assert.equal(prompt.content.includes('320–480'), strategy === 'demo');
  }
});

test('sales API rejects incomplete quotes, invalid events and closed leads', async t => {
  const app = Fastify();
  t.after(() => app.close());
  const calls = [];
  registerSales(app, { query: async (_, args) => {
    calls.push(args);
    return {rows:[{ok:args[0] === 1}]};
  } });
  const log = (payload, id=1) => app.inject({method:'POST',url:'/api/leads/'+id+'/events',payload});
  for (const input of [{kind:'quoted'}, {kind:'quoted',amount:0,detail:'web'}, {kind:'declined', detail:' '}, {kind:'foo'}, {kind:'reply',amount:1}]) {
    assert.equal((await log(input)).statusCode,400);
  }
  assert.equal(calls.length,0);
  assert.equal((await log({kind:'quoted',detail:' web ',amount:5000000})).statusCode,200);
  assert.deepEqual(calls[0],[1,'quoted','web',5000000]);
  assert.equal((await log({kind:'price'},2)).statusCode,409);
});

test('full demos only after interest, respect the global limit', () => {
  assert.equal(demoLimit('new',4,1),1);
  assert.equal(demoLimit('interested','4',1),4);
  assert.equal(demoLimit('contacted',2,4),2);
});
