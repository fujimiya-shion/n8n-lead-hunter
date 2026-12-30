import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerSales } from '../src/sales.js';
import { demoLimit, messageOnlyPrompt, chooseApproach, messageRules, MESSAGE_RULES } from '../src/message.js';

test('first generation and rewrite share the same strategy', () => {
  const groups = [1,2,3,4].map(id=>chooseApproach({id}));
  assert.deepEqual(new Set(groups), new Set(['demo','permission','business']));
  assert.equal(chooseApproach({id:1}), chooseApproach({id:'1'}));
  assert.equal(messageRules('legacy'), MESSAGE_RULES);
  for (const strategy of groups) {
    const [prompt] = messageOnlyPrompt('', {name:'Test'}, 'Shop', {strategy});
    assert.ok(prompt.content.includes(messageRules(strategy)));
    assert.equal(prompt.content.includes('320–480'), false);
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

import { registerConversion } from '../src/conversion.js';
import { showcase } from '../src/showcase.js';
import { planMessages } from '../src/prompts.js';

test('strategy uses current evidence and reaches the initial prompt',()=>{
  assert.equal(chooseApproach({id:1,signals:['issue']}),'problem');
  assert.equal(chooseApproach({id:1,recent_ads:true}),'business');
  assert.equal(chooseApproach({id:1,approach:'problem',signals:[]}),'permission');
  for (const strategy of ['business','permission','problem','demo','decision']) {
    const [system]=planMessages({id:1,name:'Test',strategy},{name:'Test'},1);
    assert.ok(system.content.includes(messageRules(strategy)));
  }
});

test('copilot stops on explicit refusal and does not invoke a provider',async t=>{
  const app=Fastify();
  t.after(()=>app.close());
  registerConversion(app,{query:async()=>({rows:[{industry:'Spa'}]})});
  const result=await app.inject({method:'POST',url:'/api/leads/1/copilot',payload:{text:'Không có nhu cầu'}});
  assert.equal(result.json().stop,true);
  assert.equal(result.json().draft,'');
});

test('viewer has no admin routes and does not publish raw markup', async t=>{
  const app=Fastify();
  const site=showcase(app,{query:async()=>({rows:[{name:'<script>',shots:[{kind:'mobile',file:'test.png',title:'<script>'}]}]})},()=>'/tmp');
  t.after(async()=>{await site.close();await app.close();});
  assert.equal((await site.inject('/api/status')).statusCode,404);
  assert.equal((await site.inject('/d/invalid')).statusCode,404);
  const url='/d/'+'a'.repeat(64);
  const preview=await site.inject(url);
  assert.equal(preview.statusCode,200);
  assert.ok(!preview.body.includes('<script>'));
  assert.equal((await site.inject(url+'?image=99')).statusCode,404);
});
