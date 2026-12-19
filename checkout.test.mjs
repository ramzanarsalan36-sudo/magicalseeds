import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import worker from './worker.js';

for(const file of ['index.html','admin.html']){
  const html=readFileSync(file,'utf8');
  assert.doesNotMatch(html,/FB_SECRET|fbSecret|autoFillTestOtp|EVO_CONFIG|admin123/);
  for(const m of html.matchAll(/<script(.*?)>([\s\S]*?)<\/script>/gi)){
    if(!m[1].includes('application/')) new Function(m[2]);
  }
}
assert.doesNotMatch(readFileSync('database.rules.json','utf8'),/!data.exists/);
const env={FIREBASE_DATABASE_SECRET:'test',FIREBASE_WEB_API_KEY:'test',SHIPROCKET_WEBHOOK_TOKEN:'test',EVO_INSTANCE:'demo',EVO_ENABLED:'true',EVO_API_KEY:'test',
  RAZORPAY_KEY_ID:'demo',RAZORPAY_KEY_SECRET:'test',RAZORPAY_WEBHOOK_SECRET:'test',SHIPROCKET_AUTO_PUSH_ON_PAID:'false',SHIPROCKET_AUTO_PUSH_ON_CONFIRMED_COD:'false'};
const db=new Map(), versions=new Map();
const messages=[];
let otp, payment={id:'pay_test',order_id:'order_test',currency:'INR',amount:22900,status:'captured'};
globalThis.fetch=async (url,opts={})=>{
  const {hostname,pathname}=new URL(url);
  if(hostname==='identitytoolkit.googleapis.com') return Response.json({users:[{localId:JSON.parse(opts.body).idToken==='mock-admin'?'1BOEBP2qI0OzGls8UVs7a95TtD43':'other'}]});
  if(hostname==='evo.infispark.in'){
    if(pathname==='/instance/connectionState/demo' || pathname==='/instance/connectionState/arsalan') return Response.json({instance:{state:'open'}});
    const msg=JSON.parse(opts.body);
    messages.push(msg);
    if(msg.text.includes("OTP:")) otp=msg.text.match(/\d{4}/)[0];
    return Response.json({key:{id:"mock"} });
  }
  if(hostname==='api.razorpay.com') return Response.json(pathname.endsWith('/orders')?{id:'order_test',amount:22900,currency:'INR'}:payment);
  assert.ok(hostname.endsWith('.firebaseio.com'));
  const tag=String(versions.get(pathname)||0);
  if(opts.method==='PUT'){
    if(opts.headers['if-match'] && opts.headers['if-match']!==tag) return new Response(null,{status:412});
    versions.set(pathname,Number(tag)+1);
    db.set(pathname,JSON.parse(opts.body));
  }
  return Response.json(db.get(pathname)??null,{headers:{etag:tag}});
};
let count=0;
async function call(path,body,status,headers={}){
  const r=await worker.fetch(new Request('https://example.org/api/'+path,{method:body?'POST':'GET',body:JSON.stringify(body),headers}),env);
  const data=await r.json();
  assert.equal(r.status,status,path+' '+JSON.stringify(data));
  count++;
  return data;
}
const order={name:'Test',phone:'9876543210',house:'12',area:'Road',cityState:'Mumbai, Maharashtra',pincode:'400001',method:'COD',pack:1,total:249,status:'PAID'};
await call('admin/orders',undefined,401,{Authorization:'Bearer '+'a'.repeat(32)});
await call('shipments/MS-1/label',undefined,401);
await call('orders',order,404);
await call('webhooks/shiprocket',{},401);
await call('checkout',{...order,total:1},400);
const cod=await call('checkout',order,200);
await call('checkout',order,429);
assert.ok(!db.has('/orders/'+cod.order_id+'.json'));
const verify={method:'COD',phone:order.phone,order_id:cod.order_id,otp};
assert.match(otp,/^[0-9]{4}$/);
assert.ok(!JSON.stringify(cod).includes('"otp":'));
await call('checkout/confirm',{...verify,otp:otp==='1234'?'2345':'1234'},400);
assert.ok(!db.has('/orders/'+cod.order_id+'.json'));
await call('checkout/confirm',verify,200);
await call('checkout/confirm',verify,400);
assert.equal(db.get('/orders/'+cod.order_id+'.json').status,'CONFIRMED');
assert.ok(!messages.some(m=>m.text.includes('COD order confirmed')));
const online=await call('checkout',{...order,total:229,method:'ONLINE'},200);
const sign=s=>createHmac('sha256','test').update(s).digest('hex');
const proof={order_id:online.order_id,razorpay_payment_id:payment.id,razorpay_order_id:payment.order_id,razorpay_signature:sign('order_test|pay_test')};
await call('checkout/confirm',{...proof,razorpay_signature:'bad'},401);
payment.amount=1;
await call('checkout/confirm',proof,400);
payment.amount=22900;
payment.status='authorized';
await call('checkout/confirm',proof,409);
payment.status='captured';
const event={event:'payment.captured',payload:{payment:{entity:payment}}};
await call('webhooks/razorpay',event,401);
const key='/orders/'+online.order_id+'.json';
assert.equal(db.get(key).status,'PAYMENT_PENDING');
await call('checkout/confirm',proof,200);
await call('webhooks/razorpay',event,200,{'X-Razorpay-Signature':sign(JSON.stringify(event))});
assert.equal(db.get(key).status,'PAID');
assert.equal(versions.get(key),2);
console.log(count,'mock API checks passed');

import {runInNewContext} from 'node:vm';
const html=readFileSync('index.html','utf8');
for(const method of ['COD','ONLINE']){
  db.clear();
  const els={};
  const document={getElementById(id){
    assert.ok(html.includes('id="'+id+'"'),id);
    return els[id]??={value:'',classList:{add(){},remove(){}}};
  }};
  for(const key of ['name','phone','house','area','pincode','cityState']){
    document.getElementById('cust'+key[0].toUpperCase()+key.slice(1)).value=order[key];
  }
  let gateway;
  const ctx={document,WORKER_BASE:'https://example.org',selectedPaymentMode:method,selectedQty:1,
    PRICING_TIERS:{1:{title:'250g',cod:249,online:229}},updateCalculatedPrices(){},saveAddressToLocalStorage(){},
    setInterval(){},clearInterval(){},setTimeout(){},alert:assert.fail,
    Razorpay:class {constructor(options){gateway=options} open(){}},
    fetch:(url,opts)=>worker.fetch(new Request(url,opts),env)};
  runInNewContext(html.slice(html.indexOf('async function checkoutApi'),html.indexOf('// CUSTOM VIDEO PLAYER')),ctx);
  await ctx.handleFastOrderSubmit({preventDefault(){}});
  if(method==='COD'){
    assert.ok(!els.successOrderId);
    els.codCode.value=otp;
    await ctx.verifyCodOtpAndPlaceOrder();
  }else{
    assert.equal(gateway.order_id,payment.order_id);
    await gateway.handler(proof);
  }
  assert.match(els.successOrderId.innerText,/^#MS-/);
  assert.ok(els.successTotal.innerText.endsWith(method==='COD'?'249':'229'));
  console.log(method,'form passed');
}

assert.ok(messages.some(m=>m.number==='919326221902'), 'Admin WhatsApp alert sent');
messages.length=0;
db.clear();
const paid=await call('checkout',{...order,total:229,method:'ONLINE',whatsappUpdates:true},200);
assert.equal(messages.length,0);
await call('checkout/confirm',{...proof,order_id:paid.order_id},200);
await call('webhooks/razorpay',event,200,{'X-Razorpay-Signature':sign(JSON.stringify(event))});
assert.equal(messages.length,2);
assert.match(messages[0].text,/Payment received/);
assert.equal(messages[1].number,'919326221902');
const record=db.get('/orders/'+paid.order_id+'.json');
record.shipping={shiprocketOrderId:12,status:'BOOKED',awb:'ABC'};
const ship=(status,awb='ABC',code=200)=>call('webhooks/shiprocket',{order_id:paid.order_id,current_status:status,awb},code,{'x-api-key':'test'});
await ship('SHIPPED','wrong',400);
for(const state of ['PICKED UP','SHIPPED','IN TRANSIT','OUT FOR DELIVERY','IN TRANSIT','DELIVERED','DELIVERED','SHIPPED']) await ship(state);
assert.equal(messages.length,5);
assert.match(messages[2].text,/has shipped.*ABC/);
assert.match(messages[3].text,/out for delivery/);
assert.match(messages[4].text,/marked delivered/);
assert.ok(messages.filter(m=>m.number!=='919326221902').every(m=>m.number==='91'+order.phone));
const c=await call('checkout',{...order,whatsappUpdates:true},200);
await call('checkout/confirm',{...verify,order_id:c.order_id,otp},200);
assert.ok(messages.some(m=>m.text.includes('COD order confirmed')));
assert.equal(messages.at(-1).number,'919326221902');
env.EVO_ENABLED='false';
await call('checkout',order,503);
env.EVO_ENABLED='true';
const admin={Authorization:'Bearer mock-admin'};
await call('admin/whatsapp/status',undefined,401);
const before=messages.length;
assert.equal((await call('admin/whatsapp/status',undefined,200,admin)).connected,true);
await call('admin/orders/'+c.order_id+'/whatsapp',{phone:'9876543211',message:'Example'},403,admin);
assert.equal(messages.length,before);
await call('admin/orders/'+c.order_id+'/cancel',{},200,admin);
assert.match(messages.at(-1).text,/cancelled/);
console.log(count,'total mock API checks passed including WhatsApp consent and duplicate events');

for (const expired of [true,false]) {
  db.clear();
  const session=await call('checkout',order,200);
  const body={...verify,order_id:session.order_id,otp};
  if(expired) db.get('/checkoutOtp/'+order.phone+'.json').expires=0;
  else for(let i=0;i<5;i++) await call('checkout/confirm',{...body,otp:'bad'},400);
  await call('checkout/confirm',body,400);
  assert.ok(!db.has('/orders/'+session.order_id+'.json'));
}
console.log(count,'checks including OTP expiry and attempt limits');
